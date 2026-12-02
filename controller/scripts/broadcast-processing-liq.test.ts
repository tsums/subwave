// Pins the Liquidsoap side of broadcast audio processing (`liquidsoap/radio.liq`):
//
//   1. Factored `load_broadcast_processing(is_startup)` file parser for
//      `${STATE_DIR}/liquidsoap_broadcast_processing.txt` with all 24 keys
//      (14 bus/limiter + scope + 8 voice + startup-latched `dynamic_enabled`),
//      transparent/standard defaults, strict allowlist (`custom:*` regex) and
//      numeric bounds checks, startup-only latching for `scope`/`dynamic_enabled`,
//      and the single `label="processing"` startup summary log.
//   2. `mic_chain(s)` voice processing: getter-backed dynamic branch with
//      `wet={if proc_voice_enabled() ...}` + `amplify(override=null, ...)` when
//      `proc_dynamic_enabled()` is true; strict zero-CPU static bypass when
//      false; fresh calls for both `voice` and `intro`.
//   3. Scope-aware signal-chain ordering (static zero-CPU bypass vs dynamic):
//        - `stereo.width` on `music_bus` BEFORE voice/intro/sfx `smooth_add`
//          ducking (so DJ voice channels stay centered).
//        - Factored `apply_multiband(s)` (getter-backed + zero-CPU `switch`
//          bypass in dynamic mode so `off` skips `extra/audio.liq`'s `-2 dB`
//          limiter; zero-operator bypass in static mode) and `apply_bus_comp(s)`
//          (getter-backed `wet` in dynamic mode; zero-operator bypass in static
//          mode), routed onto `music_bus` (after `stereo.width`, BEFORE
//          `ducked = smooth_add(...)`) when `proc_scope() == "music"`, or onto
//          `radio` (AFTER `sfx_bed` `smooth_add` and BEFORE `idle_gate`) when
//          `proc_scope() == "master"`.
//        - Safety brick-wall limiter (`ratio=20.0`, `threshold={proc_limiter_ceiling()}`
//          when dynamic, `threshold=proc_limiter_ceiling()` when static) AFTER
//          `idle_gate` and BEFORE ICY metadata strip/insert, always active.
//   4. Telnet `processing.reload` command returning `"STATIC"` / `"OK"` / `"ERROR"`.
//   5. Optional `liquidsoap --check` syntax/typecheck when the CLI is present.
//
// No containers and no network.
//
// Run: `npm test -- broadcast-processing-liq`.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS,
  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS,
  BROADCAST_PROCESSING_PRESET_IDS,
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_SCOPES,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  BROADCAST_PROCESSING_VOICE_PRESET_IDS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
  BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
} from '../src/schemas/settings.js';

const RADIO_URL = new URL('../../liquidsoap/radio.liq', import.meta.url);
const RADIO_PATH = fileURLToPath(RADIO_URL);
const RADIO = readFileSync(RADIO_URL, 'utf8');

function stripComments(source: string): string {
  // Preserve double-quoted strings (including `#{...}` interpolations) so `#`
  // inside strings is never treated as a line comment.
  return source.replace(/"(?:\\.|[^"\\])*"|#<[\s\S]*?(>#|$)|#[^\n]*/g, (m) =>
    m.startsWith('"') ? m : ' ',
  );
}

const CODE = stripComments(RADIO);
const OFF_PRESET = BROADCAST_PROCESSING_PRESETS.off;
const DEFAULT_VOICE = BROADCAST_PROCESSING_VOICE_PRESETS.default;
const DEFAULT_SCOPE = BROADCAST_PROCESSING_SCOPES[0];

