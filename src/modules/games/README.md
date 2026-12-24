# Le module Jeux

[Retour au README](../../../README.md) · [English](README.en.md)

La bibliothèque des jeux et logiciels du PC : où ils sont, par quoi ils se
lancent et le temps passé dans chacun. Atelier lit ce que les launchers et
Windows savent déjà ; il ne parcourt pas les disques fichier par fichier.

<p align="center">
  <img src="../../../docs/images/jeux.png" alt="Page Bibliothèque : chaque jeu avec sa jaquette, son launcher et son temps de jeu" width="860" />
</p>

## Sources

La recherche part au démarrage, quand un disque est branché ou débranché, et
sur demande. Chaque source se coupe dans Jeux › Réglages.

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

Un jeu peut aussi recevoir son propre raccourci clavier, dans sa fiche : il le
lance sans ouvrir Atelier.

## Lanceur plein écran

Ctrl + Alt + G (raccourci modifiable dans Réglages) floute l'écran où se
trouve la souris et y pose la bibliothèque, en Liste, Grille ou Carrousel.
Tout se fait au clavier : les flèches pour choisir, Entrée pour lancer par le
launcher, Maj + Entrée pour le jeu seul, F pour les favoris, Échap pour
fermer. Le bas de l'écran rappelle ces touches, dessinées en touches de
clavier ; un clic sur un rappel fait la même chose que la touche.

<p align="center">
  <img src="../../../docs/images/lanceur.jpg" alt="Lanceur en grille : les jaquettes des jeux sur la bannière floutée du jeu choisi, les touches rappelées en bas" width="860" />
</p>

## Widgets du bureau

Trois widgets se posent sur le bureau, sans fenêtre ni carte, depuis Jeux ›
Réglages, chacun en plusieurs formes avec son aperçu. Hors de leurs zones
cliquables, les clics passent au bureau.

- Jeux : les jeux installés, favoris d'abord, puis par dernière partie, en Étagère, Vedette,
  Colonne ou Tuiles.
- Média : ce qui joue en ce moment (musique, vidéo, direct), lu dans les
  contrôles multimédias de Windows, avec lecture, pause, piste précédente et
  suivante.
  Formes Barre, Pile ou Disque.
- Île : une barre accrochée au bord de l'écran (Rail, Haut ou Bulle) qui
  ouvre des panneaux : jeux, média, volume de chaque application, réseau,
  temps d'écran du jour, capture d'écran et alimentation. Les boutons
  d'alimentation demandent un second clic.

<p align="center">
  <img src="../../../docs/images/bureau-jeux.png" alt="L'Île en Rail, panneau du volume ouvert, le widget Jeux en Étagère et le widget Média en Barre" width="860" />
</p>

La page Jeux › Réglages montre chaque forme en aperçu avant de la choisir.

<p align="center">
  <img src="../../../docs/images/jeux-reglages.png" alt="Page Réglages du module Jeux : les formes du lanceur et des widgets, avec leurs aperçus" width="860" />
</p>

## Temps d'écran

Les processus du launcher et ceux du jeu sont comptés à part, à partir des
relevés du module Temps d'écran. Une règle est un nom de programme
(`jeu.exe`), un chemin complet, ou un dossier suivi de `\*`. Un réglage
global décide si le temps passé dans le launcher compte dans le temps de jeu.

Un budget quotidien se pose dans la fiche d'un jeu. C'est un budget de groupe
du Temps d'écran : il additionne les processus du jeu, et ceux du launcher si
le réglage le veut, et paraît dans Temps d'écran › Budgets sous le nom du jeu.

## Invocations

La page Invocations apparaît dès qu’Atelier détecte un jeu compatible
ou conserve déjà un historique. On y accède aussi depuis la fiche du
jeu. Les icônes en haut de la page servent à changer de jeu.

Dans Genshin Impact, ouvrez Vœux puis Historique. Une fois la liste affichée,
cliquez sur « Récupérer les vœux » dans Atelier. Atelier lit le lien dans le
cache du jeu et interroge directement HoYoverse. Si le lien a expiré, ouvrez
à nouveau l’historique dans le jeu. Le menu de la page accepte aussi un lien
collé.

Dans la version mondiale de Wuthering Waves, ouvrez l’historique des tirages.
Une fois la liste affichée, cliquez sur « Récupérer les tirages » dans Atelier.
Atelier retrouve le lien dans le journal du jeu et lit les treize types de
bannières auprès de Kuro.

Dans Arknights: Endfield, ouvrez « Détail du recrutement » puis « Historique
des recrutements ». Une fois la liste affichée, cliquez dans Atelier sur
« Récupérer les tirages » puis « Depuis le jeu ». Atelier retrouve le lien
dans le cache du jeu. Si vous avez déjà l’adresse, choisissez « Coller un lien ».

