# Le module Temps d'écran

[Retour au README](../../../README.md) · [English](README.en.md)

Deux mesures, parce qu'elles répondent à deux questions différentes :

- **au premier plan** : l'application est devant vous, et vous êtes là
  (clavier ou souris actifs depuis moins de 5 minutes, ou application en plein
  écran, pour les jeux à la manette et les vidéos) ;
- **ouvert** : un processus de l'application est lancé, qu'on le regarde ou
  non. C'est la réponse à « depuis quand le jeu tourne-t-il ? ».

Widgets : *Temps d'écran*, *En ce moment*, *Applications lancées*, *Les plus
utilisées*, *Cette semaine*, *Budgets du jour*.

## La journée

Le total du jour comparé à la moyenne, la répartition heure par heure, la
chronologie de chaque application (au premier plan, ou simplement ouverte) et
le classement.

<p align="center">
  <img src="../../../docs/images/journee.png" alt="Page Journée" width="860" />
</p>

## L'historique

Sur 7, 30 ou 90 jours, avec la moyenne et la comparaison à la période
précédente. Un clic sur un jour l'ouvre en détail.

<p align="center">
  <img src="../../../docs/images/historique.png" alt="Page Historique" width="860" />
</p>

## Chaque application

<table>
  <tr>
    <td><img src="../../../docs/images/applications.png" alt="Toutes les applications" /></td>
    <td><img src="../../../docs/images/fiche.png" alt="Fiche d'une application" /></td>
  </tr>
  <tr>
    <td align="center">Toutes les applications, triables</td>
    <td align="center">La fiche : 30 jours, sessions, budget, depuis quand elle tourne</td>
  </tr>
</table>

## Budgets

Une durée par jour et par application, remise à zéro à minuit. Pour chaque
budget, on choisit :

- **ce qui est compté** : le temps au premier plan, ou le temps où
  l'application est lancée (plus strict) ;
- **ce qui arrive à l'épuisement** :
  - *Prévenir* : notification à l'approche, à l'épuisement, puis rappels
    réguliers ;
  - *Fermer l'application* : notification avec compte à rebours (60 s par
    défaut), demande de fermeture polie à ses fenêtres, puis arrêt forcé 10 s
    plus tard si elle résiste. Relancée, elle est refermée de la même façon.

Chaque notification propose une **rallonge** (15 min par défaut), comptée
dans la journée. Toutes ces durées se règlent dans **Réglages du suivi**.

<p align="center">
  <img src="../../../docs/images/budgets.png" alt="Page Budgets" width="860" />
</p>

## Limites connues

- Le temps n'est compté que pendant qu'Atelier tourne.
- Un jeu en plein écran **exclusif** passe devant les notifications ; le mode
  « fenêtré sans bordure » les laisse visibles. La fermeture fonctionne dans
  les deux cas.
- Une application lancée en administrateur peut refuser d'être fermée par un
  programme qui ne l'est pas.
- Une partie à la manette dans une fenêtre qui n'occupe pas tout l'écran passe
  pour une absence au bout de 5 minutes sans clavier ni souris (réglable).
