# Utiliser Atelier

[Retour au README](../README.md) · [English](usage.en.md)

## Premier lancement

Au premier lancement, Atelier demande quel set de modules activer. Standard
réunit les modules d'usage courant, pour suivre et entretenir le PC. Streamer
garde ceux qui servent pendant un live : Système, Performances, Jeux et
Synthèse vocale. « Choisir les modules un par un » part d'un set et laisse
cocher le reste.

Un set ne fait que précocher : chaque module s'allume ou s'éteint ensuite dans
Réglages › Modules, et « Changer de set » y rouvre le même écran. Atelier
redémarre une fois, puis la fenêtre s'ouvre sur l'accueil, garni des widgets
des modules choisis. Ensuite, Atelier reste dans la zone de notification :

- **clic gauche** sur l'icône : ouvrir Atelier ;
- **clic droit** : afficher ou masquer les widgets du bureau, démarrage avec
  Windows, quitter.

Relancer `atelier.exe` alors qu'il tourne déjà ouvre simplement sa fenêtre.

> Windows SmartScreen peut avertir au premier lancement : l'exécutable n'est
> pas signé, et l'avertissement indique « Éditeur inconnu ».
> *Informations complémentaires*, puis *Exécuter quand même*. Les propriétés
> du fichier et les Paramètres de Windows nomment l'éditeur : Ascencia.

L'option « Lancer Atelier à l'ouverture de session » est cochée par défaut
dans l'installateur : le temps d'écran n'est compté que pendant qu'Atelier
tourne.

## Les widgets

Les widgets existent en quatre tailles. Ils se réorganisent par
glisser-déposer, et chacun peut s'épingler sur le bureau, où il se déplace en
le saisissant par son titre. Les notifications apparaissent dans le coin de
l'écran, sans prendre le focus, et repartent seules au bout de 12 secondes ;
l'anneau autour de la croix montre le temps qui reste, et le survol l'arrête.
Seule la fermeture d'une application par un budget reste jusqu'à la fin de
son compte à rebours.

<p align="center">
  <img src="images/bureau.png" alt="Widgets épinglés sur le bureau et notification de budget" width="860" />
</p>

| Action | Où |
| --- | --- |
| Ajouter un widget | Accueil, bouton **Ajouter un widget** |
| Changer sa taille | Menu du widget (bouton à trois points) |
| Réorganiser la grille | Accueil, bouton **Organiser**, puis glisser-déposer |
| Épingler sur le bureau | Menu du widget, **Épingler sur le bureau** |
| Déplacer un widget du bureau | Le saisir par son titre |
| Le garder au-dessus des fenêtres | Clic droit sur le widget, **Toujours au premier plan** |
| Masquer tous les widgets du bureau | Clic droit sur l'icône de notification |

Une case de la grille mesure 196 pixels ; les tailles couvrent une case, deux
cases côte à côte, un carré de quatre cases, ou une bande de quatre cases. Un
widget a les mêmes dimensions sur l'accueil et sur le bureau.

## Apparence et modules

Les choix d'apparence, dans les Réglages :

| Réglage | Choix |
| --- | --- |
| Thème | comme Windows, clair ou sombre |
| Palette | Atelier, Ardoise ou Prune, chacune en clair et en sombre |
| Icônes | Solar, Lucide, Phosphor ou Hugeicons, appliquées partout |

La carte Modules active ou désactive chaque module. Un module désactivé ne
démarre pas : aucun suivi, aucune page, aucun widget. Ses données et ses
widgets restent en place pour son retour. Le choix s'applique au redémarrage
suivant, que la page propose.

## Lanceur de jeux

Ctrl + Alt + G ouvre la bibliothèque du module Jeux en plein écran, par-dessus
le jeu ou l'application devant. Le raccourci se change dans Jeux › Réglages,
avec la forme du lanceur (Liste, Grille ou Carrousel) et celle des trois
widgets du bureau (Jeux, Média, Île). Le détail est dans le
[README du module](../src/modules/games/README.md).

## Ce qui sort de l'ordinateur

Aucune mesure, aucun historique n'est envoyé. Seuls sortent :