const EXPECTED_NUMERIC_KEYS: ReadonlyArray<{
  key: string;
  refName: string;
  defaultVal: number;
  min: number;
  max: number;
}> = [
  {
    key: 'stereo_width',
    refName: 'proc_stereo_width',
    defaultVal: OFF_PRESET.stereoWidth,
    ...BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  },
  {
    key: 'multiband_drive',
    refName: 'proc_multiband_drive',
    defaultVal: OFF_PRESET.multiband.drive,
    ...BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS,
  },
  {
    key: 'multiband_low_gain_db',
    refName: 'proc_multiband_low_gain',
    defaultVal: OFF_PRESET.multiband.lowGainDb,
    ...BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS,
  },
  {
    key: 'multiband_mid_gain_db',
    refName: 'proc_multiband_mid_gain',
    defaultVal: OFF_PRESET.multiband.midGainDb,
    ...BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS,
  },
  {
    key: 'multiband_high_gain_db',
    refName: 'proc_multiband_high_gain',
    defaultVal: OFF_PRESET.multiband.highGainDb,
    ...BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS,
  },
  {
    key: 'bus_comp_threshold_db',
    refName: 'proc_bus_comp_threshold',
    defaultVal: OFF_PRESET.busComp.thresholdDb,
    ...BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS,
  },
  {
    key: 'bus_comp_ratio',
    refName: 'proc_bus_comp_ratio',
    defaultVal: OFF_PRESET.busComp.ratio,
    ...BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS,
  },
  {
    key: 'bus_comp_attack_ms',
    refName: 'proc_bus_comp_attack',
    defaultVal: OFF_PRESET.busComp.attackMs,
    ...BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS,
  },
  {
    key: 'bus_comp_release_ms',
    refName: 'proc_bus_comp_release',
    defaultVal: OFF_PRESET.busComp.releaseMs,
    ...BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS,
  },
  {
    key: 'bus_comp_gain_db',
    refName: 'proc_bus_comp_gain',
    defaultVal: OFF_PRESET.busComp.gainDb,
    ...BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS,
  },
  {
    key: 'limiter_ceiling_db',
    refName: 'proc_limiter_ceiling',
    defaultVal: OFF_PRESET.limiterCeilingDb,
    ...BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS,
  },
  {
    key: 'voice_threshold_db',
    refName: 'proc_voice_threshold',
    defaultVal: DEFAULT_VOICE.thresholdDb,
    ...BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
  },
  {
    key: 'voice_ratio',
    refName: 'proc_voice_ratio',
    defaultVal: DEFAULT_VOICE.ratio,
    ...BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  },
  {
    key: 'voice_attack_ms',
    refName: 'proc_voice_attack',
    defaultVal: DEFAULT_VOICE.attackMs,
    ...BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  },
  {
    key: 'voice_release_ms',
    refName: 'proc_voice_release',
    defaultVal: DEFAULT_VOICE.releaseMs,
    ...BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  },
  {
    key: 'voice_gain_db',
    refName: 'proc_voice_gain',
    defaultVal: DEFAULT_VOICE.gainDb,
    ...BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  },
  {
    key: 'voice_makeup_gain',
    refName: 'proc_voice_makeup',
    defaultVal: DEFAULT_VOICE.makeupGain,
    ...BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  },
];

// ---------------------------------------------------------------------------
// 1. File bridge, defaults, bounds checks, and startup log
// ---------------------------------------------------------------------------

