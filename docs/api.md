# The SUB/WAVE API

SUB/WAVE exposes a large HTTP API, an [MCP server](./mcp-server.md), Icecast
stream mounts, and outbound [webhooks](../controller/src/routes/webhooks.ts).
The easiest way to discover and try all of it is the built-in **Connect** page.

## Connect (admin → Connect)

Sign into the admin panel and open **Connect** (`/admin/connect`). It has four
tabs:

- **Endpoints** — the curated integration subset of the HTTP API, grouped and
  searchable. Each endpoint expands to its description, parameters, a sample
  response, a *Copy as curl* button, and an inline **playground** that fires the
  real request against this station (admin auth is handled for you). Endpoints
  that change the live broadcast are flagged `on-air` and ask for confirmation
  before sending.
- **MCP** — connect an agent (Claude Code, Claude Desktop, any MCP client) to
  the station's [20 MCP tools](./mcp-server.md). The controller serves MCP over
  HTTP at `/api/mcp`, so the tab gives a copy-ready `claude mcp add --transport
  http …` command with this station's URL — no clone, no local process. A stdio
  setup is offered as the local-only alternative.
- **Integrations** — the stream URLs (with live on/off state per mount),
  now-playing feeds, and paste-ready recipes for **Music Assistant** and **Home
  Assistant**. To send listener requests from a Home Assistant dashboard or
  from Assist, see [Request a song from Home Assistant](./homeassistant/README.md).
- **Webhooks** — the push direction: register outbound HTTP POSTs that fire on
  station events (track changes, requests, on-air segments), with every payload
  shape documented.

## Building a public station page

The unauthenticated reads are enough to render a full programming guide without
an admin credential:

- `GET /schedule` — show definitions, the 7×24 grid, and a persona index
  (`id`, `name`, `tagline`, `avatar`). Each show carries `personaId` for its
  host and `guestPersonaIds` for its co-hosts; both are ids you join against
  that index, and both are resolved against the live roster, so a persona
  deleted after the show was saved simply drops out.
- `GET /personas` — the same persona index on its own, for a "meet the DJs"
  page that doesn't need the week grid.
- `GET /dj` — who is on air *right now* (a scheduled show can put someone other
  than `activePersonaId` behind the mic).
- `GET /now-playing` — the current track, plus `context.activeShow` with the
  live show's host and guests already hydrated.
- `GET /lyrics/current` — lyrics for the track a listener is hearing, when the
  operator has the Lyrics panel on (see **Lyrics** below).

**Show text for listeners.** A show carries two pieces of text. `description`
(up to 300 characters, `''` when the operator has not set one) is written for
listeners. `topic` is the DJ's brief: instructions written for the model, often
long. Show `description` when it is non-empty and fall back to `topic` when it is
empty, which is what the web player does. Both `/schedule`'s shows and
`/now-playing`'s `context.activeShow` carry both fields; `description` is absent
from an older controller, so treat a missing key as empty.

**Persona souls are opt-in.** A persona's `soul` is its system prompt rather
than a written bio, so the roster-wide reads above publish it only when the
operator turns on **Settings → Station → Public API → publish persona souls**.
Off (the default), the field is *absent* rather than empty — both `/schedule`
and `/personas` report which mode you're in via `soulsPublished`, so a client
can hide the bio column instead of rendering blank cards. `tagline` is the field intended for
public display and is always present. `GET /dj` publishes the on-air persona's
soul regardless, as it always has.

## Three auth classes

Every documented endpoint falls into one of three, and the Connect page badges
each one:

- **public** — no credential. `/health`, `/now-playing`, `/state`, `/schedule`,
  `/personas`, `/dj`, `/request`.
- **station** — the station's *listener* password (**Settings → Privacy**), a
  different secret from the admin one and a different gate: **open on a public
  station, closed on a private one**. `GET /similar-tracks` is the first of
  these. It is what lets an operator point a call-in agent at their library
  without handing it the admin console.
