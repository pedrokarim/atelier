"""Ce qui s'ouvre au clic passe devant le reste.

L'audit mesure des écrans au repos : il n'ouvre jamais un menu, une fenêtre
de confirmation ou une fiche. Un menu qui s'ouvre derrière la fiche d'un jeu
lui échappe donc entièrement (0.7.0, menu de la jaquette).

Ce test lance le vrai programme sur la vitrine, ouvre chaque page, clique
sur chacun de ses boutons, puis sur chacun des boutons de ce qui s'est
ouvert (fiche, fenêtre), un niveau plus bas. Après chaque clic, tout
élément apparu en position fixe (menu, fenêtre, fiche, infobulle) est
sondé en cinq points : le point doit lui appartenir, et non à ce qui est
derrière, et rester dans la fenêtre.

Les boutons qui agiraient sur la machine (lancer un jeu, arrêter un
processus, ouvrir l'Explorateur, éteindre) ne sont pas cliqués.

Usage, depuis la racine du dépôt, après `cargo build --release` :
    .venv\\Scripts\\python scripts\\audit\\layers.py [--exe chemin\\atelier.exe]

Le code de sortie vaut 1 si un élément ouvert est caché ou coupé.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import audit  # noqa: E402
import scenarios  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
PORT = 9437

# Boutons qui agissent hors d'Atelier, ou le ferment.
SKIP = re.compile(
    r"Lancer|Jouer|Arrêter|Terminer|Forcer|Éteindre|Redémarrer|Veille|Verrouiller|Déconnecter"
    r"|Quitter|Explorateur|Ouvrir le dossier|Ouvrir dans|Afficher dans|Désinstaller|Capture"
    r"|Mettre à jour|Installer|Copier",
    re.IGNORECASE,
)

PROBE = r"""
(() => {
  if (window.__layers) return;
  const fixed = (el) => {
    const cs = getComputedStyle(el);
    return cs.position === "fixed" && cs.display !== "none" && cs.visibility !== "hidden" && +cs.opacity > 0.05;
  };
  const visible = () => [...document.querySelectorAll("body *")].filter((el) => {
    if (!fixed(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 6 && r.height > 6;
  });
  const name = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    return el.tagName.toLowerCase() + (cls ? "." + cls : "") + (el.id ? "#" + el.id : "");
  };
  // Le contenu à sonder : la fenêtre posée sur un voile, pas le voile.
  const target = (el) => (el.classList.contains("backdrop") && el.firstElementChild) || el;
  window.__layers = {
    snapshot() { this.before = new Set(visible()); },
    opened() {
      const fresh = visible().filter((el) => !this.before.has(el));
      // Un voile (ni texte ni bouton) reste sous ce qu'il accompagne.
      const veil = (el) => !el.innerText.trim() && !el.querySelector("button, input, img, svg, canvas");
      return fresh.filter((el) => !veil(el) && !fresh.some((other) => other !== el && other.contains(el)));
    },
    check(el) {
      el = target(el);
      const r = el.getBoundingClientRect();
      const points = [[0.5, 0.5], [0.12, 0.15], [0.88, 0.15], [0.12, 0.85], [0.88, 0.85]];
      let hidden = 0, outside = 0, by = "";
      for (const [fx, fy] of points) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { outside++; continue; }
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(el.contains(hit) || hit === el)) { hidden++; by = hit ? name(hit.closest("[class]") || hit) : "rien"; }
      }
      return { name: name(el), text: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 60), hidden, outside, by,
               rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
    },
    buttons(root) {
      return [...root.querySelectorAll("button, [role=button], summary, .popover-item")].filter((b) => {
        if (b.disabled || b.closest("[inert], .nav, .sidebar, .titlebar")) return false;
        const r = b.getBoundingClientRect();
        return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight;
      });
    },
  };
})()
"""


def label(page: Page, handle) -> str:
    return page.evaluate(
        "(b) => (b.getAttribute('aria-label') || b.title || b.innerText || b.dataset.slot || b.className || '').replace(/\\s+/g, ' ').trim().slice(0, 50)",
        handle,
    )


def close_all(shell: Page) -> None:
    for _ in range(3):
        shell.keyboard.press("Escape")
        shell.wait_for_timeout(120)
    shell.evaluate("document.querySelectorAll('.gm-drawer.open .gm-d-close').forEach((b) => b.click())")
    shell.wait_for_timeout(250)


def click_and_check(shell: Page, route: str, path: str, handle, failures: list, seen: set) -> list:
    """Clique, sonde ce qui s'est ouvert ; renvoie les conteneurs ouverts."""
    shell.evaluate("__layers.snapshot()")
    try:
        handle.click(timeout=1500)
    except Exception:
        return []
    shell.wait_for_timeout(450)
    audit.settle(shell)
    opened = shell.evaluate_handle("__layers.opened()")
    count = shell.evaluate("(list) => list.length", opened)
    containers = []
    for index in range(count):
        el = shell.evaluate_handle("([list, i]) => list[i]", [opened, index])
        result = shell.evaluate("(el) => __layers.check(el)", el)
        key = (route, path, result["name"])
        if (result["hidden"] or result["outside"]) and key not in seen:
            seen.add(key)
            failures.append({"route": route, "path": path, **result})
        if shell.evaluate("(el) => __layers.buttons(el).length > 1 && !el.classList.contains('popover')", el):
            containers.append(el)
    return containers


