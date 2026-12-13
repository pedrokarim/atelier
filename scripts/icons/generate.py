"""Génère ui/vendor/icon-sets.js à partir des paquets Iconify (@iconify-json/*).

    python scripts/icons/generate.py

Les paquets sont téléchargés par `npm pack` dans scripts/icons/.cache (ignoré
par git) puis lus sans être exécutés. Seules les icônes du catalogue entrent
dans le fichier généré. Un concept sans nom valable dans un jeu arrête tout :
mieux vaut corriger le catalogue qu'afficher une icône vide.
"""
import json
import subprocess
import sys
import tarfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = HERE / ".cache"
OUTPUT = ROOT / "ui" / "vendor" / "icon-sets.js"
NOTICES = ROOT / "ui" / "vendor" / "icon-sets.LICENSES.md"

sys.path.insert(0, str(HERE))
from catalog import CONCEPTS, DEFAULT, NAMES, SETS  # noqa: E402


def package(prefix):
    """icons.json du paquet, téléchargé une fois."""
    folder = CACHE / prefix
    icons = folder / "package" / "icons.json"
    if not icons.exists():
        folder.mkdir(parents=True, exist_ok=True)
        name = subprocess.run(
            ["npm", "pack", f"@iconify-json/{prefix}", "--silent"],
            cwd=folder, capture_output=True, text=True, check=True, shell=sys.platform == "win32",
        ).stdout.strip().splitlines()[-1]
        with tarfile.open(folder / name) as archive:
            archive.extractall(folder, filter="data")
    data = json.loads(icons.read_text(encoding="utf-8"))
    meta = json.loads((folder / "package" / "package.json").read_text(encoding="utf-8"))
    # Les crédits (nom, auteur, licence) sont dans info.json, pas dans icons.json.
    credits = folder / "package" / "info.json"
    if credits.exists():
        data.setdefault("info", json.loads(credits.read_text(encoding="utf-8")))
    return data, meta


def lookup(data, name):
    """Corps et cadre d'une icône, alias simples compris (sans retournement)."""
    icons, aliases = data["icons"], data.get("aliases", {})
    seen = 0
    while name in aliases and seen < 8:
        alias = aliases[name]
        if any(key in alias for key in ("rotate", "hFlip", "vFlip")):
            return None
        name, seen = alias["parent"], seen + 1
    icon = icons.get(name)
    if not icon:
        return None
    width = icon.get("width", data.get("width", 16))
    height = icon.get("height", data.get("height", 16))
    return icon["body"], f"{icon.get('left', 0)} {icon.get('top', 0)} {width} {height}"


def main():
    sets, missing, notices = {}, [], []
    for index, (set_id, spec) in enumerate(SETS.items()):
        data, meta = package(spec["prefix"])
        info = data.get("info", {})
        license_ = info.get("license", {}).get("spdx") or meta.get("license", "")
        author = info.get("author", {}).get("name", "")
        frame = f"0 0 {data.get('width', 16)} {data.get('height', 16)}"
        icons, frames = {}, {}
        for concept in CONCEPTS:
            candidates = NAMES[concept][index]
            candidates = [candidates] if isinstance(candidates, str) else candidates
            for candidate in candidates:
                found = lookup(data, candidate + spec["suffix"])
                if found:
                    icons[concept] = found[0]
                    if found[1] != frame:
                        frames[concept] = found[1]
                    break
            else:
                missing.append(f"{set_id} : {concept} ({', '.join(candidates)})")
        sets[set_id] = {
            "label": spec["label"],
            "license": license_,
            "author": author,
            "viewBox": frame,
            "frames": frames,
            "icons": icons,
        }
        notices.append(
            f"- {spec['label']} : @iconify-json/{spec['prefix']} {meta.get('version', '')}, "
            f"{info.get('name', '')} par {author or 'ses auteurs'}, licence {license_}"
            + (f" ({info['license']['url']})" if info.get("license", {}).get("url") else "")
        )

    if missing:
        print("Concepts sans icône :\n  " + "\n  ".join(missing))
        sys.exit(1)

    body = json.dumps({"default": DEFAULT, "sets": sets}, ensure_ascii=False, separators=(",", ":"))
    OUTPUT.write_text(
        "/* Jeux d'icônes d'Atelier, générés par scripts/icons/generate.py à partir\n"
        "   du catalogue scripts/icons/catalog.py. Ne pas modifier à la main.\n"
        "   Licences : icon-sets.LICENSES.md. */\n"
        f"window.ATELIER_ICONS = {body};\n",
        encoding="utf-8", newline="\n",
    )
    NOTICES.write_text(
        "# Jeux d'icônes\n\nIcônes tirées des paquets Iconify, réduites aux concepts du catalogue "
        "(`scripts/icons/catalog.py`), sans modification de leur dessin.\n\n" + "\n".join(notices) + "\n",
        encoding="utf-8", newline="\n",
    )
    print(f"{OUTPUT.relative_to(ROOT)} : {len(sets)} jeux, {len(CONCEPTS)} concepts, {OUTPUT.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
