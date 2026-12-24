<p align="center">
  <img src="assets/logo/atelier-app-icon.svg" width="72" height="72" alt="" />
</p>

<h1 align="center">Atelier</h1>

<p align="center">
  A small Windows desktop app built around widgets.
</p>

<p align="center">
  <a href="README.md">Français</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="https://github.com/pedrokarim/atelier/actions/workflows/ci.yml"><img src="https://github.com/pedrokarim/atelier/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/pedrokarim/atelier/releases/latest"><img src="https://img.shields.io/github/v/release/pedrokarim/atelier?label=version" alt="Latest version" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-2a78d6" alt="Windows 10 and 11" />
  <a href="LICENSE"><img src="https://img.shields.io/github/license/pedrokarim/atelier" alt="MIT license" /></a>
</p>

<p align="center">
  <img src="docs/images/accueil.png" alt="Atelier's home page in the dark theme: a grid of widgets" width="860" />
</p>

<p align="center">
  <img src="docs/images/accueil-clair.png" alt="The same home page in the light theme" width="420" /><br />
  <sub>The same home page in the light theme. The theme follows Windows, or is set in Settings.</sub>
</p>

Atelier sits in the notification area. Each module brings its own pages and
widgets, which you place on the home page or pin to the desktop. It is a
single executable of about 3.6 MB, and no measurement is ever sent anywhere
([what leaves the computer](docs/usage.en.md#what-leaves-the-computer)).

The app itself is in French.

| Module | What it does |
| --- | --- |
| [Screen time](src/modules/screen_time/README.en.md) | Time spent in each app, with daily budgets that warn you or close the app |
| [System](src/modules/system/README.en.md) | What takes up memory and the processor, and processes that look abnormal |
| [Performance](src/modules/performance/README.en.md) | What slows a game down: a power-capped graphics card, heat, ping, a monitor running below its refresh rate |
| [Storage](src/modules/storage/README.en.md) | What fills the disk, and what can be cleared without losing anything |
| [Text to speech](src/modules/speech/README.en.md) | A hotkey that reads the clipboard aloud |
| [Games](src/modules/games/README.en.md) | The games on the PC, whatever their launcher, with their play time and cover art, a full-screen launcher, three desktop widgets and pull histories for Genshin Impact, Wuthering Waves and Arknights: Endfield |
| [Twitch](src/modules/stream/README.en.md) | Song requests from Twitch chat, played in OBS; in the Streamer set, off otherwise |
| [Assistant](src/modules/assistant/README.en.md) | Drive Atelier in plain language, through Claude or Codex; off until you turn it on |

## Installation

Download the [latest release](https://github.com/pedrokarim/atelier/releases/latest):
`atelier-<version>-setup.exe` installs without administrator rights, and
`atelier-<version>-portable.zip` runs without installing anything.

The [user guide](docs/usage.en.md) covers the first launch, widgets, updates and
where data is stored.

## Development

```sh
cargo build --release
```

- [Contributing](CONTRIBUTING.en.md): environment, conventions, releases
- [Adding a module](src/modules/README.en.md)
- [Layout audit and README screenshots](scripts/audit/README.en.md)

## License

[MIT](LICENSE), © 2026 Ascencia. What Atelier ships from other authors:

- the [Geist](https://vercel.com/font) font, under the
  [SIL Open Font License 1.1](assets/fonts/OFL.txt);
- four icon sets to choose from, Solar (CC BY 4.0), Lucide (ISC), Phosphor
  and Hugeicons (MIT), listed in
  [`ui/vendor/icon-sets.LICENSES.md`](ui/vendor/icon-sets.LICENSES.md);
- the assistant's mascot (bot-avatars), the loading orbs (thinking-orbs) and
  the glowing border (border-beam), by Jakub Antalik, under the MIT license;
- the logos of the brands Atelier names, taken from their official files or
  from [Simple Icons](https://simpleicons.org), with each source at the top of
  [`ui/vendor/brands.js`](ui/vendor/brands.js) and
  [`ui/vendor/hardware-vendors.js`](ui/vendor/hardware-vendors.js). These
  brands belong to their owners.

The toast stack follows the behavior of
[Sonner](https://github.com/emilkowalski/sonner) (MIT), rewritten without a
dependency.