test('loads ${state_dir}/liquidsoap_broadcast_processing.txt via load_broadcast_processing(is_startup) with transparent bus, standard voice, and static defaults', () => {
  assert.match(
    CODE,
    /proc_config_path\s*=\s*"#\{state_dir\}\/liquidsoap_broadcast_processing\.txt"/,
    'radio.liq must read ${state_dir}/liquidsoap_broadcast_processing.txt',
  );
  assert.match(
    CODE,
    new RegExp(`\\bproc_preset\\s*=\\s*ref\\("${OFF_PRESET.preset}"\\)`),
    `preset must default to "${OFF_PRESET.preset}"`,
  );
  assert.match(
    CODE,
    new RegExp(`\\bproc_scope\\s*=\\s*ref\\("${DEFAULT_SCOPE}"\\)`),
    `scope must default to "${DEFAULT_SCOPE}"`,
  );
  assert.match(
    CODE,
    new RegExp(`\\bproc_multiband_enabled\\s*=\\s*ref\\(${OFF_PRESET.multiband.enabled}\\)`),
    'multiband must default off',
  );
  assert.match(
    CODE,
    new RegExp(`\\bproc_bus_comp_enabled\\s*=\\s*ref\\(${OFF_PRESET.busComp.enabled}\\)`),
    'bus_comp must default off',
  );
  assert.match(
    CODE,
    new RegExp(`\\bproc_voice_preset\\s*=\\s*ref\\("${DEFAULT_VOICE.preset}"\\)`),
    `voice_preset must default to "${DEFAULT_VOICE.preset}"`,
  );
  assert.match(
    CODE,
    new RegExp(`\\bproc_voice_enabled\\s*=\\s*ref\\(${DEFAULT_VOICE.enabled}\\)`),
    `voice_enabled must default to ${DEFAULT_VOICE.enabled}`,
  );
  assert.match(
    CODE,
    /\bproc_dynamic_enabled\s*=\s*ref\(false\)/,
    'proc_dynamic_enabled must default to false (static zero-CPU bypass)',
  );

  // Startup & reload safety: load_broadcast_processing(is_startup) wraps file.contents inside try ... catch,
  // stages into local refs, rejects empty/0-key files with false, and commits all 22 DSP refs atomically.
  const loaderBlock = CODE.match(
    /def\s+load_broadcast_processing\(\s*is_startup\s*\)\s*=\s*if\s+file\.exists\(proc_config_path\)\s+then\s+try\b([\s\S]*?)\bcatch\s+\w+\s+do\b([\s\S]*?)\bfalse\s+end\s+else\s+false\s+end\s+end/,
  );
  assert.ok(
    loaderBlock,
    'load_broadcast_processing(is_startup) must wrap file.contents(proc_config_path) in try ... catch and return bool',
  );
  const tryBody = loaderBlock[1];
  assert.match(
    tryBody,
    /file\.contents\(proc_config_path\)/,
    'file.contents(proc_config_path) must execute inside the try ... catch block',
  );
  assert.match(
    tryBody,
    /\bparsed_keys\s*=\s*ref\(0\)/,
    'load_broadcast_processing must initialize a parsed_keys = ref(0) counter',
  );

  // Split tryBody into the parsing pass (before `if parsed_keys() == 0`) and the atomic commit branch.
  const commitMatch = tryBody.match(
    /([\s\S]*?)if\s+parsed_keys\(\)\s*==\s*0\s+then([\s\S]*?)\bfalse\s+else([\s\S]*?)\btrue\s+end\s*$/,
  );
  assert.ok(
    commitMatch,
    'load_broadcast_processing must reject 0-key/empty files with false and commit in the else branch returning true',
  );
  const [, parsePhase, , commitPhase] = commitMatch;

  // Never mutate global proc_* refs during the line-by-line parse loop.
  assert.doesNotMatch(
    parsePhase,
    /\bproc_[a-z_]+\s*:=/,
    'load_broadcast_processing must not mutate global proc_* refs in-place during parsing',
  );

  const ALL_22_DSP_REFS = [
    'preset',
    'stereo_width',
    'multiband_enabled',
    'multiband_drive',
    'multiband_low_gain',
    'multiband_mid_gain',
    'multiband_high_gain',
    'bus_comp_enabled',
    'bus_comp_threshold',
    'bus_comp_ratio',
    'bus_comp_attack',
    'bus_comp_release',
    'bus_comp_gain',
    'limiter_ceiling',
    'voice_preset',
    'voice_enabled',
    'voice_threshold',
    'voice_ratio',
    'voice_attack',
    'voice_release',
    'voice_gain',
    'voice_makeup',
  ] as const;

  for (const stem of [...ALL_22_DSP_REFS, 'scope', 'dynamic_enabled']) {
    assert.match(
      parsePhase,
      new RegExp(`\\bnext_${stem}\\s*=\\s*ref\\(\\s*proc_${stem}\\(\\)\\s*\\)`),
      `load_broadcast_processing must stage next_${stem} = ref(proc_${stem}())`,
    );
  }
  for (const stem of ALL_22_DSP_REFS) {
    assert.match(
      commitPhase,
      new RegExp(`\\bproc_${stem}\\s*:=\\s*next_${stem}\\(\\)`),
      `load_broadcast_processing must atomically commit proc_${stem} := next_${stem}() after parsing`,
    );
  }
  assert.match(
    commitPhase,
    /if\s+is_startup\s+then\s+proc_scope\s*:=\s*next_scope\(\)\s+proc_dynamic_enabled\s*:=\s*next_dynamic_enabled\(\)\s+end/,
    'load_broadcast_processing must latch proc_scope and proc_dynamic_enabled only when is_startup is true',
  );

  assert.match(
    CODE,
    /ignore\(\s*load_broadcast_processing\(\s*true\s*\)\s*\)/,
    'startup must invoke ignore(load_broadcast_processing(true))',
  );

  for (const spec of EXPECTED_NUMERIC_KEYS) {
    const refRe = new RegExp(`\\b${spec.refName}\\s*=\\s*ref\\(([+-]?\\d+(?:\\.\\d*)?)\\)`);
    const match = CODE.match(refRe);
    assert.ok(match, `missing default ref declaration for ${spec.refName}`);
    assert.equal(
      Number(match[1]),
      spec.defaultVal,
      `${spec.refName} default must be ${spec.defaultVal}`,
    );
  }
});

