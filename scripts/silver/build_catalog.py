"""Prépare le catalogue local de Silver Palace à partir des images et des fiches exportées."""

import argparse
import json
import subprocess
from pathlib import Path


def convert(source, output, width):
    """Conserve la transparence et limite le poids des images envoyées à la vue."""
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".tmp.webp")
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(source),
        "-vf", f"scale='min({width},iw)':-1:flags=lanczos", "-c:v", "libwebp",
        "-quality", "88", "-frames:v", "1", str(temp),
    ], check=True)
    temp.replace(output)


def sources(images, entry, kind):
    number = entry["id"]
    root = images / "Personnages"
    if kind == "character":
        folder = root / entry["name_fr"]
        yield "icon", next(folder.glob(f"*icon_character_head_{number}.png"), None)
        yield "splash", next(folder.glob(f"*T_TransparentIllustration_{number}.png"), None)
    else:
        folder = root / "_Commun"
        yield "icon", folder / "CharacterWeapon" / f"T_Icon_CharacterWeapon_{number}.png"
        yield "splash", folder / "CharacterWeapon_Middle" / f"T_Icon_CharacterWeapon_Middle_{number}.png"


def build(images, tables, output):
    items = []
    for table, kind in [("personnages", "character"), ("objets", "motive")]:
        entries = json.loads((tables / f"{table}.json").read_text(encoding="utf-8-sig"))
        for entry in sorted(entries, key=lambda row: row["id"]):
            if kind == "motive" and entry["type"] != "Mobiles":
                continue
            if entry["name_fr"] == "Mobile inconnu":
                continue
            number = str(entry["id"])
            if not number.isascii() or not number.isdecimal():
                raise ValueError("Identifiant invalide")
            for slot, path in sources(images, entry, kind):
                if path and path.is_file():
                    convert(path, output / slot / f"{number}.webp", 160 if slot == "icon" else 960)
                elif slot == "icon":
                    print(f"Icône absente pour {number} ({entry['name_fr']})")
            items.append(dict(id=number, name=entry["name_fr"], aliases=[entry["name_en"]],
                              kind=kind, rank=entry["rarity"]))
    if len({item["id"] for item in items}) != len(items):
        raise ValueError("Identifiant en double")
    temp = output / "catalog.tmp"
    temp.write_text(json.dumps(items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(output / "catalog.json")
    print(f"{len(items)} fiches dans {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("images", "tables", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    build(args.images, args.tables, args.output)
