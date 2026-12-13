# The Text to speech module

[Back to the README](../../../README.en.md) · [Français](README.md)

A global hotkey sends the clipboard contents to the text to speech tool of
[Just Tools](https://just-tools.ascencia.re), which starts reading on its own:

```
Ctrl+Alt+S  →  clipboard  →  base64url  →  Edge  →  /tools/text-to-speech?b64=…&autoplay=1
Ctrl+Alt+T  →  clipboard  →  translation  →  same path, with a voice in the target language
```

When the Just Tools PWA is installed in Edge, the text reaches its window that
is already open: no new window, reading starts right there. Atelier finds the
PWA at startup. An uninstalled app leaves traces on disk, but no manifest
resources any more: that is how Atelier recognizes an app that can still be
launched, and it replaces an outdated ID.

The module replaces the standalone `tts-hotkey` program. On first launch, it
imports its settings (`%APPDATA%\just-tools\tts-hotkey.toml`). While the old
program is running, Windows keeps the hotkey for it: the *Lecture* (reading)
page says so and offers to remove it (stop, install, Start menu shortcut,
startup). Its settings and log stay in place.

The *Lecture* page shows the state of the hotkeys, reads or translates the
clipboard or typed text, and recalls the last reading. While it reads, a wave
follows the voice.

<p align="center">
  <img src="../../../docs/images/lecture.png" alt="Lecture page: a text to read, then the hotkeys" width="860" />
</p>

The *Réglages* (settings) page has everything the old program had, plus translation:

| Setting | Effect |
| --- | --- |
| Global hotkey | Captured from the keyboard; at least one modifier (Ctrl, Alt, Shift, Win). It is suspended while you type it |
| Open mode | *App window* (`--app=`, nothing to install), *Installed PWA* (reuses its window, asks for its ID), *Tab* |
| Translation | Hotkey, target language. The source language is detected; text already in the target language is read as is |
| Reading | Autoplay, "reader" interface, rate, pitch, volume, voice, language |
| Text processing | Maximum length, collapsed whitespace, words split at line ends joined back |
| Unlocking playback | Window brought to the front, F24 keystroke, delay, beep |

*Tester* (test) reads the clipboard with the settings being edited, without
saving them; *Afficher l'adresse* (show address) shows what would be opened,
without launching anything.

Why an F24 keystroke: Chromium refuses `speechSynthesis.speak()` on a document
that has had no interaction. After opening it, Atelier brings the tool's
window to the front and sends an F24 keystroke; it is a real system-level
keystroke, which the browser counts as a user gesture. No common keyboard has
an F24 key, so it has no side effect in the page.

Widget: *Synthèse vocale*, the hotkey and a play button.

## Known limitations

- The Windows command line is limited to 32,767 characters: text is cut
  beyond the maximum length (12,000 by default).
- In *App window* mode, each reading opens a window; *Installed PWA* mode
  reuses its own.
- Translation sends the text to MyMemory (`api.mymemory.translated.net`).
  Access without an account is limited to about 5,000 characters a day; beyond
  that, a notification says so and nothing is read.
- Some `Win+…` combinations are reserved by Windows and never reach any
  program. A rejected hotkey leaves the previous one active, and a
  notification explains why.
