# Using Atelier

[Back to the README](../README.en.md) · [Français](usage.md)

The app is in French; menu and button names are given here as they appear,
with a translation.

## First launch

On first launch, Atelier asks which module set to turn on. Standard holds the
everyday modules, to watch over and clean up the PC. Streamer keeps the ones
that help during a live stream: System, Performance, Games and Text to speech.
"Choose modules one by one" starts from a set and lets you tick the rest.

A
set only pre-ticks modules: each one can be turned on or off later in
Settings › Modules, where "Change set" reopens the same screen. Atelier
restarts once, then the window opens on the home page, filled with the
widgets of the chosen modules. After that, Atelier stays in the notification
area:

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
Notifications appear in the corner of the screen without taking focus, and
leave on their own after 12 seconds; the ring around the close button shows
the time left, and hovering pauses it. Only a budget closing an app stays
until its countdown ends.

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

A grid cell is 196 pixels; the sizes cover one cell, two cells side by side, a
square of four cells, or a strip of four cells. A widget has the same
dimensions on the home page and on the desktop.

## Appearance and modules

Appearance choices, in *Réglages* (Settings):

| Setting | Choices |
| --- | --- |
| Thème (theme) | like Windows, light or dark |
| Palette | Atelier, Ardoise or Prune, each in light and dark |
| Icônes (icons) | Solar, Lucide, Phosphor or Hugeicons, used everywhere |

The *Modules* card turns each module on or off. A module turned off does not
start: no tracking, no pages, no widgets. Its data and widgets stay in place
for when it comes back. The choice applies at the next restart, which the
page offers.

## Game launcher

Ctrl + Alt + G opens the Games module library full screen, over the game or
app in front. The hotkey is changed in *Jeux › Réglages* (Games › Settings),
along with the launcher form (List, Grid or Carousel) and the form of the
three desktop widgets (Games, Media, Island). Details are in the
[module README](../src/modules/games/README.en.md).

## What leaves the computer

No measurement and no history is ever sent. What does go out:

- the update check, a read of the releases page on GitHub, which can be turned
  off in the settings;
- on request, the text given to text to speech, and its translation;
- the Performance module's ping, when you give it a server to target (by
  default it targets the router and stays on the local network);
- the Games module's game art: HoYoPlay's game list and its images, read from
  HoYoverse's server, then, when neither Steam's cache nor HoYoPlay has one,
  a search by game name on the Steam store and the Epic Games Store, the
  game's entry in the Microsoft Store catalog (for an Xbox game) and, for a
  few known games, their official site's home page; these searches come back
  every week for images that are not locked;
- a SteamGridDB search, by game name, only if a personal key was pasted in
  Games › Settings;
- the link to your Genshin Impact wish history when you fetch it in Games ›
  Invocations. Only HoYoverse receives the link. Atelier downloads the catalog
  and images from `gi.yatta.moe` and checks `enka.network` for missing images.
  Neither site receives your account ID;
- the Wuthering Waves history link parameters when you fetch your pulls.
  Only `gmserver-api.aki-game2.net` receives them. Atelier downloads the
  catalog and artwork from `api-v2.encore.moe` without sending your link
  or player ID;
- messages to the assistant, if it is turned on: the conversation and what it
  needs to answer (app names, durations, processes) go to the chosen service,
  Claude or Codex. Turned off, it sends nothing.
- the Twitch module, if it is on (only the Streamer set turns it on) and once
  the channel is connected: sign-in and token refresh go through
  `id.twitch.tv`, chat comes in through `eventsub.wss.twitch.tv` and replies
  go out through `api.twitch.tv`. The token stays encrypted on the computer,
  and chat messages are not saved.
  For song requests, the text of a request (link or words) goes to
  `www.youtube.com`, which checks the video (oEmbed) and reads playlists, and
  to `music.youtube.com` for the search; a Spotify link is read on
  `open.spotify.com`. Covers are downloaded once from `i.ytimg.com`,
  `yt3.googleusercontent.com`, `i.scdn.co` or `image-cdn-ak.spotifycdn.com`,
  then stay in the module's folder. The Bulle, Nuit, Néon and Arcade skin
  themes make OBS load their font from Google Fonts (`fonts.googleapis.com`,
  `fonts.gstatic.com`); CSS written by the user can call other addresses,
  which OBS then loads.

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
  appearance.json                theme, palette, icon set
  modules.json                   modules turned off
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
  modules\assistant\
    config.json                  chosen service, mascot, API keys encrypted by Windows
    conversation.json            the current conversation
  modules\games\
    config.json                  appearance, launcher hotkey, sources, SteamGridDB key
    detected.json                the latest game search
    library.json                 hand-edited entries, removed entries
    played.json                  last launch of each game
    art.json, images\            covers, banners, logos and icons
    pulls\                       pulls per account, dated copies, requests
```

**Portable mode**: if a `data` folder exists next to the executable,
everything is stored there instead. The portable archive ships with this
folder.
