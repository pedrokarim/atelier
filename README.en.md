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
  <img src="docs/images/accueil.png" alt="Atelier's home page: a grid of widgets" width="860" />
</p>

Atelier sits in the notification area. Each module brings its own pages and
widgets, which you place on the home page or pin to the desktop. It is a
single executable of about 1.4 MB, and no measurement is ever sent anywhere
([what leaves the computer](docs/usage.md#ce-qui-sort-de-lordinateur)).

The app itself is in French, and so are the detailed pages linked below.

| Module | What it does |
| --- | --- |
| [Screen time](src/modules/screen_time/README.md) | Time spent in each app, with daily budgets that warn you or close the app |
| [System](src/modules/system/README.md) | What fills up memory, and processes that look abnormal |
| [Performance](src/modules/performance/README.md) | What slows a game down: a power-capped graphics card, heat, ping, a monitor running below its refresh rate |
| [Storage](src/modules/storage/README.md) | What fills the disk, and what can be cleared without losing anything |
| [Text to speech](src/modules/speech/README.md) | A hotkey that reads the clipboard aloud |

## Installation

Download the [latest release](https://github.com/pedrokarim/atelier/releases/latest):
`atelier-<version>-setup.exe` installs without administrator rights, and
`atelier-<version>-portable.zip` runs without installing anything.

The [user guide](docs/usage.md) covers the first launch, widgets, updates and
where data is stored.

## Development

```sh
cargo build --release
```

- [Contributing](CONTRIBUTING.md): environment, conventions, releases
- [Adding a module](src/modules/README.md)
- [Layout audit and README screenshots](scripts/audit/README.md)

## License

[MIT](LICENSE), © 2026 Ascencia. The [Geist](https://vercel.com/font) font is
under the [SIL Open Font License 1.1](assets/fonts/OFL.txt), and the icons
reuse paths from [Lucide](https://lucide.dev) (ISC license).
