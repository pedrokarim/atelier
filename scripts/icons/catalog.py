"""Catalogue des jeux d'icônes d'Atelier.

Atelier n'appelle jamais une icône par le nom qu'elle porte dans une
bibliothèque : il demande un concept (`trash`, `hardDrive`…) et le jeu choisi
dans Réglages › Apparence le dessine. Chaque jeu donne, pour chaque concept,
des noms candidats du meilleur au repli ; `generate.py` garde le premier qui
existe dans le paquet Iconify et s'arrête si aucun n'existe.

Ajouter une bibliothèque : une entrée dans SETS, une colonne de noms dans
NAMES, puis `python scripts/icons/generate.py`.
"""

# Concepts, dans l'ordre de l'aperçu des réglages pour les dix premiers.
CONCEPTS = [
    "home", "chart", "target", "folder", "settings", "search", "activity", "speaker", "message", "package",
    "grid", "clock", "calendar", "apps", "hourglass", "sliders", "plus", "more", "pin", "trash", "edit",
    "check", "x", "chevronLeft", "chevronRight", "external", "layers", "file", "power", "download",
    "pause", "play", "eyeOff", "eye", "info", "alert", "ban", "send", "monitor", "arrowUp", "arrowDown",
    "arrowRight", "minus", "gauge", "cpu", "memory", "move", "keyboard", "refresh", "languages",
    "clipboard", "hardDrive", "palette", "sidebar", "sparkles", "gamepad", "star", "bolt", "image", "link",
    "music", "previous", "next", "wifi", "scissors", "crop", "moon", "lock", "unlock",
]

# id du jeu dans Atelier → paquet Iconify et présentation.
SETS = {
    "solar-linear": {"prefix": "solar", "suffix": "-linear", "label": "Solar Linear"},
    "lucide": {"prefix": "lucide", "suffix": "", "label": "Lucide"},
    "phosphor": {"prefix": "ph", "suffix": "", "label": "Phosphor"},
    "hugeicons": {"prefix": "hugeicons", "suffix": "", "label": "Hugeicons"},
}

# Le jeu par défaut, et celui qui dessine un concept absent d'un autre jeu.
DEFAULT = "solar-linear"

