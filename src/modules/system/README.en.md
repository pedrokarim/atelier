# The System module

[Back to the README](../../../README.en.md) · [Français](README.md)

What clutters the computer, and how to fix it. Atelier takes a snapshot of
memory and of every process, without administrator rights, and flags what
looks abnormal:

| Flagged | When |
| --- | --- |
| **Piled-up handles** | a process keeps more than 50,000 handles open (critical above 500,000); an ordinary program has a few thousand. Each one uses kernel memory, which no task manager charges to the process |
| **Memory hog** | an app, all its processes combined, uses more than 12% of memory (and at least 2 GB) |
| **Busy processor** | a process without a window uses more than 20% of the machine for more than 30 seconds |
| **Left behind** | a command-line program without a window whose terminal or script closed more than 10 minutes ago |

<p align="center">
  <img src="../../../docs/images/processus.png" alt="Processes page: memory, the processor, then the processes to deal with" width="860" />
</p>

Everything is on the **Processus** (processes) page. At the top, the whole
computer's memory, as one bar where each large app has its own block, then
the other apps, the kernel, shared memory and what is available. A warning
shows up when the kernel swells, when available memory runs low or when
committed memory nears its limit. Next to it, the processor: its total, its
curve over the last 90 seconds and the three busiest apps. Then come *À
traiter* (to deal with), and every process, each app with the sum of its
own, sortable, searchable and expandable.

Actions:

- **Demander la fermeture** (ask to close): a close message to the app's
  windows, which may offer to save;
- **Arrêter** (stop): ends the process, or every process of an app, at once,
  after confirmation. The target process is identified by its ID **and** its
  start time: a newer process that inherited the ID is never stopped in its
  place;
- **Ne plus signaler** (stop flagging): an app that is greedy by nature, a game
  for example, no longer appears under *À traiter* (to deal with);
- **Ouvrir l'emplacement** (open location) of the executable.

Windows processes (services, `svchost.exe`, `csrss.exe`…) and Atelier's own are
**protected**: no action targets them. A background check takes a new
snapshot every 10 seconds and, unless turned off, sends a notification when a
process piles up handles or hogs memory without any open window.

Widgets: *Mémoire* (memory), *Processus à traiter* (processes to deal with,
with a two-click stop right there), *Les plus gourmandes* (the greediest). If the Screen time
module is present, its app names and icons are reused.
