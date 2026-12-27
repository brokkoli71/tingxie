# Redesign (branch `redesign`) — experimental

The same app with a different interface. What you practise is unchanged:
the five exercises (Hören, Übersetzen, Lesen, Lautschrift, Zeichen), the
Leitner scheduling, word sources and own lists, stroke-order checking, the
breakdowns, sync and the data format. Only how it looks and how you get
around changed. Made with the ui-ux-pro-max skill as a test run; the old
"exercise-book" design rules in CLAUDE.md don't apply on this branch.

## What changed

- **One focus per screen.** Header: wordmark, plus one pill showing the
  current exercise and the number of cards due. It opens a sheet (a
  bottom sheet on phones, a dialog on desktop) with everything set once:
  exercise as five tiles (name + "Audio → Pinyin" etc.), word sources as
  toggle chips, each own list with its own edit button, "Neue Liste", and
  progress as a small bar chart of the Leitner boxes.
- **Actions sit in the thumb zone.** A sticky bottom bar holds "Aufdecken"
  (plus "Erst lernen" on unseen cards), then the three grades, each showing
  when the card comes back ("Gut · 1 Tag").
- **In Hören, audio is the prompt.** A large play button, and it plays by
  itself on every new card once the page has had a tap.
- **Typed pinyin is checked on reveal** (tones ignored) and turns green or
  red. Grading is still yours.
- **No duplicate lines:** once revealed, the prompt makes way for the full
  answer (hanzi · pinyin · German).
- **Progress line** under the header shows how far into the session you are.
- **Keyboard:** Space/Enter reveal or go on, 1/2/3 grade, P play, L slow.
- **List editor:** back button, the list name as the title, the add box at
  the top, newest words first.
- **Dark mode** follows the system; Hanzi Writer and canvas colours follow it.
- Look: warm off-white, ink, one vermilion accent, jade for success. Inter
  for UI text, Noto Serif SC for hanzi. No decorative grids or stamps.

Also fixed on the way: a 300 px writing cell kept half its canvas height
(the original never hit it because its cell size was different), and a
blocked autoplay no longer counts as a broken TTS relay.

## Try it

Locally: `PORT=8081 node server.js` → http://localhost:8081 (own `./data`).

On the TrueNAS, next to the live app, as `tingxie-neu.hannesspitz.de`:

1. Push the branch: `git push -u origin redesign`.
2. On the box, check it out next to the live one:
   `cd /mnt/app_stripe/apps/tingxie && git clone -b redesign https://github.com/brokkoli71/tingxie tingxie-neu`
   then copy `.env` over from `../tingxie/.env` (UID/GID, owner) and
   `mkdir -p data`, owned by the same uid.
   For real progress, add `TINGXIE_DATA=/mnt/app_stripe/apps/tingxie/tingxie/data` to `.env`.
3. `sudo docker compose -p tingxie-neu -f compose.nobuild.yml -f compose.neu.yml up -d`
   → health: `curl localhost:8478/api/health`.
4. Cloudflare: Zero Trust → Networks → Tunnels → the existing tunnel →
   *Published application routes* → add `tingxie-neu.hannesspitz.de` →
   `http://<truenas LAN IP>:8478`. Then Access → Applications → the TingXie
   app → add `tingxie-neu.hannesspitz.de` as another public hostname, so the
   same one-time-PIN policy covers it.
