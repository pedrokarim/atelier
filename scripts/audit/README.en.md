# Layout audit, visual comparison and screenshots

[Back to the README](../../README.en.md) · [Français](README.md)

Commands are run from the root of the repository.

## Layout audit

No element may leave its frame, cover another or be cut off, and no text may
be squeezed or unreadable. The audit checks this on the real program: it
starts it in portable mode, connects to it with
[Playwright](https://playwright.dev/python/) through WebView2's debugging port,
and measures each screen inside the page (`Atelier.audit()`).

Each page is opened once, then the window widens from 860 to 1440 pixels in
steps of 40, so a defect that only exists between two round sizes is caught.
A measurement takes a few tens of milliseconds, and only screens with a
defect are captured.

| What is covered | Values |
| --- | --- |
| Screens | every page, dialogs, the widget lab (route `lab`, or `lab?module=<id>`: every widget in each of its sizes), desktop widgets, the notification |
| Window widths | from 860 (the window's minimum) to 1440 pixels in steps of 40; dialogs at 860 × 600 and 1440 × 900 |
| Themes | dark; light as well with `--colors`, when colors have changed (the theme changes nothing else) |
| Data | extreme (very long names, 45 apps, exceeded budgets) and empty; normal data with `--scenario demo`. The System, Performance and Storage modules read a fake snapshot (`modules/<module>/demo.json`): no action targets a real process or deletes a file during the audit |

| What is flagged | |
| --- | --- |
| Leaves its container | an element overflows the block that contains it |
| Clipped by its frame | a frame that hides overflow cuts part of it off |
| Overlap | two neighboring blocks cover each other |
| Cut text, truncated without a tooltip | a text is cut off, or truncated without the full text being readable on hover |
| Squeezed text | a text only has room for one or two words per line (at least three lines, fewer than 14 characters per line) |
| Spilling text | a text's words leave its box, even if the box itself fits in its frame |
| Insufficient contrast | less than 4.5:1 between a text and its background (3:1 for large text), stacked backgrounds included |
| Horizontal scrolling, off screen | the page scrolls sideways, or a menu leaves the window |

After a change, only the affected module is measured: about twenty seconds.
The whole app takes about 4 minutes.

```sh
cargo build --release
python -m venv .venv
.venv\Scripts\python -m pip install -r scripts\audit\requirements.txt
.venv\Scripts\python scripts\audit\audit.py --module performance   # the affected module
.venv\Scripts\python scripts\audit\audit.py --module core          # home, settings, notification
.venv\Scripts\python scripts\audit\audit.py                        # the whole app
.venv\Scripts\python scripts\audit\audit.py --colors               # plus the light theme
.venv\Scripts\python scripts\audit\audit.py --scenario demo --width 1100
```

The report `audit-report/<date>/index.html` lists each defect, the widths
where it appears and its screenshot. The exit code is 1 if any defect remains.
Playwright connects to the program's WebView2: no browser is downloaded.

## What opens on click

The audit measures screens at rest: it never opens a menu, a dialog or a
detail panel. `layers.py` starts the app on the showcase data and clicks
every button of every page, then every button of what opened (a panel, a
dialog). Everything that appears is probed at five points: it must sit in
front of the rest and fit in the window. Buttons that would act on the
machine (start a game, end a process, shut down) are not clicked.

```
.venv\Scripts\python scripts\audit\layers.py
.venv\Scripts\python scripts\audit\layers.py --route games/library
```

The exit code is 1 if an opened element is hidden or cut off.

## Visual comparison

Before releasing an interface change, compare the new version with the
previous one: `compare.py` runs both executables on identical data, captures
the same screens under the same conditions and measures the pixel difference.
The report shows each screen before and after, with the areas that changed in
red. Any difference that is not an intended fix is a regression.

```sh
.venv\Scripts\python scripts\audit\compare.py --before <atelier.exe of the previous version>
```

An intended overflow (a hover background that extends, a button pushed into a
corner) is declared in CSS with `--audit-bleed: 1`: the audit does not flag
it, and the design does not have to change to please it.
A frame that cuts its content on purpose (a list folded under a fade) is
declared with `--audit-clip: 1`: what it hides is not flagged as clipped. Set
it only on the folded state, so the unfolded state is still measured.

## README screenshots

The images in `docs/images` come from `screenshots.py`. The script runs the
compiled executable on a showcase: well-known apps with their real icons
(`scripts/audit/showcase-icons.json`) and made-up durations. Apps actually open
on the machine during the capture are hidden, and the bottom of the sidebar,
which names the app in the foreground, does not appear.

```sh
cargo build --release
.venv\Scripts\python scripts\audit\screenshots.py
.venv\Scripts\python scripts\audit\screenshots.py --only systeme stockage
```

The made-up day ends at 11:25 pm: run earlier, the Day page capture shows the
"now" line in the middle of the sessions. The other pages do not depend on
the time of day.

## Games › Settings previews

The images in `assets/previews`, one per form of the launcher and the desktop
widgets, come from `previews.py`, on the same showcase. Widgets are captured in
their own window, cut out, then placed on the dark blue background of the README
screenshots. The program embeds them (`src/modules/games/previews.rs`): rebuild
after redoing them.

```sh
cargo build --release
.venv\Scripts\python scripts\audit\previews.py
.venv\Scripts\python scripts\audit\previews.py media-bar island-rail
```
