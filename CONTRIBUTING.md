# Contribuer à Atelier

[Retour au README](README.md) · [English](CONTRIBUTING.en.md)

Merci de l'intérêt ! Quelques repères pour que les contributions restent
homogènes.

## Préparer l'environnement

- Windows 10 ou 11, avec le runtime WebView2 (présent d'office sur Windows 11).
- La chaîne Rust stable : `rustup default stable`.

```sh
cargo run -- --open home
```

En profil `debug`, le binaire garde une console et les outils de développement de la vue web (F12). En `release`, il est fenêtré et journalise dans `atelier.log`.
Pour essayer sans toucher à ses vraies données, créer `target\debug\data\` :
le binaire de développement passe alors en mode portable.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `src/main.rs` | Options de ligne de commande, instance unique |
| `src/app.rs` | Boucle de messages, zone de notification, fenêtres, aiguillage des requêtes |
| `src/webview.rs` | Fenêtres Win32 hébergeant une vue web, avec ou sans cadre |
| `src/update.rs`, `src/http.rs` | Mises à jour : dernière version sur GitHub, téléchargement vérifié, installation |
| `src/ipc.rs` | Requêtes des pages, répondeurs, événements des modules, notifications |
| `src/layout.rs` | Disposition des widgets (accueil et bureau) |
| `src/ui.rs` | Assemblage des pages embarquées, police |
| `src/modules/mod.rs` | Contrat d'un module, registre |
| `src/modules/screen_time/` | Module Temps d'écran : suivi, budgets, rapports |
| `src/modules/system/` | Module Système : relevés, analyse de l'encombrement, actions |
| `src/modules/performance/` | Module Performances : compteurs de Windows, NVML, écrans, alimentation, ping, analyse de ce qui freine |
| `src/modules/storage/` | Module Stockage : mesure de la place occupée, emplacements à vider, dossiers de build, disques virtuels |
| `src/modules/speech/` | Module Synthèse vocale : raccourcis globaux, presse-papiers, traduction, ouverture dans Edge, reprise de tts-hotkey |
| `ui/core/` | Noyau commun : un fichier par sujet, ses styles dans `ui/core/styles/` |
| `ui/shell/` | Fenêtre principale : gabarit `shell.html`, scripts, styles dans `ui/shell/styles/` |
| `ui/widget.html`, `ui/notice.html` | Widget du bureau, notification |
| `ui/modules/<id>/` | Moitié page de chaque module : `module.js`, `style.css`, `pages/`, `widgets/` |
| `installer/atelier.iss` | Installateur Inno Setup |
| `scripts/logo/` | Construit le logo et les icônes ; guide d'usage dans `assets/logo/README.md` |
| `scripts/audit/` | Audit de mise en page et captures du README ([guide](scripts/audit/README.md)) |

## Avant d'ouvrir une pull request

La CI exige que ces trois commandes passent :

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Toute modification de l'interface passe aussi l'**audit de mise en page**
sur le module touché, qui doit finir sans aucun défaut (voir le
[guide de l'audit](scripts/audit/README.md)) :

```sh
cargo build --release
.venv\Scripts\python scripts\audit\audit.py --module <id>
```

`--module core` couvre l'accueil, les réglages et la notification. Quand des
couleurs changent, `--colors` ajoute le thème clair. Un changement du cœur
(`ui/core/`, `ui/shell/`) se mesure sur toute
l'application, sans `--module`.

Quand l'audit signale un défaut, on corrige la cause (une taille imposée, une
colonne de largeur fixe, un `min-width: 0` manquant), pas le symptôme, et on
regarde la capture avant de conclure. La comparaison avec la version
précédente (`scripts/audit/compare.py`) sert quand on veut s'assurer qu'un
changement n'a rien déplacé ailleurs.

## Conventions

| Quoi | Langue |
| --- | --- |
| Identifiants : variables, fonctions, types, fichiers, clés | anglais, sans exception |
| Commentaires, documentation, textes de l'interface | français |
| Messages de commit et descriptions de pull request | français |

Dans les textes français : espace insécable avant `: ; ! ?` et `%`,
guillemets « … », apostrophe typographique dans l'interface.

Dans l'interface, aucun emoji ni caractère Unicode employé comme pictogramme
(flèches, points, coches) : les icônes viennent de la bibliothèque Lucide,
déclarée dans `ui/core/icons.js`.

## Taille des fichiers et code partagé

- Un fichier de `ui/` (hors `vendor/`) ne dépasse pas 400 lignes. Au-delà, il se coupe à ses
  en-têtes de section (`/* --- … */`) : une page, une vue, un groupe d'aides.
- Le CSS d'un module s'écrit dans `ui/modules/<id>/style.css`, jamais dans
  une chaîne JavaScript.
- Un motif repris une deuxième fois (ligne de réglage, en-tête de section,
  état vide, aide de graphique) devient un composant du cœur, et le premier
  endroit l'appelle aussi. On cherche s'il existe avant d'en écrire un.

`cargo test` le vérifie : le test `ui_files_stay_short` échoue sur un fichier
trop long, et `module_folders_are_fully_embedded` sur un fichier de module
absent de `script()` ou `style()`. Les fichiers encore trop longs sont listés
dans `TOLERATED` (`src/ui.rs`) à leur taille actuelle : ils ne grossissent
plus, et chacun quitte la liste une fois coupé.

## Ajouter un module ou un widget

Le contrat est décrit dans [Les modules](src/modules/README.md#ajouter-un-module) ; le code
de référence est `src/modules/mod.rs` côté Rust et l'en-tête de `ui/core/registry.js`
côté page. Un module ne modifie pas le cœur : s'il en a besoin, c'est que le
contrat doit évoluer, et cela mérite une discussion dans une issue d'abord.

## Intégration continue

- **CI** (`.github/workflows/ci.yml`) : à chaque push et pull request,
  formatage, Clippy, tests, puis construction de l'installateur,
  téléchargeable dans les artefacts du workflow.
- **Release** (`.github/workflows/release.yml`) : pousser une étiquette
  `vX.Y.Z` construit l'installateur, l'archive portable et leurs empreintes,
  et publie la release avec les notes de [`CHANGELOG.md`](CHANGELOG.md).

## Numéros de version

Une version s'écrit `MAJEUR.MINEUR.CORRECTIF`, selon le
[versionnage sémantique](https://semver.org/lang/fr/). C'est la nature du
changement le plus fort qui décide du numéro, pas le nombre de changements :
dix corrections font un correctif, un seul module nouveau fait une mineure.

| Ce que la version contient | Avant 1.0 | Exemple |
| --- | --- | --- |
| Corrections, textes, traductions, dépendances, code réorganisé sans effet visible | correctif | 0.5.0 vers 0.5.1 |
| Quelque chose de nouveau ou de changé pour l'utilisateur : module, page, widget, réglage, comportement | mineure | 0.5.1 vers 0.6.0 |
| Données ou réglages qui ne se relisent plus sans geste de l'utilisateur, fonction retirée | mineure, signalée en tête du journal | 0.6.0 vers 0.7.0 |

À partir de 1.0, la dernière ligne fait monter le numéro majeur, et les deux
autres gardent leur rang. Une version ne saute jamais de numéro : après
0.5.0 viennent 0.5.1 ou 0.6.0.

Chaque entrée du journal va sous `[Non publié]` au moment du commit, dans sa
rubrique (Ajouté, Modifié, Corrigé, Retiré). Au moment de publier, la rubrique
la plus forte donne le numéro : une rubrique Ajouté ou Modifié qui touche
l'utilisateur fait une mineure, Corrigé seul fait un correctif.

## Publier une version

1. Mettre à jour `version` dans `Cargo.toml`, puis `cargo build` pour
   rafraîchir `Cargo.lock`.
2. Déplacer les entrées de `[Non publié]` vers une nouvelle section de
   `CHANGELOG.md`.
3. Committer, puis pousser l'étiquette :

   ```sh
   git tag v0.2.0
   git push origin main v0.2.0
   ```

Le workflow **Release** construit l'installateur et l'archive portable, et
publie la release avec les notes du journal.
