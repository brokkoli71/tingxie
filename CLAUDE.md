# CLAUDE.md

Project context for Claude Code. Read this before making changes.

> **Branch `redesign`:** an experimental UI. Features, data and logic are as
> described below, but the interface follows `REDESIGN.md`, not the
> "Design system" section (palette, fonts, stamps, chips) further down.

## What this is

**tingxie** (听写, "dictation") is a browser-based Chinese listening-dictation
trainer. Core loop: play an audio clip of a Hanzi word/sentence → user writes
down what they heard → reveal the answer (Hanzi, Pinyin, German meaning) →
user self-grades (Nochmal / Gut / Einfach) → a Leitner-box spaced-repetition
scheduler decides when the card comes back.

Built for a learner who already has ~HSK2, learns fastest by writing (not by
reading/listening passively), and specifically wants to drill listening
comprehension — hence the dictation-first design instead of a
recognize-and-tap format like Duolingo/standard flashcard apps.

A second user (HSK1 beginner, taking a course) has her own progress and word
lists. For her the app also teaches characters: stroke order (checked while
writing), components, and where the character comes from — the `zeichen`
mode, `CHARS`, and user lists below.

## Current state

Frontend is a single self-contained `index.html` — no build step, no npm
dependencies; everything (data, styling, logic) lives in that one file.
Alongside it, `server.js` serves that file and a small progress API from the
same origin, so progress syncs across devices. `server.js` is Node stdlib only
— still no dependencies anywhere in the project. Deployment (Docker +
Cloudflare Tunnel) is documented in `DEPLOY.md`.

## Tech stack (current)

- Plain HTML/CSS/JS, ES2017-ish, no framework
- Google Fonts via CDN `<link>` (Noto Serif SC, Source Serif 4, JetBrains Mono)
- Hanzi Writer (`hanzi-writer@3.7.3`) and its stroke data
  (`hanzi-writer-data@2.0.1`, one JSON per character, fetched on demand) from
  jsDelivr, **pinned**. The one runtime library, loaded `async`; every use
  checks `window.HanziWriter` and falls back to the freehand canvas, so the app
  still works offline or if jsDelivr is blocked. Keep versions pinned.
- Web Speech API (`speechSynthesis`) for TTS, with a fallback (see below)
- Storage: abstracted behind a `Storage.get/set` object (see below) — do not
  call `window.storage` or `localStorage` directly elsewhere in the code

## Storage / sync (done)

The prototype used `window.storage`, a Claude.ai **artifact-only** API. That's
gone: `Storage.get/set` in the `<script>` block now talks to the backend, with
`localStorage` demoted to an offline cache (write-through on save, read
fallback when the server is unreachable). Every save PUTs the *whole* progress
object, so a failed sync self-heals on the next one.

Still true: all persistence must go through `Storage.get(key)` /
`Storage.set(key, value)` — do not call `fetch` or `localStorage` for progress
anywhere else. Keys map to endpoints in `ENDPOINTS` (`STORAGE_KEY` →
`/api/progress`, `VOCAB_KEY` → `/api/vocab`). `Storage.set` keeps one PUT per
key in flight and only the newest value queued, so quick taps can't land an
older state last; the server additionally chains writes per file.
A save the server hasn't confirmed leaves a `<key>:unsynced` flag in
localStorage; while it is set, `Storage.get` serves the local copy and pushes
it up instead of taking the (older) server copy — that is what keeps a save
made while the server restarts from being lost on the next reload. Failed
PUTs retry every 15 s and on `online`; small ones go out with `keepalive` so
a reload can't cut them off. Trade-off: a device with unsynced changes wins
over edits made elsewhere meanwhile (last-write-wins, as before).

