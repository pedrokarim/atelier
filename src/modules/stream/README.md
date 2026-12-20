# Le module Twitch

[Retour au README](../../../README.md) · [English](README.en.md)

Le song request du chat Twitch, joué dans OBS. Tout tourne sur l'ordinateur du
streamer : aucun serveur distant. Le module fait partie du set Streamer ; dans
le set Standard, il reste éteint tant qu'on ne l'allume pas dans Réglages ›
Modules.

```
chat Twitch  →  EventSub (WebSocket)  →  Atelier  →  réponse dans le chat (API Helix)
                                            ↓
                         file des demandes, puis playlist  →  http://localhost:47823/player dans OBS
```

## Connexion

La page **Connexion** ouvre la connexion par code d'appareil : Atelier affiche
un code, le navigateur s'ouvre sur `twitch.tv/activate`, on s'y connecte avec
le compte de la chaîne et on entre le code. Aucun mot de passe ne passe par
Atelier, et la connexion n'ouvre aucun port local.

Atelier parle sous le nom de la chaîne connectée. Il demande quatre droits :

| Droit | Pour |
| --- | --- |
| `user:read:chat` | recevoir les messages du chat |
| `user:write:chat` | répondre aux commandes |
| `channel:read:redemptions` | recevoir les demandes faites avec des points de chaîne |
| `channel:manage:redemptions` | créer la récompense, rembourser une demande refusée |

Le jeton est chiffré par Windows (DPAPI) pour la session de l'utilisateur, dans
le dossier de données du module. Il est renouvelé seul ; s'il n'a pas servi
depuis 30 jours, Twitch le refuse et la page demande de se reconnecter.
« Se déconnecter » révoque le jeton chez Twitch puis l'efface.

L'application Twitch d'Atelier est déclarée en client public : son
identifiant client est dans le code source, et il n'y a pas de secret.

## La file et la playlist

La file des demandes passe toujours avant la playlist active. La playlist ne
joue que quand la file est vide, et elle ne s'épuise jamais : arrivée au
bout, elle repart du début, dans un nouvel ordre si elle est mélangée. Une
seule playlist est active à la fois.

Une demande peut être :

- un lien YouTube (`youtube.com/watch`, `youtu.be`, `music.youtube.com`,
  `shorts`) ou l'identifiant seul ;
- des mots, cherchés sur YouTube Music puis sur YouTube ;
- un lien de titre Spotify, joué par sa concordance sur YouTube.

Les liens de playlist et d'album ne passent pas par `!sr` : le streamer les
importe dans une playlist depuis la page. Les titres Spotify importés sont
cherchés sur YouTube un par un, quand ils arrivent dans les deux prochains de
la playlist.

Chaque titre qui commence à jouer entre dans l'historique, avec qui l'a
demandé, quand, et comment il s'est terminé : joué jusqu'au bout, passé (et
par qui), erreur du lecteur, retiré. L'historique se découpe en sessions : une
nouvelle commence quand rien n'a joué depuis deux heures. Depuis l'historique,
on remet un titre en file, on l'ajoute à une playlist ou on le met en liste
noire.

## Commandes

Les noms se changent, chaque commande s'éteint, et le rang minimal se règle
dans la page Règles. Rangs, du plus bas au plus haut : tout le monde, abonné,
VIP, modérateur, streamer.

| Commande | Par défaut | Effet |
| --- | --- | --- |
| `!sr <lien, mots ou Spotify>` | tout le monde | ajoute un titre à la file, selon les règles |
| `!sr on`, `!sr off` | modérateurs | ouvre ou ferme les demandes, sans arrêter la musique |
| `!sr clear` | streamer | vide la file des demandes (pas la playlist) |
| `!sr remove @viewer [n]` | modérateurs | retire la dernière demande d'un viewer, ou la n-ième en partant de la plus récente |
| `!wrongsong [n]` | tout le monde | retire sa dernière demande, ou la n-ième |
| `!queue` | tout le monde | les trois prochains titres et la longueur de la file |
| `!position` | tout le monde | la position de ses demandes et l'attente estimée |
| `!song` | tout le monde | le titre en cours, qui l'a demandé, son lien |
| `!skip` | modérateurs | passe au titre suivant |
| `!promote <n ou @viewer>` | modérateurs | place une demande en tête, derrière celles qui y sont déjà |
| `!pause`, `!play` | modérateurs | met en pause, reprend |
| `!volume [0-100]` | modérateurs | règle le volume ; sans nombre, le donne |
| `!songban` | modérateurs | met la vidéo en cours en liste noire et passe au suivant |
| `!srban @viewer`, `!srunban @viewer` | modérateurs | prive un viewer de song request (ses demandes en attente sont retirées), ou le lui rend |
| `!keep` | streamer | ajoute le titre en cours à la playlist active |

`!sr on`, `off`, `clear` et `remove` se règlent comme les autres : leur nom
est le mot qui suit `!sr`. `!sr off the wall` reste une demande.

Chaque refus répond avec son motif (« Les demandes sont fermées pour le
moment. », « Titre trop long (7:12, 6:00 au plus). »). Une même réponse ne
part pas plus d'une fois toutes les 5 secondes : `!song` et `!queue` une fois
pour tout le chat, les autres commandes une fois par viewer. La page montre
les dernières réponses depuis l'ouverture d'Atelier ; rien du chat n'est écrit
sur le disque, hors des demandes elles-mêmes.