- **admin** — HTTP Basic with `ADMIN_USER` / `ADMIN_PASS`. `/dj/*`, `/library/*`,
  `/settings`, `/sfx`, `/jingles`, and everything else operational.
  Ten different wrong passwords lock the client for 15 minutes: a `429` with
  `Retry-After` and `{"code":"admin_locked"}`, which refuses the right password
  too. Re-sending one wrong password counts once. A client that draws its own
  sign-in form checks a password with `GET /admin-auth` (`204` when right, a
  `401` with no Basic challenge when wrong). Once three or fewer tries are left,
  that `401` carries `X-Admin-Attempts-Remaining` (`3` down to `0`, where `0` is
  the try that locked), so the form can warn before the lock. Earlier wrong
  tries carry no count. Every route behind the same sign-in gate
  (`requireAdminUi`) sends it the same way, which is `GET /admin-auth` and the
  console's `GET /geocode`; no ordinary admin route does. See
  [the login recovery notes](updating.md#the-admin-console-wont-accept-your-login).

A station-gated read takes the password in any of three carriers, tried in that
order:

```bash
curl -H "x-station-auth: $STATION_PASSWORD" '…/api/similar-tracks?id=a1b2c3'
curl -H "Authorization: Bearer $STATION_PASSWORD" '…/api/similar-tracks?id=a1b2c3'
curl '…/api/similar-tracks?id=a1b2c3&auth=<password>'
```

**Prefer the header.** `?auth=` exists because it is the same token the Icecast
stream mount already takes (`web/lib/stationAuth.ts`), so a client that has
already built a stream URL needs nothing new — but a query string lands in
reverse-proxy access logs, browser history and `Referer`. Use it only where a
header is genuinely not available. An `Authorization: Basic` header is never
read as a station token: admin credentials are a separate secret and accepting
them here would quietly widen the gate.

Failed attempts on a station-gated read are rate-limited per IP (20 per 15
minutes) in their **own** counter — spending them cannot lock a listener out of
the player's password box, which has a separate one.

## Listener requests

`POST /request` takes a listener's free-text request (see the Connect page for
the receipt and `GET /request/:id` polling). A client can tell whether the
request line is open **before** a listener types, from `GET /state` →
`requests`. This field is a public contract:

```json
{ "requests": { "open": true } }
```

```json
{
  "requests": {
    "open": false,
    "reason": "show",
    "message": "Requests are closed during Harbour Session. They reopen when the show ends."
  }
}
```

- `open: true` carries nothing else. `open: false` always carries `reason`
  and `message`, and nothing else.
- `reason` is `"station"` (the operator turned requests off for the station:
  **Settings → Station → Listener requests**, or `REQUESTS_DISABLED`) or
  `"show"` (the show on air, by schedule or takeover, has **Close listener
  requests** on). The station switch wins when both apply.
- `message` is the line to show in place of the request form: one line of
  plain text, never markup, ready to show as it is. Render it as text, not
  HTML, since it can carry the operator's show name. The lines are
  `Requests are temporarily closed.` for `station`, and
  `Requests are closed during <show>. They reopen when the show ends.` for
  `show` (`Requests are closed during this show. They reopen when it ends.`
  for a show with no name). When the show after it closes requests too, the
  `show` line makes no promise to reopen:
  `Requests are closed during <show>, and the show after it keeps them closed.`
  Show the line you are given rather than rebuilding it from `reason`.
- **A missing `requests` field means open.** A controller from before this
  field publishes none, and its `POST /request` still answers for itself.
- The field follows the clock and the schedule: when a closing show starts or
  ends, by the weekly grid or a takeover, the next `GET /state` says so, with
  no restart. A request accepted before a closing show starts that would air
  inside it is dropped before it airs, though its `GET /request/:id` status
  still reads as accepted. Players poll `/state` every 5 s, so a client's copy can lag by
  its own poll interval.

