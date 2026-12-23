"""Audit de mise en page d'Atelier.

Lance le vrai programme, en mode portable avec un jeu de données choisi, et
s'y branche avec Playwright par le port de débogage de WebView2. Chaque écran
est mesuré dans la page (`Atelier.audit()`) : débordements, chevauchements,
textes coupés, écrasés ou qui sortent de leur boîte, contraste.

Chaque page est ouverte une fois, puis la fenêtre est élargie de 860 à
1440 pixels par pas de 40 : un défaut qui n'existe qu'entre deux tailles
« rondes » est vu. Seuls les écrans en défaut sont capturés, à la première
largeur où le défaut apparaît.

Par défaut : toute l'application, scénarios « extreme » et « vide », thème
sombre. Le thème ne change que les couleurs : `--colors` ajoute le thème
clair quand des couleurs ont changé. `--module` limite l'audit aux pages,
boîtes de dialogue et widgets d'un module ; c'est le cas courant après un
changement.

Usage, depuis la racine du dépôt, après `cargo build --release` :

    python -m venv .venv
    .venv\\Scripts\\python -m pip install -r scripts\\audit\\requirements.txt
    .venv\\Scripts\\python scripts\\audit\\audit.py --module performance
    .venv\\Scripts\\python scripts\\audit\\audit.py --colors
    .venv\\Scripts\\python scripts\\audit\\audit.py --scenario demo --width 1100

Le rapport (`audit-report/<date>/index.html`) liste chaque défaut avec les
largeurs où il apparaît et sa capture. Le code de sortie vaut 1 s'il en
reste un.
"""

from __future__ import annotations

import argparse
import html
import json
import msvcrt
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import Page, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import scenarios  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
BASE_PORT = 9333
SCENARIOS = ["vide", "demo", "extreme"]
DEFAULT_SCENARIOS = ["extreme", "vide"]
THEMES = ["sombre", "clair"]
MODULES = ["core", "screen-time", "system", "performance", "storage", "speech", "games", "stream"]
# Largeur minimale de la fenêtre principale : 860 pixels logiques. Au-delà de
# 1440, le contenu ne s'élargit plus (1240 px au plus).
WIDTHS = list(range(860, 1441, 40))
HEIGHT = 800
# Les boîtes de dialogue dépendent surtout de la hauteur.
DIALOG_SIZES = [(860, 600), (1440, 900)]


def routes(scenario: str) -> list[str]:
    pages = [
        "home",
        "lab",
        "screen-time/today",
        "screen-time/history?days=7",
        "screen-time/history?days=30",
        "screen-time/history?days=90",
        "screen-time/apps",
        "screen-time/budgets",
        "screen-time/settings",
        "system/processes",
        "system/processes?focus=c%3A%5Caudit%5Cnavigateur.exe",
        "performance/live",
        "performance/hardware",
        "storage/overview",
        "storage/overview?view=projects",
        "storage/overview?view=folders",
        "speech/read",
        "speech/read?section=settings",
        "games/library",
        "games/pulls",
        "games/pulls?game=wuwa",
        "stream/now",
        "stream/playlists",
        "stream/history",
        "stream/rules",
        "stream/skins",
        "stream/live",
        "settings",
        "welcome",
    ]
    folder = scenarios.deep_folder(scenario)
    if folder:
        pages.append("storage/overview?view=folders&path=" + quote(folder, safe=""))
    key = scenarios.first_app_key(scenario)
    if key:
        pages.insert(7, "screen-time/app?" + "key=" + key.replace("\\", "%5C").replace(":", "%3A").replace(" ", "%20"))
    return pages


