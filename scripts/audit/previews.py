"""Aperçus des affichages de Jeux › Réglages (lanceur, widgets du bureau).

Lance le vrai programme en mode portable sur la vitrine, prend chaque forme
de chaque affichage et écrit une image JPEG 16:10 par forme dans
`assets/previews`, que `src/modules/games/previews.rs` garde dans le
programme. Les widgets du bureau sont capturés dans leur fenêtre (fond
transparent), puis posés sur le fond bleu nuit des captures du README.

Usage, depuis la racine du dépôt, après `cargo build --release` (des noms
d’aperçus en argument pour ne refaire que ceux-là) :

    .venv\\Scripts\\python scripts\\audit\\previews.py
"""

from __future__ import annotations

import io
import shutil
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageStat
from playwright.sync_api import Page, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import audit  # noqa: E402
import scenarios  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "previews"
PORT = 9641
SIZE = (480, 300)

# Affichage, clé du réglage, widget du bureau (None : le lanceur), formes.
LOOKS = [
    ("overlay", None, ["list", "grid", "carousel"]),
    ("shelf", "games.shelf", ["shelf", "feature", "column", "tile"]),
    ("media", "games.media", ["bar", "stack", "disc"]),
    ("island", "games.island", ["rail", "top", "bubble"]),
]

# Ce qu'on ouvre avant la capture, pour montrer la forme en usage.
STAGING = {
    "island-rail": "document.querySelector('.isl-btn[data-tab=volume]').click()",
    "island-top": "document.querySelector('.isl').dispatchEvent(new PointerEvent('pointerenter'))",
    "island-bubble": "document.querySelector('.isl-bub-main').click()",
    "media-stack": "document.querySelector('.gd-m-stack')?.classList.add('fanned')",
}


def background(size: tuple[int, int]) -> Image.Image:
    """Le dégradé bleu nuit des captures du README."""
    image = Image.new("RGBA", size)
    draw = ImageDraw.Draw(image)
    for row in range(size[1]):
        mix = row / size[1]
        draw.line([(0, row), (size[0], row)], fill=(int(22 - 10 * mix), int(30 - 14 * mix), int(58 - 26 * mix), 255))
    return image


def frame(piece: Image.Image) -> Image.Image:
    """Le widget détouré, centré sur le fond, dans le cadre 16:10."""
    box = piece.getchannel("A").point(lambda alpha: 255 if alpha > 8 else 0).getbbox()
    if box:
        piece = piece.crop(box)
    margin = 0.12
    scale = min(SIZE[0] * (1 - margin) / piece.width, SIZE[1] * (1 - margin) / piece.height)
    piece = piece.resize((max(1, int(piece.width * scale)), max(1, int(piece.height * scale))), Image.LANCZOS)
    canvas = background(SIZE)
    canvas.alpha_composite(piece, ((SIZE[0] - piece.width) // 2, (SIZE[1] - piece.height) // 2))
    return canvas.convert("RGB")


def cover(shot: Image.Image) -> Image.Image:
    """Une capture plein écran, entière, dans le cadre 16:10 : les bandes
    prennent la couleur des bords de l'écran."""
    shot = shot.convert("RGB")
    scale = min(SIZE[0] / shot.width, SIZE[1] / shot.height)
    shot = shot.resize((round(shot.width * scale), round(shot.height * scale)), Image.LANCZOS)
    canvas = Image.new("RGB", SIZE, shot.getpixel((shot.width // 2, 0)))
    top = (SIZE[1] - shot.height) // 2
    canvas.paste(shot, ((SIZE[0] - shot.width) // 2, top))
    # La bande du bas reprend la dernière ligne, plus sombre que la première.
    if top:
        bottom = Image.new("RGB", (SIZE[0], SIZE[1] - top - shot.height), shot.getpixel((shot.width // 2, shot.height - 1)))
        canvas.paste(bottom, (0, top + shot.height))
    return canvas


def page_of(browser, kind: str) -> Page | None:
    for page in browser.contexts[0].pages:
        if audit.kind_of(page) == kind:
            return page
    return None


def wait_for(browser, kind: str, timeout: float = 10) -> Page:
    deadline = time.time() + timeout
    while time.time() < deadline:
        page = page_of(browser, kind)
        if page:
            return page
        time.sleep(0.3)
    raise RuntimeError(f"aucune fenêtre {kind}")


def main() -> int:
    exe = ROOT / "target" / "release" / "atelier.exe"
    if not exe.is_file():
        print(f"Exécutable introuvable : {exe}. Lancer d'abord cargo build --release.")
        return 2
    run_dir = ROOT / "audit-report" / "apercus"
    shutil.rmtree(run_dir, ignore_errors=True)
    (run_dir / "data").mkdir(parents=True)
    shutil.copy2(exe, run_dir / "atelier.exe")
    scenarios.prepare_showcase(run_dir / "data")
    OUT.mkdir(parents=True, exist_ok=True)

    process = audit.launch(run_dir, PORT)
    try:
        with sync_playwright() as playwright:
            browser = audit.connect(playwright, PORT)
            shell = wait_for(browser, "shell", timeout=40)
            audit.set_theme(shell, "sombre")
            for look, widget, forms in LOOKS:
                for form in forms:
                    name = f"{look}-{form}"
                    if len(sys.argv) > 1 and name not in sys.argv[1:]:
                        continue
                    shell.evaluate("""async ([look, form, widget]) => {
                        const s = await Atelier.request('games', 'settings');
                        await Atelier.request('games', 'settings.save', { settings: { ...s, [look]: form } });
                        const layout = await Atelier.request('core', 'layout');
                        for (const w of layout.desktop) if (w.widget !== widget) await Atelier.request('core', 'widget.unpin', { id: w.id });
                        if (widget && !layout.desktop.some((w) => w.widget === widget)) {
                            const canvas = Atelier.deskWidgets.get(widget).canvas({ ...s, [look]: form });
                            await Atelier.request('core', 'widget.pin', { instance: { widget, size: 's', settings: {}, canvas } });
                        }
                        if (!widget) await Atelier.request('core', 'overlay.open', { id: 'games.launcher' });
                    }""", [look, form, widget])
                    time.sleep(2.5)
                    if widget:
                        page = wait_for(browser, "desk")
                        audit.set_theme(page, "sombre")
                        if name in STAGING:
                            page.evaluate(STAGING[name])
                        time.sleep(1.6)
                        piece = Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert("RGBA")
                        image = frame(piece)
                    else:
                        page = wait_for(browser, "overlay")
                        time.sleep(1.2)
                        # Le lanceur garde la forme de sa première ouverture : on la
                        # change par ses propres boutons.
                        label = {"list": "Liste", "grid": "Grille", "carousel": "Carrousel"}[form]
                        page.get_by_role("button", name=label, exact=True).first.click()
                        time.sleep(2.5)
                        # La capture de la grille sort parfois noire : on recommence.
                        for _ in range(6):
                            shot = Image.open(io.BytesIO(page.screenshot(animations="disabled")))
                            if max(ImageStat.Stat(shot.convert("RGB")).mean) > 4:
                                break
                            print(f"{name} : capture noire, nouvel essai")
                            time.sleep(1.5)
                        image = cover(shot)
                        page.keyboard.press("Escape")
                        time.sleep(0.6)
                    image.save(OUT / f"{name}.jpg", quality=84, optimize=True, progressive=True)
                    print(f"{name}.jpg")
    finally:
        audit.stop(process)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
