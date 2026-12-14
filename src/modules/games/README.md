# Le module Jeux

[Retour au README](../../../README.md) · [English](README.en.md)

La bibliothèque des jeux et logiciels du PC : où ils sont, par quoi ils se
lancent et le temps passé dans chacun. Atelier lit ce que les launchers et
Windows savent déjà ; il ne parcourt pas les disques fichier par fichier.

<p align="center">
  <img src="../../../docs/images/jeux.png" alt="Page Bibliothèque : chaque jeu avec sa jaquette, son launcher et son temps de jeu" width="860" />
</p>

## Sources

La recherche part au démarrage, quand un disque est branché ou débranché, et
sur demande. Chaque source se coupe dans la page.

| Source | Ce qu'Atelier lit |
| --- | --- |
| Steam | `libraryfolders.vdf` et les `appmanifest_*.acf` de chaque bibliothèque |
| Epic Games | les manifestes de `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests` |
| GOG, Ubisoft Connect, Rockstar | leurs clés du registre |
| Riot Client | les `product_settings.yaml` de `C:\ProgramData\Riot Games\Metadata` |
| Amazon Games | les entrées de désinstallation `AmazonGames/…` |
| HoYoPlay | le registre de HoYoPlay, jeu par jeu |
| Launchers de jeux | une table de jeux connus (Kuro Games, Gryphline, Yostar, DNA…) cherchés dans leurs dossiers d'installation |
| Microsoft Store et Xbox | les `MicrosoftGame.config` des dossiers `XboxGames` de chaque disque |
| Éditeurs | les programmes installés dont l'éditeur publie des jeux |
| Jeux reconnus par Windows | les programmes que la Game Bar a vus tourner en jeu |
| Dossiers des disques | deux niveaux de dossiers sur chaque disque fixe ou amovible, où un jeu se reconnaît à son moteur (Unity, Unreal, Godot, GameMaker, Ren'Py, RPG Maker) |

Un jeu trouvé par deux sources n'apparaît qu'une fois. Un jeu installé sur un
disque débranché reste dans la bibliothèque, marqué comme tel, et ne se lance
pas tant que le disque manque.

## Lancement

Le clic ouvre le launcher du jeu quand il en a un : c'est lui qui fait les
mises à jour. Le bouton à l'éclair lance le programme du jeu directement. Le
choix se fait jeu par jeu, avec d'autres launchers au besoin (un patch, un
outil, un script).

## Temps d'écran

Les processus du launcher et ceux du jeu sont comptés à part, à partir des
relevés du module Temps d'écran. Une règle est un nom de programme
(`jeu.exe`), un chemin complet, ou un dossier suivi de `\*`. Un réglage
global décide si le temps passé dans le launcher compte dans le temps de jeu.

## Images

Jaquette, bannière, logo et icône viennent, dans l'ordre :

1. du cache de Steam (`appcache\librarycache`), sans téléchargement ;
2. de HoYoPlay pour ses jeux ;
3. du magasin Steam, recherché par le nom du jeu, sans compte ni clé ;
4. de SteamGridDB, avec la clé personnelle de l'utilisateur (gratuite, à coller
   dans Réglages), pour les jeux absents de Steam ;
5. de l'icône du programme, sur laquelle la jaquette est composée.

Les images restent dans le dossier du module, et une image choisie à la main
n'est jamais remplacée par une recherche.

## Données

Dans le dossier du module : `config.json` (réglages), `detected.json` (la
dernière recherche), `library.json` (les modifications faites à la main et
les fiches retirées), `played.json` (dernier lancement par jeu), `art.json`
et le dossier `images`.