# Boîtes de dialogue : page, bouton qui l'ouvre.
DIALOGS = [
    ("home", "#addWidget", "catalogue des widgets"),
    ("screen-time/budgets", "#add", "nouveau budget"),
    ("system/processes", ".sys-suspect [data-stop]", "arrêt d'un processus"),
    ("system/processes", "[data-group-menu]", "menu d'une application"),
    ("storage/overview", "[data-clear]", "vider un emplacement"),
    ("storage/overview?view=projects", "#add-root", "ajout d'un dossier de projets"),
    ("storage/overview?view=projects", "[data-menu]", "menu d'un projet"),
    ("storage/overview?view=folders", "#other", "analyse d'un autre dossier"),
    ("speech/read", "#chooseApp", "applications installées dans Edge"),
    ("games/library", "#gmAdd", "ajout à la bibliothèque"),
    ("games/library", ".gm-row .gm-name", "fiche d'un jeu"),
    ("games/library", "#gmRemoved", "fiches retirées"),
    ("games/pulls", "#plMenu", "actions des invocations"),
    ("games/pulls?game=wuwa", "#plBanner", "choix de la bannière"),
]


def module_of(route: str) -> str:
    """Le module d'une route ; « core » pour l'accueil et les réglages."""
    path = route.split("?")[0]
    return path.split("/")[0] if "/" in path else "core"


def selected_routes(scenario: str, modules: list[str] | None) -> list[str]:
    if not modules:
        return routes(scenario)
    chosen = [route for route in routes(scenario) if route != "lab" and module_of(route) in modules]
    # Le laboratoire, réduit aux widgets des modules choisis.
    chosen += [f"lab?module={module}" for module in modules if module != "core"]
    return chosen


# Une seule copie de test d'Atelier à la fois sur la machine, quel que soit
# le script qui la lance (audit, captures, vérifications) : chaque copie
# ouvre une dizaine de processus WebView2, et plusieurs sessions en parallèle
# ont saturé le PC le 13/12/2026. Le verrou est un fichier tenu par le
# processus Python : Windows le libère si le script meurt.
LOCK_PATH = ROOT / "audit-report" / ".instance.lock"
_lock_file = None


def _acquire_instance_lock() -> None:
    global _lock_file
    if _lock_file is not None:
        return
    LOCK_PATH.parent.mkdir(parents=True, exist_ok=True)
    handle = open(LOCK_PATH, "a+b")
    waited = False
    while True:
        try:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            break
        except OSError:
            if not waited:
                print("Une autre copie de test d'Atelier tourne : attente de sa fin…", flush=True)
                waited = True
            time.sleep(2)
    _lock_file = handle


def _release_instance_lock() -> None:
    global _lock_file
    if _lock_file is None:
        return
    try:
        _lock_file.seek(0)
        msvcrt.locking(_lock_file.fileno(), msvcrt.LK_UNLCK, 1)
    except OSError:
        pass
    _lock_file.close()
    _lock_file = None


def launch(run_dir: Path, port: int) -> subprocess.Popen:
    _acquire_instance_lock()
    env = dict(os.environ)
    env["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = f"--remote-debugging-port={port}"
    return subprocess.Popen([str(run_dir / "atelier.exe"), "--open", "home"], cwd=run_dir, env=env)


def stop(process: subprocess.Popen) -> None:
    """Arrête le programme et les processus WebView2 qu'il a lancés : ils
    garderaient sinon le port de débogage ouvert. Libère ensuite le verrou."""
    subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)
    process.wait()
    _release_instance_lock()


def connect(playwright, port: int, timeout: float = 30):
    deadline = time.time() + timeout
    while True:
        try:
            return playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
        except Exception:
            if time.time() > deadline:
                raise
            time.sleep(0.5)


def kind_of(page: Page) -> str | None:
    try:
        return page.evaluate("window.ATELIER_BOOT ? ATELIER_BOOT.kind : null")
    except Exception:
        return None


def pages_by_kind(browser, wait: float = 45) -> dict[str, list[Page]]:
    # Attente large : chaque widget épinglé ouvre sa propre vue web, et le
    # scénario « extreme » en compte une dizaine. On rend la main dès que la
    # fenêtre principale est là.
    deadline = time.time() + wait
    while True:
        found: dict[str, list[Page]] = {}
        for context in browser.contexts:
            for page in context.pages:
                kind = kind_of(page)
                if kind:
                    found.setdefault(kind, []).append(page)
        if "shell" in found or time.time() > deadline:
            return found
        time.sleep(0.5)


