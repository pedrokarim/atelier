"""Coup d'œil sur quelques pages, pendant un chantier d'interface.

Lance le vrai programme sur un jeu de données (vitrine par défaut), ouvre
chaque route demandée et l'enregistre en PNG, dans les thèmes demandés. Pas
de mesure : c'est audit.py qui mesure. Sert à regarder ce qu'on vient de
changer sans relancer toutes les captures du README.

Usage, depuis la racine du dépôt, après `cargo build --release` :

    .venv\\Scripts\\python scripts\\audit\\peek.py home system/overview
    .venv\\Scripts\\python scripts\\audit\\peek.py home --themes sombre clair --width 1440
    .venv\\Scripts\\python scripts\\audit\\peek.py home --scenario demo --out C:\\temp\\captures
"""

import argparse
import shutil
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))

import audit  # noqa: E402
import scenarios  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
PORT = 9733


def main() -> int:
    parser = argparse.ArgumentParser(description="Captures rapides de quelques pages.")
    parser.add_argument("routes", nargs="+", help="routes, par exemple home ou system/overview")
    parser.add_argument("--scenario", default="vitrine", choices=["vitrine", *audit.SCENARIOS])
    parser.add_argument("--themes", nargs="+", default=["sombre"], choices=audit.THEMES)
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--height", type=int, default=900)
    parser.add_argument("--wait", type=int, default=1500, help="attente après le chargement, en ms")
    parser.add_argument("--out", type=Path, default=ROOT / "audit-report" / "peek")
    parser.add_argument("--eval", default="", help="JavaScript lancé sur chaque écran avant la capture (toasts, menus…)")
    parser.add_argument("--port", type=int, default=PORT, help="un port différent par session lancée en même temps")
    args = parser.parse_args()

    exe = ROOT / "target" / "release" / "atelier.exe"
    if not exe.is_file():
        print(f"Exécutable introuvable : {exe}. Lancer d'abord cargo build --release.")
        return 2
    run_dir = ROOT / "audit-report" / f"peek-{args.scenario}-{args.port}"
    shutil.rmtree(run_dir, ignore_errors=True)
    (run_dir / "data").mkdir(parents=True)
    shutil.copy2(exe, run_dir / "atelier.exe")
    if args.scenario == "vitrine":
        scenarios.prepare_showcase(run_dir / "data")
    else:
        scenarios.prepare(args.scenario, run_dir / "data")
    args.out.mkdir(parents=True, exist_ok=True)

    process = audit.launch(run_dir, args.port)
    errors: list[str] = []
    try:
        with sync_playwright() as playwright:
            browser = audit.connect(playwright, args.port)
            shell = audit.pages_by_kind(browser)["shell"][0]
            shell.on("pageerror", lambda error: errors.append(str(error)))
            audit.settle(shell)
            audit.resize(shell, args.width, args.height)
            # Le bas du menu montre l'application réellement au premier plan.
            shell.add_style_tag(content="#sidebarStatus { visibility: hidden; }")
            for theme in args.themes:
                audit.set_theme(shell, theme)
                for route in args.routes:
                    shell.evaluate(f"Atelier.navigate({route!r})")
                    audit.settle(shell)
                    if args.eval:
                        shell.evaluate(args.eval)
                    shell.wait_for_timeout(args.wait)
                    name = route.replace("/", "-").split("?")[0]
                    path = args.out / f"{name}-{theme}-{args.width}.png"
                    shell.screenshot(path=str(path))
                    print(path)
            browser.close()
    finally:
        audit.stop(process)
    if errors:
        print("Erreurs JavaScript :", *errors, sep="\n  ")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
