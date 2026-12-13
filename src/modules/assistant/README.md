# Le module Assistant

[Retour au README](../../../README.md) · [English](README.en.md)

Piloter Atelier en langage courant : « combien de temps sur Discord cette
semaine ? », « mets un budget de 2 h sur Genshin », « qu'est-ce qui prend la
mémoire ? ». L'assistant est désactivé au premier lancement, et n'envoie
rien tant qu'on ne l'allume pas dans ses réglages.

Il ne fait rien qu'une page d'Atelier ne sache déjà faire. Ses outils
appellent les requêtes des modules, après vérification des arguments :

| Domaine | Ce qu'il peut faire |
| --- | --- |
| Temps d'écran | lire une journée ou une période, retrouver une application, lister, créer, prolonger ou supprimer un budget, suspendre le suivi |
| Système | lire la mémoire, lister les processus, en arrêter |
| Performances et Stockage | lire l'état en direct, les disques et ce qui se vide |
| Accueil | lire et réorganiser la grille de widgets, ouvrir une page |

Une modification demande une confirmation dans la conversation, sauf si on
l'a autorisée une fois pour toutes. Un arrêt de processus la demande
toujours. Le réglage *Lecture seule* coupe d'un coup tout ce qui n'est pas une
lecture.

## Les services

| Service | Ce qu'il faut |
| --- | --- |
| Claude Code | Claude Code installé sur le PC, avec son propre compte |
| Codex | Codex installé sur le PC, avec son propre compte |
| API d'Anthropic | une clé d'API |
| API d'OpenAI | une clé d'API |

Les clés sont chiffrées par Windows (DPAPI) et liées à la session : copié sur
une autre machine, le fichier de réglages ne les révèle pas.

## Les données envoyées

La conversation, et ce que les outils ont lu pour répondre : noms
d'applications, durées, processus. Le dossier de l'utilisateur est remplacé
par `%USERPROFILE%` dans les chemins, sauf si on coupe ce réglage.

## La conversation et la mascotte

La page Conversation, ou le bouton rond en bas à droite de chaque page,
qui ouvre la conversation dans un panneau sur le côté sans quitter la page en
cours. La mascotte se choisit dans les réglages de l'assistant : une forme
parmi dix-huit, en fourrure ou en plastique.
