# Le module Performances

[Retour au README](../../../README.md) · [English](README.en.md)

<p align="center">
  <img src="../../../docs/images/performances.png" alt="Page En direct : ce qui freine, puis les courbes de la carte graphique" width="860" />
</p>

Ce qui freine l'ordinateur pendant un jeu, mesuré chaque seconde, sans droits
d'administrateur. La page En direct commence par la liste de ce qui
freine en ce moment, avec ce qu'on peut y faire :

| Signalé | Quand |
| --- | --- |
| Carte graphique bridée | sur secteur, la limite de puissance accordée par le pilote NVIDIA tombe sous la moitié de sa valeur normale (25 W sur 80, par exemple) |
| Pilote en attente de redémarrage | le pilote graphique a été installé après le démarrage de Windows : tant que l'ordinateur n'a pas redémarré, la carte peut rester bridée |
| Chaleur, alimentation | pendant que la carte travaille, son pilote dit la ralentir à cause de la température, d'un chargeur trop faible ou d'une protection matérielle |
| Puce intégrée saturée | la puce graphique du processeur est occupée à plus de 75 %. Sur un portable, les images d'un jeu affiché sur l'écran intégré passent par elle ; les programmes qui s'en servent sont nommés |
| Processeur freiné | il est occupé à plus de 50 % mais tourne sous 70 % de sa fréquence de base |
| Batterie, économie d'énergie | sur batterie, économiseur actif, ou mode d'alimentation Économie d'énergie |
| Ping | sur 30 secondes : plus de 5 % de pertes, une moyenne élevée (30 ms vers la box, 100 ms au-delà) ou des écarts de plus de 30 ms d'une seconde à l'autre |
| Disque occupé | un disque travaille plus de 90 % du temps |
| Écran mal réglé | un écran tourne sous sa fréquence maximale (60 Hz sur un écran de 180 Hz, par exemple) |

Suivent la carte graphique (puissance consommée et autorisée, fréquence,
température, ce qui la retient selon le pilote), le processeur, le réseau et
les disques, chacun avec ses courbes des deux dernières minutes. La page
Matériel montre chaque puce graphique avec les programmes qui s'en
servent, la date d'installation de son pilote et les écrans qui lui sont
reliés, puis les écrans et l'alimentation.

<p align="center">
  <img src="../../../docs/images/materiel.png" alt="Page Matériel : chaque puce graphique et les programmes qui s'en servent" width="860" />
</p>

Les mesures viennent de Windows (compteurs de performances, DXGI, affichage,
alimentation) et, pour une carte NVIDIA, de `nvml.dll`, la bibliothèque
installée avec son pilote, chargée depuis le dossier système seulement.
Interroger la carte la réveille, et sur un portable elle dort quand aucun
programme ne s'en sert : Atelier ne lit donc ses valeurs que si un programme
l'utilise, ou si une page du module est ouverte. Le ping vise la box par
défaut, et rien ne sort du réseau local ; un autre serveur se choisit dans la
page Matériel.

Le relevé tourne tant qu'une page ou un widget du module est ouvert. Le reste
du temps, une surveillance légère passe toutes les 30 secondes et, sauf si on la coupe,
prévient quand la carte est bridée ou qu'un pilote graphique attend un
redémarrage.

Widgets : *Ce qui freine*, *Carte graphique*, *Processeur*, *Ping*,
*Disques*, et *En jeu*, une bande de chiffres à épingler sur le bureau en
cochant *Toujours au premier plan*. Elle reste visible par-dessus un jeu en
fenêtre sans bordure, pas par-dessus un jeu en plein écran exclusif.
