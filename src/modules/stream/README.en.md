# The Twitch module

[Back to the README](../../../README.en.md) · [Français](README.md)

Song requests from Twitch chat, played in OBS. The module belongs to the
Streamer set; in the Standard set it stays off until you turn it on in
Settings › Modules.

```
Twitch chat  →  EventSub (WebSocket)  →  Atelier  →  reply in chat (Helix API)
                                           ↓
                              request queue  →  local page in OBS (coming)
```

## Connecting

The **Connect** page starts a device code sign-in: Atelier shows a code, the
browser opens `twitch.tv/activate`, you sign in there with the channel's
account and enter the code. No password goes through Atelier, and no local
port is opened for the sign-in.

Atelier speaks under the connected channel's name. It asks for four scopes:

| Scope | For |
| --- | --- |
| `user:read:chat` | receive chat messages |
| `user:write:chat` | reply to commands |
| `channel:read:redemptions` | receive requests made with channel points |
| `channel:manage:redemptions` | create the reward, refund a rejected request |

The token is encrypted by Windows (DPAPI) for the user's session, in the
module's data folder. It is refreshed on its own; if it has not been used for
30 days, Twitch rejects it and the page asks you to connect again. "Sign out"
revokes the token at Twitch, then deletes it.

Atelier's Twitch application is registered as a public client: its client ID
is in the source code, and there is no secret.

## Commands

| Command | Who | Effect |
| --- | --- | --- |
| `!song` | everyone | the current track and who requested it |
| `!queue` | everyone | the next tracks and the queue length |
| `!sr <YouTube link>` | coming | adds a track to the queue |
| `!wrongsong` | coming | removes your last request |
| `!skip` | coming | skips to the next track |

A given command gets at most one reply every 5 seconds. The page shows the
latest replies since Atelier started; nothing from the chat is written to
disk.
