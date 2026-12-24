<p align="center">
  <img src="assets/logo/atelier-app-icon.svg" width="72" height="72" alt="" />
</p>

<h1 align="center">Atelier</h1>

<p align="center">
  Une petite application de bureau pour Windows, organisée autour des widgets.
</p>

<p align="center">
  <strong>Français</strong> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/pedrokarim/atelier/actions/workflows/ci.yml"><img src="https://github.com/pedrokarim/atelier/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/pedrokarim/atelier/releases/latest"><img src="https://img.shields.io/github/v/release/pedrokarim/atelier?label=version" alt="Dernière version" /></a>
  <img src="https://img.shields.io/badge/plateforme-Windows%2010%20%7C%2011-2a78d6" alt="Windows 10 et 11" />
  <a href="LICENSE"><img src="https://img.shields.io/github/license/pedrokarim/atelier" alt="Licence MIT" /></a>
</p>

<p align="center">
  <img src="docs/images/accueil.png" alt="L'accueil d'Atelier en thème sombre : une grille de widgets" width="860" />
</p>

<p align="center">
  <img src="docs/images/accueil-clair.png" alt="Le même accueil en thème clair" width="420" /><br />
  <sub>Le même accueil en thème clair. Le thème suit Windows, ou se choisit dans les Réglages.</sub>
</p>

Atelier reste dans la zone de notification. Chaque module apporte ses pages et
ses widgets, qu'on pose sur l'accueil ou qu'on épingle sur le bureau. C'est un
seul exécutable d'environ 3,6 Mo, et aucune mesure n'est envoyée
([ce qui sort de l'ordinateur](docs/usage.md#ce-qui-sort-de-lordinateur)).

| Module | Ce qu'il fait |
| --- | --- |
| [Temps d'écran](src/modules/screen_time/README.md) | Le temps passé sur chaque application, et des budgets qui préviennent ou ferment l'application |
| [Système](src/modules/system/README.md) | Ce qui occupe la mémoire et le processeur, et les processus qui ont l'air anormaux |
| [Performances](src/modules/performance/README.md) | Ce qui freine un jeu : carte graphique bridée, chaleur, ping, écran mal réglé |
| [Stockage](src/modules/storage/README.md) | Ce qui remplit le disque, et ce qui se vide sans rien perdre |
| [Synthèse vocale](src/modules/speech/README.md) | Un raccourci qui fait lire le presse-papiers à voix haute |
| [Jeux](src/modules/games/README.md) | Les jeux du PC, quel que soit leur launcher, avec leur temps de jeu et leur jaquette, un lanceur plein écran, trois widgets de bureau et l’historique des tirages de Genshin Impact, de Wuthering Waves et d’Arknights: Endfield |
| [Twitch](src/modules/stream/README.md) | Le song request du chat Twitch, joué dans OBS ; dans le set Streamer, éteint sinon |
| [Assistant](src/modules/assistant/README.md) | Piloter Atelier en langage courant, par Claude ou Codex ; désactivé tant qu'on ne l'allume pas |

## Installation

Télécharger la [dernière version](https://github.com/pedrokarim/atelier/releases/latest) :
`atelier-<version>-setup.exe` s'installe sans droits d'administrateur, et
`atelier-<version>-portable.zip` se lance sans installation.

Le guide [Utiliser Atelier](docs/usage.md) explique le premier lancement, les
widgets, les mises à jour et l'emplacement des données.

## Développement

```sh
cargo build --release
```

- [Contribuer](CONTRIBUTING.md) : environnement, conventions, publication
- [Ajouter un module](src/modules/README.md)
- [Audit de mise en page et captures du README](scripts/audit/README.md)

## Licence

[MIT](LICENSE), © 2026 Ascencia. Ce qu'Atelier embarque d'autres auteurs :

- la police [Geist](https://vercel.com/font), sous
  [SIL Open Font License 1.1](assets/fonts/OFL.txt) ;
- quatre jeux d'icônes au choix, Solar (CC BY 4.0), Lucide (ISC), Phosphor
  et Hugeicons (MIT), détaillés dans
  [`ui/vendor/icon-sets.LICENSES.md`](ui/vendor/icon-sets.LICENSES.md) ;
- la mascotte de l'assistant (bot-avatars), les orbes de chargement
  (thinking-orbs) et la bordure lumineuse (border-beam), de Jakub Antalik,
  sous licence MIT ;
- les logos des marques citées, tirés de leurs fichiers officiels ou de
  [Simple Icons](https://simpleicons.org), avec la source de chacun en tête
  de [`ui/vendor/brands.js`](ui/vendor/brands.js) et de
  [`ui/vendor/hardware-vendors.js`](ui/vendor/hardware-vendors.js). Ces marques
  appartiennent à leurs propriétaires.

La pile de toasts reprend le comportement de
[Sonner](https://github.com/emilkowalski/sonner) (MIT), réécrit sans dépendance.