# concept: (solar, lucide, phosphor, hugeicons) ; une chaîne ou une liste de candidats.
NAMES = {
    "home": ("home-2", "house", "house", "home-01"),
    "grid": ("widget-2", "layout-grid", "squares-four", "dashboard-square-01"),
    "settings": ("settings", "settings", "gear-six", "settings-01"),
    "clock": ("clock-circle", "clock", "clock", "clock-01"),
    "calendar": ("calendar", "calendar", "calendar-blank", ["calendar-03", "calendar-01"]),
    "chart": (["chart-2", "chart"], ["chart-column", "bar-chart-3"], "chart-bar", ["chart-column", "analytics-01"]),
    "apps": (["widget-4", "widget"], ["blocks", "layout-grid"], ["app-window", "squares-four"], ["grid-view", "dashboard-square-02"]),
    "target": ("target", "target", "target", ["target-02", "target-01"]),
    "hourglass": ("hourglass", "hourglass", "hourglass", "hourglass"),
    "sliders": (["tuning-2", "tuning"], "sliders-horizontal", "sliders-horizontal", ["sliders-horizontal", "filter-horizontal"]),
    "plus": (["add", "add-circle"], "plus", "plus", "plus-sign"),
    "more": ("menu-dots", "ellipsis", "dots-three", "more-horizontal"),
    "pin": ("pin", "pin", "push-pin", ["pin", "pin-02"]),
    "trash": ("trash-bin-trash", "trash-2", "trash", ["delete-02", "delete-01"]),
    "edit": (["pen", "pen-2"], "pencil", "pencil-simple", ["pencil-edit-01", "edit-02"]),
    "check": ("check", "check", "check", ["tick-02", "tick-01"]),
    "x": ("close", "x", "x", "cancel-01"),
    "chevronLeft": ("alt-arrow-left", "chevron-left", "caret-left", "arrow-left-01"),
    "chevronRight": ("alt-arrow-right", "chevron-right", "caret-right", "arrow-right-01"),
    "external": (["square-arrow-right-up", "arrow-right-up"], "external-link", "arrow-square-out", ["link-square-02", "link-square-01"]),
    "layers": ("layers", "layers", "stack", ["layers-01", "layers-02"]),
    "folder": ("folder", "folder", "folder", ["folder-01", "folder-02"]),
    "file": ("file", "file", "file", ["file-01", "file-02"]),
    "power": ("power", "power", "power", ["power-service", "power-socket-01"]),
    "download": ("download-minimalistic", "download", "download-simple", ["download-04", "download-01"]),
    "pause": ("pause", "pause", "pause", "pause"),
    "play": ("play", "play", "play", "play"),
    "eyeOff": ("eye-closed", "eye-off", "eye-slash", "view-off"),
    "eye": ("eye", "eye", "eye", "view"),
    "info": ("info-circle", "info", "info", "information-circle"),
    "alert": ("danger-triangle", ["triangle-alert", "alert-triangle"], "warning", ["alert-02", "alert-01"]),
    "ban": ("forbidden-circle", "ban", "prohibit", ["unavailable", "cancel-circle"]),
    "search": ("magnifer", "search", "magnifying-glass", "search-01"),
    "message": ("chat-round-line", "message-square", ["chat-centered-text", "chat-text"], ["message-01", "bubble-chat"]),
    "send": (["plain-2", "plain"], "send", "paper-plane-tilt", ["sent", "sent-02"]),
    "activity": ("pulse", "activity", "pulse", ["activity-01", "pulse-01"]),
    "monitor": ("monitor", "monitor", "monitor", ["computer", "computer-desk-01"]),
    "arrowUp": ("arrow-up", "arrow-up", "arrow-up", ["arrow-up-02", "arrow-up-01"]),
    "arrowDown": ("arrow-down", "arrow-down", "arrow-down", ["arrow-down-02", "arrow-down-01"]),
    "arrowRight": ("arrow-right", "arrow-right", "arrow-right", ["arrow-right-02", "arrow-right-01"]),
    "minus": (["minus", "minus-circle"], "minus", "minus", "minus-sign"),
    "gauge": (["speedometer-middle", "speedometer-low"], "gauge", "gauge", ["dashboard-speed-01", "dashboard-speed-02"]),
    "cpu": ("cpu", "cpu", "cpu", "cpu"),
    "memory": (["ssd-round", "cpu-bolt"], ["memory-stick", "microchip"], "memory", ["chip-02", "chip"]),
    "move": ("move", "move", "arrows-out-cardinal", ["move", "drag-drop"]),
    "speaker": ("volume-loud", "volume-2", "speaker-high", ["volume-high", "volume-up"]),
    "keyboard": ("keyboard", "keyboard", "keyboard", "keyboard"),
    "refresh": ("refresh", "refresh-cw", "arrow-clockwise", "refresh"),
    "lock": (["lock-keyhole-minimalistic", "lock"], "lock", "lock", ["square-lock-02", "lock"]),
    "unlock": (["lock-keyhole-minimalistic-unlocked", "lock-unlocked"], "lock-open", "lock-open", ["square-unlock-02", "unlock"]),
    "languages": (["translation-2", "translation"], "languages", "translate", ["translate", "language-square"]),
    "clipboard": (["clipboard-text", "clipboard"], "clipboard", "clipboard-text", "clipboard"),
    "hardDrive": (["ssd-square", "server-square"], "hard-drive", "hard-drive", ["hard-drive", "database"]),
    "package": ("box", "package", "package", "package"),
    "music": (["music-note", "music-note-2"], "music", "music-note", ["music-note-01", "music-note-03"]),
    "previous": ("skip-previous", "skip-back", "skip-back", ["previous", "backward-01"]),
    "next": ("skip-next", "skip-forward", "skip-forward", ["next", "forward-01"]),
    "wifi": (["wi-fi-router-minimalistic", "wi-fi-router"], "wifi", "wifi-high", ["wifi-01", "wifi-02"]),
    "scissors": ("scissors", "scissors", "scissors", ["scissor-01", "scissor"]),
    "crop": (["crop-minimalistic", "crop"], "crop", "crop", ["crop", "image-crop"]),
    "moon": ("moon", "moon", "moon", ["moon-02", "moon"]),
    "palette": (["pallete-2", "palette"], "palette", "palette", ["paint-board", "colors"]),
    "sidebar": ("sidebar-minimalistic", "panel-left", "sidebar-simple", "sidebar-left"),
    "sparkles": (["magic-stick-3", "stars-minimalistic"], "sparkles", "sparkle", ["sparkles", "ai-magic"]),
    "gamepad": (["gamepad", "gamepad-minimalistic"], "gamepad-2", "game-controller", ["game-controller-03", "game-controller-01"]),
    "star": ("star", "star", "star", "star"),
    "bolt": (["bolt", "bolt-circle"], "zap", "lightning", ["flash", "zap"]),
    "image": (["gallery", "gallery-minimalistic"], "image", "image", ["image-01", "image-02"]),
    "link": (["link", "link-minimalistic"], "link", "link", ["link-01", "link-02"]),
}
