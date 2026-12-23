"""Jeux de données de l'audit de mise en page.

Chaque scénario remplit un dossier `data` (mode portable) :

- « vide » : premier lancement, rien d'enregistré ;
- « demo » : deux mois d'usage réaliste ;
- « extreme » : noms très longs, beaucoup d'applications, budgets dépassés,
  durées énormes.

Les applications sont fictives (`c:\\audit\\…`) : aucun budget ne peut viser
une application réellement lancée, donc aucune n'est fermée pendant l'audit.

Le module Système lit, à la place des vrais processus, le relevé fictif
`modules/system/demo.json` : ses pages sont mesurées sur des données
déterministes, et aucune de ses actions ne vise un processus réel. De même,
le module Stockage lit `modules/storage/demo.json` et ne supprime rien, et
le module Performances lit `modules/performance/demo.json` sans rien mesurer.
"""

from __future__ import annotations

import base64
import json
import random
import shutil
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

DAY = 86_400


def _key(name: str) -> str:
    return "c:\\audit\\" + name.lower().replace(" ", "-") + ".exe"


DEMO_APPS = [
    "Navigateur", "Terminal", "Messagerie", "Notes", "Wiki", "Jeu de rôle",
    "Jeu d'aventure", "Boutique de jeux", "Explorateur", "Lecteur vidéo",
]

LONG_NAMES = [
    "Application au nom particulièrement long pour éprouver la troncature",
    "Suite bureautique professionnelle édition entreprise 2026 (64 bits)",
    "OutilDeSynchronisationSansEspacesNiTiretsPourTesterLaCoupureDesMots",
    "Client de messagerie instantanée et de visioconférence d'équipe",
]


def _apps(scenario: str) -> list[str]:
    if scenario == "extreme":
        return LONG_NAMES + [f"Application numéro {index:02d}" for index in range(1, 42)]
    return DEMO_APPS


def _catalog(names: list[str]) -> dict:
    return {
        "apps": {
            _key(name): {"name": name, "path": "C:\\Audit\\" + name + ".exe"}
            for name in names
        }
    }


def _day(day: date, names: list[str], rng: random.Random, limit: int, heavy: bool, today: bool = False) -> dict:
    """Une journée : intervalles au premier plan, sessions, totaux par heure.

    La journée en cours commence à minuit et alterne vite d'application, pour
    être chargée quelle que soit l'heure de l'audit.
    """
    focus: list[dict] = []
    t = 0 if today else 7 * 3600 + rng.randint(0, 3600)
    end = 23 * 3600 + 50 * 60 if heavy else 22 * 3600 + 30 * 60
    weights = [1 / (index + 1) for index in range(len(names))]
    while t < end:
        name = rng.choices(names, weights)[0]
        length = rng.randint(1, 6) * 60 if today else rng.randint(4, 40) * 60
        focus.append({"app": _key(name), "start": t, "end": min(end, t + length)})
        t += length + (rng.randint(0, 120) if heavy or today else rng.randint(30, 900))

    focus = [
        {**span, "end": min(span["end"], limit)} for span in focus if span["start"] < limit
    ]

    apps: dict[str, dict] = {}
    for span in focus:
        usage = apps.setdefault(span["app"], {"active": 0, "open": 0, "launches": 0, "hours": [0] * 24})
        usage["active"] += span["end"] - span["start"]
        second = span["start"]
        while second < span["end"]:
            hour = second // 3600
            stop = min(span["end"], (hour + 1) * 3600)
            usage["hours"][hour] += stop - second
            second = stop

    sessions = []
    for key in apps:
        spans = [span for span in focus if span["app"] == key]
        start = max(0, spans[0]["start"] - 300)
        stop = min(limit, spans[-1]["end"] + 600)
        sessions.append({"app": key, "start": start, "end": stop})
        apps[key]["open"] = stop - start
        apps[key]["launches"] = rng.randint(40, 120) if heavy else rng.randint(1, 4)

    return {
        "date": day.isoformat(),
        "apps": apps,
        "focus": focus,
        "sessions": sorted(sessions, key=lambda span: span["start"]),
        "extensions": {},
    }


def _budgets(names: list[str], scenario: str) -> list[dict]:
    if scenario == "extreme":
        chosen = names[:12]
        minutes = [1, 5, 30, 90, 600, 1, 2, 3, 45, 120, 240, 1440]
    else:
        chosen = names[:4]
        minutes = [90, 120, 180, 360]
    budgets = []
    for index, (name, limit) in enumerate(zip(chosen, minutes)):
        budgets.append({
            "app": _key(name),
            "minutes": limit,
            "metric": "open" if index % 3 == 2 else "active",
            # Applications fictives : la fermeture ne peut rien viser de réel.
            "action": "close" if index % 2 else "notify",
            "enabled": index != 5,
        })
    return budgets


GIB = 1024 ** 3
MIB = 1024 ** 2


def _process(pid: int, name: str, private: float, *, parent: int = 1, handles: int = 900,
             windowed: bool = False, console: bool = False, cpu: float = 0.0, hours: float = 2,
             session: int = 1, path: str | None = None, threads: int = 14) -> dict:
    now = int(datetime.now().timestamp() * 1000)
    return {
        "pid": pid, "parent": parent, "name": name,
        "path": path or "C:\\Audit\\" + name,
        "started": now - int(hours * 3_600_000),
        "privateBytes": int(private), "commit": int(private * 1.3),
        "handles": handles, "threads": threads, "session": session,
        "windowed": windowed, "console": console, "cpu": cpu,
    }


def _system(scenario: str) -> dict:
    """Relevé fictif du module Système."""
    # Le lanceur commun : parent vivant de tous les processus ordinaires.
    processes = [_process(1, "explorer.exe", 180 * MIB, parent=0, windowed=True, hours=30,
                          path="C:\\Windows\\explorer.exe")]
    processes += [_process(2 + index, "svchost.exe", 12 * MIB, parent=0, session=0,
                           path="C:\\Windows\\System32\\svchost.exe") for index in range(6)]
    memory = {
        "total": 32 * GIB, "available": 14 * GIB, "commit": 21 * GIB, "commitLimit": 61 * GIB,
        "kernelPaged": int(0.7 * GIB), "kernelNonpaged": int(0.4 * GIB), "cache": 6 * GIB,
        "handles": 210_000, "processes": 312, "threads": 4_600,
    }
    if scenario == "vide":
        processes += [_process(20, "navigateur.exe", 900 * MIB, windowed=True)]
        return {"memory": memory, "processes": processes}

    if scenario == "demo":
        memory.update(available=int(2.3 * GIB), kernelPaged=int(3.9 * GIB), kernelNonpaged=int(1.4 * GIB),
                      commit=int(36.6 * GIB), handles=7_466_215)
        processes += [
            _process(30, "jeu-de-role.exe", 7.4 * GIB, windowed=True, handles=2_713, cpu=14.0,
                     path="C:\\Audit\\Jeu de rôle.exe"),
            _process(31, "find.exe", 17 * MIB, parent=777, handles=7_250_506, console=True, cpu=4.0, hours=1.5),
            _process(32, "tail.exe", 2 * MIB, parent=778, handles=123, console=True, hours=4),
            _process(33, "indexeur.exe", 160 * MIB, handles=1_400, cpu=31.0),
            _process(34, "analyseur.exe", 2.2 * GIB, handles=1_100),
        ]
        processes += [_process(40 + index, "navigateur.exe", 90 * MIB, windowed=index == 0,
                               path="C:\\Audit\\Navigateur.exe") for index in range(17)]
        processes += [_process(60 + index, "terminal.exe", 240 * MIB, windowed=True,
                               path="C:\\Audit\\Terminal.exe") for index in range(2)]
        return {"memory": memory, "processes": processes}

    # Extrême : noms démesurés, valeurs énormes, beaucoup de suspects.
    memory.update(total=2048 * GIB, available=40 * GIB, kernelPaged=700 * GIB, kernelNonpaged=180 * GIB,
                  commit=3_900 * GIB, commitLimit=4_096 * GIB, handles=987_654_321,
                  processes=4_812, threads=99_999)
    for index, name in enumerate(LONG_NAMES):
        processes.append(_process(100 + index, name + ".exe", (90 + index * 12) * GIB, windowed=index % 2 == 0,
                                  handles=95_000_000 + index, console=index % 2 == 1, cpu=99.9,
                                  parent=9_000 + index, hours=900, path="C:\\Audit\\" + name + ".exe"))
    for index in range(1, 42):
        name = f"Application numéro {index:02d}"
        for copy in range(3 if index % 4 == 0 else 1):
            processes.append(_process(200 + index * 10 + copy, name + ".exe", (index % 9 + 1) * 37 * GIB,
                                      handles=60_000 if index % 5 == 0 else 2_000, cpu=index % 7 * 9.5,
                                      console=index % 3 == 0, parent=8_000 if index % 3 == 0 else 1,
                                      path="C:\\Audit\\" + name + ".exe"))
    return {"memory": memory, "processes": processes}


