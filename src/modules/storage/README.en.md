# The Storage module

[Back to the README](../../../README.en.md) · [Français](README.md)

What fills the disk, and what can go. A size here is always the space used on
disk: a 512 GB virtual disk that only takes 3 counts as 3 GB. Junctions and
symbolic links are not followed.

<p align="center">
  <img src="../../../docs/images/stockage.png" alt="Disk space page: free space and what can be cleared safely" width="860" />
</p>

The *Espace disque* (disk space) page holds three views: *Vue d'ensemble*
(overview), *Dossiers lourds* (heavy folders) and *Projets* (projects). The
overview shows the free space on each disk, then what can be cleared without
losing anything, measured when the page first
opens:

| Group | Locations | Cost of clearing it |
| --- | --- | --- |
| Game shaders | NVIDIA, AMD, Intel and DirectX caches | a game recompiles its shaders the next time it starts |
| Developer tool packages | npm, bun, Yarn, pip, Cargo, Gradle, Go, NuGet | the next install downloads again what is missing |
| Windows and apps | temporary files older than 7 days, crash dumps, error reports, installer leftovers, update installers, recycle bin | nothing |

A file held open by a program stays in place, and the page says how many are
left. It also lists the large files nobody suspects, with how to get the
space back: WSL and Docker virtual disks, Android emulators, Google Play
Games, the hibernation file, the page file. Those are not deleted from here.

The *Projets* view looks for build folders under the chosen project
folders (the Desktop, Documents and `~\source` on first launch), 8 levels deep:

| Folder | Only offered if, next to it |
| --- | --- |
| `node_modules`, `.next`, `.nuxt`, `.svelte-kit`, `.turbo`, `.parcel-cache`, `.angular` | `package.json` |
| `target` | `Cargo.toml` or `pom.xml` |
| `.gradle`, `build` | `build.gradle` or `settings.gradle` (including `.kts`) |

Each project shows when it was last modified; *Sélectionner les inactifs*
(select inactive) checks those untouched for a month. Before deleting, Atelier
checks that the folder is still justified by the file next to it and asks Git
whether any of its files are tracked: if so, it stays. A project in progress
is removed from the scan with *Ne plus proposer ce projet* (stop offering this
project). pnpm and bun `node_modules` share their files with the package
manager's cache: deleting them frees less than their size while that cache
exists.

The *Dossiers lourds* view measures a whole disk or folder,
on several threads, then lets you browse folder by folder: subfolders,
largest files, and the rest grouped together. It deletes nothing; each row
opens its location in File Explorer.

Widgets: *Espace disque* (disk space), *À vider* (to clear).