`GET /state` and `POST /request` read one decision. Whenever `requests.open`
is `false`, `POST /request` answers `503 { "success": false, "message" }` with
the same `message`, before it looks anything up. The reverse does **not** make
every request succeed: `POST /request` can still answer `503` while `/state`
says open, when nobody is tuned in (the DJ is on autopilot and the request
line reopens the moment someone listens). That pause is left out of
`requests` on purpose: the client asking is often the first listener, and
showing them a closed line would be wrong the moment they tune in. Handle a
`503` from `POST /request` by showing its `message`, whatever `/state` said.
The usual `400` and `429` answers apply as well.

## Lyrics

`GET /lyrics/current` serves lyrics to listener-facing players and custom
skins. It is on by default, and the operator can turn it off under **Settings →
Listeners → Lyrics** (`settings.lyrics.enabled`); while off it answers `403` and
`GET /state` carries `lyrics: { enabled: false }`, which is how a skin knows to
hide its panel. It is
a **station** read, gated like `/similar-tracks`: open on a public station, and
on a private one it needs the station password (`x-station-auth` header).

A listener hears the stream `stream.bufferSeconds` behind the live edge, so a
player passes the track it is showing as `?songId=` (now-playing's
`subsonic_id`). The station answers for the on-air track or one of the three
before it, and refuses anything older with `409`. Without `songId` it answers
for the on-air track.

```json
{
  "songId": "abc123",
  "synced": true,
  "offsetMs": 0,
  "lines": [
    { "startMs": 12500, "text": "First lyric line" },
    { "startMs": 15300, "text": "Second lyric line" }
  ],
  "source": "music-server",
  "pending": false
}
```

- `startMs` is on the **played** timeline: when the dead-air trim cut a silent
  head off the track, the lines are already moved back by the same amount, so a
  player compares them with elapsed time since the track started. Untimed
  lines carry `null` and `synced` is `false`.
- `offsetMs` is the station's correction for this track's lyric file, set by
  the operator. It is not folded into the lines; a player adds it at render
  time: `effectiveElapsedMs = elapsedSinceTrackStartMs + offsetMs`. Positive
  advances the highlighting, negative delays it.
- Empty `lines` means the track has no lyrics, or the item is not a library
  track (`songId: null`). Instrumental placeholders (`[au: instrumental]`) count
  as no lyrics, and so does a music server without the OpenSubsonic lyrics
  endpoint (it answers that call with HTTP 404 or 501).
- `503` means the music server did not answer. It is never "no lyrics": retry
  after the `Retry-After` seconds.
- `source` is where the lines came from: `music-server`, or `lrclib` (below).
  It is `null` when there are no lines. A player can credit LRCLIB with it.
- `pending: true` means the station is still looking the track up on LRCLIB and
  the answer may improve, so ask again after a few seconds. Both fields are
  optional: a station from before the fallback omits them.

