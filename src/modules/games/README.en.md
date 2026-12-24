# The Games module

[Back to the README](../../../README.en.md) · [Français](README.md)

The library of games and apps on the PC, with what launches each one and
how long it has been played. Atelier reads what the launchers and
Windows already know; it does not walk the disks file by file.

<p align="center">
  <img src="../../../docs/images/jeux.png" alt="Library page: each game with its cover, its launcher and its play time" width="860" />
</p>

## Sources

A scan runs at startup, whenever a drive is plugged in or removed, and on
demand. Each source can be turned off in Games › Settings.

| Source | What Atelier reads |
| --- | --- |
| Steam | `libraryfolders.vdf` and each library's `appmanifest_*.acf` files |
| Epic Games | the manifests in `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests` |
| GOG, Ubisoft Connect, Rockstar | their registry keys |
| Riot Client | the `product_settings.yaml` files in `C:\ProgramData\Riot Games\Metadata` |
| Amazon Games | the `AmazonGames/…` uninstall entries |
| HoYoPlay | the HoYoPlay registry, game by game |
| Game launchers | a table of known games (Kuro Games, Gryphline, Yostar, DNA…) looked up in their install folders |
| Microsoft Store and Xbox | the `MicrosoftGame.config` files in each drive's `XboxGames` folder |
| Publishers | installed programs whose publisher makes games |
| Games recognized by Windows | programs the Game Bar has seen running as games |
| Drive folders | two folder levels on every fixed or removable drive, where a game is recognized by its engine (Unity, Unreal, Godot, GameMaker, Ren'Py, RPG Maker) |

A game found by two sources shows up once. A game installed on an unplugged
drive stays in the library, marked as unplugged; it cannot be launched until
the drive is back.

## Launching

A click opens the game's launcher when it has one, since the launcher handles
updates. The bolt button starts the game's own program directly. The choice
is made per game, with extra launchers if needed (a patch, a tool, a script).

A game can also get its own keyboard shortcut, in its detail panel: it
starts the game without opening Atelier.

## Full-screen launcher

Ctrl + Alt + G (configurable in Settings) blurs the screen under the mouse
and shows the library on it, as List, Grid or Carousel. Everything works
from the keyboard: arrows to pick, Enter to start through the launcher,
Shift + Enter for the game alone, F for favorites, Esc to close. The bottom
of the screen shows these keys drawn as keyboard keys; clicking a hint does
the same as pressing the key.

<p align="center">
  <img src="../../../docs/images/lanceur.jpg" alt="Launcher in grid view: game covers over the blurred banner of the selected game, the keys shown at the bottom" width="860" />
</p>

## Desktop widgets

Three widgets sit on the desktop with no window frame or card, set up from
Games › Settings, each in several forms with a preview. Outside their
clickable areas, clicks go through to the desktop.

- Games: installed games, favorites first, then by last played, as Shelf,
  Feature, Column or Tiles.
- Media: what is playing right now (music, video, live stream), read from
  Windows media controls, with play, pause, previous and next track. Bar,
  Stack or Disc form.
- Island: a bar docked to the screen edge (Rail, Top or Bubble) that opens
  panels: games, media, per-app volume, network, today's screen time, screen
  capture and power. The power buttons need a second click.

<p align="center">
  <img src="../../../docs/images/bureau-jeux.png" alt="The Island as a Rail with the volume panel open, the Games widget as a Shelf and the Media widget as a Bar" width="860" />
</p>

The Games › Settings page previews each form before you pick it.

<p align="center">
  <img src="../../../docs/images/jeux-reglages.png" alt="Games module Settings page: the launcher and widget forms with their previews" width="860" />
</p>

## Screen time

Launcher and game processes are counted separately, from the Screen time
module's records. A rule is a program name (`game.exe`), a full path, or a
folder followed by `\*`. A global setting decides whether launcher time
counts as play time.

A daily budget is set in a game's detail panel. It is a Screen time group
budget: it adds up the game's processes, plus the launcher's if the setting
says so, and shows in Screen time › Budgets under the game's name.

## Wish history

The "Invocations" page appears when Atelier detects a supported game
or already has a saved history. Open it from the game's
details or choose the game at the top of the page.

Open Wish History in Genshin Impact. Once the list appears, click "Récupérer
les vœux" in Atelier. Atelier reads the link from the game's cache and
contacts HoYoverse directly. If the link expires, reopen the history in the
game. You can also paste a link through the page menu.

In the global version of Wuthering Waves, open your Convene history. Once the
list appears, click "Récupérer les tirages" in Atelier. Atelier reads the link
from the game log and asks Kuro for all thirteen banner types.

In Arknights: Endfield, open your headhunting records. Once the list appears,
click "Récupérer les tirages" and choose "Depuis le jeu" in Atelier.
Atelier reads the link from the game cache. If you already have the URL,
choose "Coller un lien".

To fetch records without launching the game, choose "Avec SKPORT". The sign-in
window uses a separate WebView2 profile. Atelier contacts Gryphline directly.
The request log and exports omit both the Endfield URL and the session token.

Free pulls appear in your history without affecting pity. The 6-star counter
carries over between limited banners. The featured operator counter starts
over on each banner. Weapon counters track batches of ten per banner.
Endfield times are in UTC.

Click the banner name next to the game icons to switch banners. Each banner
shows your most recent top-rarity item or, if you have none yet, your latest reward.
The pull count and pity appear under its name. Below the large portrait,
"Historique" opens the full list and "Par mois" shows the monthly chart.

Each banner shows monthly totals and the items you received. Filter the list
by name or rarity. Pity counts the wishes since the last item of the same
rarity. In Wuthering Waves a 5-star also resets the 4-star counter.
If that item is missing, Atelier marks the count "au moins" (at
least) and excludes it from the average. Atelier estimates 50/50 and 75/25
outcomes using the standard banner's item list. A featured weapon from that
list can throw off the estimate.

Atelier keeps pulls that the game no longer returns. Before the first
change each day, it saves a copy in `backups` (up to thirty per account).
"Demandes" lists past requests and imports. Windows encrypts the links, which
you can still view after they expire.

Choose "Importer un fichier" under "Autres actions". Wuthering Waves accepts
WuWa Tracker JSON backups with a `pulls` list and Kuro records grouped under
`banners`. Identical pulls made in the same second retain their positions.
Genshin Impact accepts main account backups from paimon.moe and UIGF files
(versions 2 to 4).

All supported games allow Atelier imports and exports. Genshin Impact also supports
UIGF 4 exports. Each export contains the selected account's pulls. The links
stay on your PC.

To add a game, implement the `Provider` trait in `pulls/provider.rs` and
register the provider in `PROVIDERS`. Games share the page, storage, pity
calculation and request log.

## Images

Cover, banner, logo and icon come from, in order:

1. Steam's cache (`appcache\librarycache`), with no download;
2. HoYoPlay, for its own games;
3. the Steam store, searched by game name (no account needed);
4. the Microsoft Store catalog, for Xbox games, found by their package;
5. the Epic Games Store, searched by game name (no account needed);
6. the game's official site (its `og:image`), for a few known games missing
   from the stores, listed in `art_stores.rs`;
7. SteamGridDB, with the user's personal key (free, pasted in Settings), for
   games that are not on Steam;
8. the program's icon, from which a cover is composed.

Each image keeps its source, shown under it in the game's sheet. Images stay
in the module folder and are searched again after seven days; a search that
finds nothing keeps the old image.

The padlock under an image locks it: a search no longer replaces it. An image
chosen by hand is locked from the start. "Chercher à nouveau" in the sheet
searches one game again; "Mettre à jour les images", in the library and in
Settings, searches every game.

## Data

In the module folder: `config.json` (settings), `detected.json` (the last
scan), `library.json` (manual edits and removed entries), `played.json`
(last launch per game), `art.json` and the `images` folder. In `pulls`:
`accounts` (one history per account), `backups`, `requests.json` and one item
catalog per game.
