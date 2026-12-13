# Le module Synthèse vocale

[Retour au README](../../../README.md) · [English](README.en.md)

Un raccourci global envoie le contenu du presse-papiers vers la synthèse
vocale de [Just Tools](https://just-tools.ascencia.re), qui démarre la
lecture toute seule :

```
Ctrl+Alt+S  →  presse-papiers  →  base64url  →  Edge  →  /tools/text-to-speech?b64=…&autoplay=1
Ctrl+Alt+T  →  presse-papiers  →  traduction  →  même trajet, avec une voix de la langue cible
```

Quand la PWA Just Tools est installée dans Edge, le texte arrive dans sa
fenêtre déjà ouverte : aucune nouvelle fenêtre, la lecture démarre sur place.
Atelier la repère au démarrage. Une application désinstallée laisse des
traces sur le disque, mais plus de ressources de manifeste : c'est à elles
qu'il reconnaît une application encore lançable, et il remplace un identifiant
périmé.

Le module remplace le programme autonome `tts-hotkey`. Au premier lancement,
il reprend ses réglages (`%APPDATA%\just-tools\tts-hotkey.toml`). Tant que
l'ancien programme tourne, Windows lui réserve le raccourci : la page
**Lecture** le signale et propose de le retirer (arrêt, installation,
raccourci du menu Démarrer, démarrage automatique). Ses réglages et son
journal restent en place.

La page **Lecture** montre l'état des raccourcis, lit ou traduit le
presse-papiers ou un texte saisi, et rappelle la dernière lecture. Pendant
la lecture, une onde suit la voix.

<p align="center">
  <img src="../../../docs/images/lecture.png" alt="Page Lecture : un texte à lire, puis les raccourcis" width="860" />
</p>

La page **Réglages** reprend tout ce que réglait l'ancien programme, et la traduction :

| Réglage | Effet |
| --- | --- |
| Raccourci global | Capturé au clavier ; au moins un modificateur (Ctrl, Alt, Shift, Win). Il est suspendu le temps de la saisie |
| Mode d'ouverture | *Fenêtre applicative* (`--app=`, sans rien installer), *PWA installée* (réutilise sa fenêtre, demande son identifiant), *Onglet* |
| Traduction | Raccourci, langue cible. La langue d'origine est détectée ; un texte déjà dans la langue cible est lu tel quel |
| Lecture | Lecture automatique, interface « lecteur », débit, hauteur, volume, voix, langue |
| Traitement du texte | Longueur maximale, espaces aplatis, mots coupés en fin de ligne recollés |
| Déblocage de la lecture | Fenêtre mise au premier plan, frappe F24, délai, bip |

**Tester** lit le presse-papiers avec les réglages en cours d'édition, sans
les enregistrer ; **Afficher l'adresse** montre ce qui serait ouvert, sans
rien lancer.

Pourquoi une frappe F24 : Chromium refuse `speechSynthesis.speak()` sur un
document qui n'a reçu aucune interaction. Après l'ouverture, Atelier met la
fenêtre de l'outil au premier plan et envoie une frappe F24 ; c'est une vraie
frappe au niveau du système, que le navigateur compte comme un geste de
l'utilisateur. Aucun clavier courant n'a de touche F24 : aucun effet de bord
dans la page.

Widget : *Synthèse vocale*, le raccourci et un bouton de lecture.

## Limites connues

- La ligne de commande de Windows est limitée à 32 767 caractères : le texte
  est tronqué au-delà de la longueur maximale (12 000 par défaut).
- En mode *Fenêtre applicative*, chaque lecture ouvre une fenêtre ; le mode
  *PWA installée* réutilise la sienne.
- La traduction envoie le texte à MyMemory (`api.mymemory.translated.net`).
  L'accès sans compte est limité à environ 5 000 caractères par jour ; au-delà,
  une notification le dit et rien n'est lu.
- Certaines combinaisons `Win+…` sont réservées par Windows et n'atteignent
  aucun programme. Un raccourci refusé laisse l'ancien actif, et une
  notification l'explique.