NVIDIA, INTEL = 0x10DE, 0x8086
INTEGRATED_LUID = "0x00000000_0x00010772"
DISCRETE_LUID = "0x00000000_0x0AEF91DC"


def _gpu_process(pid: int, name: str, load: float) -> dict:
    return {"pid": pid, "name": name, "key": "c:\\audit\\" + name.lower(), "load": load}


def _performance(scenario: str) -> dict:
    """Relevé fictif du module Performances, et ses deux minutes de courbes."""
    now = int(datetime.now().timestamp() * 1000)
    boot = now - 5 * 3_600_000
    intel = {"luid": INTEGRATED_LUID, "name": "Intel(R) UHD Graphics", "vendor": INTEL, "integrated": True,
             "dedicated": 128 * MIB, "memoryUsed": int(1.2 * GIB), "load": 4.0, "processes": [],
             "driverInstalled": boot - 40 * 86_400_000}
    power = {"onAc": True, "battery": 100, "saver": False, "scheme": "Utilisation normale", "schemeKind": "balanced"}

    if scenario == "vide":
        # Un ordinateur de bureau sans carte dédiée, au repos.
        snapshot = {"at": now, "adapters": [intel], "nvidia": None, "nvidiaResting": False,
                    "cpu": {"usage": 3.0, "performance": 52.0, "baseMhz": 2400},
                    "disks": [{"name": "0 C:", "active": 0.4, "read": 0, "write": 12_000}],
                    "network": {"received": 800, "sent": 300}, "ping": None,
                    "displays": [{"name": "", "internal": True, "adapter": INTEGRATED_LUID, "width": 1920,
                                  "height": 1080, "refresh": 60.0, "maxRefresh": 60}],
                    "power": power, "boot": boot}
        return {"snapshot": snapshot, "history": []}

    extreme = scenario == "extreme"
    rng = random.Random(11)
    history = []
    for index in range(120):
        at = now - (119 - index) * 1000
        playing = index > 20
        history.append({
            "at": at,
            "gpuClock": int(2400 + rng.uniform(-80, 40)) if playing else 210,
            "gpuPower": round((24 + rng.uniform(-2, 1)) if playing else 6.0, 1),
            "gpuLimit": 25.0 if playing else 82.0,
            "gpuTemp": int(78 + index / 40) if playing else 52,
            "gpuLoad": 42 + rng.uniform(-6, 6) if playing else 2,
            "integratedLoad": 88 + rng.uniform(-6, 6) if playing else 20,
            "cpuUsage": 31 + rng.uniform(-8, 8),
            "cpuPerformance": 118 + rng.uniform(-10, 10),
            # Quelques pertes, et des pics.
            "ping": None if index % 23 == 0 else round(4 + rng.uniform(0, 3) + (60 if index % 37 == 0 else 0), 1),
            "received": 40_000 + rng.uniform(0, 2_500_000) if index % 9 else 9_800_000,
            "sent": 3_000 + rng.uniform(0, 200_000),
            "disk": 99.0 if extreme else 6 + rng.uniform(0, 30),
        })
        # L'occupation de chaque disque : le premier porte le maximum, le second s'éveille parfois.
        history[-1]["disks"] = {"0 C:": history[-1]["disk"], "1 D:": 4.0 if index % 41 == 0 else 0.0}

    integrated_processes = [_gpu_process(30, "Jeu de rôle.exe", 52.0), _gpu_process(61, "Terminal.exe", 31.0),
                            _gpu_process(4, "dwm.exe", 12.0)]
    discrete_processes = [_gpu_process(30, "Jeu de rôle.exe", 41.0), _gpu_process(41, "Navigateur.exe", 3.5)]
    displays = [
        {"name": "VG249Q3R", "internal": False, "adapter": DISCRETE_LUID, "width": 1920, "height": 1080,
         "refresh": 60.0, "maxRefresh": 180},
        {"name": "", "internal": True, "adapter": INTEGRATED_LUID, "width": 2560, "height": 1440,
         "refresh": 165.0, "maxRefresh": 165},
    ]
    disks = [{"name": "0 C:", "active": 12.0, "read": 2_400_000, "write": 8_100_000},
             {"name": "1 D:", "active": 0.0, "read": 0, "write": 0}]
    ping = {"target": "192.168.1.254", "gateway": True, "last": 5.2, "average": 6.8, "jitter": 3.1,
            "loss": 2 / 30, "samples": 30}
    nvidia_name = "NVIDIA GeForce RTX 4070 Laptop GPU"

    if extreme:
        nvidia_name = LONG_NAMES[2] + " RTX 9090 Ti Super Laptop GPU"
        integrated_processes = [_gpu_process(100 + index, name + ".exe", 99.0 - index * 7)
                                for index, name in enumerate(LONG_NAMES * 3)]
        discrete_processes = [_gpu_process(200 + index, f"Application numéro {index:02d}.exe", 100.0 - index)
                              for index in range(30)]
        displays = [{"name": LONG_NAMES[index % len(LONG_NAMES)], "internal": index == 0,
                     "adapter": INTEGRATED_LUID if index % 2 else DISCRETE_LUID, "width": 7680, "height": 4320,
                     "refresh": 23.976, "maxRefresh": 240} for index in range(6)]
        disks = [{"name": f"{index} {chr(67 + index)}: {chr(80 + index)}: {chr(84 + index)}:",
                  "active": 100.0 - index * 9, "read": 9_999_000_000, "write": 9_999_000_000}
                 for index in range(9)]
        ping = {"target": "serveur-de-jeu-europe-ouest-tres-long.exemple-de-nom-de-domaine.fr", "gateway": False,
                "last": 1234.0, "average": 987.6, "jitter": 456.7, "loss": 0.8, "samples": 30}
        power = {"onAc": False, "battery": 3, "saver": True, "scheme": LONG_NAMES[0], "schemeKind": "saver"}
        intel = {**intel, "name": LONG_NAMES[1] + " Graphics", "driverInstalled": now - 600_000}

    snapshot = {
        "at": now,
        "adapters": [
            {**intel, "load": 92.0 if not extreme else 100.0, "processes": integrated_processes},
            {"luid": DISCRETE_LUID, "name": nvidia_name, "vendor": NVIDIA, "integrated": False,
             "dedicated": 8 * GIB, "memoryUsed": int(5.6 * GIB), "load": 43.0, "processes": discrete_processes,
             # Pilote installé après le démarrage : la carte reste bridée.
             "driverInstalled": boot + 3_600_000},
        ],
        "nvidia": {
            "name": nvidia_name, "driver": "621.47", "power": 24.6, "limit": 25.0, "defaultLimit": 80.0,
            "maxLimit": 105.0, "temperature": 95 if extreme else 81, "clock": 2445, "maxClock": 3105, "load": 43,
            "memoryUsed": int(5.6 * GIB), "memoryTotal": 8 * GIB,
            "reasons": 0x20 | 0x4 | (0x40 | 0x80 | 0x400 if extreme else 0),
        },
        "nvidiaResting": False,
        "cpu": {"usage": 99.0 if extreme else 31.0, "performance": 41.0 if extreme else 118.0, "baseMhz": 2400},
        "disks": disks,
        "network": {"received": 9_876_543_210 if extreme else 1_250_000, "sent": 9_876_543 if extreme else 42_000},
        "ping": ping,
        "displays": displays,
        "power": power,
        "boot": boot,
    }
    if extreme:
        for point in history:
            point.update(cpuUsage=99.0, cpuPerformance=41.0, ping=None if point["at"] % 3 else 1500.0,
                         disks={disk["name"]: disk["active"] for disk in disks})
    return {"snapshot": snapshot, "history": history}


