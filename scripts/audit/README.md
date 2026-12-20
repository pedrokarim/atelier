# Audit de mise en page, comparaison et captures

[Retour au README](../../README.md) · [English](README.en.md)

Les commandes se lancent depuis la racine du dépôt.

## Audit de mise en page

Aucun élément ne doit sortir de son cadre, en recouvrir un autre ou être
coupé, et aucun texte ne doit être écrasé ou illisible. L'audit le vérifie sur
le vrai programme : il le lance en mode portable, s'y branche avec
[Playwright](https://playwright.dev/python/) par le port de débogage de
WebView2, et mesure chaque écran dans la page (`Atelier.audit()`).

Chaque page est ouverte une fois, puis la fenêtre s'élargit de 860 à
1440 pixels par pas de 40 : un défaut qui n'existe qu'entre deux tailles
rondes est vu. Une mesure prend quelques dizaines de millisecondes, et seuls
les écrans en défaut sont capturés.

| Ce qui est passé en revue | Valeurs |
| --- | --- |
| Écrans | chaque page, les boîtes de dialogue, le laboratoire des widgets (route `lab`, ou `lab?module=<id>` : chaque widget dans chacune de ses tailles), les widgets du bureau, la notification |
| Largeurs de fenêtre | de 860 (le minimum de la fenêtre) à 1440 pixels par pas de 40 ; les boîtes de dialogue en 860 × 600 et 1440 × 900 |
| Thèmes | sombre ; le clair en plus avec `--colors`, quand des couleurs ont changé (le thème ne change rien d'autre) |
| Données | extrêmes (noms très longs, 45 applications, budgets dépassés) et vides ; les normales avec `--scenario demo`. Les modules Système, Performances et Stockage lisent un relevé fictif (`modules/<module>/demo.json`) : aucune action ne vise un vrai processus ni ne supprime un fichier pendant l'audit |

| Ce qui est signalé | |
| --- | --- |
| Sort de son conteneur | un élément dépasse du bloc qui le contient |
| Rogné par son cadre | un cadre qui masque ce qui dépasse en cache une partie |
| Chevauchement | deux blocs voisins se recouvrent |
| Texte coupé, tronqué sans infobulle | un texte est coupé net, ou tronqué sans que le texte complet soit lisible au survol |
| Texte écrasé | il ne reste à un texte que la place d'un ou deux mots par ligne (trois lignes au moins, moins de 14 caractères par ligne) |
| Texte qui déborde | les mots d'un texte sortent de sa boîte, même si la boîte elle-même tient dans son cadre |
| Contraste insuffisant | moins de 4,5:1 entre un texte et son fond (3:1 pour un grand texte), fonds superposés compris |
| Défilement horizontal, hors de l'écran | la page défile en largeur, ou un menu sort de la fenêtre |

Après un changement, on ne mesure que le module touché : une vingtaine de
secondes. L'application entière prend environ 4 minutes.

```sh
cargo build --release
python -m venv .venv
.venv\Scripts\python -m pip install -r scripts\audit\requirements.txt
.venv\Scripts\python scripts\audit\audit.py --module performance   # le module touché
.venv\Scripts\python scripts\audit\audit.py --module core          # accueil, réglages, notification
.venv\Scripts\python scripts\audit\audit.py                        # toute l'application
.venv\Scripts\python scripts\audit\audit.py --colors               # et le thème clair
.venv\Scripts\python scripts\audit\audit.py --scenario demo --width 1100
```

Le rapport `audit-report/<date>/index.html` liste chaque défaut, les largeurs
où il apparaît et sa capture. Le code de sortie vaut 1 s'il en reste un.
Playwright se branche sur le WebView2 du programme : aucun navigateur n'est
téléchargé.

## Ce qui s'ouvre au clic

L'audit mesure des écrans au repos : il n'ouvre ni menu, ni fenêtre, ni
fiche. `layers.py` lance le programme sur la vitrine et clique sur chaque
bouton de chaque page, puis sur chaque bouton de ce qui s'est ouvert (une
fiche, une fenêtre). Tout ce qui apparaît est sondé en cinq points : il
doit passer devant le reste et tenir dans la fenêtre. Les boutons qui
agiraient sur la machine (lancer un jeu, arrêter un processus, éteindre) ne
sont pas cliqués.

```
.venv\Scripts\python scripts\audit\layers.py
.venv\Scripts\python scripts\audit\layers.py --route games/library
```

Le code de sortie vaut 1 si un élément ouvert est caché ou coupé.

## Comparaison visuelle

Avant de publier une modification d'interface, on compare la nouvelle
version à la précédente : `compare.py` lance les deux exécutables sur des
données identiques, capture les mêmes écrans dans les mêmes conditions et
mesure la différence pixel à pixel. Le rapport montre chaque écran avant,
après, et les zones qui ont changé en rouge. Tout écart qui n'est pas une
correction voulue est une régression.

```sh
.venv\Scripts\python scripts\audit\compare.py --before <atelier.exe de la version précédente>
```

Un débordement voulu (fond de survol qui s'étend, bouton plaqué dans un coin)
se déclare en CSS par `--audit-bleed: 1` : l'audit ne le signale pas, et le
dessin n'a pas à changer pour lui plaire.
Un cadre qui coupe exprès son contenu (une liste repliée sous un fondu) se
déclare par `--audit-clip: 1` : ce qu'il cache n'est pas signalé comme rogné.
On ne le pose que sur l'état replié, pour que l'état déplié reste mesuré.

## Captures du README

Les images de `docs/images` sortent de `screenshots.py`. Le script lance
l'exécutable compilé sur une vitrine : des applications connues avec leurs
vraies icônes (`scripts/audit/showcase-icons.json`) et des durées inventées.
Les applications ouvertes sur la machine pendant la capture sont masquées, et le
bas du menu, qui nomme l'application au premier plan, n'apparaît pas.

```sh
cargo build --release
.venv\Scripts\python scripts\audit\screenshots.py
.venv\Scripts\python scripts\audit\screenshots.py --only systeme stockage
```

La journée inventée finit à 23 h 25 : lancée plus tôt, la capture de la page
Journée montre la ligne « maintenant » au milieu des sessions. Les autres
pages ne dépendent pas de l'heure.

## Aperçus de Jeux › Réglages

Les images de `assets/previews`, une par forme du lanceur et des widgets du
bureau, sortent de `previews.py`, sur la même vitrine. Les widgets sont
capturés dans leur fenêtre, détourés, puis posés sur le fond bleu nuit des
captures du README. Le programme les garde (`src/modules/games/previews.rs`) :
il faut recompiler après les avoir refaites.

```sh
cargo build --release
.venv\Scripts\python scripts\audit\previews.py
.venv\Scripts\python scripts\audit\previews.py media-bar island-rail
```