**The LRCLIB fallback.** With **Settings → Listeners → Lyrics panel → LRCLIB
fallback** on (`settings.lyrics.lrclib`, on by default, and only while the
panel itself is on), a track whose music-server lyrics are untimed or missing is
looked up on [LRCLIB](https://lrclib.net) when it joins the queue, and again
when it goes on air if that first try failed. That sends the
track's artist, title, album and length to lrclib.net, or to `LRCLIB_URL` for a
self-hosted instance. Only a file within 2 seconds of the track's length is
used, so a different cut is not timed against this one. The music server's
timed lyrics always win, and LRCLIB lyrics reach this panel only, never the
DJ's vocal timing. The station remembers each answer, so a track is asked about
once (a miss again after 30 days). The station offset and the trim shift apply
to LRCLIB lines exactly as to the music server's.

The operator sets the correction with `PUT /lyrics/offsets/:trackId` (admin),
body `{ "offsetMs": 2900 }`, a whole number from `-30000` to `30000`; `0`
clears it. It applies to every listener. The Classic and Drift players show
synced lyrics on the stage (Classic beside the track info, Drift as the centre of
the page), and their timing controls (beside **♪ Lyrics**) offer this control to
a browser signed in to the admin console. A listener hides or shows lyrics with
the lyrics button beside the track, or `L`. The native app shows them on its Live
page under a one-row track header, applies this offset, and offers only the
device's own timing nudge, since it has no admin sign-in.

## Broadcast audio processing

Broadcast audio processing is configured via the top-level `broadcastProcessing`
block on `GET /settings` and `POST /settings` (both **admin**-gated). By default
`preset` is `"off"` (transparent pass-through with the always-on safety limiter
at `-1` dBFS), `scope` is `"master"`, and `voice.preset` is `"default"`
(matching the historical `mic_chain` compressor and `1.4`× makeup), so upgrading
an existing station changes nothing.

```json
{
  "broadcastProcessing": {
    "preset": "classic-fm",
    "scope": "master",
    "stereoWidth": 0.25,
    "multiband": {
      "enabled": true,
      "drive": 0.65,
      "lowGainDb": 1.5,
      "midGainDb": 0.5,
      "highGainDb": 1
    },
    "busComp": {
      "enabled": true,
      "thresholdDb": -16,
      "ratio": 2.5,
      "attackMs": 10,
      "releaseMs": 180,
      "gainDb": 2
    },
    "limiterCeilingDb": -0.8,
    "voice": {
      "preset": "default",
      "enabled": true,
      "thresholdDb": -18,
      "ratio": 4,
      "attackMs": 5,
      "releaseMs": 120,
      "gainDb": 7,
      "makeupGain": 1.4
    },
    "customPresets": []
  }
}
```

### Bus presets

Bus presets govern stereo width, multiband, bus glue, and the limiter ceiling.
They are independent of `scope`, `voice`, and `customPresets`: changing `scope`,
`voice`, or `customPresets` never flips `broadcastProcessing.preset` to `"custom"`,
and selecting a bus preset preserves the current `scope`, `voice`, and
`customPresets`.

| Preset | `stereoWidth` | Multiband (`enabled`, `drive`, L / M / H dB) | Bus comp (`enabled`, thr / ratio / atk / rel / gain) | `limiterCeilingDb` |
| --- | --- | --- | --- | --- |
| `off` *(default)* | `0` | off (`0`, `0` / `0` / `0`) | off (`-12` / `2` / `15` / `250` / `0`) | `-1` |
| `subtle-glue` | `0.12` | off (`0`, `0` / `0` / `0`) | on (`-14` / `1.8` / `20` / `250` / `1`) | `-1` |
| `modern-stream` | `0.18` | on (`0.4`, `0.5` / `0` / `1.5`) | on (`-15` / `1.6` / `30` / `200` / `1`) | `-1` |
| `classic-fm` | `0.25` | on (`0.65`, `1.5` / `0.5` / `1`) | on (`-16` / `2.5` / `10` / `180` / `2`) | `-0.8` |
| `club-punch` | `0.35` | on (`0.8`, `3` / `-0.5` / `1.5`) | on (`-15` / `2.8` / `18` / `120` / `2.5`) | `-0.6` |
| `late-night-warm` | `0.1` | on (`0.35`, `1.5` / `0` / `-1.5`) | on (`-15` / `2` / `25` / `350` / `1`) | `-1` |
| `public-radio` | `-0.15` | on (`0.45`, `-1.5` / `1.5` / `-0.5`) | on (`-18` / `3` / `12` / `300` / `2.5`) | `-1` |
| `custom:<slug>` | *(saved)* | *(saved)* | *(saved)* | *(saved)* |
| `custom` | *(any)* | *(any)* | *(any)* | *(any)* |

### User custom presets (`broadcastProcessing.customPresets`)

Operators can save up to **20** named bus presets in
`broadcastProcessing.customPresets`. Each entry is a complete bus snapshot:

```json
{
  "id": "custom:late-night-vinyl",
  "name": "Late Night Vinyl",
  "stereoWidth": 0.12,
  "multiband": {
    "enabled": true,
    "drive": 0.35,
    "lowGainDb": 1.5,
    "midGainDb": 0,
    "highGainDb": -1.5
  },
  "busComp": {
    "enabled": true,
    "thresholdDb": -15,
    "ratio": 2,
    "attackMs": 25,
    "releaseMs": 350,
    "gainDb": 1
  },
  "limiterCeilingDb": -1
}
```

- **`id`:** Must match `/^custom:[a-z0-9][a-z0-9-]{0,39}$/` (the `custom:` prefix
  guarantees zero collision with built-in preset IDs or the `"custom"` sentinel).
- **`name`:** Trimmed non-empty string, **1–40** characters.
- **Limit & uniqueness:** Maximum **20** entries per station; duplicate `id`s and
  case-insensitive duplicate `name`s are rejected with HTTP `400`.
- **Stage fields:** `stereoWidth`, `multiband`, `busComp`, and `limiterCeilingDb`
  are all required and validated against the same strict finite-number and
  boolean bounds as the top-level bus fields.
- **No mixer restart:** `customPresets` is not written to
  `liquidsoap_broadcast_processing.txt`, so saving, renaming, or deleting custom
  presets without changing active bus parameters never sets `requiresRestart`.

### DJ voice presets (`broadcastProcessing.voice`)

| Voice preset | `enabled` | `thresholdDb` | `ratio` | `attackMs` | `releaseMs` | `gainDb` | `makeupGain` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `default` *(default)* | `true` | `-18` | `4` | `5` | `120` | `7` | `1.4` |
| `off` | `false` | `-18` | `4` | `5` | `120` | `0` | `1` |
| `warm-intimate` | `true` | `-20` | `2.5` | `12` | `200` | `4` | `1.2` |
| `crisp-radio` | `true` | `-22` | `5` | `3` | `80` | `8.5` | `1.5` |
| `custom` | *(any)* | *(any)* | *(any)* | *(any)* | *(any)* | *(any)* | *(any)* |

**Patch resolution:** Sending a built-in bus preset (`off`, `subtle-glue`,
`modern-stream`, `classic-fm`, `club-punch`, `late-night-warm`, `public-radio`)
or a saved `custom:<slug>` id (resolved against the patch's `customPresets` or
current `customPresets`; an unknown `custom:<slug>` is rejected with HTTP `400`)
expands that preset's bus parameters as the base while preserving the current
`scope` and `voice`, then overlays any explicit fields included in the same
`POST /settings` patch. Omitting `preset` or sending `"custom"` overlays
explicit bus fields onto the current configuration. `broadcastProcessing.voice`
follows the same rule independently: sending a named voice preset (`default`,
`off`, `warm-intimate`, `crisp-radio`) seeds `voice` from that preset before
applying explicit `voice.*` overrides, while omitting `voice.preset` or sending
`"custom"` overlays onto the current `voice`. The server matches the resulting
bus parameters against the 7 built-in presets first, then `customPresets` in
order (within `1e-6`, plus exact boolean match for `enabled`), and stores the
matching preset id or `"custom"` (and does the same for `voice` against the 4
named voice presets), so stored state is never contradictory.

### Per-show processing overrides (`Show`)

Each show object (`POST /shows`, `GET /shows`, `GET /schedule`) carries two
optional override fields:

| Field | Values | Notes |
| --- | --- | --- |
| `Show.broadcastProcessingPreset` | `null` \| built-in bus preset \| `custom:<slug>` | `null` (or empty string) inherits the station default. Custom IDs are shape-checked against `/^custom:[a-z0-9][a-z0-9-]{0,39}$/` only so deleting a saved preset never breaks show saves; if a referenced custom preset was deleted, runtime resolution falls back to the station default. `scope` is always inherited from `broadcastProcessing.scope` |
| `Show.voiceProcessingPreset` | `null` \| `default` \| `off` \| `warm-intimate` \| `crisp-radio` | `null` (or empty string) inherits `broadcastProcessing.voice` |

### Parameters and safe bounds

`POST /settings` validates `broadcastProcessing` strictly: enum fields
(`preset`, `scope`, `voice.preset`) must match their allowed values (or
`custom:<slug>` for `preset`), boolean fields (`multiband.enabled`,
`busComp.enabled`, `voice.enabled`) require JSON booleans (`true` or `false`),
and numeric fields require finite JSON numbers (no string coercion, `NaN`, or
`Infinity`). Invalid types, out-of-range values, or invalid `customPresets`
entries are rejected with HTTP `400` and per-field validation errors.

| Field | Range | Notes |
| --- | --- | --- |
| `broadcastProcessing.preset` | `off` \| `subtle-glue` \| `modern-stream` \| `classic-fm` \| `club-punch` \| `late-night-warm` \| `public-radio` \| `custom:<slug>` \| `custom` | Named and saved `custom:<slug>` presets expand their bus defaults (preserving `scope`, `voice`, and `customPresets`) before applying explicit overrides |
| `broadcastProcessing.customPresets` | array, `0`–`20` items | Saved bus presets (`id` matching `^custom:[a-z0-9][a-z0-9-]{0,39}$`, trimmed `name` `1`–`40` chars, unique `id` and case-insensitive unique `name`, full bus stage fields) |
| `broadcastProcessing.scope` | `master` \| `music` | Default `master`. `master` places multiband + bus glue on the mixed `radio` bus post-ducking/pre-`idle_gate`; `music` places them on `music_bus` pre-ducking so DJ voice and SFX bypass bus DSP |
| `broadcastProcessing.stereoWidth` | `-0.5` to `0.5` | Applied to `music_bus` only (pre-ducking) in both scopes. `0` = bypassed; negative narrows, positive widens |
| `broadcastProcessing.multiband.enabled` | boolean | 3-band compressor (`200` / `3000` / `20000` Hz) on `radio` (`scope: "master"`) or `music_bus` pre-ducking (`scope: "music"`) |
| `broadcastProcessing.multiband.drive` | `0` to `1` | Scales per-band thresholds and ratios across all three bands |
| `broadcastProcessing.multiband.lowGainDb` | `-3` to `4` dB | Low band (`≤ 200` Hz) makeup gain |
| `broadcastProcessing.multiband.midGainDb` | `-3` to `3` dB | Mid band (`200`–`3000` Hz) makeup gain |
| `broadcastProcessing.multiband.highGainDb` | `-4` to `3` dB | High band (`3000`–`20000` Hz) makeup gain |
| `broadcastProcessing.busComp.enabled` | boolean | Bus glue compressor (`knee=2.0`) after multiband, on `radio` (`scope: "master"`) or `music_bus` (`scope: "music"`) |
| `broadcastProcessing.busComp.thresholdDb` | `-30` to `-3` dB | Compression threshold |
| `broadcastProcessing.busComp.ratio` | `1` to `8` | Compression ratio |
| `broadcastProcessing.busComp.attackMs` | `1` to `100` ms | Attack time |
| `broadcastProcessing.busComp.releaseMs` | `20` to `1000` ms | Release time |
| `broadcastProcessing.busComp.gainDb` | `0` to `6` dB | Makeup gain |
| `broadcastProcessing.limiterCeilingDb` | `-6` to `-0.3` dBFS | Always-on 20:1 safety brick-wall limiter post-`idle_gate` on `radio` in both scopes (cannot be disabled) |
| `broadcastProcessing.voice.preset` | `default` \| `off` \| `warm-intimate` \| `crisp-radio` \| `custom` | Named voice presets expand their defaults before applying explicit `voice.*` overrides |
| `broadcastProcessing.voice.enabled` | boolean | Enables `mic_chain` compression and makeup on `voice_queue` and `intro_queue` (zero-operator bypass when `false` in static mode, wet=`0` in dynamic mode) |
| `broadcastProcessing.voice.thresholdDb` | `-36` to `-3` dBFS | Voice compressor threshold |
| `broadcastProcessing.voice.ratio` | `1` to `10` | Voice compressor ratio (`:1`) |
| `broadcastProcessing.voice.attackMs` | `1` to `50` ms | Voice compressor attack time |
| `broadcastProcessing.voice.releaseMs` | `20` to `500` ms | Voice compressor release time |
| `broadcastProcessing.voice.gainDb` | `0` to `12` dB | Voice compressor internal `gain=` |
| `broadcastProcessing.voice.makeupGain` | `0.5` to `2.5` | Post-compressor linear `amplify()` multiplier (`1` skips the `amplify` operator in static mode) |

### `requiresRestart` and the Liquidsoap file bridge

Liquidsoap runs in one of two startup-latched modes controlled by
`dynamic_enabled` (true whenever at least one show sets
`broadcastProcessingPreset` or `voiceProcessingPreset`, false otherwise):

- **Static mode (`dynamic_enabled=false`, default):** Liquidsoap skips disabled
  operators completely (zero-CPU bypass) and reads DSP settings once at startup.
  Changing any effective audio parameter in `broadcastProcessing` (including
  `scope` and `voice.*`) causes `POST /settings` to return
  `"requiresRestart": true`. Idempotent saves and edits limited to
  `customPresets` leave `requiresRestart` false.
- **Mode transition (`dynamic_enabled` flips):** Adding the first per-show
  processing override (`false → true`) or removing the last one (`true → false`)
  sets `"requiresRestart": true` on `POST /shows`, `DELETE /shows/:id`, or
  `POST /settings`.
- **Dynamic mode (`dynamic_enabled=true`):** Once Liquidsoap has booted with
  `dynamic_enabled=true`, show changes and bus/voice parameter updates apply
  **live** via the `processing.reload` telnet command without restarting the
  mixer. Only changing `broadcastProcessing.scope` (`master` ↔ `music`) or
  flipping `dynamic_enabled` back to `false` returns `"requiresRestart": true`.

On save, show change, and boot, the controller atomically writes a 24-line
`key=value` bridge file at `${STATE_DIR}/liquidsoap_broadcast_processing.txt`
with the currently effective (station or on-air show) parameters (`customPresets`
is never written to this file):

```text
preset=off
stereo_width=0
multiband_enabled=false
multiband_drive=0
multiband_low_gain_db=0
multiband_mid_gain_db=0
multiband_high_gain_db=0
bus_comp_enabled=false
bus_comp_threshold_db=-12
bus_comp_ratio=2
bus_comp_attack_ms=15
bus_comp_release_ms=250
bus_comp_gain_db=0
limiter_ceiling_db=-1
scope=master
voice_preset=default
voice_enabled=true
voice_threshold_db=-18
voice_ratio=4
voice_attack_ms=5
voice_release_ms=120
voice_gain_db=7
voice_makeup_gain=1.4
dynamic_enabled=false
```

`radio.liq` bounds-checks every numeric key against the same safe ranges and
falls back to transparent bus defaults (`preset=off`, `scope=master`,
`dynamic_enabled=false`, limiter at `-1.0` dBFS) and the `default` voice chain
if the file is missing, legacy (14-line or 23-line), or malformed.

## OpenAPI

The Connect page's **Download OpenAPI** button (and `GET /api/connect/openapi.json`,
admin-gated) returns an OpenAPI 3.1 document generated from the same catalog.
Import it into Postman/Insomnia or use it for client codegen.

## Where the catalog lives

The documented surface is a single hand-curated manifest in the controller:
[`controller/src/connect/catalog.ts`](../controller/src/connect/catalog.ts).
A drift guard (`npm run test:connect` in `controller/`) asserts every documented
endpoint still resolves to a real Express route, so the explorer can't rot. To
document a new endpoint, add an entry there — the admin page, the OpenAPI export,
and the test all pick it up.