SPOT_GROUPS = {
    "nvidia-shaders": "shaders", "directx-shaders": "shaders", "npm": "packages", "bun": "packages",
    "cargo": "packages", "gradle": "packages", "pip": "packages", "temp": "windows",
    "crash-dumps": "windows", "error-reports": "windows", "squirrel": "windows", "updaters": "windows",
    "recycle-bin": "windows",
}


def _spot(spot: str, size: float, files: int, paths: list[str]) -> dict:
    return {"id": spot, "group": SPOT_GROUPS[spot], "bytes": int(size), "files": files, "paths": paths,
            "minAgeDays": 7 if spot == "temp" else None}


def _entry(kind: str, name: str, size: float, count: int, parent: str) -> dict:
    path = parent.rstrip("\\") + "\\" + name if kind != "rest" else parent
    return {"name": name if kind != "rest" else "", "path": path, "kind": kind, "bytes": int(size), "count": count}


def _folder(path: str, parent: str | None, entries: list[dict]) -> dict:
    return {"path": path, "parent": parent, "bytes": sum(entry["bytes"] for entry in entries),
            "files": sum(entry["count"] for entry in entries), "entries": entries}


def _storage(scenario: str) -> dict:
    """Relevé fictif du module Stockage : aucun fichier réel n'est touché."""
    now = int(datetime.now().timestamp() * 1000)
    day = 86_400_000
    local = "C:\\Users\\audit\\AppData\\Local"
    if scenario == "vide":
        return {"volumes": [{"root": "C:\\", "label": "", "total": 476 * GIB, "free": 310 * GIB,
                             "system": True, "removable": False}]}

    if scenario == "demo":
        volumes = [
            {"root": "C:\\", "label": "", "total": 931 * GIB, "free": int(17.6 * GIB), "system": True, "removable": False},
            {"root": "D:\\", "label": "Jeux", "total": 954 * GIB, "free": 200 * GIB, "system": False, "removable": False},
        ]
        spots = [
            _spot("nvidia-shaders", 24.4 * GIB, 355, [local + "\\NVIDIA\\DXCache", local + "\\NVIDIA\\GLCache"]),
            _spot("directx-shaders", 5.6 * GIB, 214, [local + "\\D3DSCache"]),
            _spot("bun", 11.7 * GIB, 412_000, ["C:\\Users\\audit\\.bun\\install\\cache"]),
            _spot("npm", 3.7 * GIB, 96_000, [local + "\\npm-cache\\_cacache"]),
            _spot("cargo", 1.3 * GIB, 41_000, ["C:\\Users\\audit\\.cargo\\registry\\cache"]),
            _spot("temp", 6.8 * GIB, 23_000, [local + "\\Temp"]),
            _spot("crash-dumps", 290 * MIB, 6, [local + "\\CrashDumps"]),
            _spot("squirrel", 2.1 * GIB, 40, [local + "\\SquirrelTemp"]),
            _spot("updaters", 1.4 * GIB, 9, [local + "\\notion-updater"]),
            _spot("error-reports", 0, 0, [local + "\\Microsoft\\Windows\\WER"]),
            _spot("recycle-bin", 370 * MIB, 51, []),
        ]
        images = [
            {"kind": "wsl", "name": "Ubuntu-24.04", "path": local + "\\wsl\\{2321329a}\\ext4.vhdx",
             "bytes": int(15.6 * GIB), "apparent": int(15.6 * GIB), "modified": now - 2 * day},
            {"kind": "hibernation", "name": "hiberfil.sys", "path": "C:\\hiberfil.sys",
             "bytes": int(12.7 * GIB), "apparent": int(12.7 * GIB), "modified": now - day},
            {"kind": "android", "name": "Pixel 9", "path": "C:\\Users\\audit\\.android\\avd\\Pixel_9.avd",
             "bytes": int(6.1 * GIB), "apparent": int(6.1 * GIB), "modified": now - 400 * day},
            {"kind": "play-games", "name": "Google Play Jeux", "path": local + "\\Google\\Play Games",
             "bytes": int(2.6 * GIB), "apparent": 514 * GIB, "modified": now - 30 * day},
            {"kind": "pagefile", "name": "pagefile.sys", "path": "C:\\pagefile.sys",
             "bytes": int(23.4 * GIB), "apparent": int(23.4 * GIB), "modified": now},
        ]
        images.sort(key=lambda image: -image["bytes"])
        root = "C:\\Users\\audit\\Projets"
        projects = []
        for index, (name, artifacts, idle_days) in enumerate([
            ("boutique", [(".next", 8.4 * GIB), ("node_modules", 1.4 * GIB)], 3),
            ("demo-salon", [(".next", 8.1 * GIB)], 120),
            ("atelier", [("target", 6.9 * GIB)], 0),
            ("patcher", [("target", 4.9 * GIB)], 45),
            ("site-perso", [("node_modules", 0.9 * GIB)], 400),
            ("bot\\discord", [("node_modules", 0.4 * GIB), (".turbo", 0.1 * GIB)], 12),
        ]):
            path = root + "\\" + name
            projects.append({
                "path": path, "name": name.split("\\")[-1], "root": root,
                "artifacts": [{"path": path + "\\" + kind, "kind": kind, "bytes": int(size), "files": 1000 + index}
                              for kind, size in artifacts],
                "bytes": int(sum(size for _, size in artifacts)), "active": now - idle_days * day,
            })
        folders = [
            _folder("C:\\", None, [
                _entry("dir", "Users", 452 * GIB, 2_100_000, "C:\\"),
                _entry("dir", "Program Files", 295 * GIB, 410_000, "C:\\"),
                _entry("dir", "Windows", 46 * GIB, 380_000, "C:\\"),
                _entry("file", "pagefile.sys", 23.4 * GIB, 1, "C:\\"),
                _entry("file", "hiberfil.sys", 12.7 * GIB, 1, "C:\\"),
                _entry("rest", "", 1.2 * GIB, 14, "C:\\"),
            ]),
            _folder("C:\\Users", "C:\\", [
                _entry("dir", "audit", 451 * GIB, 2_090_000, "C:\\Users"),
                _entry("dir", "Public", 0.3 * GIB, 900, "C:\\Users"),
            ]),
        ]
        return {"volumes": volumes, "spots": spots, "images": images, "projects": projects,
                "roots": [root, "C:\\Users\\audit\\Documents"], "excluded": [root + "\\moteur-de-jeu"],
                "folders": folders}

    # Extrême : noms démesurés, disques presque pleins, beaucoup de projets.
    volumes = [{"root": f"{letter}:\\", "label": LONG_NAMES[index % len(LONG_NAMES)] if index % 2 else "",
                "total": (index + 1) * 2048 * GIB, "free": int((index + 1) * 2048 * GIB * (0.02 + index * 0.05)),
                "system": index == 0, "removable": index == 5}
               for index, letter in enumerate("CDEFGH")]
    spots = [_spot(spot, (index + 1) * 987 * GIB, 9_876_543, [local + "\\" + LONG_NAMES[0] + "\\" + spot] * 3)
             for index, spot in enumerate(SPOT_GROUPS)]
    images = [{"kind": kind, "name": LONG_NAMES[index % len(LONG_NAMES)],
               "path": local + "\\" + "\\".join(LONG_NAMES) + f"\\{kind}.vhdx",
               "bytes": (index + 1) * 512 * GIB, "apparent": (index + 1) * 4096 * GIB, "modified": now - index * day}
              for index, kind in enumerate(["wsl", "docker", "android", "play-games", "claude-vm",
                                            "hibernation", "pagefile", "swapfile"])]
    root = "D:\\" + "\\".join(LONG_NAMES[:2])
    projects = []
    for index in range(45):
        name = f"{LONG_NAMES[index % len(LONG_NAMES)]} {index:02d}"
        path = root + "\\" + name
        kinds = ["node_modules", ".next", ".turbo", ".svelte-kit", ".parcel-cache", "target", ".gradle", "build"]
        artifacts = [{"path": path + "\\" + kind, "kind": kind, "bytes": (index + 1 + offset) * 37 * GIB,
                      "files": 999_999} for offset, kind in enumerate(kinds[: 1 + index % len(kinds)])]
        projects.append({"path": path, "name": name, "root": root, "artifacts": artifacts,
                         "bytes": sum(artifact["bytes"] for artifact in artifacts),
                         "active": now - (index * 47) * day})
    deep = "C:\\" + "\\".join(LONG_NAMES)
    entries = [_entry("dir" if index % 3 else "file", f"{LONG_NAMES[index % len(LONG_NAMES)]} {index:02d}",
                      (60 - index) * 97 * GIB, 9_999_999, deep) for index in range(40)]
    entries.append(_entry("rest", "", 12 * GIB, 123_456, deep))
    folders = [
        _folder("C:\\", None, [_entry("dir", "\\".join(LONG_NAMES), 9_000 * GIB, 99_999_999, "C:\\")]),
        _folder(deep, "C:\\", entries),
    ]
    return {"volumes": volumes, "spots": spots, "images": images, "projects": projects,
            "roots": [root] + ["E:\\" + name for name in LONG_NAMES],
            "excluded": [root + "\\" + name for name in LONG_NAMES], "folders": folders}