API (`server.js`, deliberately this small):
```
GET  /api/progress   -> { "<itemId>": {box, next, seen, correct}, ... }
PUT  /api/progress   <- same shape, overwrites (last-write-wins per user)
GET  /api/vocab      -> { sources: [...], mode, lists: [...], words: {...} }  (see below)
PUT  /api/vocab      <- same shape, strictly validated (validateVocab)
GET  /api/dictionary -> { words: [{hanzi, pinyin, meaning}] }  (other users' own words, read-only)
GET  /api/lookup?q=…[&exact=1] -> { entries: [{hanzi, pinyin, meaning}] }  (HanDeDict, max 5/10)
PUT  /api/char-request <- {char}   (asks for a checked breakdown; GET lists them)
GET  /dict/chars.json  -> automatic breakdowns (static, gzipped)
GET  /api/health     -> {"ok":true}
```
Backed by flat JSON files, written temp-file + rename: one per user, picked by
the `Cf-Access-Authenticated-User-Email` header — `$DATA_DIR/progress.json`
for `TINGXIE_OWNER` and for requests without the header, otherwise
`$DATA_DIR/users/<sha256(email)>.json`; vocab likewise in `vocab.json` /
`users/<sha256>.vocab.json`. The path is a digest, never the header
text. On the LAN the header is spoofable; same accepted risk as below. Optional `TINGXIE_TOKEN` env enables an `X-Tingxie-Token` check; unset
it when running behind Cloudflare Access.

## Deployment target: TrueNAS

Goal: host on the TrueNAS box (same host as the existing Nextcloud AIO setup)
so progress is reachable from any device, following the existing pattern:
Docker container(s) + Cloudflare Tunnel + a subdomain of `hannesspitz.de`
(e.g. `tingxie.hannesspitz.de`).

**Decided: one container, not two.** `server.js` serves the static frontend
*and* the API from the same origin — no nginx/caddy, no CORS, one thing to
keep running. `Dockerfile` + `docker-compose.yml` are in the repo; step-by-step
tunnel setup is in `DEPLOY.md`. Port is bound to `127.0.0.1` so the tunnel is
the only ingress. Progress persists via the `./data` bind mount.

If the Edge-TTS relay lands, it goes in this same service as `/api/tts`.

## TTS chain

Playback speed: words play at 1.0, sentences default to 0.85 (`RATE_SENTENCE`)
because a full-speed sentence blurs together before it can be parsed. The
"langsam" toggle (`slowMode`, 0.7) overrides both and persists across cards
until switched off.

**Current order** (best first), see `speak()` in `index.html`:

0. **`/api/tts`** — Edge-TTS neural relay (`tts/tts.py`, service `tts` in
   compose), voice `zh-CN-XiaoxiaoNeural`. Same audio on every device. Clips
   are cached on disk by (text, voice, rate), so the fixed vocab bank is
   synthesised once and thereafter served locally. Slow playback re-synthesises
   at `-30%` server-side rather than resampling, so pitch and tones survive.
   `serverTts` flips off permanently on the first failure, so an unreachable
   relay costs one request per session.

Fallbacks, in order:

1. **Local browser voice** via `speechSynthesis`, if `getVoices()` returns
   anything with `lang` starting `zh`. Phones generally have a good one.
   This deliberately misses espeak-ng on Linux, which reports `cmn` rather
   than `zh`: its formant synthesis renders tones unreliably, which is worse
   than useless in a listening trainer. Don't "fix" the filter to match `cmn`.
