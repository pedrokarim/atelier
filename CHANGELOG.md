# Journal des modifications

Toutes les évolutions notables d'Atelier sont consignées ici. Le format suit
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), et les versions
respectent le [versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

## [0.10.0] - 2027-01-02

### Ajouté

- Dans Jeux › Invocations, collez un code SPT1 pour récupérer les révélations de Silver Palace. Atelier lit chaque bannière du code et conserve les bannières vides. Si une bannière échoue, les autres restent disponibles.
- Un [catalogue local facultatif](scripts/silver/README.md) permet d’afficher les portraits des personnages et les images des mobiles dans l’historique de Silver Palace.

### Corrigé

- Atelier reconnaît PowerShell 7 installé depuis le Microsoft Store. Le bouton de lancement indique quand le script est en cours et Atelier signale les erreurs à la fin de son exécution.

## [0.9.0] - 2027-01-01

### Ajouté

- Dans Jeux > Invocations, importez une sauvegarde JSON de Silver Palace pour consulter l’historique de vos révélations.
- Chaque jeu peut garder son propre raccourci PowerShell. Cliquez sur l’icône de dossier pour choisir un fichier `.ps1`, puis sur « Lancer le script » pour l’exécuter.

## [0.8.0] - 2026-12-24

### Ajouté

- Dans Jeux › Invocations, Atelier récupère les tirages d’Arknights: Endfield
  depuis le jeu, avec un lien collé ou via SKPORT. Les tirages offerts
  restent visibles sans modifier la pity.
  Chaque bannière d’armes a son compteur de lots de dix.

- Dans Jeux › Invocations, Wuthering Waves rejoint Genshin Impact. Atelier
  retrouve le lien dans le journal du jeu et interroge Kuro pour chaque
  bannière. L’import de WuWa Tracker conserve les tirages plus anciens.
  Le compteur des 4 étoiles repart à zéro après un 4 ou un 5 étoiles.
  Les deux jeux reprennent les icônes de la bibliothèque. Le choix de la
  bannière affiche la dernière récompense 5 étoiles et la pity de chacune.

- Au premier lancement, Atelier demande quel set de modules activer :
  Standard, ou Streamer (Système, Performances, Jeux et Synthèse vocale). Un
  set ne fait que précocher des modules ; chacun s'allume ou s'éteint ensuite
  dans Réglages › Modules, où « Changer de set » rouvre le même écran.

- Module Twitch, dans le set Streamer : le song request du chat, joué dans
  OBS. La chaîne se connecte par code d'appareil (jeton chiffré par Windows),
  le chat arrive par EventSub. `!sr` accepte un lien YouTube, des mots
  cherchés sur YouTube Music ou un lien Spotify, joué par sa version YouTube.
  Les demandes passent avant la playlist active, qui reprend au début une fois
  finie. Les playlists s'importent de YouTube ou de Spotify, l'historique se
  lit live par live. La page Règles règle l'entrée des demandes, les doublons,
  les durées, les limites par rang et les listes noires ; chaque commande y
  a son nom et ses droits. Deux widgets, et deux habillages pour OBS : le
  titre en cours, les titres à suivre.
- Twitch, page Habillages : un catalogue de sept thèmes pour les cartes
  d'OBS, et des réglages pour chaque carte (place, taille, ce qu'elle montre).
  On peut y coller son propre CSS ; le bouton « Copier la demande pour une
  IA » prépare le texte à donner à une IA de discussion, qui décrit les deux
  cartes et ce qu'elle peut y changer. OBS suit chaque changement sans
  recharger la source.

- Dans Jeux, la page Invocations récupère les vœux de Genshin Impact et
  garde ceux que le jeu efface au bout d’un an. Chaque bannière affiche la
  pity en cours, les résultats des 50/50 et les objets obtenus avec leurs
  illustrations. Le journal garde le lien de chaque demande, chiffré par
  Windows. Atelier peut importer les sauvegardes de paimon.moe et lire ou
  écrire des fichiers UIGF et Atelier.

### Modifié

- Un module ajouté par une mise à jour ne s'allume plus chez tout le monde :
  seulement chez ceux dont le set le contient. Les installations existantes
  gardent leurs modules et passent au set Standard.