# --- Vitrine : les captures du README ----------------------------------------

SHOWCASE_USER = "C:\\Users\\Camille"
LOCAL = SHOWCASE_USER + "\\AppData\\Local"

# Nom affiché, exécutable, dossier d'installation (inventé), icône (clé de
# `showcase-icons.json`), poids dans une journée ordinaire, jeu ou non.
SHOWCASE_APPS = [
    ("Cursor", "Cursor.exe", LOCAL + "\\Programs\\cursor", "cursor.exe", 9, False),
    ("Brave Browser", "brave.exe", "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application", "brave.exe", 8, False),
    ("Discord", "Discord.exe", LOCAL + "\\Discord\\app-1.0.9200", "discord.exe", 5, False),
    ("Genshin Impact", "GenshinImpact.exe", "D:\\HoYoPlay\\games\\Genshin Impact game", "genshinimpact.exe", 6, True),
    ("Wuthering Waves", "Client-Win64-Shipping.exe", "D:\\Wuthering Waves\\Client\\Binaries\\Win64",
     "launcher_main.exe", 4, True),
    ("Obsidian", "Obsidian.exe", LOCAL + "\\Programs\\Obsidian", "obsidian.exe", 3, False),
    ("Steam", "steam.exe", "C:\\Program Files (x86)\\Steam", "steam.exe", 2, False),
    ("VLC media player", "vlc.exe", "C:\\Program Files\\VideoLAN\\VLC", "vlc.exe", 2, False),
    ("Notion", "Notion.exe", LOCAL + "\\Programs\\Notion", "notion.exe", 2, False),
    ("Arknights: Endfield", "Endfield.exe", "D:\\GRYPHLINK\\games\\Endfield Game", "endfield.exe", 2, True),
    ("Tower of Fantasy", "QRSL.exe", "D:\\Tower of Fantasy\\Hotta\\Binaries\\Win64", "qrsl.exe", 1, True),
    ("ShareX", "ShareX.exe", "C:\\Program Files\\ShareX", "sharex.exe", 1, False),
    ("NVIDIA App", "NVIDIA app.exe", "C:\\Program Files\\NVIDIA Corporation\\NVIDIA app\\CEF", "nvidia app.exe", 1, False),
    ("Explorateur Windows", "explorer.exe", "C:\\Windows", "explorer.exe", 2, False),
]


def _showcase_path(name: str) -> str:
    app = next(app for app in SHOWCASE_APPS if app[0] == name)
    return app[2] + "\\" + app[1]


def _showcase_key(name: str) -> str:
    return _showcase_path(name).lower()


def _showcase_catalog() -> dict:
    icons = json.loads((Path(__file__).parent / "showcase-icons.json").read_text(encoding="utf-8"))
    return {"apps": {_showcase_key(name): {"name": name, "path": _showcase_path(name), "icon": icons[icon]}
                     for name, _, _, icon, _, _ in SHOWCASE_APPS}}


# La journée en cours : du travail le matin, des jeux le soir. (heure de
# début, minutes, application) ; Genshin Impact dépasse son budget de 2 h.
SHOWCASE_TODAY = [
    (9.15, 25, "Brave Browser"), (9.6, 70, "Cursor"), (10.8, 8, "Discord"), (10.95, 55, "Cursor"),
    (11.9, 18, "Brave Browser"), (13.5, 35, "Obsidian"), (14.1, 50, "Cursor"), (15.0, 6, "ShareX"),
    (15.1, 30, "Cursor"), (15.65, 14, "Brave Browser"), (15.9, 20, "Discord"), (16.25, 25, "Notion"),
    (17.0, 80, "Genshin Impact"), (18.35, 15, "Discord"), (18.65, 42, "VLC media player"),
    (19.5, 76, "Genshin Impact"), (20.85, 48, "Wuthering Waves"), (21.7, 6, "Steam"),
    (21.8, 35, "Arknights: Endfield"), (22.45, 25, "Brave Browser"), (22.9, 30, "Discord"),
]