2. **Google Translate's unofficial TTS endpoint**, via a plain
   `<audio src="https://translate.google.com/translate_tts?...">` (no key, and
   no CORS problem since it's a media element, not a `fetch`). Undocumented —
   could break or get rate limited without notice. Flagged in the UI when
   active.

The relay is why the app is no longer purely dependency-free: `tts/tts.py`
needs the `edge-tts` package, installed at container start (see compose) so
there is still no build step. `server.js` and `index.html` remain
dependency-free.

## Data model

```js
// ITEMS: static vocab/sentence bank
{ id: 'w01', hanzi: '大家', pinyin: 'dàjiā', meaning: 'alle (Personen)', level: 2, type: 'word' }
// type is 'word' | 'sentence'; level is an approximate HSK 2.0-standard tag, not exam-precise

// EXAMPLES: one usage sentence per word id, same three fields, no id/level/type
{ w01: { hanzi: '大家好,我叫小明。', pinyin: 'Dàjiā hǎo, wǒ jiào Xiǎomíng.', meaning: '…' } }

// progress: spaced-repetition state, keyed "<itemId>:<mode>" — one Leitner
// box per (item, exercise mode), since recognition and production decay
// differently. Item ids never contain ':'.
{ 'w01:listen': { box: 1-5, next: <timestamp ms>, seen: <count>, correct: <count> } }
```

```js
// CHARS: per-character breakdown, German, hardcoded (trusted like ITEMS).
// Covers every character of the bank's words; anything else (own words)
// shows stroke order plus "Herkunft noch nicht erfasst".
{ '好': { py: 'hǎo', de: 'gut', kind: 'Sinnzeichen',
          parts: [['女','Frau'], ['子','Kind']], story: 'Eine Frau 女 mit ihrem Kind 子 …' } }
// kind: Bildzeichen | Sinnzeichen | Laut-Sinn-Zeichen | Symbol | Kurzform
// (radical short forms like 亻: parts = the full form, tappable); absent =
// origin disputed. Characters not in CHARS fall back to dict/chars.json (automatic,
// "auto": true, no German story, maybe MMAH's English hint as `en`; see "Character breakdowns" below). parts[i][2] is the reading of a sound component ("Klang mǎ").
// Source: Make Me a Hanzi, checked; folk etymologies (我 = "hand + weapon",
// 朋 = "two moons") deliberately not passed on — "Herkunft umstritten" instead.

// vocab (per user, /api/vocab): the learner's own lists
{ sources: ['hsk1', 'l…'],                 // enabled deck sources; unset = hsk2, hsk3, sent
  mode: 'listen',                           // the one exercise mode; unset = listen
  lists: [{ id: 'l…', name: 'Lektion 3', created: <ms>, items: ['h05', 'u…'] }],
  words: { 'u…': { hanzi, pinyin, meaning } } }   // own words; bank words keep bank ids

// Zeichen cards are keyed 'z' + the character: 'z好:zeichen'.
```

`migrateProgress()` rewrites pre-modes keys (bare `w01`) to `w01:listen` on
load and saves immediately; it's idempotent, so it can stay indefinitely.

## Exercise modes

Five named types (`MODES` in `index.html`), *not* an input×output matrix —
the matrix yields 12 mostly-degenerate combinations and turns the app into a
settings screen. User vocabulary for the axes is pinyin / deutsch / hanzi.

| id | chip | prompt | answer (word) | answer (sentence) |
|----|------|--------|---------------|-------------------|
| `listen` | Hören | audio only | type pinyin | type pinyin |
| `de2hz` | Übersetzen | German meaning | draw the hanzi, or type pinyin | **not offered** |
| `hz2de` | Lesen | hanzi | German meaning, self-assessed — no input | same |
| `py2de` | Lautschrift | pinyin | German meaning, self-assessed — no input | same |
| `zeichen` | Zeichen | word with the character blanked (你＿), pinyin, meaning | write the one character, stroke order checked (Hanzi Writer quiz) | — |

Übersetzen (`de2hz`) is answered by drawing or by typing pinyin — a small
"zeichnen | tippen" switch at the end of the card's prompt label line
(`translateSwitchHtml()`, no extra row). One mode, one progress entry: the
question is whether you know the word; forming strokes is Zeichen's job. The
choice is per device (`translateForm`, `tingxie-uebersetzen` in localStorage),
since drawing suits a phone and typing a keyboard.

`zeichen` cards are **characters, not words**: one per distinct character of
the active word items (sentence cards contribute none), in order of first
appearance, so a course's characters arrive in course order. Every card is
asked without an outline; "Antwort zeigen" mid-quiz animates it.

**Learning first is opt-in, in every mode.** New cards are asked as if known
(most new vocab was already met in class). Unseen cards show an
"erst lernen" pill next to "langsam" (no extra row): it opens the card
revealed — for `zeichen`, stroke animation + breakdown, then trace over the
outline — with "Weiter" instead of grades. Nothing is saved; the card is
re-queued 4 later and asked for real, and only that answer starts its box
(`learning`, `learnedNow`, `learnNext()`).

The login email (`/cdn-cgi/access/get-identity`, answered by Cloudflare
Access itself, no server code) sits right-aligned in the box-stamp row of the
details panel, so it costs no vertical space; empty locally/on the LAN.
The breakdown replaces the example sentence on these cards so they still fit
a phone screen. `py2de` (reading pinyin and translating it) skips items
without pinyin (own words not filled in yet), see `modeApplies()`.

On every other card, the revealed hanzi are tappable (faint dotted underline):
a tap opens that character's breakdown inline with a small looping stroke
animation. Untouched, the card looks exactly as before — keep it opt-in.
Inside a breakdown the components are tappable too: the note shows the
component's own breakdown in place, with "← zurück zu …" (a trail per note).
Above it a line keeps the component's role in the character it came from
("in 写: Rest von 舄 xì"): a part's gloss is its role *there*, which may be
far from its meaning on its own (王 in 望, 与 in 写). When writing `CHARS`,
point a part at the component it really is where one exists (⺼, not 月,
for flesh) and gloss lookalikes as what they stand for ("Rest von …").

Two rules in code, `modeApplies()` and `answerFormat()`, and both are
pedagogical rather than technical:

- **Listening is always typed, never drawn.** What a listening card tests is
  whether you heard and parsed it, not whether you can form the strokes. The
  canvas belongs to `de2hz` alone (Übersetzen, unless switched to "tippen").
  Pinyin is entered plain — no tone marks.
- **`de2hz` is not offered for sentences** — writing a whole sentence in hanzi
  from a German prompt is a translation exercise well beyond HSK2/3.

The deck is the enabled *sources* × the **one** chosen mode.
Sources (`SOURCE_CHIPS`, chips in the details panel, synced per user in
`vocab.sources`): `hsk1`/`hsk2`/`hsk3` (bank words by level), `sent` (the
sentence cards), and each user list. Default `hsk2, hsk3, sent` × Hören =
78 + 20 = 98 cards. Anything
that walks (item × mode) goes through `deckCards()` — queue building, stats,
and the "keep practising" path all do — which applies `modeApplies()`.

Audio is available in *every* mode by design — in `de2hz` it's a pronunciation
hint, and whether to use it is the learner's call. **One mode at a time**:
the mode chips are radio buttons (simpler UI; a session is one kind of task).
The choice is synced per user as `vocab.mode` (`applyMode()`; unset = Hören,
or the first entry of the old per-device `tingxie-modes` list, which is only
read for that). `enabledModes` stays an array of one so the deck code is
unchanged. Sources are multi-select and may be switched off entirely: an
empty selection is stored as `[]` and kept (only an *unset* selection gets
the defaults). "bearbeiten" opens the selected list (newest of several), else
the newest. The card then shows
`renderEmptyDeck()` — 空, which half is missing or why the combination is
empty (e.g. Sätze × Zeichen), and the one fixing action ("Auswahl öffnen",
or "Wörter hinzufügen" for an empty own list). `NEW_PER_SESSION`
(12) caps unseen cards per session — except for the **newest enabled list**,
whose new cards all come at once: a lesson just added is what the learner
wants to drill now. New Zeichen cards keep their order, interleaved with the
shuffled new word cards.

Leitner intervals (`INTERVAL_MS` in the code): box1 = 10 min, box2 = 1 day,
box3 = 3 days, box4 = 7 days, box5 = 21 days. Grading "Nochmal" resets to
box1 and reinserts the card ~4 cards later in the current session queue.
"Gut" = +1 box, "Einfach" = +2 boxes (capped at 5).

Vocab currently: 176 items — 78 HSK1 words (`h01`–`h78`), 78 HSK2/HSK3 words
(`w01`–`w78`, hand-picked from mandarinbean.com's 2.0-standard lists), 20
sentences. Extending the bank is appending to `ITEMS` plus an `EXAMPLES` entry
— and a `CHARS` entry for every new character, or its Zeichen card has no
breakdown.

## User lists

"＋ Liste" in the details panel creates a list (default name "Lektion n") and
opens the editor in place of the card; "bearbeiten" opens the newest.
**No confirm steps, everything saves itself** — no "prüfen", no preview, no
"übernehmen":

- **Adding.** One box below the list; Enter is only a new line. "＋
  hinzufügen" takes the whole box (`takeBox()`), and so do "Fertig" and
  switching lists (`flushPending()`), so the last word typed isn't lost.
  Parsing is `parsePaste()` over the whole text: one word per line, hanzi +
  pinyin (tone marks, tone numbers → marks, or toneless) + German, and also
  OCR-style tables where hanzi, pinyin and German land on consecutive lines.
  Pinyin vs. German is decided by syllable count (`PINYIN_SYLLABLES`)
  matching the character count, falling back to tone-marked tokens. A box of
  pure pinyin takes each line's first hint; lines without one stay in the box.
- **Hints while typing.** The line under the caret is looked up live
  (`hintsFor()`: hanzi prefix, toneless pinyin prefix for typing without
  a Chinese keyboard, or — from 3 letters — the start of any word of the
  German meaning, "kind" → 孩子; pinyin matches rank first) against bank words, own words and other users' words;
  matches show under the box ("schon in der Liste" greyed out), one tap adds
  the word and drops the line. Pure pinyin nobody has entered yet is spelled
  from `CHARS` (`composeFromChars()`: syllable split, one character per
  syllable, at most 3), after the real matches and marked "zusammengesetzt —
  prüfen" — those may not be words at all. No match shows nothing.
- **External dictionary.** HanDeDict (CC BY-SA 2.0 DE, release 2011-05-28,
  ~135k entries) as `dict/handedict.tsv.gz`, built by `tools/build-dict.js`
  (drops proper names and tags, keeps two senses; see `dict/LICENSE`) and
  searched server-side by `/api/lookup`: hanzi prefix, toneless pinyin
  prefix, or German word start. It has no frequencies, so "commonness" is
  the mean log count of words each character occurs in (孩子 beats 伢 for
  "Kind"). Its hints come after known words, are fetched when typing pauses
  (`dictLookup()`, cached per query), and are **always labelled** "externes
  Wörterbuch (HanDeDict)"; fields filled from it stay marked until touched.
  The editor shows the attribution the licence requires. A data file, not a
  dependency — `server.js` still only uses the stdlib (`zlib`).
- **Completion** (`completeRow()`): empty fields of a new word are filled,
  best source first, from own words in other lists, other users' words
  (`GET /api/dictionary`: hanzi/pinyin/German only — no list names, ids,
  progress or whose word it is; the requester's own file is skipped), the
  external dictionary (already-fetched results; anything still empty after
  adding is looked up exactly afterwards, `fillFromDict()`), then
  `CHARS` (single character: pinyin + German; several: pinyin joined from the
  characters, flagged "prüfen" since polyphones make it a guess). Typed
  toneless pinyin that matches a known reading gets its tone marks.
- **Editing.** Own words are inputs right in the list; edits save debounced
  while typing and at once on leaving the field. Filled-in fields stay marked
  as suggestions (dashed jade border, source named under the row) until
  touched; the marks (`marks`) live in memory only — the vocab file has no
  room for them and doesn't need it. A corrected hanzi that is a bank word or
  another own word repoints the list there; otherwise it is completed afresh.
  Bank words are editable too: pinyin/German go into `vocab.words` under the
  **bank id** (an override, noted "deine Fassung" with the bank's text), which
  `rebuildIndex()` merges over the bank item for this user — same id, level,
  type and progress. Editing back to the bank's text drops the override;
  `pruneWords()` never prunes overrides. A bank word's hanzi can't change, so
  correcting it repoints the list (to a new own word if need be). The rows'
  inputs look like plain text until hovered/focused. × removes.
- **Nothing gets lost** on reload or server restart: edits flush on
  `pagehide`/`visibilitychange`, a half-typed line is kept per device and
  list (`tingxie-draft` in localStorage), and see `Storage` for unsynced
  saves. A reload while practising shows the same card, revealed or not
  (`tingxie-card` in sessionStorage, `saveCardState()`; the card goes first
  in the rebuilt queue if it is still in the deck) — per tab, deliberately
  not in the address: a history entry per card would make "back" step
  through cards.
- **The address holds the view:** `#modus=…&stapel=…&liste=…` (`hashFor()`,
  kept current with `replaceState` on every render). Opening the editor
  pushes a history entry, so the phone's back button closes it
  (`popstate`), and "Fertig" steps back over it (`closeEditor()`). A reload
  reopens the editor from `liste`; modus/stapel from the address are applied
  only on a *fresh* visit (bookmark, home-screen link — `applyHashChoice()`),
  since on a reload the synced choice may be newer (another device).

A word that exists in the bank keeps the **bank id**, so it shares one
progress history instead of being learned twice; an own word in several lists
is one word, and an empty field on re-adding never blanks the stored value.
Own words get `u…` ids; deleting a list prunes words no list references (their
progress stays in the file, unscheduled). The intended "scanner" is the
phone's own text recognition (Live Text / Google Lens) pasting into this box —
no OCR in the app.

## Character breakdowns

Two tiers. `CHARS` in `index.html` is hand-written and checked (bank
characters plus some from user lists). Every other character gets an
automatic entry from `dict/chars.json.gz`, built by `tools/build-chars.js`
from Make Me a Hanzi (LGPL) and HanDeDict: pinyin, German meaning, kind and
parts (meaning part glossed from a German table in the script, sound part
with its reading) — **no German story**. Pictographs and ideographs keep
MMAH's English hint as `en` (~2000 characters: "A horse galloping to the
left"), shown in italics and labelled "Erklärung englisch, ungeprüft" — the
user chose English over a translation; MMAH has errors (鸟 → 烏), so it stays
unchecked. Where English Wiktionary (kaikki.org's extract, a second,
optional argument to the build) tells the origin and its parts are the
components the character is drawn with, the origin is Wiktionary's instead
(`"wk": true`, `tools/wiktionary.js`): kind, meaning vs sound part, and its
first sentence as `en`. Make Me a Hanzi stays the source of the shape.
Against CHARS, Wiktionary's kind agrees in 85 % of characters, MMAH's in
74 % (MMAH calls 你, 他, 听, 字 ideographic, with folk hints); an MMAH hint
is dropped where Wiktionary contradicts its kind. A simplified form told
under its traditional one counts only where the changed component is said
the same (馬 → 马; not 陰's 侌 → 阴's 月). `charInfo(c)` picks CHARS first. Automatic
entries are labelled "automatisch erstellt" in the app, with a button
"bessere Erklärung anfordern" (PUT `/api/char-request`), which counts the
request in `$DATA_DIR/char-requests.json` (`{char: {count, first, last}}`,
nothing about who asked).

**Maintenance, for a future session:** read the requests
(`ssh truenas_admin@truenas-scale cat /mnt/app_stripe/apps/tingxie/tingxie/data/char-requests.json`,
or `GET /api/char-request`), write checked `CHARS` entries for them, most
requested first, in the existing style — Make Me a Hanzi and Wiktionary as sources, folk
etymologies left out, "Herkunft umstritten" when unsure. Then rebuild
`dict/chars.json.gz` (`node tools/build-chars.js <dictionary.txt> <kaikki-Chinese.jsonl>`;
the script skips characters CHARS already has) and
remove the handled characters from the requests file.

## Example sentences (`EXAMPLES`)

Every word has one example sentence, keyed by word id in the `EXAMPLES` object
next to `ITEMS`. It is shown on reveal of a word card — in *every* mode — as a
seal-red margin note under the answer, with its own small play button (sentence
rate, honouring "langsam").

Two deliberate constraints:

- **Examples are not cards.** They're context, not drill material; making them
  drillable would double the deck and re-introduce exactly the difficulty
  ceiling that the sentence rewrite removed.
- **The frame around the new word is HSK1.** The point is that the target word
  is the only unknown in the sentence, so the usage reads off immediately.
  When adding vocab, add its example in the same spirit — short, concrete, and
  built from 我/你/他, 是/有/在, 很/不/都, and HSK1 nouns.

Sentence *cards* (`type: 'sentence'`, `level: 1`) were rewritten down to HSK1
too: the old bank drilled 虽然…但是, 越…越, 把 and 一边…一边, which tests grammar
parsing rather than listening. Keep new sentence cards short and HSK1-shaped;
grammar beyond that belongs in a different exercise, not in dictation.

## Design system — preserve this, don't default back to generic styling

Deliberate "Chinese exercise-book" identity, not a generic flashcard-app
look. If extending the UI, stay inside this system rather than introducing
new colors/components ad hoc:

- **Palette:** paper `#f1ede2`, ink `#211f1a`, ink-soft `#57534a`, seal red
  `#b3352a` / `#8c2a21` (primary actions, corner tag), jade green `#3d6a55`
  (mastery/success), grid line `#b9c3cf`, card surface `#fbf9f3`
- **Type:** "Noto Serif SC" for Hanzi display, "Source Serif 4" for German
  body text, "JetBrains Mono" for Pinyin, labels, and stats (all via Google
  Fonts CDN)
- **Signature element:** answers are handwritten on 米字格 cells (`.write-cell`,
  one canvas per character, dashed cross-and-diagonal guides) — squared
  practice paper, not a text field. The level/type tag on each card is a small
  rotated seal-stamp-style badge. Keep these motifs for any new input/tag UI.
  The old ruled-paper `textarea.grid-paper` rule is unused but kept as a
  reference for the ruled-line treatment.
  `.hw-cell` is the same 米字格 for the stroke-checked Zeichen writing (guides
  as a CSS background under Hanzi Writer's SVG; radicals render in seal red).
  Character breakdowns (`.zi-note`) reuse the example sentence's seal-red
  margin-note look.

## Conventions

- Code (identifiers, comments): English
- User-facing UI strings: German
- Flat layout, no `/frontend` + `/backend` split: `index.html` and `server.js`
  sit next to each other. Keep it that way unless there's a real reason.
- No dependencies, in either file. Both are stdlib/browser-only, which is why
  there is no build step, no lockfile, and no install in the Dockerfile. The
  one exception is the pinned Hanzi Writer CDN script (see Tech stack), which
  is optional at runtime.

## Security invariants

Only the things that are load-bearing and easy to break by accident:

- **Writes stay `PUT` + `Content-Type: application/json`.** This is the whole
  CSRF defence: neither is reachable from a cross-origin HTML form, and the
  server sends no CORS headers, so the preflight they force fails. Re-adding
  `POST` or dropping the content-type check reopens it — a form with
  `enctype="text/plain"` is a no-preflight "simple request" and the write would
  land. Don't assume Cloudflare Access covers this; `CF_Authorization` is
  typically `SameSite=None`.
- **Static files come from the `STATIC` whitelist, never from `url.pathname`.**
  Building a path from the request is how traversal gets in.
- **Item text is escaped with `esc()` wherever it reaches `innerHTML`** —
  prompt, tag, answer, example, character note, editor rows. Own words and list
  names are user input synced through the server, so this is a live XSS sink
  now, not a theoretical one. New render sites must use `esc()`; chip labels
  use `textContent`. `validateVocab` caps shapes and sizes but deliberately
  does not try to sanitise — escaping on output is the defence.
- Progress data reaching the DOM must stay numeric-only (the `validateProgress`
  check enforces it server-side); it's currently used as array indices, not
  rendered as text.

Cloudflare Access (One-time PIN, allowed emails listed in the policy) fronts the public
hostname — see DEPLOY.md. It does *not* cover the LAN: the container binds all
interfaces so `cloudflared` can reach it, so anyone on the home network can
read and write progress directly. Accepted for now; revisit if the app ever
holds anything beyond dictation progress.

Not addressed, deliberately: no rate limiting (single user behind Access), and
`TINGXIE_TOKEN` lives in `localStorage` when used.

## Open TODOs (roughly priority order)

1. Session shaping: `NEW_PER_SESSION` caps new cards *per session*, not per
   day — reloading grants another 12. A real daily cap needs a persisted
   date+count; the progress API accepts extra fields, so a `__meta` entry
   would pass validation, but it's a hack worth thinking about first.
2. Checked `CHARS` entries for requested characters — see "Character
   breakdowns" for where the requests are and how to handle them.
3. Vocab expansion beyond the current 176 items
4. Offline cache in `localStorage` is per device, not per user: on a shared
   device, the second user's offline fallback would read the first's cache.

Done: backend sync + `Storage` swap; Docker/compose + tunnel docs
(`tingxie.hannesspitz.de`).

## Local dev

No build step, no dependencies:

```sh
node server.js     # http://localhost:8080, progress in ./data/progress.json
```

Opening `index.html` as a `file://` URL still renders, but every save will fail
(no `/api/progress` origin) and fall back to `localStorage` — use the server.
