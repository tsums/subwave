// Pins the Liquidsoap side of broadcast audio processing (`liquidsoap/radio.liq`):
//
//   1. Startup file parsing of `${STATE_DIR}/liquidsoap_broadcast_processing.txt`
//      with all 23 keys (14 bus/limiter + scope + 8 voice), transparent/standard
//      defaults, strict allowlist/numeric bounds checks, and the single
//      `label="processing"` startup summary log.
//   2. `mic_chain(s)` voice processing: zero-CPU dry bypass when
//      `proc_voice_enabled()` is false, parameterized `compress(...)` + unity-
//      bypassed `amplify(proc_voice_makeup(), s)` when enabled, and fresh calls
//      for both `voice` and `intro`.
//   3. Scope-aware signal-chain ordering:
//        - `stereo.width` on `music_bus` BEFORE voice/intro/sfx `smooth_add`
//          ducking (so DJ voice channels stay centered).
//        - Factored `apply_multiband(s)` and `apply_bus_comp(s)` helpers
//          (zero-CPU bypass when off, `: source` casts), routed onto `music_bus`
//          (after `stereo.width`, BEFORE `ducked = smooth_add(...)`) when
//          `proc_scope() == "music"`, or onto `radio` (AFTER `sfx_bed`
//          `smooth_add` and BEFORE `idle_gate`) when `proc_scope() == "master"`.
//        - Safety brick-wall limiter (`ratio=20.0`, `threshold=proc_limiter_ceiling()`)
//          AFTER `idle_gate` and BEFORE ICY metadata strip/insert, always active.
//   4. Optional `liquidsoap --check` syntax/typecheck when the CLI is present.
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

test('loads ${state_dir}/liquidsoap_broadcast_processing.txt with transparent bus & standard voice defaults', () => {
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

  // Startup safety: file.contents(proc_config_path) must run inside try ... catch.
  const procReadBlock = CODE.match(
    /if\s+file\.exists\(proc_config_path\)\s+then\s+try\b([\s\S]*?)\bcatch\s+\w+\s+do\b([\s\S]*?)\bend\s+end/,
  );
  assert.ok(
    procReadBlock,
    'proc_config_path read must be wrapped in `if file.exists(proc_config_path) then try ... catch ... end end`',
  );
  assert.match(
    procReadBlock[1],
    /file\.contents\(proc_config_path\)/,
    'file.contents(proc_config_path) must execute inside the try ... catch block',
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

test('bounds-checks all 17 numeric keys and parses preset, scope, voice_preset + 3 booleans strictly', () => {
  // Helper must refuse out-of-range / NaN / malformed floats and fall back to default.
  assert.match(
    CODE,
    /def\s+proc_parse_float\(\s*raw\s*,\s*fallback\s*,\s*lo\s*,\s*hi\s*\)\s*=\s*v\s*=\s*float_of_string\(\s*default=fallback\s*,\s*raw\s*\)\s*if\s+v\s*>=\s*lo\s+and\s+v\s*<=\s*hi\s+then\s+v\s+else\s+fallback\s+end\s*end/,
    'proc_parse_float must parse with fallback and refuse values outside [lo, hi]',
  );

  function assertAllowlist(key: string, refName: string, expected: readonly string[]) {
    const branchRe = new RegExp(
      `key\\s*==\\s*"${key}"\\s+then\\s+if\\s+([\\s\\S]*?)\\s+then\\s+${refName}\\s*:=\\s*raw_val\\s+end`,
    );
    const branch = CODE.match(branchRe);
    assert.ok(branch, `missing bounded parser branch for key "${key}"`);
    const clauses = branch[1].trim().split(/\s+or\s+/);
    const accepted = clauses.map((clause) => {
      const m = clause.match(/^raw_val\s*==\s*"([^"]+)"$/);
      assert.ok(m, `unexpected ${key} allowlist clause: ${clause}`);
      return m[1];
    });
    assert.deepEqual(accepted, [...expected], `radio.liq ${key} allowlist mismatch`);
  }

  assertAllowlist('preset', 'proc_preset', BROADCAST_PROCESSING_PRESET_IDS);
  assertAllowlist('scope', 'proc_scope', BROADCAST_PROCESSING_SCOPES);
  assertAllowlist('voice_preset', 'proc_voice_preset', BROADCAST_PROCESSING_VOICE_PRESET_IDS);

  // All 3 boolean flags require explicit "true".
  assert.match(
    CODE,
    /key\s*==\s*"multiband_enabled"\s+then\s+proc_multiband_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)/,
    'multiband_enabled must parse strictly via == "true"',
  );
  assert.match(
    CODE,
    /key\s*==\s*"bus_comp_enabled"\s+then\s+proc_bus_comp_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)/,
    'bus_comp_enabled must parse strictly via == "true"',
  );
  assert.match(
    CODE,
    /key\s*==\s*"voice_enabled"\s+then\s+proc_voice_enabled\s*:=\s*\(\s*raw_val\s*==\s*"true"\s*\)/,
    'voice_enabled must parse strictly via == "true"',
  );

  // Every numeric key must call proc_parse_float with its exact default and [min, max] bounds.
  for (const spec of EXPECTED_NUMERIC_KEYS) {
    const parseRe = new RegExp(
      `key\\s*==\\s*"${spec.key}"\\s+then\\s+${spec.refName}\\s*:=\\s*proc_parse_float\\(\\s*raw_val\\s*,\\s*([+-]?\\d+(?:\\.\\d*)?)\\s*,\\s*([+-]?\\d+(?:\\.\\d*)?)\\s*,\\s*([+-]?\\d+(?:\\.\\d*)?)\\s*\\)`,
    );
    const match = CODE.match(parseRe);
    assert.ok(match, `missing bounded parser branch for key "${spec.key}"`);
    assert.equal(Number(match[1]), spec.defaultVal, `${spec.key} fallback mismatch`);
    assert.equal(Number(match[2]), spec.min, `${spec.key} min bound mismatch`);
    assert.equal(Number(match[3]), spec.max, `${spec.key} max bound mismatch`);
  }
});