def _spans_record(day: date, focus: list[dict], rng: random.Random, limit: int) -> dict:
    """Totaux par heure et sessions d'une journée faite d'intervalles."""
    focus = [{**span, "end": min(span["end"], limit)} for span in focus if span["start"] < limit]
    apps: dict[str, dict] = {}
    for span in focus:
        usage = apps.setdefault(span["app"], {"active": 0, "open": 0, "launches": 0, "hours": [0] * 24})
        usage["active"] += span["end"] - span["start"]
        second = span["start"]
        while second < span["end"]:
            hour = second // 3600
            stop = min(span["end"], (hour + 1) * 3600)
            usage["hours"][hour] += stop - second
            second = stop
    sessions = []
    for key in apps:
        spans = [span for span in focus if span["app"] == key]
        start = max(0, spans[0]["start"] - 300)
        stop = min(limit, spans[-1]["end"] + 900)
        sessions.append({"app": key, "start": start, "end": stop})
        apps[key]["open"] = stop - start
        apps[key]["launches"] = rng.randint(1, 3)
    return {"date": day.isoformat(), "apps": apps, "focus": focus,
            "sessions": sorted(sessions, key=lambda span: span["start"]), "extensions": {}}


def _showcase_day(day: date, rng: random.Random, limit: int, today: bool) -> dict:
    focus = []
    if today:
        # La journée inventée est écrite en entier, même si l'heure n'y est
        # pas encore : seule la page Journée le montre (sa ligne « maintenant »
        # tombe avant la fin), d'où l'avertissement de screenshots.py.
        limit = DAY
        for hour, minutes, name in SHOWCASE_TODAY:
            start = int(hour * 3600)
            focus.append({"app": _showcase_key(name), "start": start, "end": start + minutes * 60})
    else:
        weekend = day.weekday() >= 5
        weights = [weight * (3 if game and weekend else 1) for *_, weight, game in SHOWCASE_APPS]
        t = (10 if weekend else 8) * 3600 + rng.randint(0, 3600)
        end = 23 * 3600 + rng.randint(0, 1800)
        while t < end:
            name = rng.choices(SHOWCASE_APPS, weights)[0][0]
            length = rng.randint(5, 50) * 60
            focus.append({"app": _showcase_key(name), "start": t, "end": min(end, t + length)})
            t += length + rng.randint(60, 1500)
    return _spans_record(day, focus, rng, limit)


def _showcase_system() -> dict:
    """Le relevé du module Système, avec les applications de la vitrine."""
    processes = [_process(1, "explorer.exe", 180 * MIB, parent=0, windowed=True, hours=30,
                          path="C:\\Windows\\explorer.exe")]
    processes += [_process(2 + index, "svchost.exe", 12 * MIB, parent=0, session=0,
                           path="C:\\Windows\\System32\\svchost.exe") for index in range(6)]

    def app(pid: int, name: str, private: float, copies: int = 1, **options) -> list[dict]:
        path = _showcase_path(name)
        exe = path.rsplit("\\", 1)[-1]
        return [_process(pid + copy, exe, private / copies, path=path, windowed=copy == 0, **options)
                for copy in range(copies)]

    processes += app(30, "Genshin Impact", 6.1 * GIB, handles=3_100, cpu=18.0, hours=1.2)
    processes += app(40, "Brave Browser", 2.6 * GIB, copies=17, handles=900, cpu=1.2, hours=14)
    processes += app(60, "Cursor", 1.9 * GIB, copies=9, handles=700, cpu=0.8, hours=13)
    processes += app(70, "Discord", 840 * MIB, copies=6, handles=600, cpu=0.6, hours=14)
    processes += app(80, "Steam", 420 * MIB, copies=3, handles=800, hours=14)
    processes += app(85, "Obsidian", 310 * MIB, copies=3, hours=9)
    processes += app(90, "VLC media player", 160 * MIB, hours=4)
    processes += app(92, "ShareX", 120 * MIB, hours=14)
    processes += app(94, "NVIDIA App", 260 * MIB, copies=2, hours=14)
    # Un serveur de développement resté seul après la fermeture de son terminal.
    processes.append(_process(120, "node.exe", 1.4 * GIB, parent=9_999, console=True, handles=2_400, cpu=0.3,
                              hours=6, path="C:\\Program Files\\nodejs\\node.exe"))
    memory = {
        "total": 32 * GIB, "available": int(11.4 * GIB), "commit": int(24.8 * GIB), "commitLimit": 61 * GIB,
        "kernelPaged": int(0.8 * GIB), "kernelNonpaged": int(0.5 * GIB), "cache": int(7.2 * GIB),
        "handles": 248_000, "processes": 318, "threads": 4_900,
    }
    return {"memory": memory, "processes": processes}


def _showcase_performance() -> dict:
    """Le relevé du module Performances : la carte bridée après une mise à jour du pilote."""
    data = _performance("demo")
    for adapter in data["snapshot"]["adapters"]:
        names = (["Genshin Impact", "Discord", "Brave Browser"] if adapter["integrated"]
                 else ["Genshin Impact", "Brave Browser"])
        loads = [52.0, 21.0, 8.0] if adapter["integrated"] else [41.0, 3.5]
        adapter["processes"] = [
            {"pid": 30 + index, "name": _showcase_path(name).rsplit("\\", 1)[-1], "key": _showcase_key(name),
             "load": load}
            for index, (name, load) in enumerate(zip(names, loads))
        ]
    return data


def _showcase_storage() -> dict:
    """Le relevé du module Stockage, rangé chez l'utilisatrice de la vitrine."""
    text = json.dumps(_storage("demo")).replace("Users\\\\audit", "Users\\\\Camille")
    data = json.loads(text)
    for folder in data["folders"]:
        for entry in folder["entries"]:
            if entry["name"] == "audit":
                entry["name"] = "Camille"
    return data


def _showcase_layout() -> dict:
    """L'accueil des captures, et trois widgets épinglés sur le bureau."""
    # Pas de widget « En ce moment » : il montre l'application réellement au
    # premier plan pendant la capture.
    board = [("screen-time.today", "m"), ("screen-time.budgets", "m"),
             ("screen-time.top", "l"), ("screen-time.week", "m"), ("performance.brakes", "m"),
             ("system.memory", "m"), ("storage.volumes", "m")]
    desktop = [("screen-time.budgets", "l", 60, 60), ("screen-time.week", "m", 60, 330),
               ("screen-time.today", "m", 255, 330), ("performance.overlay", "w", 60, 525)]
    return {
        "board": [{"id": f"vitrine-{index}", "widget": widget, "size": size, "settings": None}
                  for index, (widget, size) in enumerate(board)],
        "desktop": [{"id": f"vitrine-bureau-{index}", "widget": widget, "size": size, "settings": None,
                     "x": x, "y": y, "topmost": False}
                    for index, (widget, size, x, y) in enumerate(desktop)],
        "desktop_hidden": False, "initialized": True,
    }


def _module_switch(data_dir: Path) -> None:
    """Le set Standard déjà choisi, avec le module Twitch allumé en plus pour
    que ses pages soient mesurées : sans fichier, Atelier ouvrirait l'écran
    d'accueil sans aucun module."""
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "modules.json").write_text(json.dumps({"set": "standard", "enabled": ["stream"]}), encoding="utf-8")


