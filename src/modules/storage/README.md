# Le module Stockage

[Retour au README](../../../README.md) · [English](README.en.md)

Ce qui remplit le disque, et ce qui peut partir. Une taille y est toujours la
place occupée sur le disque : un disque virtuel de 512 Go qui n'en occupe que 3
compte pour 3 Go. Les jonctions et liens symboliques ne sont pas suivis.

<p align="center">
  <img src="../../../docs/images/stockage.png" alt="Page Espace disque : la place libre et ce qui se vide sans perte" width="860" />
</p>

La page Espace disque réunit trois vues : *Vue d'ensemble*, *Dossiers lourds*
et *Projets*. La vue d'ensemble montre la place libre de chaque disque, puis
ce qui se vide sans rien perdre, mesuré au premier affichage :

| Groupe | Emplacements | Ce que coûte de le vider |
| --- | --- | --- |
| Shaders des jeux | caches NVIDIA, AMD, Intel et DirectX | un jeu recompile ses shaders au lancement suivant |
| Paquets des outils de développement | npm, bun, Yarn, pip, Cargo, Gradle, Go, NuGet | la prochaine installation retélécharge ce qui manque |
| Windows et applications | fichiers temporaires de plus de 7 jours, copies de plantage, rapports d'erreurs, restes d'installation, installateurs de mises à jour, corbeille | rien |

Un fichier ouvert par un programme reste en place, et la page dit combien il
en reste. Elle liste aussi les gros fichiers qu'on ne soupçonne pas, avec la
façon d'en rendre la place : disques virtuels de WSL et de Docker, émulateurs
Android, Google Play Jeux, fichier d'hibernation, fichier d'échange. Ceux-là
ne se suppriment pas d'ici.

La vue Projets cherche les dossiers de build sous les dossiers de projets
choisis (le Bureau, les Documents et `~\source` au premier lancement), sur 8
niveaux :

| Dossier | Proposé seulement si, à côté |
| --- | --- |
| `node_modules`, `.next`, `.nuxt`, `.svelte-kit`, `.turbo`, `.parcel-cache`, `.angular` | `package.json` |
| `target` | `Cargo.toml` ou `pom.xml` |
| `.gradle`, `build` | `build.gradle` ou `settings.gradle` (`.kts` compris) |

Chaque projet indique sa dernière modification ; *Sélectionner les inactifs*
coche ceux qui n'ont pas bougé depuis un mois. Avant de supprimer, Atelier
vérifie que le dossier est toujours justifié par son fichier voisin et
demande à Git si l'un de ses fichiers est suivi : dans ce cas, il reste en
place. Un projet en cours se retire de l'analyse par *Ne plus proposer ce
projet*. Les `node_modules` de pnpm et de bun partagent leurs fichiers avec le
cache du gestionnaire de paquets : les supprimer libère moins que leur taille
tant que ce cache existe.

La vue Dossiers lourds mesure un disque ou un dossier en entier, sur
plusieurs fils, puis se parcourt de dossier en dossier : sous-dossiers, plus
gros fichiers, et le reste regroupé. Elle ne supprime rien ; chaque ligne
ouvre son emplacement dans l'Explorateur.

Widgets : *Espace disque*, *À vider*.
