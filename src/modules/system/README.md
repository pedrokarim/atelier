# Le module Système

[Retour au README](../../../README.md) · [English](README.en.md)

Ce qui encombre l'ordinateur, et de quoi y remédier. Atelier fait un relevé
de la mémoire et de chaque processus, sans droits d'administrateur, et
signale ce qui a l'air anormal :

| Signalé | Quand |
| --- | --- |
| **Handles accumulés** | un processus garde plus de 50 000 handles ouverts (critique au-delà de 500 000) ; un programme ordinaire en a quelques milliers. Chacun occupe de la mémoire du noyau, qu'aucun gestionnaire de tâches n'impute au processus |
| **Mémoire accaparée** | une application, tous processus confondus, occupe plus de 12 % de la mémoire (et au moins 2 Go) |
| **Processeur sollicité** | un processus sans fenêtre utilise plus de 20 % de la machine pendant plus de 30 secondes |
| **Resté seul** | une commande en ligne de commande, sans fenêtre, dont le terminal ou le script s'est fermé il y a plus de 10 minutes |

<p align="center">
  <img src="../../../docs/images/processus.png" alt="Page Processus : la mémoire, le processeur, puis les processus à traiter" width="860" />
</p>

Tout tient sur la page **Processus**. En tête, la mémoire de l'ordinateur
entier, en une barre où chaque grosse application a sa case, puis le reste
des applications, le noyau, le partagé et le disponible. Une alerte apparaît
quand le noyau gonfle, quand la mémoire disponible vient à manquer ou quand la
mémoire engagée approche de sa limite. À côté, le processeur : son total, sa
courbe des 90 dernières secondes et les trois applications les plus actives.
Viennent ensuite *À traiter*, puis tous les processus, chaque application avec
la somme des siens, triable, cherchable et dépliable.

Actions :

- **Demander la fermeture** : un message de fermeture aux fenêtres de
  l'application, qui peut proposer d'enregistrer ;
- **Arrêter** : l'arrêt immédiat du processus, ou de tous ceux d'une
  application, après confirmation. Le processus visé est identifié par son
  numéro **et** son heure de lancement : un successeur qui aurait hérité du
  numéro n'est jamais arrêté à sa place ;
- **Ne plus signaler** : une application gourmande par nature, un jeu par
  exemple, n'apparaît plus dans *À traiter* ;
- **Ouvrir l'emplacement** de l'exécutable.

Les processus de Windows (services, `svchost.exe`, `csrss.exe`…) et ceux
d'Atelier lui-même sont **protégés** : aucune action ne les vise. Une
surveillance de fond refait le relevé toutes les 10 secondes et, sauf si on
la coupe, prévient par une notification quand un processus accumule les
handles ou accapare la mémoire sans aucune fenêtre ouverte.

Widgets : *Mémoire*, *Processus à traiter* (arrêt sur place, en deux clics),
*Les plus gourmandes*. Si le module Temps d'écran est présent, ses noms et
icônes d'applications sont repris.