## [0.7.2] - 2026-12-14

### Ajouté

- Trois nouvelles sources d'images pour les jeux, sans compte ni clé :
  le catalogue du Microsoft Store (Minecraft et les autres jeux Xbox), l'Epic
  Games Store (Silver Palace, Mongil : Star Dive, Genshin Impact) et le
  site officiel de quelques jeux absents des magasins (Azur Promilia).
- Un cadenas sous chaque image de la fiche d'un jeu. Verrouillée, l'image ne
  change plus ; une image choisie à la main est verrouillée d'office, et
  celles choisies avant cette version le sont au premier démarrage.
- « Mettre à jour les images » dans la bibliothèque et dans Réglages, et
  « Chercher à nouveau » en haut des images de la fiche. L'icône du bouton
  tourne tant que la recherche dure.

### Modifié

- Les images non verrouillées sont cherchées à nouveau au bout de sept
  jours, même si Atelier reste ouvert. Une recherche qui ne trouve rien garde
  l'ancienne image : avant, « Chercher à nouveau » effaçait d'abord toutes
  les images du jeu, y compris celles choisies à la main.
- Réglages affiche la date de la dernière mise à jour des images.

## [0.7.1] - 2026-12-14

### Corrigé

- Dans la fiche d'un jeu, le menu d'une image (jaquette, bannière, logo,
  icône) et la fenêtre « Retirer de la bibliothèque » s'ouvraient
  derrière la fiche, invisibles. Les menus et les fenêtres passent
  maintenant devant les fiches, et un menu reste dans la fiche qui l'a
  ouvert.
- La recherche d'images sur le magasin Steam ne trouvait un jeu que sous
  son nom exact. Elle reconnaît maintenant un nom collé (« SevenDeadlySins
  Origin »), un « The » en tête et le sous-titre du premier résultat
  (« NTE » pour « NTE: Neverness to Everness »). La source affichée
  devient celle de l'image trouvée, et non plus « Icône du programme ».

## [0.7.0] - 2026-12-14

Pas encore essayé en conditions réelles, seulement sur les données de
démonstration : une vraie clé SteamGridDB, la capture d'écran et les
boutons d'alimentation de l'Île, le volume d'une application réglé de bout
en bout, l'Île accrochée au bord gauche, les écrans à mise à l'échelle et
les configurations à plusieurs moniteurs, le lancement d'un jeu depuis le
lanceur ou les widgets. Un défaut sur l'un de ces points se signale dans
les issues du dépôt.

### Ajouté

- Jeux : le lanceur plein écran (Ctrl + Alt + G, modifiable). Il floute
  l'écran où se trouve la souris et y pose la bibliothèque en Liste, Grille
  ou Carrousel, pilotée au clavier.
- Jeux : trois widgets posés sur le bureau, sans fenêtre ni carte. Jeux
  montre les jeux installés en Étagère, Vedette, Colonne ou Tuiles. Média
  montre ce qui joue (musique, vidéo, direct) avec ses boutons de lecture.
  Île est une barre accrochée au bord de l'écran qui ouvre des panneaux :
  jeux, média, volume de chaque application, réseau, temps d'écran du jour,
  capture d'écran et alimentation. Hors de leurs zones cliquables, les clics
  passent au bureau.
- Jeux : une page Réglages pour l'apparence du lanceur et des widgets, avec
  un aperçu de chaque forme, le raccourci du lanceur et les sources de
  détection et d'images.
- Jeux : un raccourci clavier et un budget quotidien par jeu, dans sa
  fiche. Le budget additionne les processus du jeu (et de son launcher si le
  réglage le veut) et paraît dans Temps d'écran › Budgets.
- Jeux : les images de SteamGridDB pour les jeux absents de Steam, avec une
  clé personnelle gratuite collée dans Réglages.

### Modifié

- Les toasts entrent et sortent avec un mouvement visible : ils montent du
  bord, leur icône apparaît après le texte, une coche se trace, et la
  fermeture descend en accélérant. Les notifications du bureau en profitent.
- Les lignes de réglages ont la même allure dans les Réglages d'Atelier et
  dans ceux de chaque module.