Pour récupérer les tirages sans lancer Endfield, choisissez « Avec SKPORT ».
La fenêtre de connexion utilise un profil WebView2 séparé. Dans les deux cas,
Atelier interroge directement Gryphline. Le journal et les exports ne
contiennent ni le lien d’Endfield ni le jeton du compte.

Les tirages offerts figurent dans l’historique sans modifier la pity.
Le compteur des 6 étoiles se reporte entre les bannières limitées. Celui
de la vedette repart à zéro à chaque nouvelle bannière. Pour les armes,
Atelier compte les lots de dix par bannière. Les heures sont en UTC.

Cliquez sur le nom de la bannière à droite des icônes de jeu pour en changer.
Chaque bannière jouée affiche le dernier objet de rang maximal ou, à
défaut, la dernière récompense. Le nombre de tirages et la pity figurent
sous son nom. Sous le grand portrait, « Historique » ouvre la liste complète
et « Par mois » affiche le graphique.

Chaque bannière affiche les tirages par mois et les objets obtenus. On peut
filtrer la liste par nom ou par nombre d’étoiles. La pity compte les tirages
depuis le dernier objet du même rang. Dans Wuthering Waves, un 5 étoiles
remet aussi à zéro le compteur des 4 étoiles. Si le précédent manque, Atelier indique
« au moins » et exclut ce résultat de la moyenne. Pour estimer les résultats
des 50/50 et des 75/25, Atelier utilise la liste des objets de la bannière
permanente. Une arme permanente en vedette peut donc fausser le résultat.

Atelier conserve les tirages que le jeu ne renvoie plus. Avant la première
modification du jour, il copie l’historique dans `backups` (jusqu’à trente
copies par compte). La rubrique « Demandes » garde la trace des récupérations
et des imports. Windows chiffre les liens, qui restent consultables après
expiration.

Dans le menu « Autres actions », choisissez « Importer un fichier ». Pour
Wuthering Waves, Atelier lit les sauvegardes JSON de WuWa Tracker contenant
la liste `pulls` et les réponses de Kuro regroupées par bannière dans
`banners`. Les tirages identiques d’une même seconde gardent leur place.
Pour Genshin Impact, Atelier accepte les sauvegardes du compte principal
de paimon.moe et les fichiers UIGF (versions 2 à 4).

Tous les jeux compatibles proposent l’import et l’export au format Atelier. Genshin
Impact propose aussi l’export UIGF 4. Chaque export contient les tirages
du compte sélectionné. Les liens restent sur le PC.

Pour ajouter un jeu, implémenter le trait `Provider` de `pulls/provider.rs`
et inscrire le fournisseur dans `PROVIDERS`. La page et le stockage sont
communs aux jeux, tout comme le calcul de la pity et le journal.

## Images

Jaquette, bannière, logo et icône viennent, dans l'ordre :

1. du cache de Steam (`appcache\librarycache`), sans téléchargement ;
2. de HoYoPlay pour ses jeux ;
3. du magasin Steam, recherché par le nom du jeu, sans compte ni clé ;
4. du catalogue du Microsoft Store, pour les jeux Xbox, retrouvés par leur
   paquet ;
5. de l'Epic Games Store, recherché par le nom du jeu, sans compte ni clé ;
6. du site officiel du jeu (son image `og:image`), pour quelques jeux connus
   absents des magasins, listés dans `art_stores.rs` ;
7. de SteamGridDB, avec la clé personnelle de l'utilisateur (gratuite, à coller
   dans Réglages), pour les jeux absents de Steam ;
8. de l'icône du programme, sur laquelle la jaquette est composée.

Chaque image garde sa source, affichée sous elle dans la fiche du jeu. Les
images restent dans le dossier du module et sont cherchées à nouveau au bout de
sept jours ; une recherche qui ne trouve rien garde l'ancienne image.

Le cadenas sous une image la verrouille : une recherche ne la remplace plus.
Une image choisie à la main est verrouillée d'office. « Chercher à nouveau »,
dans la fiche, relance la recherche d'un jeu ; « Mettre à jour les images »,
dans la bibliothèque et dans Réglages, celle de tous les jeux.

## Données

Dans le dossier du module : `config.json` (réglages), `detected.json` (la
dernière recherche), `library.json` (les modifications faites à la main et
les fiches retirées), `played.json` (dernier lancement par jeu), `art.json`
et le dossier `images`. Dans `pulls` : `accounts` (un historique par compte),
`backups`, `requests.json` (les demandes) et un catalogue d'objets par jeu.