test('bounds-checks all 17 numeric keys, parses custom:* presets, latches scope & dynamic_enabled on startup only, and parses 3 DSP booleans strictly', () => {
  // Helper must refuse out-of-range / NaN / malformed floats and fall back to default.
  assert.match(
    CODE,
    /def\s+proc_parse_float\(\s*raw\s*,\s*fallback\s*,\s*lo\s*,\s*hi\s*\)\s*=\s*v\s*=\s*float_of_string\(\s*default=fallback\s*,\s*raw\s*\)\s*if\s+v\s*>=\s*lo\s+and\s+v\s*<=\s*hi\s+then\s+v\s+else\s+fallback\s+end\s*end/,
    'proc_parse_float must parse with fallback and refuse values outside [lo, hi]',
  );

  // preset: all built-in preset IDs plus custom:* regex ^custom:[a-z0-9][a-z0-9-]{0,39}$.
  const presetBranch = CODE.match(
    /key\s*==\s*"preset"\s+then\s+if\s+([\s\S]*?)\s+then\s+next_preset\s*:=\s*raw_val\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1\s+end/,
  );
  assert.ok(presetBranch, 'missing bounded staged parser branch for key "preset"');
  const presetClauses = presetBranch[1].trim().split(/\s+or\s+/);
  const customPresetClause = presetClauses.pop();
  assert.equal(
    customPresetClause,
    'r/^custom:[a-z0-9][a-z0-9-]{0,39}$/.test(raw_val)',
    'preset parser must accept custom:* IDs matching ^custom:[a-z0-9][a-z0-9-]{0,39}$',
  );
  const acceptedPresets = presetClauses.map((clause) => {
    const m = clause.match(/^raw_val\s*==\s*"([^"]+)"$/);
    assert.ok(m, `unexpected preset allowlist clause: ${clause}`);
    return m[1];
  });
  assert.deepEqual(
    acceptedPresets,
    [...BROADCAST_PROCESSING_PRESET_IDS],
    'radio.liq preset allowlist mismatch',
  );

  // scope: startup-latched only, exact allowlist.
  const scopeBranch = CODE.match(
    /key\s*==\s*"scope"\s+then\s+if\s+is_startup\s+and\s+\(([\s\S]*?)\)\s+then\s+next_scope\s*:=\s*raw_val\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1\s+end/,
  );
  assert.ok(scopeBranch, 'scope must be startup-latched via `if is_startup and (...)`');
  const acceptedScopes = scopeBranch[1]
    .trim()
    .split(/\s+or\s+/)
    .map((clause) => {
      const m = clause.match(/^raw_val\s*==\s*"([^"]+)"$/);
      assert.ok(m, `unexpected scope allowlist clause: ${clause}`);
      return m[1];
    });
  assert.deepEqual(acceptedScopes, [...BROADCAST_PROCESSING_SCOPES], 'radio.liq scope allowlist mismatch');

  // dynamic_enabled: startup-latched only, strict == "true".
  assert.match(
    CODE,
    /key\s*==\s*"dynamic_enabled"\s+then\s+if\s+is_startup\s+then\s+next_dynamic_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1\s+end/,
    'dynamic_enabled must be startup-latched via `if is_startup` and parsed strictly via == "true"',
  );

  // voice_preset: exact allowlist (updated on both startup and live reload).
  const voicePresetBranch = CODE.match(
    /key\s*==\s*"voice_preset"\s+then\s+if\s+([\s\S]*?)\s+then\s+next_voice_preset\s*:=\s*raw_val\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1\s+end/,
  );
  assert.ok(voicePresetBranch, 'missing bounded staged parser branch for key "voice_preset"');
  const acceptedVoicePresets = voicePresetBranch[1]
    .trim()
    .split(/\s+or\s+/)
    .map((clause) => {
      const m = clause.match(/^raw_val\s*==\s*"([^"]+)"$/);
      assert.ok(m, `unexpected voice_preset allowlist clause: ${clause}`);
      return m[1];
    });
  assert.deepEqual(
    acceptedVoicePresets,
    [...BROADCAST_PROCESSING_VOICE_PRESET_IDS],
    'radio.liq voice_preset allowlist mismatch',
  );

  // All 3 DSP boolean flags require explicit "true".
  assert.match(
    CODE,
    /key\s*==\s*"multiband_enabled"\s+then\s+next_multiband_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1/,
    'multiband_enabled must stage strictly via == "true" and increment parsed_keys',
  );
  assert.match(
    CODE,
    /key\s*==\s*"bus_comp_enabled"\s+then\s+next_bus_comp_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1/,
    'bus_comp_enabled must stage strictly via == "true" and increment parsed_keys',
  );
  assert.match(
    CODE,
    /key\s*==\s*"voice_enabled"\s+then\s+next_voice_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)\s+parsed_keys\s*:=\s*parsed_keys\(\)\s*\+\s*1/,
    'voice_enabled must stage strictly via == "true" and increment parsed_keys',
  );

  // Every numeric key must stage via proc_parse_float with its exact default and [min, max] bounds.
  for (const spec of EXPECTED_NUMERIC_KEYS) {
    const stagedRef = spec.refName.replace(/^proc_/, 'next_');
    const parseRe = new RegExp(
      `key\\s*==\\s*"${spec.key}"\\s+then\\s+${stagedRef}\\s*:=\\s*proc_parse_float\\(\\s*raw_val\\s*,\\s*([+-]?\\d+(?:\\.\\d*)?)\\s*,\\s*([+-]?\\d+(?:\\.\\d*)?)\\s*,\\s*([+-]?\\d+(?:\\.\\d*)?)\\s*\\)\\s+parsed_keys\\s*:=\\s*parsed_keys\\(\\)\\s*\\+\\s*1`,
    );
    const match = CODE.match(parseRe);
    assert.ok(match, `missing bounded staged parser branch for key "${spec.key}"`);
    assert.equal(Number(match[1]), spec.defaultVal, `${spec.key} fallback mismatch`);
    assert.equal(Number(match[2]), spec.min, `${spec.key} min bound mismatch`);
    assert.equal(Number(match[3]), spec.max, `${spec.key} max bound mismatch`);
  }
});

