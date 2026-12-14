"""Captures du README.

Lance le vrai programme en mode portable sur la vitrine (`scenarios.prepare_showcase` :
des applications connues, des durées inventées) et écrit les images dans
`docs/images`. La fenêtre est en thème sombre (l'accueil a aussi une image claire), à 1200 × 820 pixels logiques ;
les images ont la définition de l'écran (× 1,25 sur un écran réglé à 125 %).

L'image du bureau est composée : chaque widget épinglé et la notification sont
capturés dans leur propre fenêtre, puis posés sur un fond.

Usage, depuis la racine du dépôt, après `cargo build --release` :

    .venv\\Scripts\\python scripts\\audit\\screenshots.py
"""

from __future__ import annotations

import argparse
import io
import json
import shutil
import sys
import time
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import Page, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import audit  # noqa: E402
import scenarios  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "images"
PORT = 9633
WIDTH, HEIGHT = 1200, 820

# La journée inventée finit à 23 h 25 : la page Journée montre la veille, où
# cette journée est recopiée, pour ne pas couper ses sessions par la ligne
# « maintenant ».
YESTERDAY = (date.today() - timedelta(days=1)).isoformat()

# Nom de l'image, route, hauteur de la fenêtre (pixels logiques), thème.
# Toutes en sombre, sauf une image claire de l'accueil.
PAGES = [
    ("accueil", "home", HEIGHT, "sombre"),
    ("accueil-clair", "home", HEIGHT, "clair"),
    ("journee", f"screen-time/today?date={YESTERDAY}", HEIGHT, "sombre"),
    ("historique", "screen-time/history?days=30", HEIGHT, "sombre"),
    ("applications", "screen-time/apps", HEIGHT, "sombre"),
    ("budgets", "screen-time/budgets", HEIGHT, "sombre"),
    ("processus", "system/processes", HEIGHT, "sombre"),
    ("performances", "performance/live", 1180, "sombre"),
    ("materiel", "performance/hardware", HEIGHT, "sombre"),
    ("stockage", "storage/overview", HEIGHT, "sombre"),
    ("lecture", "speech/read", HEIGHT, "sombre"),
    ("jeux", "games/library", HEIGHT, "sombre"),
    ("jeux-reglages", "games/settings", HEIGHT, "sombre"),
]

# Les widgets épinglés que montre l'image du bureau.
DESKTOP = ["screen-time.budgets", "screen-time.week", "screen-time.today", "performance.overlay"]
IMAGES = [page[0] for page in PAGES] + ["bureau"]
MARGIN = 56


SHOWCASE_KEYS = [scenarios._showcase_key(app[0]) for app in scenarios.SHOWCASE_APPS]


def hide_real_apps(page: Page) -> None:
    """Le suivi tourne pendant les captures : les applications réellement
    ouvertes sur la machine entrent au catalogue. Elles sont masquées."""
    page.evaluate("""async (keep) => {
        const { apps } = await Atelier.request('screen-time', 'catalog');
        for (const [key, info] of Object.entries(apps || {})) {
            if (!keep.includes(key) && !info.hidden) {
                await Atelier.request('screen-time', 'app.hide', { key, hidden: true });
            }
        }
    }""", SHOWCASE_KEYS)


def shot(page: Page) -> Image.Image:
    return Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert("RGBA")


def place_desktop(images: dict[str, Image.Image], scale: float) -> list[tuple[Image.Image, tuple[int, int]]]:
    """Range les fenêtres d'après leur taille réelle : les budgets à gauche,
    le temps d'écran et la semaine à côté, la notification à
    droite, la barre « En jeu » dessous."""
    gap = 24

    def size(key: str) -> tuple[float, float]:
        image = images.get(key)
        return (image.width / scale, image.height / scale) if image else (0, 0)

    pieces = []
    x, y = MARGIN, MARGIN
    if "screen-time.budgets" in images:
        pieces.append((images["screen-time.budgets"], (x, y)))
        x += size("screen-time.budgets")[0] + gap
    column_y = y
    for key in ["screen-time.today", "screen-time.week"]:
        if key in images:
            pieces.append((images[key], (int(x), int(column_y))))
            column_y += size(key)[1] + gap
    column_w = max(size("screen-time.today")[0], size("screen-time.week")[0])
    if "notice" in images:
        pieces.append((images["notice"], (int(x + column_w + gap), y)))
    bottom = max(MARGIN + size("screen-time.budgets")[1] + gap, column_y)
    if "performance.overlay" in images:
        pieces.append((images["performance.overlay"], (MARGIN, int(bottom))))
    return pieces


