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
| `ui/core.css`, `ui/core.js` | Styles, composants et noyau communs |
| `ui/shell.html` | Fenêtre principale |
| `ui/widget.html`, `ui/notice.html` | Widget du bureau, notification |
| `ui/modules/*.js` | Moitié page de chaque module |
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
(`ui/core.css`, `ui/core.js`, `ui/shell.html`) se mesure sur toute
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
déclarée dans `ui/core.js`.

## Ajouter un module ou un widget

Le contrat est décrit dans [Les modules](src/modules/README.md#ajouter-un-module) ; le code
de référence est `src/modules/mod.rs` côté Rust et l'en-tête de `ui/core.js`
côté page. Un module ne modifie pas le cœur : s'il en a besoin, c'est que le
contrat doit évoluer, et cela mérite une discussion dans une issue d'abord.

## Intégration continue

- **CI** (`.github/workflows/ci.yml`) : à chaque push et pull request,
  formatage, Clippy, tests, puis construction de l'installateur,
  téléchargeable dans les artefacts du workflow.
- **Release** (`.github/workflows/release.yml`) : pousser une étiquette
  `vX.Y.Z` construit l'installateur, l'archive portable et leurs empreintes,
  et publie la release avec les notes de [`CHANGELOG.md`](CHANGELOG.md).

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