test('logs the single startup summary line under label="processing" including scope, voice, and dynamic', () => {
  assert.match(
    CODE,
    /log\(\s*label="processing"\s*,\s*"broadcast processing: preset=#\{proc_preset\(\)\} stereo_width=#\{proc_stereo_width\(\)\} multiband=#\{proc_multiband_enabled\(\)\} bus_comp=#\{proc_bus_comp_enabled\(\)\} limiter_ceiling=#\{proc_limiter_ceiling\(\)\} scope=#\{proc_scope\(\)\} voice_preset=#\{proc_voice_preset\(\)\} voice_enabled=#\{proc_voice_enabled\(\)\} dynamic=#\{proc_dynamic_enabled\(\)\}"\s*\)/,
    'radio.liq must log the startup broadcast processing summary line with scope, voice, and dynamic',
  );
});

// ---------------------------------------------------------------------------
// 2. Voice mic_chain: dynamic getter-backed vs static zero-CPU bypass
// ---------------------------------------------------------------------------

test('parameterizes mic_chain(s) with dynamic getter-backed branch and static zero-CPU bypasses', () => {
  assert.match(
    CODE,
    /def\s+mic_chain\(\s*s\s*\)\s*=\s*if\s+proc_dynamic_enabled\(\)\s+then\s+s\s*=\s*compress\(\s*attack=\{\s*proc_voice_attack\(\)\s*\}\s*,\s*release=\{\s*proc_voice_release\(\)\s*\}\s*,\s*threshold=\{\s*proc_voice_threshold\(\)\s*\}\s*,\s*ratio=\{\s*proc_voice_ratio\(\)\s*\}\s*,\s*knee=2\.0\s*,\s*gain=\{\s*proc_voice_gain\(\)\s*\}\s*,\s*wet=\{\s*if\s+proc_voice_enabled\(\)\s+then\s+1\.0\s+else\s+0\.0\s+end\s*\}\s*,\s*s\s*\)\s*\(\s*amplify\(\s*override=null\s*,\s*\{\s*if\s+proc_voice_enabled\(\)\s+then\s+proc_voice_makeup\(\)\s+else\s+1\.0\s+end\s*\}\s*,\s*s\s*\)\s*:\s*source\s*\)\s*elsif\s+proc_voice_enabled\(\)\s+then\s+s\s*=\s*compress\(\s*attack=proc_voice_attack\(\)\s*,\s*release=proc_voice_release\(\)\s*,\s*threshold=proc_voice_threshold\(\)\s*,\s*ratio=proc_voice_ratio\(\)\s*,\s*knee=2\.0\s*,\s*gain=proc_voice_gain\(\)\s*,\s*s\s*\)\s*if\s+proc_voice_makeup\(\)\s*!=\s*1\.0\s+then\s+\(\s*amplify\(\s*override=null\s*,\s*proc_voice_makeup\(\)\s*,\s*s\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s*end/,
    'mic_chain(s) must wire getter-backed compress+amplify(override=null) when proc_dynamic_enabled() is true, pass override=null in static amplify while preserving strict static zero-CPU bypass when false, and cast every branch to : source',
  );

  // Both voice channels must still invoke mic_chain(s) as separate calls.
  assert.match(CODE, /\bvoice\s*=\s*mic_chain\(/, 'voice channel must pass through mic_chain');
  assert.match(CODE, /\bintro\s*=\s*mic_chain\(/, 'intro channel must pass through mic_chain');
});

// ---------------------------------------------------------------------------
// 3. Scope-aware signal chain ordering: dynamic vs static zero-operator bypass
// ---------------------------------------------------------------------------

test('wires stereo.width on music_bus BEFORE scope=="music" and voice ducking, dynamic getter-backed or static zero-CPU bypass', () => {
  const bedIdx = CODE.indexOf('bed_enabled = false');
  const stereoIdx = CODE.indexOf('stereo.width(');
  const voiceDuckIdx = CODE.indexOf('ducked = smooth_add_track(');

  assert.notEqual(bedIdx, -1, 'studio bed block must exist');
  assert.notEqual(stereoIdx, -1, 'stereo.width must exist in radio.liq');
  assert.notEqual(voiceDuckIdx, -1, 'voice smooth_add_track must exist');
  assert.ok(
    bedIdx < stereoIdx && stereoIdx < voiceDuckIdx,
    'stereo.width must sit on music_bus after studio bed and before voice ducking',
  );

  // Dynamic getter-backed vs static zero-CPU bypass when proc_stereo_width() == 0.0.
  assert.match(
    CODE,
    /music_bus\s*=\s*if\s+proc_dynamic_enabled\(\)\s+then\s+\(\s*stereo\.width\(\s*\{\s*proc_stereo_width\(\)\s*\}\s*,\s*music_bus\s*\)\s*:\s*source\s*\)\s+elsif\s+proc_stereo_width\(\)\s*!=\s*0\.0\s+then\s+\(\s*stereo\.width\(\s*proc_stereo_width\(\)\s*,\s*music_bus\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*music_bus\s*:\s*source\s*\)\s+end/,
    'stereo.width must use getter when proc_dynamic_enabled() is true and zero-CPU bypass when static and 0.0',
  );
});

test('factors apply_multiband(s) (with dynamic switch bypass) and apply_bus_comp(s) and routes by proc_scope()', () => {
  // Multiband: dynamic getter-backed wrapped in zero-CPU switch bypass + static zero-operator bypass.
  assert.match(
    CODE,
    /def\s+apply_multiband\(\s*s\s*\)\s*=\s*if\s+proc_dynamic_enabled\(\)\s+then\s+mb\s*=\s*\(\s*compress\.multiband\(\s*s\s*,\s*\[[\s\S]*?frequency\s*=\s*200\.[\s\S]*?attack\s*=\s*10\.[\s\S]*?release\s*=\s*120\.[\s\S]*?threshold\s*=\s*\{\s*-10\.0\s*-\s*6\.0\s*\*\s*proc_multiband_drive\(\)\s*\}[\s\S]*?ratio\s*=\s*\{\s*1\.5\s*\+\s*2\.0\s*\*\s*proc_multiband_drive\(\)\s*\}[\s\S]*?gain\s*=\s*\{\s*proc_multiband_low_gain\(\)\s*\}[\s\S]*?frequency\s*=\s*3000\.[\s\S]*?attack\s*=\s*5\.[\s\S]*?release\s*=\s*80\.[\s\S]*?threshold\s*=\s*\{\s*-12\.0\s*-\s*6\.0\s*\*\s*proc_multiband_drive\(\)\s*\}[\s\S]*?ratio\s*=\s*\{\s*1\.5\s*\+\s*2\.5\s*\*\s*proc_multiband_drive\(\)\s*\}[\s\S]*?gain\s*=\s*\{\s*proc_multiband_mid_gain\(\)\s*\}[\s\S]*?frequency\s*=\s*20000\.[\s\S]*?attack\s*=\s*3\.[\s\S]*?release\s*=\s*50\.[\s\S]*?threshold\s*=\s*\{\s*-14\.0\s*-\s*6\.0\s*\*\s*proc_multiband_drive\(\)\s*\}[\s\S]*?ratio\s*=\s*\{\s*1\.5\s*\+\s*2\.5\s*\*\s*proc_multiband_drive\(\)\s*\}[\s\S]*?gain\s*=\s*\{\s*proc_multiband_high_gain\(\)\s*\}[\s\S]*?\]\s*\)\s*:\s*source\s*\)\s*\(\s*switch\(\s*track_sensitive=false\s*,\s*\[\s*\(\s*\{\s*proc_multiband_enabled\(\)\s*\}\s*,\s*mb\s*\)\s*,\s*\(\s*\{\s*true\s*\}\s*,\s*\(\s*s\s*:\s*source\s*\)\s*\)\s*\]\s*\)\s*:\s*source\s*\)\s*elsif\s+proc_multiband_enabled\(\)\s+then\s+drive\s*=\s*proc_multiband_drive\(\)\s+\(\s*compress\.multiband\(\s*s\s*,\s*\[[\s\S]*?frequency\s*=\s*200\.[\s\S]*?threshold\s*=\s*-10\.0\s*-\s*6\.0\s*\*\s*drive[\s\S]*?ratio\s*=\s*1\.5\s*\+\s*2\.0\s*\*\s*drive[\s\S]*?gain\s*=\s*proc_multiband_low_gain\(\)[\s\S]*?frequency\s*=\s*3000\.[\s\S]*?threshold\s*=\s*-12\.0\s*-\s*6\.0\s*\*\s*drive[\s\S]*?ratio\s*=\s*1\.5\s*\+\s*2\.5\s*\*\s*drive[\s\S]*?gain\s*=\s*proc_multiband_mid_gain\(\)[\s\S]*?frequency\s*=\s*20000\.[\s\S]*?threshold\s*=\s*-14\.0\s*-\s*6\.0\s*\*\s*drive[\s\S]*?ratio\s*=\s*1\.5\s*\+\s*2\.5\s*\*\s*drive[\s\S]*?gain\s*=\s*proc_multiband_high_gain\(\)[\s\S]*?\]\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s*end/,
    'apply_multiband(s) must wrap dynamic getter-backed compress.multiband in a zero-CPU switch bypass and preserve static zero-operator bypass',
  );

  // Bus glue compressor: dynamic getter-backed wet + static zero-operator bypass.
  assert.match(
    CODE,
    /def\s+apply_bus_comp\(\s*s\s*\)\s*=\s*if\s+proc_dynamic_enabled\(\)\s+then\s+\(\s*compress\(\s*attack=\{\s*proc_bus_comp_attack\(\)\s*\}\s*,\s*release=\{\s*proc_bus_comp_release\(\)\s*\}\s*,\s*threshold=\{\s*proc_bus_comp_threshold\(\)\s*\}\s*,\s*ratio=\{\s*proc_bus_comp_ratio\(\)\s*\}\s*,\s*knee=2\.0\s*,\s*gain=\{\s*proc_bus_comp_gain\(\)\s*\}\s*,\s*wet=\{\s*if\s+proc_bus_comp_enabled\(\)\s+then\s+1\.0\s+else\s+0\.0\s+end\s*\}\s*,\s*s\s*\)\s*:\s*source\s*\)\s+elsif\s+proc_bus_comp_enabled\(\)\s+then\s+\(\s*compress\(\s*attack=proc_bus_comp_attack\(\)\s*,\s*release=proc_bus_comp_release\(\)\s*,\s*threshold=proc_bus_comp_threshold\(\)\s*,\s*ratio=proc_bus_comp_ratio\(\)\s*,\s*knee=2\.0\s*,\s*gain=proc_bus_comp_gain\(\)\s*,\s*s\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s*end/,
    'apply_bus_comp(s) must wire dynamic getter-backed compress with wet bypass and preserve static zero-operator bypass',
  );

  // Scope == "music": on music_bus AFTER stereo.width and BEFORE ducked = smooth_add_track(...).
  const musicScopeRe =
    /music_bus\s*=\s*if\s+proc_scope\(\)\s*==\s*"music"\s+then\s+apply_bus_comp\(\s*apply_multiband\(\s*music_bus\s*\)\s*\)\s+else\s+\(?\s*music_bus(?:\s*:\s*source)?\s*\)?\s+end/;
  const musicScopeMatch = CODE.match(musicScopeRe);
  assert.ok(
    musicScopeMatch && musicScopeMatch.index !== undefined,
    'music_bus must route apply_bus_comp(apply_multiband(music_bus)) when proc_scope() == "music"',
  );

  const stereoIdx = CODE.indexOf('stereo.width(');
  const voiceDuckIdx = CODE.indexOf('ducked = smooth_add_track(');
  assert.ok(
    stereoIdx < musicScopeMatch.index && musicScopeMatch.index < voiceDuckIdx,
    'scope == "music" processing must sit after stereo.width and before voice ducking',
  );

  // Scope == "master": on radio AFTER sfx_bed smooth_add and BEFORE idle_gate.
  const masterScopeRe =
    /radio\s*=\s*if\s+proc_scope\(\)\s*==\s*"master"\s+then\s+apply_bus_comp\(\s*apply_multiband\(\s*radio\s*\)\s*\)\s+else\s+\(?\s*radio(?:\s*:\s*source)?\s*\)?\s+end/;
  const masterScopeMatch = CODE.match(masterScopeRe);
  assert.ok(
    masterScopeMatch && masterScopeMatch.index !== undefined,
    'radio must route apply_bus_comp(apply_multiband(radio)) when proc_scope() == "master"',
  );

  const sfxDuckIdx = CODE.indexOf('special=sfx_bed');
  const idleGateIdx = CODE.indexOf('id="idle_gate"');
  assert.notEqual(sfxDuckIdx, -1, 'sfx_bed smooth_add must exist');
  assert.notEqual(idleGateIdx, -1, 'idle_gate must exist');
  assert.ok(
    sfxDuckIdx < masterScopeMatch.index && masterScopeMatch.index < idleGateIdx,
    'scope == "master" processing must sit after sfx_bed smooth_add and before idle_gate',
  );
});

test('keeps safety brick-wall limiter unconditionally active AFTER idle_gate in both dynamic and static modes', () => {
  const idleGateIdx = CODE.indexOf('id="idle_gate"');
  const metadataStripIdx = CODE.indexOf('radio = metadata.map(update=false, strip=true');
  assert.notEqual(idleGateIdx, -1, 'idle_gate must exist');
  assert.notEqual(metadataStripIdx, -1, 'ICY metadata strip must exist');

  const postIdleSection = CODE.slice(idleGateIdx, metadataStripIdx);
  assert.match(
    postIdleSection,
    /radio\s*=\s*if\s+proc_dynamic_enabled\(\)\s+then\s+\(\s*compress\(\s*attack=1\.0\s*,\s*release=80\.0\s*,\s*threshold=\{\s*proc_limiter_ceiling\(\)\s*\}\s*,\s*ratio=20\.0\s*,\s*knee=0\.5\s*,\s*gain=0\.0\s*,\s*radio\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*compress\(\s*attack=1\.0\s*,\s*release=80\.0\s*,\s*threshold=proc_limiter_ceiling\(\)\s*,\s*ratio=20\.0\s*,\s*knee=0\.5\s*,\s*gain=0\.0\s*,\s*radio\s*\)\s*:\s*source\s*\)\s+end/,
    'safety brick-wall limiter must always run after idle_gate and before metadata.map in both dynamic (getter) and static modes',
  );
});

// ---------------------------------------------------------------------------
// 4. Telnet `processing.reload` command
// ---------------------------------------------------------------------------

test('registers telnet processing.reload returning STATIC / OK / ERROR', () => {
  assert.match(
    CODE,
    /server\.register\(\s*"processing\.reload"\s*,\s*description="[^"]*"\s*,\s*usage="processing\.reload"\s*,\s*fun\(\s*_\s*\)\s*->\s*begin\s*if\s+not\s+proc_dynamic_enabled\(\)\s+then\s*"STATIC"\s*elsif\s+load_broadcast_processing\(\s*false\s*\)\s+then\s*log\(\s*label="processing"\s*,\s*"reloaded broadcast processing: preset=#\{proc_preset\(\)\} stereo_width=#\{proc_stereo_width\(\)\} multiband=#\{proc_multiband_enabled\(\)\} bus_comp=#\{proc_bus_comp_enabled\(\)\} limiter_ceiling=#\{proc_limiter_ceiling\(\)\} voice_preset=#\{proc_voice_preset\(\)\} voice_enabled=#\{proc_voice_enabled\(\)\}"\s*\)\s*"OK"\s*else\s*"ERROR"\s*end\s*end\s*\)/,
    'processing.reload telnet command must return STATIC when static, reload via load_broadcast_processing(false) and log+return OK on success, and return ERROR on failure',
  );
});

// ---------------------------------------------------------------------------
// 4. Optional Liquidsoap CLI syntax/typecheck when installed locally
// ---------------------------------------------------------------------------

test('passes liquidsoap --check when liquidsoap CLI is available locally', (t) => {
  const probe = spawnSync('liquidsoap', ['--version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    t.skip('liquidsoap CLI not installed locally');
    return;
  }

  const check = spawnSync('liquidsoap', ['--check', RADIO_PATH], { encoding: 'utf8' });
  assert.equal(
    check.status,
    0,
    `liquidsoap --check failed:\nstdout: ${check.stdout}\nstderr: ${check.stderr}`,
  );
});
