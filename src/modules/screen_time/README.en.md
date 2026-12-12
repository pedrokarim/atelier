# The Screen time module

[Back to the README](../../../README.en.md) · [Français](README.md)

Two measurements, because they answer two different questions:

- **in the foreground**: the app is in front of you, and you are there
  (keyboard or mouse used in the last 5 minutes, or the app is full screen,
  for controller games and videos);
- **open**: one of the app's processes is running, whether you look at it or
  not. This answers "how long has the game been running?".

Widgets: *Temps d'écran* (screen time), *En ce moment* (right now),
*Applications lancées* (running apps), *Les plus utilisées* (most used),
*Cette semaine* (this week), *Budgets du jour* (today's budgets).

## The day

Today's total compared with the average, an hour-by-hour breakdown, a
timeline for each app (in the foreground, or just open) and the ranking.

<p align="center">
  <img src="../../../docs/images/journee.png" alt="Day page" width="860" />
</p>

## History

Over 7, 30 or 90 days, with the average and a comparison with the previous
period. Clicking a day opens it in detail.

<p align="center">
  <img src="../../../docs/images/historique.png" alt="History page" width="860" />
</p>

## Each app

<table>
  <tr>
    <td><img src="../../../docs/images/applications.png" alt="All apps" /></td>
    <td><img src="../../../docs/images/fiche.png" alt="An app's page" /></td>
  </tr>
  <tr>
    <td align="center">Every app, sortable</td>
    <td align="center">An app's page: 30 days, sessions, budget, how long it has been running</td>
  </tr>
</table>

## Budgets

A daily duration per app, reset at midnight. For each budget, you choose:

- **what is counted**: time in the foreground, or time the app is running
  (stricter);
- **what happens when it runs out**:
  - *Prévenir* (warn): a notification as the limit approaches, when it is
    reached, then regular reminders;
  - *Fermer l'application* (close the app): a notification with a countdown
    (60 s by default), a polite close request to its windows, then a forced
    stop 10 s later if it resists. If relaunched, it is closed the same way.

Each notification offers an **extension** (15 min by default), counted in the
day. All these durations are set in **Réglages du suivi** (tracking settings).

<p align="center">
  <img src="../../../docs/images/budgets.png" alt="Budgets page" width="860" />
</p>

## Known limitations

- Time is only counted while Atelier is running.
- A game in **exclusive** full screen covers the notifications; borderless
  windowed mode keeps them visible. Closing works in both cases.
- An app running as administrator can refuse to be closed by a program that
  is not.
- Playing with a controller in a window that does not fill the screen counts
  as being away after 5 minutes without keyboard or mouse (adjustable).
