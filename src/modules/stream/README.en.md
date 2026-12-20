# The Twitch module

[Back to the README](../../../README.en.md) · [Français](README.md)

Song requests from Twitch chat, played in OBS. Everything runs on the
streamer's computer: there is no remote server. The module belongs to the
Streamer set; in the Standard set it stays off until you turn it on in
Settings › Modules.

```
Twitch chat  →  EventSub (WebSocket)  →  Atelier  →  reply in chat (Helix API)
                                           ↓
                        request queue, then playlist  →  http://localhost:47823/player in OBS
```

## Connecting

The **Connect** page starts a device code sign-in: Atelier shows a code, the
browser opens `twitch.tv/activate`, you sign in there with the channel's
account and enter the code. No password goes through Atelier, and the
sign-in opens no local port.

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

## Queue and playlist

The request queue always plays before the active playlist. The playlist only
plays when the queue is empty, and it never runs out: at the end it starts
over, in a new order if it is shuffled. One playlist is active at a time.

A request can be:

- a YouTube link (`youtube.com/watch`, `youtu.be`, `music.youtube.com`,
  `shorts`) or the bare video ID;
- words, searched on YouTube Music, then on YouTube;
- a Spotify track link, played through its YouTube match.

Playlist and album links don't go through `!sr`: the streamer imports them
into a playlist from the page. Imported Spotify tracks are searched on YouTube
one at a time, when they reach the next two of the playlist.

Every track that starts playing enters the history, with who requested it,
when, and how it ended: played through, skipped (and by whom), player error,
removed. The history is split into sessions: a new one starts when nothing
has played for two hours. From the history you can queue a track again, add
it to a playlist or blocklist it.

## Commands

Names can be changed, each command can be turned off, and the minimum rank
is set in the Rules page. Ranks, lowest to highest: everyone, subscriber,
VIP, moderator, streamer.

| Command | Default | Effect |
| --- | --- | --- |
| `!sr <link, words or Spotify>` | everyone | adds a track to the queue, within the rules |
| `!sr on`, `!sr off` | moderators | opens or closes requests, without stopping the music |
| `!sr clear` | streamer | empties the request queue (not the playlist) |
| `!sr remove @viewer [n]` | moderators | removes a viewer's latest request, or the nth counting from the latest |
| `!wrongsong [n]` | everyone | removes your latest request, or the nth |
| `!queue` | everyone | the next three tracks and the queue length |
| `!position` | everyone | where your requests stand and the estimated wait |
| `!song` | everyone | the current track, who requested it, its link |
| `!skip` | moderators | skips to the next track |
| `!promote <n or @viewer>` | moderators | moves a request to the front, behind those already there |
| `!pause`, `!play` | moderators | pauses, resumes |
| `!volume [0-100]` | moderators | sets the volume; without a number, tells it |
| `!songban` | moderators | blocklists the current video and skips it |
| `!srban @viewer`, `!srunban @viewer` | moderators | bans a viewer from song requests (their pending requests are removed), or lifts the ban |
| `!keep` | streamer | adds the current track to the active playlist |

`!sr on`, `off`, `clear` and `remove` are set like the others: their name is
the word after `!sr`. `!sr off the wall` stays a request.

Every refusal replies with its reason ("Les demandes sont fermées pour le
moment.", "Titre trop long (7:12, 6:00 au plus)."). The same reply goes out at
most once every 5 seconds: `!song` and `!queue` once for the whole chat, other
commands once per viewer. The page shows the latest replies since Atelier
started; nothing from the chat is written to disk apart from the requests
themselves.

A viewer who isn't allowed to post links has their `!sr <link>` deleted by
Twitch before Atelier reads it: they can send the bare video ID, or words.

## Rules

| Rule | Default |
| --- | --- |
| Requests open | no: open them from the page or with `!sr on` |
| Pending requests per viewer | 2; subscribers and VIPs 3; moderators and streamer unlimited |
| Delay between two `!sr` from the same viewer | 30 s (moderators and streamer exempt) |
| Track length | 6 min at most, compared in whole seconds; no minimum |
| Queue length | unlimited |
| Duplicates | refused: a track already queued, playing, or played less than 60 min ago. The playlist never counts. |
| A request played through | removed from the queue; or put back at the end |
| Permanent request | no; if yes, a request played through joins the active playlist |
| Where a new request goes | at the end; or at the front, behind requests already there |
| Word search, Spotify links | accepted |
| Announce the current track in chat | no |
| Blocklists | videos, YouTube channels, words (case and accent insensitive, whole words), viewers |

The streamer passes every rule, from chat as from the page. Moderators pass
the closed queue and the delay; the rest applies to them, with their own
limit (none by default).

A YouTube link's length isn't always known when it is requested: the player
reads it on load, and a track longer than allowed is skipped with a message
in chat.

## In OBS

Atelier opens a small server on the loopback (`127.0.0.1` and `::1`), port
47823, changeable in the rules. Addresses are written with `localhost`:
YouTube refuses its player on a page served from `127.0.0.1`.

| Address | Browser source |
| --- | --- |
| `http://localhost:47823/player` | the player, with no picture: add it with "Control audio via OBS" ticked |
| `http://localhost:47823/now-playing` | the current track |
| `http://localhost:47823/queue` | the next requested tracks (`?count=5`), otherwise the next playlist track (`?playlist=0` to show nothing) |

Only one player plays: the last one opened takes over, the others go quiet.
The player reports its state every 2 seconds; after 6 seconds without news,
the Live page shows it as gone. Any player error (private or deleted video,
embedding disabled, age restriction) skips to the next track and says so in
chat; a failing playlist track is skipped on later rounds.

To keep the music out of VODs: in OBS, put the player source on the live
audio track only, not on Twitch's VOD track.

## Skins

The Habillages page sets how the two cards look. Each OBS page loads, in this
order, `obs/obs.css` (the original card), the chosen theme's sheet
(`obs/themes/<theme>.css`), then the user's CSS. It gets the skin through
`/events` (`event: skin`) when it opens and on every change, so OBS follows
without reloading the source.

- Seven themes: Atelier, Bulle, Nuit, Néon, Vinyle, Bandeau, Arcade. Bulle,
  Nuit, Néon and Arcade load their font from Google Fonts.
- Shared settings: dark or light variant (Atelier theme), accent colour,
  corner radius, font. Left empty, they follow the theme.
- Per card: left or right, size, what is shown, how many next tracks.
- The user's CSS (64 KiB at most) only goes through a `<style>` tag: no
  script is accepted. The "Copier la demande pour une IA" button copies a
  text that describes both pages (exact structure, state attributes,
  variables, rules to follow), the settings, both sheets and the current CSS.
  That text lives in `skin-prompt.js` and follows the structure of the OBS
  pages.

Address parameters win over the skin, for one source only: `?theme=light`,
`?align=right`, `?scale=1.25`, `?count=5`, `?cover=0`, `?requester=0`,
`?progress=0`, `?playlist=0`.

An OBS page keeps one `/events` connection open, and Chromium opens only six
at a time to the same address. The catalogue previews therefore use
`?demo=still`: the sample, with no stream.

## Files

In the module's data folder (`modules/stream/`):

| File | Contents |
| --- | --- |
| `config.json` | the rules |
| `skins.json` | the skin of the OBS cards |
| `queue.json` | the queue, the current track, the volume, whether requests are open |
| `playlists.json` | the playlists |
| `history.jsonl` | the history, one line per track, appended |
| `covers/` | cached covers |