test('logs the single startup summary line under label="processing" including scope and voice', () => {
  assert.match(
    CODE,
    /log\(\s*label="processing"\s*,\s*"broadcast processing: preset=#\{proc_preset\(\)\} stereo_width=#\{proc_stereo_width\(\)\} multiband=#\{proc_multiband_enabled\(\)\} bus_comp=#\{proc_bus_comp_enabled\(\)\} limiter_ceiling=#\{proc_limiter_ceiling\(\)\} scope=#\{proc_scope\(\)\} voice_preset=#\{proc_voice_preset\(\)\} voice_enabled=#\{proc_voice_enabled\(\)\}"\s*\)/,
    'radio.liq must log the startup broadcast processing summary line with scope and voice',
  );
});

// ---------------------------------------------------------------------------
// 2. Voice mic_chain bypass & parameterization
// ---------------------------------------------------------------------------

test('parameterizes mic_chain(s) with proc_voice_* refs and zero-CPU dry/unity bypasses', () => {
  assert.match(
    CODE,
    /def\s+mic_chain\(\s*s\s*\)\s*=\s*if\s+proc_voice_enabled\(\)\s+then\s+s\s*=\s*compress\(\s*attack=proc_voice_attack\(\)\s*,\s*release=proc_voice_release\(\)\s*,\s*threshold=proc_voice_threshold\(\)\s*,\s*ratio=proc_voice_ratio\(\)\s*,\s*knee=2\.0\s*,\s*gain=proc_voice_gain\(\)\s*,\s*s\s*\)\s*if\s+proc_voice_makeup\(\)\s*!=\s*1\.0\s+then\s+\(\s*amplify\(\s*proc_voice_makeup\(\)\s*,\s*s\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s*end/,
    'mic_chain(s) must bypass when proc_voice_enabled() is false, use all proc_voice_* refs when enabled, skip amplify at 1.0, and cast every branch to : source',
  );

  // Both voice channels must still invoke mic_chain(s) as separate calls.
  assert.match(CODE, /\bvoice\s*=\s*mic_chain\(/, 'voice channel must pass through mic_chain');
  assert.match(CODE, /\bintro\s*=\s*mic_chain\(/, 'intro channel must pass through mic_chain');
});

// ---------------------------------------------------------------------------
// 3. Scope-aware signal chain ordering & zero-operator bypass
// ---------------------------------------------------------------------------

test('wires stereo.width on music_bus BEFORE scope=="music" and voice ducking, bypassed when 0.0', () => {
  const bedIdx = CODE.indexOf('bed_enabled = false');
  const stereoIdx = CODE.indexOf('stereo.width(');
  const voiceDuckIdx = CODE.indexOf('ducked = smooth_add(');

  assert.notEqual(bedIdx, -1, 'studio bed block must exist');
  assert.notEqual(stereoIdx, -1, 'stereo.width must exist in radio.liq');
  assert.notEqual(voiceDuckIdx, -1, 'voice smooth_add must exist');
  assert.ok(
    bedIdx < stereoIdx && stereoIdx < voiceDuckIdx,
    'stereo.width must sit on music_bus after studio bed and before voice ducking',
  );

  // Zero-CPU bypass when proc_stereo_width() == 0.0.
  assert.match(
    CODE,
    /music_bus\s*=\s*if\s+proc_stereo_width\(\)\s*!=\s*0\.0\s+then\s+\(?\s*stereo\.width\(\s*proc_stereo_width\(\)\s*,\s*music_bus\s*\)(?:\s*:\s*source)?\s*\)?\s+else\s+\(?\s*music_bus(?:\s*:\s*source)?\s*\)?\s+end/,
    'stereo.width must only be instantiated when proc_stereo_width() != 0.0',
  );
});

test('factors apply_multiband(s) and apply_bus_comp(s) with zero-CPU bypass and routes by proc_scope()', () => {
  // Zero-CPU bypass helper for multiband + exact 3-band crossover and drive formulas.
  assert.match(
    CODE,
    /def\s+apply_multiband\(\s*s\s*\)\s*=\s*if\s+proc_multiband_enabled\(\)\s+then\s+drive\s*=\s*proc_multiband_drive\(\)\s+\(\s*compress\.multiband\(\s*s\s*,\s*\[[\s\S]*?frequency\s*=\s*200\.[\s\S]*?attack\s*=\s*10\.[\s\S]*?release\s*=\s*120\.[\s\S]*?threshold\s*=\s*-10\.0\s*-\s*6\.0\s*\*\s*drive[\s\S]*?ratio\s*=\s*1\.5\s*\+\s*2\.0\s*\*\s*drive[\s\S]*?gain\s*=\s*proc_multiband_low_gain\(\)[\s\S]*?frequency\s*=\s*3000\.[\s\S]*?attack\s*=\s*5\.[\s\S]*?release\s*=\s*80\.[\s\S]*?threshold\s*=\s*-12\.0\s*-\s*6\.0\s*\*\s*drive[\s\S]*?ratio\s*=\s*1\.5\s*\+\s*2\.5\s*\*\s*drive[\s\S]*?gain\s*=\s*proc_multiband_mid_gain\(\)[\s\S]*?frequency\s*=\s*20000\.[\s\S]*?attack\s*=\s*3\.[\s\S]*?release\s*=\s*50\.[\s\S]*?threshold\s*=\s*-14\.0\s*-\s*6\.0\s*\*\s*drive[\s\S]*?ratio\s*=\s*1\.5\s*\+\s*2\.5\s*\*\s*drive[\s\S]*?gain\s*=\s*proc_multiband_high_gain\(\)[\s\S]*?\]\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s*end/,
    'apply_multiband(s) must bypass when off, cast branches to : source, and use the 3 broadcast bands (200 / 3000 / 20000 Hz)',
  );

  // Zero-CPU bypass helper for bus glue compressor.
  assert.match(
    CODE,
    /def\s+apply_bus_comp\(\s*s\s*\)\s*=\s*if\s+proc_bus_comp_enabled\(\)\s+then\s+\(\s*compress\(\s*attack=proc_bus_comp_attack\(\)\s*,\s*release=proc_bus_comp_release\(\)\s*,\s*threshold=proc_bus_comp_threshold\(\)\s*,\s*ratio=proc_bus_comp_ratio\(\)\s*,\s*knee=2\.0\s*,\s*gain=proc_bus_comp_gain\(\)\s*,\s*s\s*\)\s*:\s*source\s*\)\s+else\s+\(\s*s\s*:\s*source\s*\)\s+end\s*end/,
    'apply_bus_comp(s) must bypass when off, cast branches to : source, and read all 5 bus_comp refs with knee=2.0',
  );

  // Scope == "music": on music_bus AFTER stereo.width and BEFORE ducked = smooth_add(...).
  const musicScopeRe =
    /music_bus\s*=\s*if\s+proc_scope\(\)\s*==\s*"music"\s+then\s+apply_bus_comp\(\s*apply_multiband\(\s*music_bus\s*\)\s*\)\s+else\s+\(?\s*music_bus(?:\s*:\s*source)?\s*\)?\s+end/;
  const musicScopeMatch = CODE.match(musicScopeRe);
  assert.ok(
    musicScopeMatch && musicScopeMatch.index !== undefined,
    'music_bus must route apply_bus_comp(apply_multiband(music_bus)) when proc_scope() == "music"',
  );

  const stereoIdx = CODE.indexOf('stereo.width(');
  const voiceDuckIdx = CODE.indexOf('ducked = smooth_add(');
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

test('keeps safety brick-wall limiter unconditionally active AFTER idle_gate with threshold=proc_limiter_ceiling()', () => {
  const idleGateIdx = CODE.indexOf('id="idle_gate"');
  const metadataStripIdx = CODE.indexOf('radio = metadata.map(update=false, strip=true');
  assert.notEqual(idleGateIdx, -1, 'idle_gate must exist');
  assert.notEqual(metadataStripIdx, -1, 'ICY metadata strip must exist');

  const postIdleSection = CODE.slice(idleGateIdx, metadataStripIdx);
  const limiterMatch = postIdleSection.match(
    /radio\s*=\s*compress\(\s*attack=1\.0\s*,\s*release=80\.0\s*,\s*threshold=proc_limiter_ceiling\(\)\s*,\s*ratio=20\.0\s*,\s*knee=0\.5\s*,\s*gain=0\.0\s*,\s*radio\s*\)/,
  );
  assert.ok(
    limiterMatch,
    'safety brick-wall limiter must run after idle_gate and before metadata.map with threshold=proc_limiter_ceiling()',
  );

  // Confirm the limiter is NOT wrapped in an `if ... then ... else radio end` bypass.
  const beforeLimiter = postIdleSection.slice(0, limiterMatch.index).trimEnd();
  assert.doesNotMatch(
    beforeLimiter,
    /\bthen\s*$/,
    'safety brick-wall limiter must always be active (cannot be bypassed)',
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