- la vérification des mises à jour, une lecture de la page des versions sur GitHub, qui se coupe dans les Réglages ;
- à la demande, le texte confié à la synthèse vocale, et sa traduction ;
- le ping du module Performances, quand on lui donne un serveur à viser (par défaut, il vise la box et reste sur le réseau local) ;
- les images des jeux du module Jeux : la liste des jeux de HoYoPlay et ses images, lue sur le serveur de HoYoverse, puis, quand ni le cache de Steam ni HoYoPlay n'en ont une, la recherche par le nom du jeu sur le magasin Steam et l'Epic Games Store, la fiche du jeu dans le catalogue du Microsoft Store (pour un jeu Xbox) et, pour quelques jeux connus, la page d'accueil de leur site officiel ; ces recherches reviennent chaque semaine pour les images non verrouillées ;
- la recherche sur SteamGridDB, par le nom du jeu, seulement si une clé personnelle a été collée dans Jeux › Réglages ;
- dans Jeux › Invocations, le lien d’accès à l’historique des vœux de Genshin Impact, quand vous lancez une récupération. Seul HoYoverse reçoit ce lien. Atelier charge le catalogue et les images des objets depuis `gi.yatta.moe`, puis `enka.network` si une image manque. Ces deux sites ne reçoivent aucun identifiant de compte ;
- pour Wuthering Waves, les paramètres du lien d’historique, envoyés uniquement à `gmserver-api.aki-game2.net` quand vous lancez la récupération. Atelier charge le catalogue et les illustrations depuis `api-v2.encore.moe` sans transmettre de lien ni d’identifiant de joueur ;
- les messages à l'assistant, s'il est activé : la conversation et ce dont il a besoin pour répondre (noms d'applications, durées, processus) partent au service choisi, Claude ou Codex. Désactivé, il n'envoie rien.
- le module Twitch, s'il est allumé (il ne l'est que dans le set Streamer) et une fois la chaîne connectée : la connexion et le renouvellement du jeton passent par `id.twitch.tv`, le chat arrive par `eventsub.wss.twitch.tv` et les réponses partent par `api.twitch.tv`. Le jeton reste chiffré sur l'ordinateur, et les messages du chat ne sont pas enregistrés. Pour le song request, le texte d’une demande (lien ou mots) part vers `www.youtube.com`, qui vérifie la vidéo (oEmbed) et lit les playlists, et vers `music.youtube.com` pour la recherche ; un lien Spotify est lu sur `open.spotify.com`. Les pochettes viennent une seule fois de `i.ytimg.com`, `yt3.googleusercontent.com`, `i.scdn.co` ou `image-cdn-ak.spotifycdn.com`, puis restent dans le dossier du module. Les thèmes Bulle, Nuit, Néon et Arcade des habillages font charger leur police à OBS chez Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) ; le CSS écrit par l'utilisateur peut appeler d'autres adresses, qu'OBS charge alors.

## Mises à jour

Atelier consulte la page des versions sur GitHub une minute après son
lancement, puis toutes les 12 heures. Quand une version plus récente existe,
une notification propose de l'installer :

1. l'installateur de la nouvelle version est téléchargé, puis comparé à son
   empreinte publiée (`SHA256SUMS.txt`) : au moindre écart, rien n'est lancé ;
2. il s'exécute sans fenêtre, Atelier se ferme le temps de la copie ;
3. l'installateur relance Atelier, qui confirme la nouvelle version.

Les données ne sont pas touchées. Dans **Réglages**, la carte *Mises à jour*
montre la version en cours, vérifie à la demande et coupe la vérification
automatique. Une copie portable est seulement prévenue : il suffit de
remplacer `atelier.exe` par celui de la nouvelle archive.

## Ligne de commande

| Option | Effet |
| --- | --- |
| *(aucune)* | Mode résident, ou ouverture de la fenêtre si Atelier tourne déjà |
| `--show` | Ouvre la fenêtre principale dès le démarrage |
| `--open <page>` | Ouvre une page : `home`, `settings`, `screen-time/budgets`… |
| `--install` / `--uninstall` | Installation locale et raccourci du menu Démarrer |
| `--data-dir` | Affiche le dossier des données |

## Données

```
%APPDATA%\atelier\
  layout.json                    widgets de l'accueil et du bureau
  appearance.json                thème, palette, jeu d'icônes
  modules.json                   modules désactivés
  update.json                    vérification des mises à jour
  atelier.log                    journal
  webview\                       profil du moteur de rendu
  modules\screen-time\
    config.json                  réglages et budgets
    apps.json                    applications connues (nom, chemin, icône)
    days\AAAA-MM-JJ.json         une journée d'utilisation
  modules\system\
    config.json                  notifications, applications ignorées
  modules\performance\
    config.json                  notifications, serveur visé par le ping
  modules\storage\
    config.json                  dossiers de projets, projets ignorés
  modules\speech\
    config.json                  raccourci, ouverture dans Edge, réglages de lecture
  modules\assistant\
    config.json                  service choisi, mascotte, clés d'API chiffrées par Windows
    conversation.json            la conversation en cours
  modules\games\
    config.json                  apparence, raccourci du lanceur, sources, clé SteamGridDB
    detected.json                la dernière recherche de jeux
    library.json                 fiches modifiées à la main, fiches retirées
    played.json                  dernier lancement de chaque jeu
    art.json, images\            jaquettes, bannières, logos et icônes
    pulls\                       invocations par compte, copies datées, demandes
```

**Mode portable** : si un dossier `data` existe à côté de l'exécutable, tout y
est rangé à la place. L'archive portable est livrée avec ce dossier.
