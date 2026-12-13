# The Assistant module

[Back to the README](../../../README.en.md) · [Français](README.md)

Drive Atelier in plain language: "how long on Discord this week?", "set a
2-hour budget on Genshin", "what is taking up memory?". The assistant is
off at first launch, and sends nothing until you turn it on in its
settings.

It does nothing an Atelier page cannot already do. Its tools call the
modules' requests, after checking their arguments:

| Area | What it can do |
| --- | --- |
| Screen time | read a day or a period, find an app, list, create, extend or delete a budget, pause tracking |
| System | read memory, list processes, stop some |
| Performance and Storage | read the live state, the disks and what can be cleared |
| Home | read and rearrange the widget grid, open a page |

A change asks for confirmation in the conversation, unless you allowed it
once and for all. Stopping a process always asks. The *Lecture seule*
(read-only) setting turns off everything that is not a read.

## Services

| Service | What it needs |
| --- | --- |
| Claude Code | Claude Code installed on the PC, with its own account |
| Codex | Codex installed on the PC, with its own account |
| Anthropic API | an API key |
| OpenAI API | an API key |

Keys are encrypted by Windows (DPAPI) and tied to the session: copied to
another machine, the settings file does not reveal them.

## Data sent

The conversation, and what the tools read to answer: app names, durations,
processes. Your user folder is replaced with `%USERPROFILE%` in paths, unless
you turn that setting off.

## The conversation and the mascot

The *Conversation* page, or the round button at the bottom right of every
page, which opens the conversation in a side panel without leaving the
current page. The mascot is chosen in the assistant's settings: one of
eighteen shapes, in fur or plastic.
