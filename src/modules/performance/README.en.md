# The Performance module

[Back to the README](../../../README.en.md) · [Français](README.md)

<p align="center">
  <img src="../../../docs/images/performances.png" alt="Live page: what slows the computer down, then the graphics card charts" width="860" />
</p>

What slows the computer down during a game, measured every second, without
administrator rights. The *En direct* (live) page starts with the list of what
is slowing things down right now, and what can be done about it:

| Flagged | When |
| --- | --- |
| Power-capped graphics card | on mains power, the power limit granted by the NVIDIA driver drops below half its normal value (25 W out of 80, for example) |
| Driver waiting for a restart | the graphics driver was installed after Windows started: until the computer restarts, the card can stay capped |
| Heat, power supply | while the card is working, its driver reports slowing it down because of temperature, a charger that is too weak or a hardware protection |
| Saturated integrated chip | the processor's graphics chip is more than 75% busy. On a laptop, the frames of a game shown on the built-in screen go through it; the programs using it are named |
| Held-back processor | it is more than 50% busy but runs below 70% of its base frequency |
| Battery, power saving | on battery, battery saver on, or the Power saver power mode |
| Ping | over 30 seconds: more than 5% loss, a high average (30 ms to the router, 100 ms beyond) or swings of more than 30 ms from one second to the next |
| Busy disk | a disk is working more than 90% of the time |
| Badly set monitor | a monitor runs below its maximum refresh rate (60 Hz on a 180 Hz monitor, for example) |

Then come the graphics card (power used and allowed, clock speed,
temperature, what the driver says is holding it back), the processor, the
network and the disks, each with charts of the last two minutes. The
*Matériel* (hardware) page shows each graphics chip with the programs using
it, its driver's install date and the monitors attached to it, then the
monitors and the power supply.

<p align="center">
  <img src="../../../docs/images/materiel.png" alt="Hardware page: each graphics chip and the programs using it" width="860" />
</p>

The measurements come from Windows (performance counters, DXGI, display, power)
and, for an NVIDIA card, from `nvml.dll`, the library installed with its
driver, loaded from the system folder only. Querying the card wakes it up, and
on a laptop it sleeps when no program uses it: Atelier therefore only reads
its values if a program is using it, or if a page of the module is open. The
ping targets the router by default, and nothing leaves the local network;
another server can be chosen on the *Matériel* page.

Sampling runs while a page or widget of the module is open. The rest of the
time, a light check runs every 30 seconds and, unless turned off, warns when
the card is capped or a graphics driver is waiting for a restart.

Widgets: *Ce qui freine* (what slows things down), *Carte graphique* (graphics
card), *Processeur* (processor), *Ping*, *Disques* (disks), and *En jeu* (in
game), a strip of numbers to pin to the desktop with *Toujours au premier plan*
(always on top) checked. It stays visible over a game in borderless windowed
mode, not over a game in exclusive full screen.