def crawl(shell: Page, route: str, failures: list, seen: set, stats: dict) -> None:
    shell.evaluate(f"Atelier.navigate({json.dumps(route)})")
    audit.settle(shell)
    shell.evaluate(PROBE)
    total = shell.evaluate("__layers.buttons(document.getElementById('page')).length")
    for index in range(total):
        buttons = shell.evaluate_handle("__layers.buttons(document.getElementById('page'))")
        if index >= shell.evaluate("(l) => l.length", buttons):
            break
        handle = shell.evaluate_handle("([l, i]) => l[i]", [buttons, index]).as_element()
        name = label(shell, handle)
        if SKIP.search(name):
            stats["skipped"] += 1
            continue
        stats["clicks"] += 1
        containers = click_and_check(shell, route, name, handle, failures, seen)
        for container in containers[:1]:
            inner = shell.evaluate("(c) => __layers.buttons(c).length", container)
            for j in range(inner):
                handles = shell.evaluate_handle("(c) => __layers.buttons(c)", container)
                if j >= shell.evaluate("(l) => l.length", handles):
                    break
                sub = shell.evaluate_handle("([l, i]) => l[i]", [handles, j]).as_element()
                sub_name = label(shell, sub)
                if SKIP.search(sub_name) or re.search(r"Fermer|Annuler", sub_name):
                    stats["skipped"] += 1
                    continue
                stats["clicks"] += 1
                click_and_check(shell, route, f"{name} › {sub_name}", sub, failures, seen)
                # Referme ce que ce clic a ouvert, garde la fiche.
                shell.keyboard.press("Escape")
                shell.wait_for_timeout(150)
                if not shell.evaluate("(c) => c.isConnected && getComputedStyle(c).visibility !== 'hidden'", container):
                    break
        close_all(shell)
        if shell.evaluate("location.hash.slice(1)") not in (route, ""):
            shell.evaluate(f"Atelier.navigate({json.dumps(route)})")
            audit.settle(shell)
            shell.evaluate(PROBE)


def main() -> int:
    parser = argparse.ArgumentParser(description="Ce qui s'ouvre au clic passe devant le reste")
    parser.add_argument("--exe", type=Path, default=ROOT / "target" / "release" / "atelier.exe")
    parser.add_argument("--route", action="append", help="Limiter à ces pages")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    if not args.exe.is_file():
        print(f"Exécutable introuvable : {args.exe}. Lancer d'abord cargo build --release.")
        return 2
    run_dir = ROOT / "audit-report" / "layers"
    shutil.rmtree(run_dir, ignore_errors=True)
    (run_dir / "data").mkdir(parents=True)
    shutil.copy2(args.exe, run_dir / "atelier.exe")
    scenarios.prepare_showcase(run_dir / "data")
    routes = args.route or [r for r in audit.routes("showcase") if "?" not in r or "section=" in r or "view=" in r]
    routes += [] if args.route else ["games/settings"]

    failures: list[dict] = []
    seen: set = set()
    stats = {"clicks": 0, "skipped": 0}
    process = audit.launch(run_dir, PORT)
    try:
        with sync_playwright() as playwright:
            browser = audit.connect(playwright, PORT)
            shell = audit.pages_by_kind(browser)["shell"][0]
            audit.settle(shell)
            for route in routes:
                before = len(failures)
                crawl(shell, route, failures, seen, stats)
                print(f"  {route} : {len(failures) - before or 'ok'}")
            browser.close()
    finally:
        audit.stop(process)

    print(f"\n{stats['clicks']} clics, {stats['skipped']} boutons évités (ils agissent hors d'Atelier).")
    if not failures:
        print("Tout ce qui s'ouvre passe devant et reste dans la fenêtre.")
        return 0
    print(f"{len(failures)} élément(s) caché(s) ou coupé(s) :")
    for f in failures:
        why = []
        if f["hidden"]:
            why.append(f"{f['hidden']}/5 points derrière {f['by']}")
        if f["outside"]:
            why.append(f"{f['outside']}/5 points hors de la fenêtre")
        print(f"  {f['route']} › {f['path']} → {f['name']} « {f['text']} » : {', '.join(why)}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