def prepare_showcase(data_dir: Path) -> None:
    """La vitrine des captures du README : des applications connues, des
    durées inventées. Les budgets ne font que prévenir : aucune application
    réelle ne peut être fermée pendant les captures."""
    module = data_dir / "modules" / "screen-time"
    (module / "days").mkdir(parents=True, exist_ok=True)
    (data_dir / "layout.json").write_text(json.dumps(_showcase_layout()), encoding="utf-8")
    _module_switch(data_dir)
    for name, data in [("system", _showcase_system()), ("storage", _showcase_storage()),
                       ("performance", _showcase_performance()), ("games", _showcase_games())]:
        folder = data_dir / "modules" / name
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "demo.json").write_text(json.dumps(data), encoding="utf-8")
    # Les icônes des jeux de la vitrine, lues comme des images téléchargées.
    images = data_dir / "modules" / "games" / "images"
    images.mkdir(parents=True, exist_ok=True)
    icons = json.loads((Path(__file__).parent / "showcase-icons.json").read_text(encoding="utf-8"))
    for key, url in icons.items():
        name = "showcase-" + key.replace(" ", "-").replace(".exe", ".png")
        (images / name).write_bytes(base64.b64decode(url.split(",", 1)[1]))
    # Les jaquettes, bannières et logos officiels, téléchargés par _showcase_games.
    for file in ART_CACHE.glob("showcase-art-*"):
        shutil.copy2(file, images / file.name)

    rng = random.Random(12)
    today = date.today()
    now = datetime.now()
    seconds_now = now.hour * 3600 + now.minute * 60
    for offset in range(59, -1, -1):
        day = today - timedelta(days=offset)
        limit = max(60, seconds_now - 120) if offset == 0 else DAY
        record = _showcase_day(day, rng, limit, today=offset == 0)
        (module / "days" / f"{day.isoformat()}.json").write_text(json.dumps(record), encoding="utf-8")

    (module / "apps.json").write_text(json.dumps(_showcase_catalog()), encoding="utf-8")
    budgets = [("Genshin Impact", 120, "active"), ("Wuthering Waves", 90, "active"),
               ("Discord", 180, "open"), ("Arknights: Endfield", 45, "active")]
    (module / "config.json").write_text(json.dumps({
        "settings": {
            "idle_minutes": 5, "fullscreen_counts_as_active": True, "warn_minutes": 5,
            "extension_minutes": 15, "close_grace_seconds": 60, "reminder_minutes": 30,
        },
        "budgets": [{"app": _showcase_key(name), "minutes": minutes, "metric": metric, "action": "notify",
                     "enabled": True} for name, minutes, metric in budgets],
    }, indent=2), encoding="utf-8")


def deep_folder(scenario: str) -> str | None:
    """Un dossier de l'analyse fictive, au-delà de la racine."""
    if scenario == "demo":
        return "C:\\Users"
    if scenario == "extreme":
        return "C:\\" + "\\".join(LONG_NAMES)
    return None


def _layout(scenario: str, modules: list[str] | None = None) -> dict:
    """Quelques widgets épinglés sur le bureau, pour auditer leur fenêtre."""
    pinned = [("screen-time.today", "m"), ("screen-time.now", "s"), ("screen-time.budgets", "l"),
              ("system.memory", "m"), ("system.clutter", "m"), ("storage.volumes", "m"),
              ("performance.overlay", "w"), ("performance.gpu", "m")]
    if scenario == "extreme":
        pinned += [("screen-time.running", "l"), ("screen-time.top", "m"), ("screen-time.week", "w"),
                   ("system.memory", "s"), ("system.clutter", "l"), ("system.top", "l"),
                   ("storage.volumes", "s"), ("storage.reclaim", "l"),
                   ("performance.brakes", "l"), ("performance.ping", "s"), ("performance.disks", "m")]
    desktop = [
        {"id": f"audit-{index}", "widget": widget, "size": size, "settings": None,
         "x": 40 + index * 30, "y": 40 + index * 30, "topmost": False}
        for index, (widget, size) in enumerate(pinned)
        if not modules or widget.split(".")[0] in modules
    ]
    return {"board": [], "desktop": desktop, "desktop_hidden": False, "initialized": False}


GAME_SOURCES = [
    ("steam", "Steam"), ("epic", "Epic Games"), ("hoyoplay", "HoYoPlay"), ("known", "Launchers de jeux"),
    ("xbox", "Microsoft Store et Xbox"), ("windows", "Jeux reconnus par Windows"), ("engines", "Dossiers des disques"),
]


def _game(index: int, name: str, launcher: str | None, *, kind: str = "game", favorite: bool = False,
          offline: bool = False, alts: int = 0) -> dict:
    folder = "C:\\Audit\\Jeux\\" + name
    entry = {
        "id": f"audit-{index:02d}", "name": name, "kind": kind, "source": "known", "installed": True,
        "offline": offline, "favorite": favorite, "click": "launcher",
        "direct": folder + "\\" + name.split(" ")[0] + ".exe",
        "trackGame": [folder + "\\*"], "trackLauncher": [],
        "altLaunchers": [{"name": f"Outil {n + 1}", "path": "C:\\Audit\\outil.exe", "args": "--mode test"} for n in range(alts)],
    }
    if launcher:
        entry.update({
            "launcher": "own", "launcherName": launcher,
            "launcherPath": "C:\\Audit\\Launchers\\" + launcher + "\\launcher.exe",
            "trackLauncher": ["launcher.exe"],
        })
    return entry


def _games(scenario: str) -> dict:
    """Bibliothèque fictive du module Jeux : rien n'est détecté ni lancé."""
    if scenario == "vide":
        return {"games": [], "sources": [
            {"id": key, "name": name, "how": "Aucun dossier trouvé", "found": 0, "enabled": True}
            for key, name in GAME_SOURCES
        ]}
    names = [
        ("Jeu de rôle", "Launcher maison", True), ("Jeu d'aventure", "Boutique de jeux", True),
        ("Jeu de course", None, False), ("Jeu de stratégie", "Boutique de jeux", False),
        ("Logiciel de dessin", None, False),
    ]
    if scenario == "extreme":
        names = [
            ("Un jeu au nom particulièrement long pour éprouver la troncature des lignes", "Launcher au nom lui aussi beaucoup trop long pour sa colonne", True),
            ("JeuSansEspacesNiTiretsPourTesterLaCoupureDesMotsDansLaListeEtLaFiche", None, True),
        ] + [(f"Jeu numéro {index:02d}", "Boutique de jeux" if index % 3 else None, index % 7 == 0) for index in range(1, 40)]
    games = []
    for index, (name, launcher, favorite) in enumerate(names):
        kind = "app" if name.startswith("Logiciel") else "game"
        games.append(_game(index, name, launcher, kind=kind, favorite=favorite,
                           offline=scenario == "extreme" and index == 3, alts=2 if index == 0 else 0))
    now_ms = int(datetime.now().timestamp() * 1000)
    played = {game["id"]: now_ms - index * 7_200_000 * 13 for index, game in enumerate(games[:6])}
    time = {"available": True, "days": 7, "games": {
        game["id"]: {
            "today": {"game": 3_000 + index * 600, "launcher": 300, "total": 3_300 + index * 600},
            "period": {"game": 40_000 - index * 3_000, "launcher": 2_400, "total": 42_400 - index * 3_000},
        } for index, game in enumerate(games[:8])
    }}
    sources = [
        {"id": key, "name": name, "how": ("C:\\Audit\\" + "dossier très long de démonstration\\" * (4 if scenario == "extreme" else 1)) + key,
         "found": index * 2, "enabled": True}
        for index, (key, name) in enumerate(GAME_SOURCES)
    ]
    return {"games": games, "sources": sources, "time": time, "played": played}