def compose_desktop(pieces: list[tuple[Image.Image, tuple[int, int]]], scale: float) -> Image.Image:
    """Les fenêtres sur un fond sombre, chacune avec une ombre douce."""
    width = max(x * scale + image.width for image, (x, _) in pieces) + MARGIN * scale
    height = max(y * scale + image.height for image, (_, y) in pieces) + MARGIN * scale
    size = (int(width), int(height))
    background = Image.new("RGBA", size)
    draw = ImageDraw.Draw(background)
    for row in range(size[1]):
        # Dégradé bleu nuit, plus clair en haut à gauche.
        mix = row / size[1]
        draw.line([(0, row), (size[0], row)], fill=(int(22 - 10 * mix), int(30 - 14 * mix), int(58 - 26 * mix), 255))
    shadow = Image.new("RGBA", size, (0, 0, 0, 0))
    for image, (x, y) in pieces:
        box = (int(x * scale), int(y * scale + 6 * scale), int(x * scale + image.width), int(y * scale + image.height + 6 * scale))
        ImageDraw.Draw(shadow).rounded_rectangle(box, radius=int(14 * scale), fill=(0, 0, 0, 120))
    background.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14 * scale)))
    for image, (x, y) in pieces:
        background.alpha_composite(image, (int(x * scale), int(y * scale)))
    return background.convert("RGB")


def main() -> int:
    parser = argparse.ArgumentParser(description="Captures du README, sur la vitrine.")
    parser.add_argument("--only", nargs="+", choices=IMAGES, metavar="IMAGE",
                        help=f"seulement ces images, parmi : {', '.join(IMAGES)}")
    args = parser.parse_args()
    wanted = set(args.only or IMAGES)
    exe = ROOT / "target" / "release" / "atelier.exe"
    if not exe.is_file():
        print(f"Exécutable introuvable : {exe}. Lancer d'abord cargo build --release.")
        return 2
    run_dir = ROOT / "audit-report" / "vitrine"
    shutil.rmtree(run_dir, ignore_errors=True)
    (run_dir / "data").mkdir(parents=True)
    shutil.copy2(exe, run_dir / "atelier.exe")
    scenarios.prepare_showcase(run_dir / "data")
    days = run_dir / "data" / "modules" / "screen-time" / "days"
    shutil.copy2(days / f"{date.today().isoformat()}.json", days / f"{YESTERDAY}.json")
    OUT.mkdir(parents=True, exist_ok=True)
    icons = json.loads((Path(__file__).parent / "showcase-icons.json").read_text(encoding="utf-8"))

    process = audit.launch(run_dir, PORT)
    try:
        with sync_playwright() as playwright:
            browser = audit.connect(playwright, PORT)
            shell = audit.pages_by_kind(browser)["shell"][0]
            audit.settle(shell)
            audit.set_theme(shell, "sombre")
            audit.resize(shell, WIDTH, HEIGHT)
            scale = shell.evaluate("devicePixelRatio")

            for name, route, height, theme in PAGES:
                if name not in wanted:
                    continue
                audit.set_theme(shell, theme)
                hide_real_apps(shell)
                # Le bas du menu montre l'application réellement au premier
                # plan : il ne sort pas de la machine.
                # Les raccourcis de la synthèse vocale sont déjà pris par
                # l'Atelier de la machine : leur refus n'a pas sa place ici.
                shell.add_style_tag(content="#sidebarStatus { visibility: hidden; } "
                                            ".hk-error, .hk-bad { display: none !important; }")
                audit.resize(shell, WIDTH, height)
                shell.evaluate(f"Atelier.navigate({json.dumps(route)})")
                audit.settle(shell)
                # Les courbes du module Performances se dessinent à la seconde.
                shell.wait_for_timeout(1200)
                shell.screenshot(path=str(OUT / f"{name}.png"))
                print(f"  {name}.png  ({route})")

            audit.set_theme(shell, "sombre")
            if "bureau" not in wanted:
                browser.close()
                return 0

            # La notification d'un budget atteint, telle que le module l'envoie.
            shell.evaluate("""(icon) => Atelier.request('core', 'notice.preview', {
                id: 'vitrine', title: 'Budget atteint', icon, tone: 'critical',
                body: 'Vous avez utilisé tout le temps prévu pour Genshin Impact aujourd’hui (2 h 00).',
                actions: [{ id: 'extend', label: '+ 15 min' }, { id: 'dismiss', label: 'Compris', primary: true }],
            })""", icons["genshinimpact.exe"])
            deadline = time.time() + 10
            notices: list[Page] = []
            while not notices and time.time() < deadline:
                time.sleep(0.5)
                notices = audit.pages_by_kind(browser, wait=0).get("notice", [])

            images = {}
            for page in audit.pages_by_kind(browser, wait=0).get("widget", []):
                widget = page.evaluate("ATELIER_BOOT.instance.widget")
                if widget in DESKTOP:
                    audit.set_theme(page, "sombre")
                    audit.settle(page)
                    page.wait_for_timeout(800)
                    images[widget] = shot(page)
            if notices:
                audit.set_theme(notices[0], "sombre")
                audit.settle(notices[0])
                images["notice"] = shot(notices[0])
            pieces = place_desktop(images, scale)
            compose_desktop(pieces, scale).save(OUT / "bureau.png")
            print(f"  bureau.png  ({len(pieces)} fenêtres)")
            browser.close()
    finally:
        audit.stop(process)
    return 0


if __name__ == "__main__":
    sys.exit(main())
