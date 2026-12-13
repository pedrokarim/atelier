"""Changer de page pendant un chargement.

Sur une vraie machine, une page peut attendre ses données plusieurs secondes
(la liste des processus, l'analyse d'un disque). Si l'on change de page
pendant ce temps, la page quittée finit son chargement plus tard : elle ne
doit ni écraser la page ouverte, ni lui faire afficher une erreur.

Le test lance le vrai programme sur le scénario « demo », relève d'abord le
titre de chaque page ouverte normalement, puis ralentit chaque requête de
700 ms et enchaîne les pages deux à deux : il ouvre la première, ouvre la
seconde 200 ms plus tard, sans attendre la fin du chargement, et vérifie que
c'est bien la seconde qui s'affiche, sans erreur.

Usage, depuis la racine du dépôt, après `cargo build --release` :

    .venv\\Scripts\\python scripts\\audit\\navigation.py

Le code de sortie vaut 1 si une page a été écrasée ou a affiché une erreur.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import audit  # noqa: E402
import scenarios  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
PORT = 9433
SCENARIO = "demo"
LATENCY_MS = 700
SWITCH_AFTER_MS = 200
# Une page enchaîne parfois deux ou trois requêtes (données, puis catalogue).
SETTLE_MS = 3500


def signature(shell: Page) -> dict:
    """Ce qu'affiche la page : son titre, ou le début de son texte."""
    return shell.evaluate("""() => {
        const page = document.getElementById('page');
        const title = page.querySelector('.page-title');
        return {
            title: title ? title.textContent.trim() : '',
            text: page.textContent.replace(/\\s+/g, ' ').trim().slice(0, 80),
            children: page.children.length,
        };
    }""")


def main() -> int:
    parser = argparse.ArgumentParser(description="Changer de page pendant un chargement")
    parser.add_argument("--exe", type=Path, default=ROOT / "target" / "release" / "atelier.exe")
    exe = parser.parse_args().exe
    if not exe.is_file():
        print(f"Exécutable introuvable : {exe}. Lancer d'abord cargo build --release.")
        return 2
    run_dir = ROOT / "audit-report" / "navigation"
    shutil.rmtree(run_dir, ignore_errors=True)
    (run_dir / "data").mkdir(parents=True)
    shutil.copy2(exe, run_dir / "atelier.exe")
    scenarios.prepare(SCENARIO, run_dir / "data")
    routes = audit.routes(SCENARIO)

    failures: list[str] = []
    process = audit.launch(run_dir, PORT)
    try:
        with sync_playwright() as playwright:
            browser = audit.connect(playwright, PORT)
            shell = audit.pages_by_kind(browser)["shell"][0]
            audit.settle(shell)

            expected = {}
            for route in routes:
                shell.evaluate(f"Atelier.navigate({json.dumps(route)})")
                audit.settle(shell)
                expected[route] = signature(shell)

            shell.evaluate("""(latency) => {
                const request = Atelier.request;
                Atelier.request = async (...args) => {
                    await new Promise((resolve) => setTimeout(resolve, latency));
                    return request(...args);
                };
            }""", LATENCY_MS)

            for left, opened in zip(routes, routes[1:]):
                shell.evaluate(f"void Atelier.navigate({json.dumps(left)})")
                shell.wait_for_timeout(SWITCH_AFTER_MS)
                shell.evaluate(f"void Atelier.navigate({json.dumps(opened)})")
                shell.wait_for_timeout(SETTLE_MS)
                shown = signature(shell)
                want = expected[opened]
                if shown["title"] != want["title"] or (not want["title"] and shown["text"] != want["text"]):
                    failures.append(f"{left} → {opened} : « {shown['title'] or shown['text']} » "
                                    f"au lieu de « {want['title'] or want['text']} »")
                elif shown["children"] != want["children"]:
                    failures.append(f"{left} → {opened} : la page garde des restes de la précédente "
                                    f"({shown['children']} blocs au lieu de {want['children']})")
                failed = bool(failures) and failures[-1].startswith(f"{left} → {opened} ")
                print(f"  {left} → {opened} : {'ÉCHEC' if failed else 'ok'}")
            browser.close()
    finally:
        audit.stop(process)

    print()
    if failures:
        print(f"{len(failures)} page(s) écrasée(s) ou en erreur :")
        for failure in failures:
            print(f"  {failure}")
        return 1
    print(f"{len(routes) - 1} changements de page en plein chargement, aucun problème.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