# Les images officielles des jeux de la vitrine, cherchées comme Atelier le
# fait (magasin Steam, HoYoPlay) et gardées hors du dépôt, dans audit-report.
SHOWCASE_STEAM = {"Wuthering Waves": 3513350, "Arknights: Endfield": 4732690, "Counter-Strike 2": 730}
SHOWCASE_HOYOPLAY = {"Genshin Impact": "hk4e_global"}
STEAM_ASSETS = "https://shared.akamai.steamstatic.com/store_item_assets/"
ART_CACHE = Path(__file__).resolve().parents[2] / "audit-report" / "showcase-art"


def _fetch(url: str) -> bytes | None:
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.read()
    except OSError:
        return None


def _cached(url: str, file: str) -> str | None:
    """Télécharge une fois, puis relit le cache. Rend le nom du fichier."""
    ART_CACHE.mkdir(parents=True, exist_ok=True)
    path = ART_CACHE / file
    if not path.is_file():
        data = _fetch(url)
        if not data:
            return None
        path.write_bytes(data)
    return file


def _steam_art(name: str, app: int) -> dict:
    query = json.dumps({"ids": [{"appid": app}], "context": {"language": "french", "country_code": "FR"},
                        "data_request": {"include_assets": True}})
    raw = _fetch("https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=" + urllib.parse.quote(query))
    assets = json.loads(raw)["response"]["store_items"][0].get("assets", {}) if raw else {}
    pattern = assets.get("asset_url_format", "")
    slug = "showcase-art-" + str(app)
    art = {"source": "Magasin Steam"}
    for slot, keys, ext in [("cover", ["library_capsule_2x", "library_capsule"], "jpg"),
                            ("hero", ["library_hero_2x", "library_hero"], "jpg")]:
        file = next((assets[key] for key in keys if assets.get(key)), None)
        if file and (saved := _cached(STEAM_ASSETS + pattern.replace("${FILENAME}", file), f"{slug}-{slot}.{ext}")):
            art[slot] = saved
    if saved := _cached(f"{STEAM_ASSETS}steam/apps/{app}/logo.png", f"{slug}-logo.png"):
        art["logo"] = saved
    return art


def _hoyoplay_art(biz: str) -> dict:
    raw = _fetch("https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8&language=fr-fr")
    games = json.loads(raw)["data"]["games"] if raw else []
    display = next((game["display"] for game in games if game["biz"] == biz), {})
    art = {"source": "HoYoPlay"}
    for slot, key in [("hero", "background"), ("logo", "logo"), ("icon", "icon")]:
        url = display.get(key, {}).get("url")
        ext = url.rsplit(".", 1)[-1].lower() if url else "png"
        if url and (saved := _cached(url, f"showcase-art-{biz}-{slot}.{ext}")):
            art[slot] = saved
    return art


def _pulls(scenario: str, folder: Path) -> None:
    """Un historique d'invocations fictif : objets inventés, aucun lien.
    Les identifiants 10000016 et 10000035 sont ceux de deux personnages de la
    bannière permanente de Genshin : leur obtention perd le 50/50."""
    extreme = scenario == "extreme"
    long = " au nom beaucoup trop long pour la place qui lui revient" if extreme else ""
    tops = [("10000016", "Gardien permanent"), ("10000035", "Archère permanente")] + [
        (f"2000{index:04d}", f"Vedette {index}{long}") for index in range(1, 7)]
    seconds = [(f"3000{index:04d}", f"Compagnon {index}{long}") for index in range(1, 9)]
    lows = [(f"4000{index:04d}", f"Épée d'entraînement {index}{long}") for index in range(1, 9)]
    items = [(item, "character", 5) for item in tops] + [(item, "character", 4) for item in seconds] + [
        (item, "weapon", 3) for item in lows]
    now_ms = int(datetime.now().timestamp() * 1000)
    (folder / "accounts").mkdir(parents=True, exist_ok=True)
    catalog = json.dumps({
        "fetchedAt": now_ms,
        "items": {key: {"id": key, "name": name, "kind": kind, "rank": rank, "icon": ""}
                  for (key, name), kind, rank in items},
        "names": {},
    })
    for game in ["genshin", "wuwa"]:
        (folder / f"catalog-{game}.json").write_text(catalog, encoding="utf-8")

    rng = random.Random(21)
    number = 0

    def pool(total: int) -> list[dict]:
        nonlocal number
        pulls, top, second = [], 0, 0
        moment = datetime.now() - timedelta(days=380)
        for index in range(total):
            if index % 10 == 0:
                moment += timedelta(days=370 / (total / 10 + 1))
            top, second, number = top + 1, second + 1, number + 1
            if top >= 74 + rng.randrange(7) or rng.random() < 0.006:
                (key, name), rank, kind, top = rng.choice(tops), 5, "character", 0
            elif second >= 9 or rng.random() < 0.05:
                (key, name), rank, kind, second = rng.choice(seconds), 4, "character", 0
            else:
                (key, name), rank, kind = rng.choice(lows), 3, "weapon"
            pulls.append({"id": str(10**18 + number), "time": moment.strftime("%Y-%m-%d %H:%M:%S"), "name": name,
                          "item": key, "kind": kind, "rank": rank, "source": "api"})
        return pulls

    sizes = {"301": 2400, "302": 640, "500": 90, "200": 900, "100": 20} if extreme else {"301": 420, "302": 60, "200": 150}
    accounts = ["700000001", "600000002"] if extreme else ["700000001"]
    for index, uid in enumerate(accounts):
        (folder / "accounts" / f"genshin-{uid}.json").write_text(json.dumps({
            "game": "genshin", "uid": uid, "updatedAt": now_ms - index * 3_600_000,
            "pools": {key: pool(size) for key, size in sizes.items()},
        }), encoding="utf-8")

    # Une bannière terminée, les treize types et deux comptes en mode extrême.
    for index, uid in enumerate(accounts):
        counts = [420, 37, 17, 79, 50, 60, 1, 25, 21, 65, 16, 10, 4] if extreme else [120, 10]
        (folder / "accounts" / f"wuwa-{uid}.json").write_text(json.dumps({
            "game": "wuwa", "uid": uid, "updatedAt": now_ms - index * 3_600_000,
            "pools": {str(key): pool(size) for key, size in enumerate(counts, 1)},
        }), encoding="utf-8")

    results = [("uigf", "complete", None, 400, 400), ("game", "failed", "aucun lien trouvé dans les fichiers du jeu", 0, 0),
               ("link", "partial", "le lien a expiré. Ouvrez l’historique des vœux dans le jeu", 60, 20),
               ("game", "running", None, 0, 0), ("game", "complete", None, 230, 210), ("game", "complete", None, 20, 0)]
    results = results * (12 if extreme else 1)
    (folder / "requests.json").write_text(json.dumps([{
        "id": index + 1, "game": "genshin", "uid": accounts[0], "at": now_ms - (len(results) - index) * 90_000_000,
        "source": source, "status": status, "error": error,
        "pools": {"301": {"read": read, "added": added}} if read else {},
        # Jamais un vrai lien : la page n'en montre que la présence.
        "link": "audit" if source in ("game", "link") and status != "failed" else None,
    } for index, (source, status, error, read, added) in enumerate(results)]), encoding="utf-8")


