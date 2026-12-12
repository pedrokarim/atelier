# Using Atelier

[Back to the README](../README.en.md) · [Français](usage.md)

The app is in French; menu and button names are given here as they appear,
with a translation.

## First launch

On first launch, the window opens on the home page, filled with the default
widgets. After that, Atelier stays in the notification area:

- **left click** on the icon: open Atelier;
- **right click**: show or hide the desktop widgets, start with Windows, quit.

Running `atelier.exe` again while it is already running just opens its window.

> Windows SmartScreen may warn you on first launch: the executable is not
> signed, and the warning says "Unknown publisher". Click *More info*, then
> *Run anyway*. The file properties and Windows Settings name the publisher:
> Ascencia.

The "Lancer Atelier à l'ouverture de session" (start Atelier when signing in)
option is checked by default in the installer: screen time is only counted
while Atelier is running.

## Widgets

Widgets come in four sizes. They are rearranged by drag and drop, and each one
can be pinned to the desktop, where you move it by dragging its title.
Notifications appear in the corner of the screen without taking focus.

<p align="center">
  <img src="images/bureau.png" alt="Widgets pinned to the desktop and a budget notification" width="860" />
</p>

| Action | Where |
| --- | --- |
| Add a widget | Home page, **Ajouter un widget** button |
| Change its size | Widget menu (three-dot button) |
| Rearrange the grid | Home page, **Organiser** button, then drag and drop |
| Pin to the desktop | Widget menu, **Épingler sur le bureau** |
| Move a desktop widget | Drag it by its title |
| Keep it above other windows | Right click on the widget, **Toujours au premier plan** |
| Hide all desktop widgets | Right click on the notification area icon |

A grid cell is 172 pixels; the sizes cover one cell, two cells side by side, a
square of four cells, or a strip of four cells. A widget has the same
dimensions on the home page and on the desktop.

## What leaves the computer

No measurement and no history is ever sent. What does go out:

- the update check, a read of the releases page on GitHub, which can be turned
  off in the settings;
- on request, the text given to text to speech, and its translation;
- the Performance module's ping, when you give it a server to target (by
  default it targets the router and stays on the local network).

## Updates

Atelier checks the releases page on GitHub one minute after it starts, then
every 12 hours. When a newer version exists, a notification offers to install
it:

1. the new version's installer is downloaded, then checked against its
   published hash (`SHA256SUMS.txt`): at the slightest mismatch, nothing runs;
2. it runs without a window, and Atelier closes while files are copied;
3. the installer restarts Atelier, which confirms the new version.

Your data is not touched. In **Réglages** (settings), the *Mises à jour*
(updates) card shows the current version, checks on request and turns off the
automatic check. A portable copy is only notified: replace `atelier.exe` with
the one from the new archive.

## Command line

| Option | Effect |
| --- | --- |
| *(none)* | Resident mode, or opens the window if Atelier is already running |
| `--show` | Opens the main window at startup |
| `--open <page>` | Opens a page: `home`, `settings`, `screen-time/budgets`… |
| `--install` / `--uninstall` | Local install and Start menu shortcut |
| `--data-dir` | Prints the data folder |

## Data

```
%APPDATA%\atelier\
  layout.json                    home and desktop widgets
  update.json                    update check
  atelier.log                    log
  webview\                       rendering engine profile
  modules\screen-time\
    config.json                  settings and budgets
    apps.json                    known apps (name, path, icon)
    days\YYYY-MM-DD.json         one day of usage
  modules\system\
    config.json                  notifications, ignored apps
  modules\performance\
    config.json                  notifications, server targeted by the ping
  modules\storage\
    config.json                  project folders, ignored projects
  modules\speech\
    config.json                  hotkey, opening in Edge, reading settings
```

**Portable mode**: if a `data` folder exists next to the executable,
everything is stored there instead. The portable archive ships with this
folder.