- Des transitions là où l'interface changeait d'un coup. Un widget retiré
  de l'accueil se replie et les autres viennent prendre sa place ; un widget
  ajouté apparaît à l'endroit où il se pose. Une recherche ou un filtre
  efface les lignes écartées pendant que les autres remontent (Processus,
  Applications, bibliothèque des jeux). Les menus et le bouton de
  l'assistant repartent comme ils sont venus. Un changement de palette ou
  d'icônes passe en fondu. La coche « Enregistré » se trace partout de la
  même façon. Les boutons ronds s'enfoncent sous le clic.

- Les raccourcis du lanceur plein écran sont dessinés en touches de
  clavier, leur symbole dessus (flèches, retour, Maj), suivies de ce
  qu'elles font. Les flèches suivent l'affichage, en T inversé pour la
  grille. La touche dessinée s'enfonce quand on presse la vraie, et un clic
  sur un rappel fait la même chose. Le widget Jeux, l'Île et la fiche d'un
  jeu montrent leurs raccourcis de la même façon.

### Corrigé

- Dans le lanceur en liste, un nom de launcher long poussait le bouton de
  l'éclair hors de l'écran, coupé net. Le nom se coupe désormais, entier
  au survol, et la goutte relie les deux boutons sans cran.
- La pastille de l'entrée active, dans la barre latérale, masquait le nom
  de la page pendant qu'elle glissait vers elle.
- Pour les contributeurs : plus aucun fichier d'interface ne dépasse
  400 lignes, et `cargo test` n'admet plus d'exception.

## [0.6.0] - 2026-12-13

### Ajouté

- Module Jeux : la bibliothèque des jeux et logiciels du PC, trouvés dans
  Steam, Epic Games, GOG, Ubisoft Connect, Rockstar, Riot, Amazon Games,
  HoYoPlay et le Microsoft Store, dans une table de launchers connus, et sur
  les disques par le moteur du jeu (Unity, Unreal, Godot, GameMaker, Ren'Py,
  RPG Maker). Un jeu se lance par son launcher ou directement, compte son
  temps de jeu à partir du Temps d'écran, et reçoit sa jaquette du cache de
  Steam, de HoYoPlay ou du magasin Steam. Un jeu installé sur un disque
  débranché reste dans la liste, marqué comme tel. Le module n'a encore que
  la page Bibliothèque : le lanceur plein écran (Ctrl + Alt + G), les
  widgets Jeux, Média et Île et le choix de leur apparence viennent dans la
  version suivante.

### Modifié

- Les notifications du bureau ont l'allure des toasts de la fenêtre
  principale : posées en bas à droite dans une fenêtre transparente, elles
  s'empilent, se déplient au survol et gardent leurs boutons.
- Pour les contributeurs : l'interface est rangée en fichiers courts. Chaque
  module a son dossier `ui/modules/<id>/`, avec ses styles dans des `.css` ;
  le noyau est dans `ui/core/`, la fenêtre principale dans `ui/shell/`.
  `cargo test` refuse un fichier de plus de 400 lignes et un fichier de
  module oublié dans `script()` ou `style()`. La règle des numéros de
  version est écrite dans le guide de contribution.

### Corrigé

- La pile de toasts ne monte et ne redescend plus en boucle quand la souris
  s'arrête sur le bord d'un toast rangé derrière un autre.
- La pile dépliée ne se replie plus dès que la souris frôle son bord haut :
  sa zone de survol déborde de quelques pixels.

## [0.5.0] - 2026-12-13

### Ajouté

- Module Assistant : piloter Atelier en langage courant, par Claude Code,
  Codex, l'API d'Anthropic ou celle d'OpenAI. Il lit le temps d'écran, la
  mémoire, les processus, les performances et les disques, crée ou prolonge
  un budget, arrête un processus, réorganise l'accueil et ouvre une page.
  Chaque modification demande une confirmation (un arrêt de processus,
  toujours), et le réglage Lecture seule coupe tout ce qui n'est pas une
  lecture. Désactivé au premier lancement, il n'envoie alors rien. Les clés
  d'API sont chiffrées par Windows. La conversation s'ouvre aussi dans un
  panneau latéral, depuis un bouton présent sur chaque page, et sa mascotte
  se choisit dans ses réglages.