def _showcase_games() -> dict:
    """La bibliothèque de la vitrine : des jeux connus, des chemins plausibles."""
    library = _games("demo")
    shelf = [
        ("Genshin Impact", "HoYoPlay", "hoyoplay", True, "game"),
        ("Wuthering Waves", "Wuthering Waves Launcher", "known", True, "game"),
        ("Arknights: Endfield", "Gryphline Launcher", "known", False, "game"),
        ("Counter-Strike 2", "Steam", "steam", False, "game"),
        ("Obsidian", None, "windows", False, "app"),
    ]
    for game, (name, launcher, source, favorite, kind) in zip(library["games"], shelf):
        folder = "D:\\Jeux\\" + name.replace(":", "")
        game.update({"name": name, "source": source, "favorite": favorite, "kind": kind,
                     "direct": folder + "\\" + name.split(" ")[0].replace(":", "") + ".exe",
                     "trackGame": [folder + "\\*"], "altLaunchers": []})
        if launcher:
            game.update({"launcher": "own", "launcherName": launcher,
                         "launcherPath": folder + "\\launcher.exe", "trackLauncher": ["launcher.exe"]})
        else:
            for key in ("launcher", "launcherName", "launcherPath"):
                game.pop(key, None)
            game.update({"click": "direct", "trackLauncher": []})
    how = {
        "steam": ("C:\\Program Files (x86)\\Steam, D:\\SteamLibrary", 1),
        "epic": ("C:\\ProgramData\\Epic\\EpicGamesLauncher", 0),
        "hoyoplay": ("Registre de HoYoPlay", 1),
        "known": ("Kuro Games, Gryphline, Yostar", 2),
        "xbox": ("D:\\XboxGames", 0),
        "windows": ("Programmes vus par la Game Bar", 1),
        "engines": ("Disques lus : C:, D:", 0),
    }
    for source in library["sources"]:
        source["how"], source["found"] = how[source["id"]]
    icons = json.loads((Path(__file__).parent / "showcase-icons.json").read_text(encoding="utf-8"))
    for game in library["games"]:
        icon = {"Genshin Impact": "genshinimpact.exe", "Wuthering Waves": "launcher_main.exe",
                "Arknights: Endfield": "endfield.exe", "Counter-Strike 2": "steam.exe", "Obsidian": "obsidian.exe"}.get(game["name"])
        if icon:
            # Le fichier est écrit dans le dossier des images par `prepare_showcase`.
            game["art"] = {"icon": "showcase-" + icon.replace(" ", "-").replace(".exe", ".png")}
        official = (_steam_art(game["name"], SHOWCASE_STEAM[game["name"]]) if game["name"] in SHOWCASE_STEAM
                    else _hoyoplay_art(SHOWCASE_HOYOPLAY[game["name"]]) if game["name"] in SHOWCASE_HOYOPLAY else {})
        game.setdefault("art", {}).update(official)
    library["media"], library["audio"] = _showcase_media(icons)
    return library


def _showcase_art(top: str, bottom: str) -> str:
    """Une pochette inventée : un dégradé, rien de reconnaissable."""
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x2="1" y2="1">'
           f'<stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient></defs>'
           f'<rect width="120" height="120" fill="url(#g)"/><circle cx="84" cy="36" r="22" fill="#fff" fill-opacity=".18"/></svg>')
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()


def _showcase_media(icons: dict) -> tuple[list, dict]:
    """Ce que les widgets Média et Île montrent dans la vitrine : deux
    lectures et le mélangeur de volume."""
    now_ms = int(datetime.now().timestamp() * 1000)
    media = [
        {"id": "vlc", "app": "VLC media player", "icon": icons["vlc.exe"], "title": "Nuit sur la côte", "artist": "Orchestre de démonstration",
         "art": _showcase_art("#f08a3c", "#7a2f8f"), "playing": True, "position": 74, "duration": 241,
         "arrived": now_ms - 1_260_000, "started": now_ms - 74_000},
        {"id": "brave", "app": "Brave Browser", "icon": icons["brave.exe"], "title": "Partie classée en direct", "artist": "Chaîne de démonstration",
         "art": _showcase_art("#2f6fdf", "#20c4a8"), "playing": True, "position": 0, "duration": 0,
         "arrived": now_ms - 3_900_000, "started": now_ms - 3_900_000},
    ]
    apps = [("Brave Browser", "brave.exe", 0.8, True), ("Discord", "discord.exe", 0.55, True), ("VLC media player", "vlc.exe", 1.0, True)]
    audio = {"device": "Haut-parleurs", "master": 0.62, "muted": False,
             "apps": [{"key": _showcase_key(name), "name": name, "icon": icons[icon], "volume": volume, "active": active}
                      for name, icon, volume, active in apps]}
    return media, audio


def prepare(scenario: str, data_dir: Path, modules: list[str] | None = None) -> None:
    """Écrit les données du scénario dans `data_dir` (vidé au préalable)."""
    module = data_dir / "modules" / "screen-time"
    (module / "days").mkdir(parents=True, exist_ok=True)
    # Chaque widget ouvre une fenêtre WebView2 avant la fenêtre principale.
    # Épargner celles des modules que l'audit ne mesure pas.
    (data_dir / "layout.json").write_text(json.dumps(_layout(scenario, modules)), encoding="utf-8")
    _module_switch(data_dir)
    system = data_dir / "modules" / "system"
    system.mkdir(parents=True, exist_ok=True)
    (system / "demo.json").write_text(json.dumps(_system(scenario)), encoding="utf-8")
    storage = data_dir / "modules" / "storage"
    storage.mkdir(parents=True, exist_ok=True)
    (storage / "demo.json").write_text(json.dumps(_storage(scenario)), encoding="utf-8")
    performance = data_dir / "modules" / "performance"
    performance.mkdir(parents=True, exist_ok=True)
    (performance / "demo.json").write_text(json.dumps(_performance(scenario)), encoding="utf-8")
    games = data_dir / "modules" / "games"
    games.mkdir(parents=True, exist_ok=True)
    (games / "demo.json").write_text(json.dumps(_games(scenario)), encoding="utf-8")

    if scenario == "vide":
        return

    _pulls(scenario, games / "pulls")
    names = _apps(scenario)
    rng = random.Random(7)
    today = date.today()
    now = datetime.now()
    seconds_now = now.hour * 3600 + now.minute * 60

    for offset in range(59, -1, -1):
        day = today - timedelta(days=offset)
        limit = max(60, seconds_now - 120) if offset == 0 else DAY
        record = _day(day, names, rng, limit, heavy=scenario == "extreme", today=offset == 0)
        (module / "days" / f"{day.isoformat()}.json").write_text(json.dumps(record), encoding="utf-8")

    (module / "apps.json").write_text(json.dumps(_catalog(names)), encoding="utf-8")
    (module / "config.json").write_text(json.dumps({
        "settings": {
            "idle_minutes": 5, "fullscreen_counts_as_active": True, "warn_minutes": 5,
            "extension_minutes": 15, "close_grace_seconds": 60, "reminder_minutes": 30,
        },
        "budgets": _budgets(names, scenario),
    }, indent=2), encoding="utf-8")


def first_app_key(scenario: str) -> str | None:
    """Une application dont la fiche mérite d'être auditée."""
    if scenario == "vide":
        return None
    return _key(_apps(scenario)[0])