Un viewer qui n'a pas le droit de poster des liens voit son `!sr <lien>`
supprimé par Twitch avant qu'Atelier ne le lise : il peut envoyer
l'identifiant de la vidéo seul, ou des mots.

## Règles

| Règle | Par défaut |
| --- | --- |
| Demandes ouvertes | non : à ouvrir dans la page ou par `!sr on` |
| Demandes en attente par viewer | 2 ; abonnés et VIP 3 ; modérateurs et streamer sans limite |
| Délai entre deux `!sr` d'un même viewer | 30 s (modérateurs et streamer exemptés) |
| Durée d'un titre | 6 min au plus, comparée en secondes entières ; pas de minimum |
| Longueur de la file | sans limite |
| Doublons | refusés : un titre déjà dans la file, en cours, ou joué depuis moins de 60 min. La playlist ne compte jamais. |
| Une demande jouée jusqu'au bout | retirée de la file ; ou remise en fin de file |
| Demande permanente | non ; si oui, une demande jouée jusqu'au bout rejoint la playlist active |
| Place d'une nouvelle demande | en fin de file ; ou en tête, derrière les demandes déjà en tête |
| Recherche par mots, liens Spotify | acceptés |
| Annonce du titre en cours dans le chat | non |
| Listes noires | vidéos, chaînes YouTube, mots (sans casse ni accents, mot pour mot), viewers |

Le streamer passe toutes les règles, depuis le chat comme depuis la page. Les
modérateurs passent la file fermée et le délai ; le reste s'applique à eux,
avec leur propre limite (aucune par défaut).

La durée d'un lien YouTube n'est pas toujours connue à la demande : le lecteur
la lit au chargement, et un titre plus long que permis est passé, avec un
message dans le chat.

## Dans OBS

Atelier ouvre un petit serveur sur la boucle locale (`127.0.0.1` et `::1`),
port 47823, changeable dans les règles. Les adresses s'écrivent avec
`localhost` : YouTube refuse son lecteur sur une page servie depuis
`127.0.0.1`.

| Adresse | Source navigateur |
| --- | --- |
| `http://localhost:47823/player` | le lecteur, sans image : à ajouter avec « Contrôler l'audio via OBS » coché |
| `http://localhost:47823/now-playing` | le titre en cours |
| `http://localhost:47823/queue` | les prochains titres demandés (`?count=5`), sinon le prochain de la playlist (`?playlist=0` pour ne rien montrer) |

Un seul lecteur joue : le dernier ouvert prend la main, les autres se taisent.
Le lecteur renvoie son état toutes les 2 secondes ; sans nouvelles depuis
6 secondes, la page Live le montre absent. Toute erreur du lecteur (vidéo
privée, supprimée, intégration interdite, limite d'âge) passe au titre
suivant et le dit dans le chat ; un titre de playlist fautif est sauté aux
tours suivants.

Pour garder la musique hors des VOD : dans OBS, placer la source du lecteur
sur la piste audio du direct seulement, pas sur la piste VOD de Twitch.

## Habillages

La page Habillages règle l'allure des deux cartes. Chaque page d'OBS charge,
dans cet ordre, `obs/obs.css` (la carte d'origine), la feuille du thème
choisi (`obs/themes/<thème>.css`), puis le CSS de l'utilisateur. Elle reçoit
l'habillage par `/events` (`event: skin`) à l'ouverture et à chaque
changement : OBS suit sans recharger la source.

- Sept thèmes : Atelier, Bulle, Nuit, Néon, Vinyle, Bandeau, Arcade. Bulle,
  Nuit, Néon et Arcade chargent leur police chez Google Fonts.
- Réglages communs : variante sombre ou claire (thème Atelier), couleur
  d'accent, arrondi, police. Laissés vides, ils suivent le thème.
- Par carte : place à gauche ou à droite, taille, éléments montrés, nombre de
  titres à suivre.
- Le CSS de l'utilisateur (64 Kio au plus) ne passe que par une balise
  `<style>` : aucun script n'est accepté. Le bouton « Copier la demande pour
  une IA » copie un texte qui décrit les deux pages (structure exacte,
  attributs d'état, variables, règles à tenir), les réglages, les deux
  feuilles et le CSS en cours. Ce texte est écrit dans `skin-prompt.js` : il
  suit la structure des pages d'OBS.

Les paramètres d'une adresse passent avant l'habillage, pour une source
seule : `?theme=light`, `?align=right`, `?scale=1.25`, `?count=5`,
`?cover=0`, `?requester=0`, `?progress=0`, `?playlist=0`.

Une page d'OBS garde une connexion `/events` ouverte, et Chromium n'en ouvre
que six à la fois vers une même adresse. Les aperçus du catalogue passent
donc par `?demo=still` : l'exemple, sans flux.

## Fichiers

Dans le dossier de données du module (`modules/stream/`) :

| Fichier | Contenu |
| --- | --- |
| `config.json` | les règles |
| `skins.json` | l'habillage des cartes d'OBS |
| `queue.json` | la file, le titre en cours, le volume, demandes ouvertes ou non |
| `playlists.json` | les playlists |
| `history.jsonl` | l'historique, une ligne par titre, ajoutée à la fin |
| `covers/` | les pochettes en cache |