def settle(page: Page) -> None:
    """Attend la fin des chargements : plus aucun squelette à l'écran."""
    page.wait_for_timeout(500)
    for _ in range(30):
        if not page.evaluate("document.querySelector('.skeleton') !== null"):
            break
        page.wait_for_timeout(100)
    page.wait_for_timeout(300)
    # Une mesure en plein glissement signalerait des chevauchements à tort :
    # on attend la fin des animations finies (les boucles infinies restent).
    for _ in range(20):
        if page.evaluate("document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity)"):
            break
        page.wait_for_timeout(50)


def set_theme(page: Page, theme: str) -> None:
    page.evaluate(f"Atelier.setTheme({'true' if theme == 'sombre' else 'false'})")


_sizes: dict[int, tuple[int, int]] = {}


def resize(shell: Page, width: int, height: int) -> None:
    """Redimensionne la fenêtre et attend que la page ait pris sa nouvelle
    taille, puis une image de plus pour les dessins qui suivent leur cadre.
    Rien à faire si la fenêtre a déjà cette taille : aucun changement
    n'arriverait à attendre."""
    if _sizes.get(id(shell)) == (width, height):
        return
    _sizes[id(shell)] = (width, height)
    before = shell.evaluate("[innerWidth, innerHeight].join()")
    shell.evaluate(f"Atelier.request('core', 'window.resize', {{ width: {width}, height: {height} }})")
    for _ in range(20):
        shell.wait_for_timeout(25)
        if shell.evaluate("[innerWidth, innerHeight].join()") != before:
            break
    shell.evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))")
    shell.wait_for_timeout(60)


