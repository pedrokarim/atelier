# Contributing to Atelier

[Back to the README](README.en.md) · [Français](CONTRIBUTING.md)

Thanks for your interest! A few guidelines to keep contributions consistent.

## Setting up

- Windows 10 or 11, with the WebView2 runtime (built into Windows 11).
- The stable Rust toolchain: `rustup default stable`.

```sh
cargo run -- --open home
```

In the `debug` profile, the binary keeps a console and the web view's
developer tools (F12). In `release`, it is windowed and logs to `atelier.log`.
To try things without touching your real data, create `target\debug\data\`:
the development binary then switches to portable mode.

## Code layout

| File | Role |
| --- | --- |
| `src/main.rs` | Command-line options, single instance |
| `src/app.rs` | Message loop, notification area, windows, request routing |
| `src/webview.rs` | Win32 windows hosting a web view, with or without a frame |
| `src/update.rs`, `src/http.rs` | Updates: latest version on GitHub, verified download, install |
| `src/ipc.rs` | Page requests, responders, module events, notifications |
| `src/layout.rs` | Widget layout (home page and desktop) |
| `src/ui.rs` | Bundling of the embedded pages, font |
| `src/modules/mod.rs` | Module contract, registry |
| `src/modules/screen_time/` | Screen time module: tracking, budgets, reports |
| `src/modules/system/` | System module: snapshots, clutter analysis, actions |
| `src/modules/performance/` | Performance module: Windows counters, NVML, monitors, power, ping, analysis of what slows things down |
| `src/modules/storage/` | Storage module: disk usage, locations to clear, build folders, virtual disks |
| `src/modules/speech/` | Text to speech module: global hotkeys, clipboard, translation, opening in Edge, migration from tts-hotkey |
| `ui/core.css`, `ui/core.js` | Shared styles, components and core |
| `ui/shell.html` | Main window |
| `ui/widget.html`, `ui/notice.html` | Desktop widget, notification |
| `ui/modules/*.js` | Page half of each module |
| `installer/atelier.iss` | Inno Setup installer |
| `scripts/logo/` | Builds the logo and icons; usage guide in `assets/logo/README.md` |
| `scripts/audit/` | Layout audit and README screenshots ([guide](scripts/audit/README.en.md)) |

## Before opening a pull request

CI requires these three commands to pass:

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Any interface change also goes through the **layout audit** on the affected
module, which must finish with no defect (see the
[audit guide](scripts/audit/README.en.md)):

```sh
cargo build --release
.venv\Scripts\python scripts\audit\audit.py --module <id>
```

`--module core` covers the home page, the settings and the notification. When
colors change, `--colors` adds the light theme. A change to the core
(`ui/core.css`, `ui/core.js`, `ui/shell.html`) is measured on the whole app,
without `--module`.

When the audit flags a defect, fix the cause (a forced size, a fixed-width
column, a missing `min-width: 0`), not the symptom, and look at the screenshot
before concluding. The comparison with the previous version
(`scripts/audit/compare.py`) is for making sure a change has not moved
anything elsewhere.

## Conventions

| What | Language |
| --- | --- |
| Identifiers: variables, functions, types, files, keys | English, no exceptions |
| Comments, documentation, interface text | French |
| Commit messages and pull request descriptions | French |

The English pages (`*.en.md`) are translations of the French documentation.

In French text: a non-breaking space before `: ; ! ?` and `%`, « … » quotes,
and the typographic apostrophe in the interface.

No emoji or Unicode character used as a pictogram (arrows, dots, check marks)
in the interface: icons come from the Lucide library, declared in `ui/core.js`.

## Adding a module or a widget

The contract is described in [Modules](src/modules/README.en.md#adding-a-module);
the reference code is `src/modules/mod.rs` on the Rust side and the top of
`ui/core.js` on the page side. A module does not modify the core: if it needs
to, the contract has to evolve, and that deserves a discussion in an issue
first.

## Continuous integration

- **CI** (`.github/workflows/ci.yml`): on every push and pull request,
  formatting, Clippy, tests, then a build of the installer, downloadable from
  the workflow artifacts.
- **Release** (`.github/workflows/release.yml`): pushing a `vX.Y.Z` tag builds
  the installer, the portable archive and their hashes, and publishes the
  release with the notes from [`CHANGELOG.md`](CHANGELOG.md).

## Releasing a version

1. Update `version` in `Cargo.toml`, then run `cargo build` to refresh
   `Cargo.lock`.
2. Move the entries under `[Non publié]` to a new section of `CHANGELOG.md`.
3. Commit, then push the tag:

   ```sh
   git tag v0.2.0
   git push origin main v0.2.0
   ```

The **Release** workflow builds the installer and the portable archive, and
publishes the release with the notes from the changelog.
