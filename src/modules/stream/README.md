# Le module Twitch

[Retour au README](../../../README.md) · [English](README.en.md)

Le song request du chat Twitch, joué dans OBS. Le module fait partie du set
Streamer ; dans le set Standard, il reste éteint tant qu'on ne l'allume pas
dans Réglages › Modules.

```
chat Twitch  →  EventSub (WebSocket)  →  Atelier  →  réponse dans le chat (API Helix)
                                            ↓
                              file d'attente  →  page locale dans OBS (à venir)
```

## Connexion

La page **Connexion** ouvre la connexion par code d'appareil : Atelier affiche
un code, le navigateur s'ouvre sur `twitch.tv/activate`, on s'y connecte avec
le compte de la chaîne et on entre le code. Aucun mot de passe ne passe par
Atelier, et aucun port local n'est ouvert pour la connexion.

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

## Commandes

| Commande | Qui | Effet |
| --- | --- | --- |
| `!song` | tout le monde | le titre en cours et qui l'a demandé |
| `!queue` | tout le monde | les prochains titres et la longueur de la file |
| `!sr <lien YouTube>` | à venir | ajoute un titre à la file |
| `!wrongsong` | à venir | retire sa dernière demande |
| `!skip` | à venir | passe au titre suivant |

Une même commande ne reçoit pas plus d'une réponse toutes les 5 secondes. La
page montre les dernières réponses depuis l'ouverture d'Atelier ; rien du
chat n'est écrit sur le disque.