- Réglages d'apparence : le thème (comme Windows, clair ou sombre), trois
  palettes (Atelier, Ardoise, Prune) et quatre jeux d'icônes (Solar, Lucide,
  Phosphor, Hugeicons).
- Réglages › Modules : chaque module s'active ou se désactive. Désactivé, il
  ne démarre pas ; ses données et ses widgets restent pour son retour.
- Les logos de 90 marques de matériel (processeurs, cartes graphiques,
  disques, écrans, cartes réseau et son, fabricants d'ordinateurs),
  reconnus dans les noms que Windows donne aux puces et aux écrans, et
  ceux des outils dont le module Stockage vide les caches. Chaque logo vient
  du fichier officiel de la marque ou de Simple Icons, avec sa source en tête
  de `ui/vendor/hardware-vendors.js` et `ui/vendor/brands.js`.

### Modifié

- Nouvelle présentation de toute l'application : barre latérale flottante,
  barre de titre dessinée par la page, cartes en relief, grands chiffres qui
  roulent quand ils changent, courbes qui défilent, listes qui se réordonnent
  en glissant. Tout mouvement s'arrête avec « réduire les animations » de
  Windows.
- Temps d'écran : les cinq pages et les six widgets sont redessinés. Le
  détail d'une application s'ouvre sous sa ligne, dans la page Applications ;
  la page Journée montre « Hier » pour la veille.
- Système : la mémoire et les processus tiennent sur une seule page,
  Processus, avec le processeur et sa courbe des 90 dernières secondes. Le
  widget Ce qui encombre devient Processus à traiter.
- Stockage : une seule page, Espace disque, avec trois vues (Vue d'ensemble,
  Dossiers lourds, Projets). Les anciennes adresses mènent à la bonne vue.
- Performances : les pages En direct et Matériel et les six widgets sont
  redessinés ; chaque disque a sa bande d'activité.
- Synthèse vocale : la page Lecture montre une onde pendant la lecture.
- Les toasts s'empilent en bas à droite, à la manière de Sonner : le plus
  récent devant, la pile se déplie au survol. Chacun se ferme seul (4 s, 7 s
  pour une erreur), avec un anneau qui montre le temps restant, et se ferme
  aussi à la croix ou d'un glissé vers la droite.
- Les notifications du bureau sans durée prévue repartent seules au bout de
  12 s, avec le même anneau ; le survol arrête le compte. Seule la fermeture
  d'une application par un budget reste jusqu'à la fin de son compte à
  rebours.
- Les cases de l'accueil passent de 172 à 196 pixels.
- Le README tient sur un écran : chaque module a sa page dans son dossier
  (`src/modules/<module>/README.md`), l'usage est dans `docs/usage.md`,
  l'audit dans `scripts/audit/README.md` et l'organisation du code dans
  `CONTRIBUTING.md`. Le README et la documentation existent aussi en anglais.
- Les captures du README sont refaites sur une vitrine (applications connues,
  durées inventées) par `scripts/audit/screenshots.py`, en thème sombre, avec
  une image de l'accueil en thème clair.

### Corrigé

- Des toasts pouvaient rester affichés indéfiniment : leur départ attendait
  la fin d'une animation, qui ne finit pas quand la fenêtre ne se dessine
  plus.
- La page de l'application dépassait 2 Mo, la taille que WebView2 accepte
  pour une page passée d'un bloc : la fenêtre ne s'ouvrait plus. Les pages
  passent maintenant par un protocole interne, sans limite de taille.
- Le widget Mémoire était coupé sur l'accueil.
- La dernière entrée du menu latéral, quand il défile, était coupée net :
  elle s'efface en fondu, et le menu défile jusqu'à la page ouverte.

## [0.4.0] - 2026-12-12

### Ajouté

- Module Performances : ce qui freine l'ordinateur pendant un jeu, mesuré
  chaque seconde sans droits d'administrateur.
  - Page En direct : la liste de ce qui freine (carte graphique bridée, pilote
    graphique installé sans redémarrage, chaleur, puce intégrée saturée,
    processeur freiné, batterie, ping, disque occupé, écran réglé sous sa
    fréquence maximale), puis la carte graphique, le processeur, le réseau et
    les disques avec leurs courbes des deux dernières minutes.
  - Page Matériel : chaque puce graphique avec les programmes qui s'en servent
    et la date d'installation de son pilote, les écrans, l'alimentation, et le
    serveur visé par le ping (la box par défaut).
  - Une carte NVIDIA n'est interrogée que si un programme s'en sert ou qu'une
    page du module est ouverte : la lire réveillerait la carte d'un portable.
  - Une notification quand la carte est bridée ou qu'un pilote graphique
    attend un redémarrage.
  - Widgets Ce qui freine, Carte graphique, Processeur, Ping, Disques et En
    jeu, une bande à garder au premier plan par-dessus un jeu.
- Module Stockage : ce qui remplit le disque, et ce qui peut partir. Les
  tailles sont la place occupée sur le disque (fichiers clairsemés et compressés
  compris), sans suivre les jonctions.
  - Page Espace disque : place libre de chaque disque, emplacements qui se
    vident sans perte (caches de shaders et de paquets, fichiers temporaires
    de plus de 7 jours, copies de plantage, corbeille…), et gros fichiers à
    connaître (disques virtuels de WSL et de Docker, émulateurs Android,
    fichier d'hibernation).
  - Page Projets : dossiers de build (`node_modules`, `.next`, `target`…)
    sous les dossiers de projets, proposés seulement si le fichier de leur
    projet est à côté. Git est consulté avant chaque suppression : un dossier
    qui contient un fichier suivi reste en place.
  - Page Dossiers lourds : un disque ou un dossier mesuré sur plusieurs fils,
    puis parcouru de dossier en dossier.
  - Widgets Espace disque et À vider.

### Modifié

- Le format des tailles, `pageHead` et `fitRows` sont écrits une fois dans
  `ui/core.js` ; les modules Temps d'écran, Système et Synthèse vocale en
  avaient chacun leur copie.
- L'audit de mise en page balaie les largeurs de 860 à 1440 pixels sur
  chaque page (cinq tailles fixes auparavant), ne capture que les écrans en
  défaut, et se limite au module touché avec `--module`. Il signale aussi
  les textes écrasés, les textes qui sortent de leur boîte et le contraste
  insuffisant. L'application entière passe en 4 minutes, contre 18.

### Corrigé

- En fenêtre étroite, l'en-tête des pages réduisait la phrase sous le titre
  à un mot par ligne (Processus) : les actions passent désormais sous le
  titre quand la place manque.
- Historique et Journée : le grand total débordait sur la colonne voisine
  sous 950 pixels de large.
- Dans les classements, la seconde ligne d'un nom trop long finit désormais par
  des points de suspension ; elle était coupée net.
- Une notification pouvait rester affichée sans que « Fermer » ni ses boutons
  n'agissent. Deux notifications arrivées coup sur coup (au démarrage, les
  deux raccourcis de la synthèse vocale refusés par Windows) laissaient la
  fenêtre sur la première pendant qu'Atelier croyait afficher la seconde. La
  fenêtre demande maintenant à Atelier, une fois chargée, quelle notification
  afficher, et se redessine à chaque fermeture. Le son ne retentit plus qu'à
  l'arrivée d'une notification, plus à la réapparition de la suivante.

## [0.3.2] - 2026-11-01

### Ajouté

- Synthèse vocale : un second raccourci (`Ctrl+Alt+T` par défaut) traduit le
  presse-papiers avant de le lire. La langue d'origine est détectée, la langue
  cible se règle (français par défaut) et la voix suit cette langue. Boutons
  *Traduire et lire* sur la page Lecture. La traduction passe par MyMemory,
  service gratuit et sans compte, limité à environ 5 000 caractères par jour.

### Corrigé

- Synthèse vocale : le raccourci ouvrait une fenêtre par lecture alors que la
  PWA Just Tools était installée. Atelier passe une fois pour toutes sur la
  PWA quand elle existe : le texte arrive dans sa fenêtre déjà ouverte.
- Synthèse vocale : la détection de la PWA retenait une application
  désinstallée, dont Edge laisse l'icône sur le disque, et manquait la vraie.
  Un identifiant périmé est désormais remplacé au démarrage, et un identifiant
  inconnu retombe sur la fenêtre applicative au lieu de ne rien lire.

## [0.3.1] - 2026-10-29

### Ajouté

- Mises à jour : Atelier vérifie la page des versions sur GitHub (au
  démarrage, puis toutes les 12 heures) et propose la nouvelle version par
  une notification. L'installateur est téléchargé, vérifié par son empreinte
  SHA-256, exécuté sans fenêtre, puis Atelier est relancé. Carte
  *Mises à jour* dans les réglages : version en cours, vérification à la
  demande, vérification automatique désactivable.
- L'exécutable nomme son éditeur, Ascencia, dans ses propriétés.

### Modifié

- Barre latérale : les titres de groupe (Temps d'écran, Système…) ne se
  confondent plus avec les liens. Ils sont plus petits, plus discrets et
  séparés par un filet ; les liens passent en couleur de texte pleine.

## [0.3.0] - 2026-10-29

### Ajouté

- Module **Synthèse vocale** : un raccourci global (Ctrl+Alt+S par défaut)
  envoie le presse-papiers vers la synthèse vocale de Just Tools, ouverte
  dans Edge, qui démarre la lecture toute seule. Il remplace le programme
  autonome `tts-hotkey`.
  - Mêmes réglages que l'ancien programme : raccourci capturé au clavier,
    mode d'ouverture (fenêtre applicative, PWA installée, onglet), débit,
    hauteur, volume, voix, langue, traitement du texte, déblocage de la
    lecture automatique par une frappe F24.
  - Au premier lancement, les réglages de `tts-hotkey` sont repris. S'il est
    encore installé, la page **Lecture** le signale et propose de le
    retirer : arrêt, installation, raccourci du menu Démarrer et démarrage
    automatique.
  - Lecture d'un texte saisi, essai avec les réglages en cours d'édition, et
    aperçu de l'adresse ouverte, sans rien lancer.
  - Widget *Synthèse vocale* : le raccourci et un bouton de lecture.
  - Le raccourci est suspendu pendant qu'on en compose un nouveau ; refusé
    par Windows, l'ancien reste actif et une notification l'explique.
- Les modules peuvent ouvrir une de leurs pages depuis une notification.

## [0.2.1] - 2026-10-25

### Modifié

- Nouveau logo : les vraies tailles de widgets d'Atelier sur leur grille, et
  une case libre marquée d'un « + », la place du prochain widget. Il
  remplace l'icône de l'exécutable, de l'installateur, de la zone de
  notification et de la barre latérale.
- L'icône de la zone de notification est dessinée au pixel près pour chaque
  échelle d'affichage (16, 20, 24 et 32 px) : Windows reçoit la taille
  qu'il affiche, au lieu de réduire une grande image.
- Le logo et les icônes sont construits par `scripts/logo/build_logo.py`, qui
  remplace `scripts/make-icon.ps1`.

### Corrigé

- Une notification dont le texte passait à la ligne après le chargement de la
  police coupait ses boutons : la fenêtre suit désormais la hauteur de son
  contenu à chaque changement.
- Les notifications du module Système portent leur propre pictogramme
  (mémoire, alerte) au lieu du sablier des budgets.

## [0.2.0] - 2026-10-25

### Ajouté

- Module **Système** : ce qui encombre l'ordinateur, et de quoi y remédier.
  - Répartition de la mémoire (applications, noyau, partagé, disponible),
    avec des alertes quand le noyau gonfle, quand la mémoire disponible
    manque ou quand la mémoire engagée approche de sa limite.
  - Processus anormaux : handles accumulés, mémoire accaparée, processeur
    sollicité sans fenêtre, commande restée seule après la fermeture de son
    terminal.
  - Actions : demander la fermeture, arrêter un processus ou une
    application entière, ne plus signaler une application. Les processus de
    Windows et d'Atelier sont protégés.
  - Notification quand un processus devient anormal, avec un bouton pour
    l'arrêter.
  - Pages *Encombrement* et *Processus*, widgets *Mémoire*, *Ce qui encombre*
    et *Les plus gourmandes*.
- Audit de mise en page : les pages et widgets du module Système, sur un
  relevé fictif.

## [0.1.2] - 2026-10-12

### Corrigé

- Le graphique du widget « Temps d'écran » recouvrait la variation par
  rapport à la moyenne : dans les widgets, les graphiques occupent
  désormais la hauteur qui reste dans la carte, sans la dépasser.
- La ligne de moyenne des graphiques passe au-dessus des barres et se lit.
- Le texte des notifications débordait sur leurs boutons : la fenêtre prend
  désormais la hauteur de son contenu, les boutons restent groupés, et un
  texte trop long est coupé proprement avec le texte complet au survol.
- Le widget « Budgets du jour » coupait les noms longs, repoussait les
  durées hors de la carte et tronquait sa dernière ligne ; les listes des
  widgets s'arrêtent désormais à ce qui tient.
- Le widget « En ce moment » débordait de sa carte en petite taille.
- Une colonne ou une carte ne s'élargit plus au-delà de la fenêtre pour un
  nom très long : les noms tronqués ont leur nom complet en infobulle.
- Le tableau des applications ne déborde plus dans une fenêtre étroite : la
  colonne « Ouvert (total) » s'efface sous 1 000 pixels de large.
- Une copie portable d'Atelier peut tourner à côté de la version installée :
  il y a une instance par dossier de données, et non plus une seule en tout.

### Ajouté

- Audit de mise en page (`scripts/audit/audit.py`) : chaque écran, dans les
  deux thèmes, à cinq largeurs et avec trois jeux de données, mesuré dans la
  page et capturé.
- Comparaison visuelle entre deux versions (`scripts/audit/compare.py`) :
  chaque écran avant et après, avec les zones qui ont changé.
- Laboratoire des widgets (route `lab`) : chaque widget dans chacune de ses
  tailles.

## [0.1.1] - 2026-10-11

### Corrigé

- Les options de ligne de commande (`--data-dir`, `--help`…) ne plantent
  plus quand leur sortie est capturée ou redirigée.
- Compatibilité avec Clippy 1.99.

### Modifié

- Dépendances à jour : `dirs` 7.0.0, `tray-icon` 0.24.2, `base64` 0.23.1.
- Les notes de release ne reprennent plus les liens de bas de page du
  journal.

## [0.1.0] - 2026-10-11

Première version.

### Ajouté

- Application résidente dans la zone de notification, en un seul exécutable,
  avec une fenêtre principale rendue par WebView2.
- Architecture en modules : chaque module apporte ses pages et ses widgets.
- Widgets en quatre tailles, posés sur la grille d'accueil (ajout,
  réorganisation par glisser-déposer) ou épinglés sur le bureau comme petites
  fenêtres flottantes.
- Notifications dans le coin de l'écran, avec boutons d'action et compte à
  rebours.
- Module **Temps d'écran** :
  - temps au premier plan, avec détection d'absence et prise en compte du
    plein écran, et temps d'ouverture de chaque application ;
  - pages Journée, Historique, Applications, fiche d'application, Budgets et
    Réglages du suivi ;
  - six widgets ;
  - budgets quotidiens qui préviennent ou ferment l'application, avec
    rallonge depuis la notification.
- Thème clair et sombre selon Windows, police Geist embarquée.
- Installateur par utilisateur (Inno Setup), archive portable, et
  installation depuis le programme lui-même.
- Intégration continue et publication automatique sur GitHub Actions.

[Non publié]: https://github.com/pedrokarim/atelier/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/pedrokarim/atelier/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/pedrokarim/atelier/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/pedrokarim/atelier/compare/v0.7.2...v0.8.0
[0.7.2]: https://github.com/pedrokarim/atelier/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/pedrokarim/atelier/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/pedrokarim/atelier/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/pedrokarim/atelier/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/pedrokarim/atelier/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/pedrokarim/atelier/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/pedrokarim/atelier/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/pedrokarim/atelier/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/pedrokarim/atelier/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/pedrokarim/atelier/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/pedrokarim/atelier/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/pedrokarim/atelier/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/pedrokarim/atelier/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/pedrokarim/atelier/releases/tag/v0.1.0