class Report:
    def __init__(self, directory: Path):
        self.directory = directory
        self.shots = directory / "captures"
        self.shots.mkdir(parents=True, exist_ok=True)
        # (scénario, thème, écran) → défauts, chacun avec ses largeurs.
        self.screens: dict[tuple[str, str, str], dict] = {}
        self.measures = 0

    def record(self, page: Page, scenario: str, theme: str, size: str, screen: str) -> list[dict]:
        """Mesure l'écran. Un défaut déjà vu à une autre largeur ne fait
        qu'ajouter cette largeur ; un nouveau défaut est capturé."""
        self.measures += 1
        issues = page.evaluate("Atelier.audit()")
        entry = self.screens.setdefault((scenario, theme, screen), {"issues": {}, "captures": []})
        fresh = False
        for issue in issues:
            key = f"{issue['kind']}|{issue['element']}"
            if key not in entry["issues"]:
                entry["issues"][key] = {**issue, "sizes": []}
                fresh = True
            entry["issues"][key]["sizes"].append(size)
        if fresh:
            name = f"{scenario}-{theme}-{size}-{screen}".replace("/", "_").replace("?", "_").replace("=", "-")
            name = "".join(character for character in name if character.isalnum() or character in "-_.")[:120]
            shot = self.shots / f"{name}.png"
            page.screenshot(path=str(shot))
            entry["captures"].append({"size": size, "path": f"captures/{shot.name}"})
            print(f"  {scenario:8} {theme:6} {size:10} {screen:42} {len(issues)} défaut(s)")
        return issues

    def write(self, elapsed: float) -> int:
        bad = {key: entry for key, entry in self.screens.items() if entry["issues"]}
        total = sum(len(entry["issues"]) for entry in bad.values())
        (self.directory / "report.json").write_text(json.dumps([
            {"scenario": scenario, "theme": theme, "screen": screen,
             "issues": list(entry["issues"].values()), "captures": entry["captures"]}
            for (scenario, theme, screen), entry in self.screens.items()
        ], ensure_ascii=False, indent=2), encoding="utf-8")

        rows = []
        for (scenario, theme, screen), entry in sorted(bad.items(), key=lambda item: -len(item[1]["issues"])):
            issues = "".join(
                f"<li><b>{html.escape(issue['kind'])}</b> – {html.escape(issue['element'])}"
                f"{' – ' + html.escape(issue['detail']) if issue.get('detail') else ''}"
                f"{'<br><small>avec ' + html.escape(issue['other']) + '</small>' if issue.get('other') else ''}"
                f"<br><small>largeurs : {html.escape(', '.join(issue['sizes']))}</small></li>"
                for issue in entry["issues"].values()
            )
            shots = "".join(
                f'<figure><figcaption>{html.escape(shot["size"])}</figcaption>'
                f'<a href="{shot["path"]}"><img src="{shot["path"]}" loading="lazy" alt=""></a></figure>'
                for shot in entry["captures"]
            )
            rows.append(f"""
              <article>
                <header>{html.escape(screen)}<span>{html.escape(scenario)} · {html.escape(theme)}</span></header>
                <ul>{issues}</ul>{shots}
              </article>""")

        (self.directory / "index.html").write_text(f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Audit de mise en page</title>
<style>
  body {{ margin: 0; padding: 24px; background: #111110; color: #f0efec; font: 14px system-ui, sans-serif; }}
  h1 {{ margin: 0 0 4px; }} p.summary {{ color: #c3c2b7; margin: 0 0 20px; }}
  main {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 520px), 1fr)); gap: 16px; }}
  article {{ min-width: 0; padding: 14px; border-radius: 12px; background: #1a1a19; border: 1px solid #2c2c2a; }}
  header {{ font-weight: 650; overflow-wrap: anywhere; }} header span {{ display: block; font-weight: 400; color: #8f8d86; font-size: 12px; }}
  ul {{ padding-left: 18px; color: #f07a7a; overflow-wrap: anywhere; }} small {{ color: #c3c2b7; }}
  figure {{ margin: 10px 0 0; }} figcaption {{ color: #8f8d86; font-size: 12px; }}
  img {{ display: block; max-width: 100%; margin-top: 4px; border-radius: 8px; }}
</style></head><body>
<h1>Audit de mise en page</h1>
<p class="summary">{len(self.screens)} écrans, {self.measures} mesures, {total} défaut(s), en {elapsed / 60:.1f} min, le {datetime.now():%d/%m/%Y à %H:%M}.</p>
<main>{''.join(rows) or '<p>Aucun défaut mesuré.</p>'}</main>
</body></html>""", encoding="utf-8")
        return total


def audit_scenario(playwright, scenario: str, themes: list[str], widths: list[int], modules: list[str] | None,
                   report: Report, exe: Path, port: int) -> None:
    run_dir = report.directory / "run" / scenario
    shutil.rmtree(run_dir, ignore_errors=True)
    (run_dir / "data").mkdir(parents=True)
    shutil.copy2(exe, run_dir / "atelier.exe")
    scenarios.prepare(scenario, run_dir / "data", modules)

    process = launch(run_dir, port)
    try:
        browser = connect(playwright, port)
        found = pages_by_kind(browser)
        if "shell" not in found:
            raise RuntimeError(f"fenêtre principale introuvable sur le port {port}")
        shell = found["shell"][0]
        settle(shell)

        # La notification appartient au cœur.
        if not modules or "core" in modules:
            # Notification d'essai aux textes longs, pour une mesure déterministe.
            shell.evaluate("""Atelier.request('core', 'notice.preview', {
                title: 'Budget épuisé pour une application au nom particulièrement long',
                body: 'Application au nom particulièrement long pour éprouver la troncature va être fermée. Enregistrez ce qui doit l’être avant la fin du compte à rebours.',
                countdown: 600,
            })""")
            deadline = time.time() + 10
            notices: list[Page] = []
            while not notices and time.time() < deadline:
                time.sleep(0.5)
                notices = pages_by_kind(browser, wait=0).get("notice", [])
            for page in notices:
                for theme in themes:
                    set_theme(page, theme)
                    settle(page)
                    report.record(page, scenario, theme, "bureau", "notification")
            shell.evaluate("Atelier.request('core', 'notice.dismiss', { id: 'preview' })")

        for theme in themes:
            set_theme(shell, theme)
            # Une page ouverte une fois, puis mesurée à chaque largeur.
            for route in selected_routes(scenario, modules):
                shell.evaluate(f"Atelier.navigate({json.dumps(route)})")
                settle(shell)
                # Les autres vues des invocations ne sont montées qu'au clic.
                panels = shell.locator(".pl-panels button").all()[1:] if route.startswith("games/pulls") else []
                for panel in [None, *panels]:
                    screen = route
                    if panel:
                        screen += f" + {panel.inner_text()}"
                        panel.click()
                        settle(shell)
                    for width in widths:
                        resize(shell, width, HEIGHT)
                        report.record(shell, scenario, theme, f"{width}x{HEIGHT}", screen)

            for route, button, label in DIALOGS:
                if modules and module_of(route) not in modules:
                    continue
                for width, height in DIALOG_SIZES:
                    resize(shell, width, height)
                    shell.evaluate(f"Atelier.navigate({json.dumps(route)})")
                    settle(shell)
                    if shell.locator(button).count():
                        shell.locator(button).first.click()
                        shell.wait_for_timeout(400)
                        report.record(shell, scenario, theme, f"{width}x{height}", f"{route} + {label}")
                        shell.keyboard.press("Escape")
                        shell.wait_for_timeout(200)

            # Widgets épinglés : leur taille est fixe.
            for index, page in enumerate(pages_by_kind(browser, wait=0).get("widget", [])):
                widget = page.evaluate("ATELIER_BOOT.instance.widget")
                set_theme(page, theme)
                settle(page)
                size = page.evaluate("ATELIER_BOOT.instance.size")
                report.record(page, scenario, theme, "bureau", f"widget {widget} ({size}) #{index}")
        browser.close()
    finally:
        stop(process)


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit de mise en page d'Atelier")
    parser.add_argument("--exe", type=Path, default=ROOT / "target" / "release" / "atelier.exe")
    parser.add_argument("--module", choices=MODULES, action="append",
                        help="ne mesurer que ce module (core : accueil, réglages, notification)")
    parser.add_argument("--scenario", choices=SCENARIOS, action="append")
    parser.add_argument("--colors", action="store_true", help="mesurer aussi le thème clair")
    parser.add_argument("--width", type=int, action="append", help="une largeur précise, au lieu du balayage")
    parser.add_argument("--out", type=Path, default=ROOT / "audit-report")
    parser.add_argument("--port", type=int, default=BASE_PORT,
                        help="port de débogage ; un port différent par audit lancé en même temps")
    args = parser.parse_args()

    if not args.exe.is_file():
        print(f"Exécutable introuvable : {args.exe}. Lancer d'abord cargo build --release.")
        return 2

    themes = THEMES if args.colors else ["sombre"]
    widths = sorted(args.width) if args.width else WIDTHS
    directory = args.out / datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    report = Report(directory)
    started = time.time()

    with sync_playwright() as playwright:
        # Un port par scénario : celui du précédent peut rester occupé
        # quelques instants après son arrêt.
        for index, scenario in enumerate(args.scenario or DEFAULT_SCENARIOS):
            print(f"Scénario « {scenario} »")
            audit_scenario(playwright, scenario, themes, widths, args.module, report, args.exe, args.port + index)

    elapsed = time.time() - started
    total = report.write(elapsed)
    print(f"\n{len(report.screens)} écrans, {report.measures} mesures, {total} défaut(s), "
          f"en {elapsed / 60:.1f} min. Rapport : {directory / 'index.html'}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
