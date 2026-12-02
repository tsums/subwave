// settings.broadcastProcessing — master-bus broadcast audio processing chain
// (stereo widener, 3-band multiband compressor, bus glue compressor, safety
// brick-wall limiter ceiling) handed to radio.liq via
// ${STATE_DIR}/liquidsoap_broadcast_processing.txt.
//
// Run: `npm test -- broadcast-processing`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { coldLoadSettings } from './test-utils/settings.js';
import { createTempDir } from './test-utils/temp-dir.js';
import type { BroadcastProcessingCustomPreset } from '../src/schemas/settings.js';

const stateRoot = createTempDir(path.join(tmpdir(), 'subwave-broadcast-processing-'));
process.env.STATE_DIR = stateRoot;
process.env.ADMIN_USER = 'test-admin';
process.env.ADMIN_PASS = 'test-pass';

const express = (await import('express')).default;
const settings = await import('../src/settings.js');
const { DEFAULTS } = await import('../src/settings/defaults.js');
const { LIQ_BROADCAST_PROCESSING_PATH, LIQ_JINGLE_RATIO_PATH } = await import(
  '../src/settings/liquidsoap.js'
);
const { router: settingsCoreRouter } = await import('../src/routes/settings/core.js');
const {
  BROADCAST_PROCESSING_NAMED_PRESETS,
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_PRESET_IDS,
  BROADCAST_PROCESSING_CUSTOM_PRESET_ID_RE,
  BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX,
  BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX,
  BROADCAST_PROCESSING_SCOPES,
  BROADCAST_PROCESSING_VOICE_NAMED_PRESETS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
  BROADCAST_PROCESSING_VOICE_PRESET_IDS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS,
  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS,
  BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  broadcastProcessingPatchSchema,
  isCustomBroadcastProcessingPresetId,
  matchBroadcastProcessingPreset,
  matchVoiceProcessingPreset,
  slugifyBroadcastProcessingPresetName,
} = await import('../src/schemas/settings.js');
const { validateSettingsPatch } = await import('../src/settings/patch-registry.js');
const {
  SHOW_BROADCAST_PROCESSING_NAMED_PRESETS,
  SHOW_VOICE_PROCESSING_NAMED_PRESETS,
  SHOW_BROADCAST_PROCESSING_CUSTOM_ID_RE,
} = await import('../src/schemas/show.js');

function fullBusPreset(
  id: (typeof BROADCAST_PROCESSING_NAMED_PRESETS)[number],
  scope: (typeof BROADCAST_PROCESSING_SCOPES)[number] = 'master',
  voice = BROADCAST_PROCESSING_VOICE_PRESETS.default,
  customPresets: BroadcastProcessingCustomPreset[] = [],
) {
  return {
    ...structuredClone(BROADCAST_PROCESSING_PRESETS[id]),
    scope,
    voice: { ...voice },
    customPresets: structuredClone(customPresets),
  };
}

async function coldLoad(broadcastProcessing: unknown) {
  const loaded = await coldLoadSettings(
    broadcastProcessing === undefined ? {} : { broadcastProcessing },
  );
  return loaded.broadcastProcessing;
}

// ---------------------------------------------------------------------------
// 1. Upgrade default & cold-load round trip
// ---------------------------------------------------------------------------

test('absent block defaults to transparent off preset + master scope + default voice (upgrade safety)', async () => {
  const bp = await coldLoad(undefined);
  assert.deepEqual(bp, fullBusPreset('off'));
  assert.deepEqual(DEFAULTS.broadcastProcessing, fullBusPreset('off'));
  assert.equal(bp.preset, 'off');
  assert.equal(bp.scope, 'master');
  assert.equal(bp.stereoWidth, 0);
  assert.equal(bp.multiband.enabled, false);
  assert.equal(bp.busComp.enabled, false);
  assert.equal(bp.limiterCeilingDb, -1);
  assert.deepEqual(bp.voice, BROADCAST_PROCESSING_VOICE_PRESETS.default);
});

test('pre-upgrade settings.json lacking scope and voice defaults cleanly to master + default voice', async () => {
  const legacyClassic = structuredClone(BROADCAST_PROCESSING_PRESETS['classic-fm']);
  const bp = await coldLoad(legacyClassic);
  assert.deepEqual(bp, fullBusPreset('classic-fm', 'master', BROADCAST_PROCESSING_VOICE_PRESETS.default));
});

test('configured values including scope and voice survive a cold load round trip', async () => {
  await coldLoad(undefined);
  const custom = {
    preset: 'custom' as const,
    scope: 'music' as const,
    stereoWidth: 0.3,
    multiband: {
      enabled: true,
      drive: 0.5,
      lowGainDb: 2,
      midGainDb: -1,
      highGainDb: 1.5,
    },
    busComp: {
      enabled: true,
      thresholdDb: -18,
      ratio: 3.5,
      attackMs: 12,
      releaseMs: 220,
      gainDb: 2.5,
    },
    limiterCeilingDb: -0.5,
    voice: {
      preset: 'custom' as const,
      enabled: true,
      thresholdDb: -21,
      ratio: 3.5,
      attackMs: 8,
      releaseMs: 150,
      gainDb: 5.5,
      makeupGain: 1.3,
    },
    customPresets: [],
  };
  await settings.update({ broadcastProcessing: custom });

  // Force cold reload from disk (settings.json)
  const { setCache } = await import('../src/settings/store.js');
  setCache(null);
  const reloaded = (await settings.load()).broadcastProcessing;
  assert.deepEqual(reloaded, custom);
});

test('boundary values at both ends of every bound (bus + voice) survive cold load', async () => {
  const minCfg = {
    scope: 'music' as const,
    stereoWidth: BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min,
    multiband: {
      enabled: true,
      drive: BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min,
      lowGainDb: BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS.min,
      midGainDb: BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS.min,
      highGainDb: BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS.min,
    },
    busComp: {
      enabled: true,
      thresholdDb: BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.min,
      ratio: BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.min,
      attackMs: BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.min,
      releaseMs: BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.min,
      gainDb: BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.min,
    },
    limiterCeilingDb: BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min,
    voice: {
      enabled: true,
      thresholdDb: BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS.min,
      ratio: BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS.min,
      attackMs: BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS.min,
      releaseMs: BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS.min,
      gainDb: BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS.min,
      makeupGain: BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS.min,
    },
  };
  const loadedMin = await coldLoad(minCfg);
  assert.deepEqual(loadedMin, {
    preset: 'custom',
    ...minCfg,
    voice: { preset: 'custom', ...minCfg.voice },
    customPresets: [],
  });

  const maxCfg = {
    scope: 'master' as const,
    stereoWidth: BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max,
    multiband: {
      enabled: true,
      drive: BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max,
      lowGainDb: BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS.max,
      midGainDb: BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS.max,
      highGainDb: BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS.max,
    },
    busComp: {
      enabled: true,
      thresholdDb: BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.max,
      ratio: BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.max,
      attackMs: BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.max,
      releaseMs: BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.max,
      gainDb: BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.max,
    },
    limiterCeilingDb: BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max,
    voice: {
      enabled: true,
      thresholdDb: BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS.max,
      ratio: BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS.max,
      attackMs: BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS.max,
      releaseMs: BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS.max,
      gainDb: BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS.max,
      makeupGain: BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS.max,
    },
  };
  const loadedMax = await coldLoad(maxCfg);
  assert.deepEqual(loadedMax, {
    preset: 'custom',
    ...maxCfg,
    voice: { preset: 'custom', ...maxCfg.voice },
    customPresets: [],
  });
});

// ---------------------------------------------------------------------------
// 2. Preset resolution & custom auto-switching
// ---------------------------------------------------------------------------

test('matchBroadcastProcessingPreset matches all 7 named presets in order and tolerates 1e-6 float noise', () => {
  assert.deepEqual(BROADCAST_PROCESSING_NAMED_PRESETS, [
    'off',
    'subtle-glue',
    'modern-stream',
    'classic-fm',
    'club-punch',
    'late-night-warm',
    'public-radio',
  ]);
  assert.deepEqual(BROADCAST_PROCESSING_PRESET_IDS, [
    'off',
    'subtle-glue',
    'modern-stream',
    'classic-fm',
    'club-punch',
    'late-night-warm',
    'public-radio',
    'custom',
  ]);
  for (const id of BROADCAST_PROCESSING_NAMED_PRESETS) {
    assert.equal(matchBroadcastProcessingPreset(BROADCAST_PROCESSING_PRESETS[id]), id);
  }
  const noisyClassic = structuredClone(BROADCAST_PROCESSING_PRESETS['classic-fm']);
  noisyClassic.stereoWidth += 5e-7;
  assert.equal(matchBroadcastProcessingPreset(noisyClassic), 'classic-fm');

  const offByMore = structuredClone(BROADCAST_PROCESSING_PRESETS['classic-fm']);
  offByMore.stereoWidth += 1e-4;
  assert.equal(matchBroadcastProcessingPreset(offByMore), 'custom');
});

test('all 7 named presets round-trip through update() and cold load', async () => {
  await coldLoad(undefined);
  const { setCache } = await import('../src/settings/store.js');
  for (const id of BROADCAST_PROCESSING_NAMED_PRESETS) {
    const res = await settings.update({ broadcastProcessing: { preset: id } });
    assert.deepEqual(res.saved.broadcastProcessing, fullBusPreset(id));
    setCache(null);
    const reloaded = (await settings.load()).broadcastProcessing;
    assert.deepEqual(reloaded, fullBusPreset(id));
  }
});

test('posting { preset: custom } alone on a named preset is a no-op with requiresRestart: false', async () => {
  await coldLoad(undefined);
  await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });

  const noop = await settings.update({ broadcastProcessing: { preset: 'custom' } });
  assert.deepEqual(noop.saved.broadcastProcessing, fullBusPreset('classic-fm'));
  assert.equal(noop.requiresRestart, false);
});

test('matchVoiceProcessingPreset matches all 4 named voice presets and tolerates 1e-6 float noise', () => {
  assert.deepEqual(BROADCAST_PROCESSING_SCOPES, ['master', 'music']);
  assert.deepEqual(BROADCAST_PROCESSING_VOICE_NAMED_PRESETS, [
    'default',
    'off',
    'warm-intimate',
    'crisp-radio',
  ]);
  assert.deepEqual(BROADCAST_PROCESSING_VOICE_PRESET_IDS, [
    'default',
    'off',
    'warm-intimate',
    'crisp-radio',
    'custom',
  ]);
  for (const id of BROADCAST_PROCESSING_VOICE_NAMED_PRESETS) {
    assert.equal(matchVoiceProcessingPreset(BROADCAST_PROCESSING_VOICE_PRESETS[id]), id);
  }
  const noisy = { ...BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate'], makeupGain: 1.2 + 5e-7 };
  assert.equal(matchVoiceProcessingPreset(noisy), 'warm-intimate');

  const offByMore = { ...BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate'], makeupGain: 1.2 + 1e-4 };
  assert.equal(matchVoiceProcessingPreset(offByMore), 'custom');

  // Same numbers as default but enabled: false -> custom (not default, not off)
  const disabledDefault = { ...BROADCAST_PROCESSING_VOICE_PRESETS.default, enabled: false };
  assert.equal(matchVoiceProcessingPreset(disabledDefault), 'custom');
});

test('all 4 named voice presets round-trip through update(), cold load, custom auto-switch, and snap-back', async () => {
  await coldLoad(undefined);
  const { setCache } = await import('../src/settings/store.js');
  for (const id of BROADCAST_PROCESSING_VOICE_NAMED_PRESETS) {
    const res = await settings.update({ broadcastProcessing: { voice: { preset: id } } });
    assert.deepEqual(res.saved.broadcastProcessing.voice, BROADCAST_PROCESSING_VOICE_PRESETS[id]);
    setCache(null);
    const reloaded = (await settings.load()).broadcastProcessing;
    assert.deepEqual(reloaded.voice, BROADCAST_PROCESSING_VOICE_PRESETS[id]);
  }

  // Posting { voice: { preset: 'custom' } } alone on a named voice preset is a no-op
  await settings.update({ broadcastProcessing: { voice: { preset: 'warm-intimate' } } });
  const noopVoice = await settings.update({ broadcastProcessing: { voice: { preset: 'custom' } } });
  assert.deepEqual(noopVoice.saved.broadcastProcessing.voice, BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate']);
  assert.equal(noopVoice.requiresRestart, false);

  // Posting a named voice preset with an explicit override overlays and auto-switches to custom
  const overlaid = await settings.update({
    broadcastProcessing: { voice: { preset: 'crisp-radio', ratio: 6 } },
  });
  assert.equal(overlaid.requiresRestart, true);
  assert.equal(overlaid.saved.broadcastProcessing.voice.preset, 'custom');
  assert.equal(overlaid.saved.broadcastProcessing.voice.ratio, 6);
  assert.equal(overlaid.saved.broadcastProcessing.voice.thresholdDb, -22);
  assert.equal(overlaid.saved.broadcastProcessing.voice.makeupGain, 1.5);

  // Tweaking back snaps to crisp-radio
  const snappedBack = await settings.update({
    broadcastProcessing: { voice: { ratio: 5 } },
  });
  assert.equal(snappedBack.saved.broadcastProcessing.voice.preset, 'crisp-radio');
});

test('bus preset, scope, and voice are independent across updates', async () => {
  await coldLoad(undefined);

  // Set bus preset to classic-fm, scope to music, voice to warm-intimate
  const s1 = await settings.update({
    broadcastProcessing: {
      preset: 'classic-fm',
      scope: 'music',
      voice: { preset: 'warm-intimate' },
    },
  });
  assert.equal(s1.saved.broadcastProcessing.preset, 'classic-fm');
  assert.equal(s1.saved.broadcastProcessing.scope, 'music');
  assert.equal(s1.saved.broadcastProcessing.voice.preset, 'warm-intimate');

  // Changing scope alone preserves bus preset and voice
  const s2 = await settings.update({ broadcastProcessing: { scope: 'master' } });
  assert.equal(s2.requiresRestart, true);
  assert.equal(s2.saved.broadcastProcessing.preset, 'classic-fm');
  assert.equal(s2.saved.broadcastProcessing.scope, 'master');
  assert.deepEqual(s2.saved.broadcastProcessing.voice, BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate']);

  // Changing voice alone never flips bus preset to custom
  const s3 = await settings.update({ broadcastProcessing: { voice: { gainDb: 9 } } });
  assert.equal(s3.requiresRestart, true);
  assert.equal(s3.saved.broadcastProcessing.preset, 'classic-fm');
  assert.equal(s3.saved.broadcastProcessing.scope, 'master');
  assert.equal(s3.saved.broadcastProcessing.voice.preset, 'custom');
  assert.equal(s3.saved.broadcastProcessing.voice.gainDb, 9);

  // Switching bus preset preserves scope ('music') and custom voice
  await settings.update({ broadcastProcessing: { scope: 'music' } });
  const s4 = await settings.update({ broadcastProcessing: { preset: 'club-punch' } });
  assert.equal(s4.requiresRestart, true);
  assert.equal(s4.saved.broadcastProcessing.preset, 'club-punch');
  assert.equal(s4.saved.broadcastProcessing.scope, 'music');
  assert.equal(s4.saved.broadcastProcessing.voice.preset, 'custom');
  assert.equal(s4.saved.broadcastProcessing.voice.gainDb, 9);
});

test('posting { preset: custom, stereoWidth: 0.2 } overlays onto current state rather than off', async () => {
  await coldLoad(undefined);
  await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });

  const overlaid = await settings.update({
    broadcastProcessing: { preset: 'custom', stereoWidth: 0.2 },
  });
  assert.equal(overlaid.requiresRestart, true);
  assert.equal(overlaid.saved.broadcastProcessing.preset, 'custom');
  assert.equal(overlaid.saved.broadcastProcessing.stereoWidth, 0.2);
  assert.deepEqual(overlaid.saved.broadcastProcessing.multiband, BROADCAST_PROCESSING_PRESETS['classic-fm'].multiband);
  assert.deepEqual(overlaid.saved.broadcastProcessing.busComp, BROADCAST_PROCESSING_PRESETS['classic-fm'].busComp);
  assert.equal(overlaid.saved.broadcastProcessing.limiterCeilingDb, BROADCAST_PROCESSING_PRESETS['classic-fm'].limiterCeilingDb);
});

test('posting a named preset with an explicit override overlays the field and auto-switches to custom', async () => {
  await coldLoad(undefined);
  const res = await settings.update({
    broadcastProcessing: {
      preset: 'classic-fm',
      stereoWidth: 0.4,
    },
  });
  assert.equal(res.saved.broadcastProcessing.preset, 'custom');
  assert.equal(res.saved.broadcastProcessing.stereoWidth, 0.4);
  // All other fields came from classic-fm
  assert.deepEqual(res.saved.broadcastProcessing.multiband, BROADCAST_PROCESSING_PRESETS['classic-fm'].multiband);
  assert.deepEqual(res.saved.broadcastProcessing.busComp, BROADCAST_PROCESSING_PRESETS['classic-fm'].busComp);
  assert.equal(res.saved.broadcastProcessing.limiterCeilingDb, BROADCAST_PROCESSING_PRESETS['classic-fm'].limiterCeilingDb);
});

test('tweaking a stage field switches preset to custom, and tweaking back snaps to the named preset', async () => {
  await coldLoad(undefined);
  await settings.update({ broadcastProcessing: { preset: 'subtle-glue' } });

  const tweaked = await settings.update({
    broadcastProcessing: { busComp: { ratio: 3.0 } },
  });
  assert.equal(tweaked.saved.broadcastProcessing.preset, 'custom');
  assert.equal(tweaked.saved.broadcastProcessing.busComp.ratio, 3.0);
  // Untouched fields preserved
  assert.equal(tweaked.saved.broadcastProcessing.stereoWidth, 0.12);
  assert.equal(tweaked.saved.broadcastProcessing.busComp.thresholdDb, -14);

  const snappedBack = await settings.update({
    broadcastProcessing: { busComp: { ratio: 1.8 } },
  });
  assert.equal(snappedBack.saved.broadcastProcessing.preset, 'subtle-glue');
});

// ---------------------------------------------------------------------------
// 3. Strict refusal + fieldErrors
// ---------------------------------------------------------------------------

test('strict validation refuses invalid preset, both out-of-range ends, junk/non-finite numbers, and invalid booleans with dotted fieldErrors', async () => {
  await coldLoad(undefined);

  const badPreset = validateSettingsPatch({
    broadcastProcessing: { preset: 'mega-loud' },
  });
  assert.ok(badPreset);
  assert.equal(
    badPreset.fieldErrors['broadcastProcessing.preset'],
    `broadcastProcessing.preset must be one of: ${BROADCAST_PROCESSING_PRESET_IDS.join(', ')}, or a custom:<slug> id`,
  );

  const badScope = validateSettingsPatch({
    broadcastProcessing: { scope: 'voice-only' },
  });
  assert.ok(badScope);
  assert.equal(
    badScope.fieldErrors['broadcastProcessing.scope'],
    `broadcastProcessing.scope must be one of: ${BROADCAST_PROCESSING_SCOPES.join(', ')}`,
  );

  const badVoicePreset = validateSettingsPatch({
    broadcastProcessing: { voice: { preset: 'podcast-pro' } },
  });
  assert.ok(badVoicePreset);
  assert.equal(
    badVoicePreset.fieldErrors['broadcastProcessing.voice.preset'],
    `broadcastProcessing.voice.preset must be one of: ${BROADCAST_PROCESSING_VOICE_PRESET_IDS.join(', ')}`,
  );

  // Both [min, max] out-of-range ends for all 17 numeric fields (11 bus + 6 voice)
  const rangeCases: Array<[Record<string, unknown>, string]> = [
    [{ stereoWidth: -0.6 }, 'broadcastProcessing.stereoWidth'],
    [{ stereoWidth: 0.6 }, 'broadcastProcessing.stereoWidth'],
    [{ multiband: { drive: -0.1 } }, 'broadcastProcessing.multiband.drive'],
    [{ multiband: { drive: 1.1 } }, 'broadcastProcessing.multiband.drive'],
    [{ multiband: { lowGainDb: -3.1 } }, 'broadcastProcessing.multiband.lowGainDb'],
    [{ multiband: { lowGainDb: 4.1 } }, 'broadcastProcessing.multiband.lowGainDb'],
    [{ multiband: { midGainDb: -3.1 } }, 'broadcastProcessing.multiband.midGainDb'],
    [{ multiband: { midGainDb: 3.1 } }, 'broadcastProcessing.multiband.midGainDb'],
    [{ multiband: { highGainDb: -4.1 } }, 'broadcastProcessing.multiband.highGainDb'],
    [{ multiband: { highGainDb: 3.1 } }, 'broadcastProcessing.multiband.highGainDb'],
    [{ busComp: { thresholdDb: -30.1 } }, 'broadcastProcessing.busComp.thresholdDb'],
    [{ busComp: { thresholdDb: -2.9 } }, 'broadcastProcessing.busComp.thresholdDb'],
    [{ busComp: { ratio: 0.9 } }, 'broadcastProcessing.busComp.ratio'],
    [{ busComp: { ratio: 8.1 } }, 'broadcastProcessing.busComp.ratio'],
    [{ busComp: { attackMs: 0.9 } }, 'broadcastProcessing.busComp.attackMs'],
    [{ busComp: { attackMs: 100.1 } }, 'broadcastProcessing.busComp.attackMs'],
    [{ busComp: { releaseMs: 19 } }, 'broadcastProcessing.busComp.releaseMs'],
    [{ busComp: { releaseMs: 1001 } }, 'broadcastProcessing.busComp.releaseMs'],
    [{ busComp: { gainDb: -0.1 } }, 'broadcastProcessing.busComp.gainDb'],
    [{ busComp: { gainDb: 6.1 } }, 'broadcastProcessing.busComp.gainDb'],
    [{ limiterCeilingDb: -6.1 }, 'broadcastProcessing.limiterCeilingDb'],
    [{ limiterCeilingDb: -0.2 }, 'broadcastProcessing.limiterCeilingDb'],
    [{ voice: { thresholdDb: -36.1 } }, 'broadcastProcessing.voice.thresholdDb'],
    [{ voice: { thresholdDb: -2.9 } }, 'broadcastProcessing.voice.thresholdDb'],
    [{ voice: { ratio: 0.9 } }, 'broadcastProcessing.voice.ratio'],
    [{ voice: { ratio: 10.1 } }, 'broadcastProcessing.voice.ratio'],
    [{ voice: { attackMs: 0.9 } }, 'broadcastProcessing.voice.attackMs'],
    [{ voice: { attackMs: 50.1 } }, 'broadcastProcessing.voice.attackMs'],
    [{ voice: { releaseMs: 19 } }, 'broadcastProcessing.voice.releaseMs'],
    [{ voice: { releaseMs: 501 } }, 'broadcastProcessing.voice.releaseMs'],
    [{ voice: { gainDb: -0.1 } }, 'broadcastProcessing.voice.gainDb'],
    [{ voice: { gainDb: 12.1 } }, 'broadcastProcessing.voice.gainDb'],
    [{ voice: { makeupGain: 0.49 } }, 'broadcastProcessing.voice.makeupGain'],
    [{ voice: { makeupGain: 2.51 } }, 'broadcastProcessing.voice.makeupGain'],
  ];

  // Non-finite, null, empty-string, trailing-junk, and numeric-string values
  const badNumericValues: unknown[] = [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    null,
    '',
    '0.25abc',
    'wide',
    '0',
    true,
  ];
  const numericFields: Array<[(v: unknown) => Record<string, unknown>, string]> = [
    [(v) => ({ stereoWidth: v }), 'broadcastProcessing.stereoWidth'],
    [(v) => ({ multiband: { drive: v } }), 'broadcastProcessing.multiband.drive'],
    [(v) => ({ multiband: { lowGainDb: v } }), 'broadcastProcessing.multiband.lowGainDb'],
    [(v) => ({ multiband: { midGainDb: v } }), 'broadcastProcessing.multiband.midGainDb'],
    [(v) => ({ multiband: { highGainDb: v } }), 'broadcastProcessing.multiband.highGainDb'],
    [(v) => ({ busComp: { thresholdDb: v } }), 'broadcastProcessing.busComp.thresholdDb'],
    [(v) => ({ busComp: { ratio: v } }), 'broadcastProcessing.busComp.ratio'],
    [(v) => ({ busComp: { attackMs: v } }), 'broadcastProcessing.busComp.attackMs'],
    [(v) => ({ busComp: { releaseMs: v } }), 'broadcastProcessing.busComp.releaseMs'],
    [(v) => ({ busComp: { gainDb: v } }), 'broadcastProcessing.busComp.gainDb'],
    [(v) => ({ limiterCeilingDb: v }), 'broadcastProcessing.limiterCeilingDb'],
    [(v) => ({ voice: { thresholdDb: v } }), 'broadcastProcessing.voice.thresholdDb'],
    [(v) => ({ voice: { ratio: v } }), 'broadcastProcessing.voice.ratio'],
    [(v) => ({ voice: { attackMs: v } }), 'broadcastProcessing.voice.attackMs'],
    [(v) => ({ voice: { releaseMs: v } }), 'broadcastProcessing.voice.releaseMs'],
    [(v) => ({ voice: { gainDb: v } }), 'broadcastProcessing.voice.gainDb'],
    [(v) => ({ voice: { makeupGain: v } }), 'broadcastProcessing.voice.makeupGain'],
  ];

  // Invalid booleans on multiband.enabled, busComp.enabled, and voice.enabled (must not coerce "false" -> true)
  const badBoolValues: unknown[] = ['false', '0', 'true', 1, 0, null, {}];
  const boolCases: Array<[Record<string, unknown>, string]> = [];
  for (const bad of badBoolValues) {
    boolCases.push([{ multiband: { enabled: bad } }, 'broadcastProcessing.multiband.enabled']);
    boolCases.push([{ busComp: { enabled: bad } }, 'broadcastProcessing.busComp.enabled']);
    boolCases.push([{ voice: { enabled: bad } }, 'broadcastProcessing.voice.enabled']);
  }

  const allCases: Array<[Record<string, unknown>, string]> = [
    ...rangeCases,
    ...boolCases,
    ...numericFields.flatMap(([makePatch, fieldPath]) =>
      badNumericValues.map((bad): [Record<string, unknown>, string] => [makePatch(bad), fieldPath]),
    ),
  ];

  for (const [patch, expectedPath] of allCases) {
    const failure = validateSettingsPatch({ broadcastProcessing: patch });
    assert.ok(failure, `expected refusal for ${JSON.stringify(patch)}`);
    assert.ok(
      failure.fieldErrors[expectedPath],
      `expected fieldError at ${expectedPath}, got ${JSON.stringify(failure.fieldErrors)}`,
    );
    assert.ok(
      failure.fieldErrors[expectedPath].startsWith(expectedPath),
      `expected self-locating message starting with ${expectedPath}, got ${failure.fieldErrors[expectedPath]}`,
    );
  }

  // Spot-check settings.update() throws the exact same error message for range, junk, and boolean failures
  for (const [patch] of [
    ...rangeCases,
    [{ scope: 'invalid' }, 'broadcastProcessing.scope'],
    [{ stereoWidth: '0.25abc' }, 'broadcastProcessing.stereoWidth'],
    [{ multiband: { enabled: 'false' } }, 'broadcastProcessing.multiband.enabled'],
    [{ busComp: { enabled: 1 } }, 'broadcastProcessing.busComp.enabled'],
    [{ voice: { enabled: 'false' } }, 'broadcastProcessing.voice.enabled'],
    [{ voice: { preset: 'bad' } }, 'broadcastProcessing.voice.preset'],
  ] as Array<[Record<string, unknown>, string]>) {
    const failure = validateSettingsPatch({ broadcastProcessing: patch });
    assert.ok(failure);
    await assert.rejects(
      () => settings.update({ broadcastProcessing: patch }),
      (err: Error) => err.message === failure.error,
    );
  }
});

test('non-object broadcastProcessing blocks (top-level and nested) are no-ops, and unknown nested keys are stripped', async () => {
  await coldLoad(undefined);
  assert.deepEqual(broadcastProcessingPatchSchema.parse(null), {});
  assert.deepEqual(broadcastProcessingPatchSchema.parse('bad'), {});
  assert.deepEqual(broadcastProcessingPatchSchema.parse([]), {});
  const res = await settings.update({ broadcastProcessing: null });
  assert.deepEqual(res.saved.broadcastProcessing, fullBusPreset('off'));
  assert.equal(res.requiresRestart, false);

  // Nested non-object blocks on an active preset preserve existing stage & voice values
  await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
  const nestedNull = await settings.update({
    broadcastProcessing: { multiband: null, busComp: 'bad', voice: [] },
  });
  assert.deepEqual(nestedNull.saved.broadcastProcessing, fullBusPreset('classic-fm'));
  assert.equal(nestedNull.requiresRestart, false);

  // Unknown nested keys (e.g. backup from a newer version) are stripped rather than refused
  const withUnknowns = await settings.update({
    broadcastProcessing: {
      futureKnob: 99,
      multiband: { futureBand: 12, drive: 0.5 },
      busComp: { futureRatio: 4 },
      voice: { futureDeEsser: true, gainDb: 5 },
    },
  });
  assert.equal(withUnknowns.requiresRestart, true);
  assert.equal(withUnknowns.saved.broadcastProcessing.multiband.drive, 0.5);
  assert.equal(withUnknowns.saved.broadcastProcessing.voice.gainDb, 5);
  assert.equal('futureKnob' in withUnknowns.saved.broadcastProcessing, false);
  assert.equal('futureBand' in withUnknowns.saved.broadcastProcessing.multiband, false);
  assert.equal('futureRatio' in withUnknowns.saved.broadcastProcessing.busComp, false);
  assert.equal('futureDeEsser' in withUnknowns.saved.broadcastProcessing.voice, false);
});

test('-0 is normalized to +0 in both update() and cold load()', async () => {
  await coldLoad(undefined);
  const res = await settings.update({
    broadcastProcessing: {
      stereoWidth: -0,
      multiband: {
        drive: -0,
        lowGainDb: -0,
        midGainDb: -0,
        highGainDb: -0,
      },
      busComp: {
        gainDb: -0,
      },
      voice: {
        gainDb: -0,
      },
    },
  });
  assert.equal(Object.is(res.saved.broadcastProcessing.stereoWidth, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.drive, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.lowGainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.midGainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.highGainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.busComp.gainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.voice.gainDb, 0), true);

  // Also verify cold load normalizes -0 if passed in-memory
  const loaded = await coldLoad({
    stereoWidth: -0,
    multiband: { drive: -0, lowGainDb: -0, midGainDb: -0, highGainDb: -0 },
    busComp: { gainDb: -0 },
    voice: { gainDb: -0 },
  });
  assert.equal(Object.is(loaded.stereoWidth, 0), true);
  assert.equal(Object.is(loaded.multiband.drive, 0), true);
  assert.equal(Object.is(loaded.multiband.lowGainDb, 0), true);
  assert.equal(Object.is(loaded.multiband.midGainDb, 0), true);
  assert.equal(Object.is(loaded.multiband.highGainDb, 0), true);
  assert.equal(Object.is(loaded.busComp.gainDb, 0), true);
  assert.equal(Object.is(loaded.voice.gainDb, 0), true);
});

// ---------------------------------------------------------------------------
// 4. Lenient load() repair
// ---------------------------------------------------------------------------

test('lenient load() repairs malformed blocks, out-of-range numbers, invalid scope/voice, and mismatched presets', async () => {
  for (const bad of [null, 'corrupt', 42, []]) {
    const bp = await coldLoad(bad);
    assert.deepEqual(bp, fullBusPreset('off'));
  }

  // Out-of-range / wrong-type fields repair individually to defaults, valid fields survive
  const partial = await coldLoad({
    preset: 'classic-fm', // mismatched against repaired fields -> should recompute to 'custom'
    scope: 'bogus-scope', // invalid -> repairs to 'master'
    stereoWidth: 0.2,
    multiband: {
      enabled: 'yes', // wrong type -> repairs to false
      drive: 99, // out of range -> repairs to 0
      lowGainDb: 2, // valid -> kept
      midGainDb: Number.NaN, // non-finite -> repairs to 0
      highGainDb: -10, // out of range -> repairs to 0
    },
    busComp: {
      enabled: true,
      thresholdDb: 0, // out of range (max -3) -> repairs to -12
      ratio: 2.5, // valid -> kept
      attackMs: -5, // out of range -> repairs to 15
      releaseMs: 300, // valid -> kept
      gainDb: 'loud', // wrong type -> repairs to 0
    },
    limiterCeilingDb: 0, // out of range (max -0.3) -> repairs to -1
    voice: {
      preset: 'crisp-radio', // mismatched against repaired fields -> recomputes to 'custom'
      enabled: 'nope', // wrong type -> repairs to true
      thresholdDb: -50, // out of range -> repairs to -18
      ratio: 3, // valid -> kept
      attackMs: 0, // out of range -> repairs to 5
      releaseMs: 180, // valid -> kept
      gainDb: 99, // out of range -> repairs to 7
      makeupGain: 0.1, // out of range -> repairs to 1.4
    },
  });

  assert.equal(partial.preset, 'custom');
  assert.equal(partial.scope, 'master');
  assert.equal(partial.stereoWidth, 0.2);
  assert.deepEqual(partial.multiband, {
    enabled: false,
    drive: 0,
    lowGainDb: 2,
    midGainDb: 0,
    highGainDb: 0,
  });
  assert.deepEqual(partial.busComp, {
    enabled: true,
    thresholdDb: -12,
    ratio: 2.5,
    attackMs: 15,
    releaseMs: 300,
    gainDb: 0,
  });
  assert.equal(partial.limiterCeilingDb, -1);
  assert.deepEqual(partial.voice, {
    preset: 'custom',
    enabled: true,
    thresholdDb: -18,
    ratio: 3,
    attackMs: 5,
    releaseMs: 180,
    gainDb: 7,
    makeupGain: 1.4,
  });

  // Stored fields matching named presets with wrong preset labels snap to the true presets
  const classicValuesWrongLabel = {
    ...structuredClone(BROADCAST_PROCESSING_PRESETS['classic-fm']),
    preset: 'off',
    scope: 'music',
    voice: {
      ...BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate'],
      preset: 'off',
    },
  };
  const repairedLabel = await coldLoad(classicValuesWrongLabel);
  assert.equal(repairedLabel.preset, 'classic-fm');
  assert.equal(repairedLabel.scope, 'music');
  assert.equal(repairedLabel.voice.preset, 'warm-intimate');
});

// ---------------------------------------------------------------------------
// 5. Change-gated requiresRestart
// ---------------------------------------------------------------------------

test('requiresRestart is true only when at least one effective audio parameter (bus, scope, or voice) changes', async () => {
  await coldLoad(undefined);

  // Switching off -> classic-fm changes parameters -> requiresRestart: true
  const toClassic = await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
  assert.equal(toClassic.requiresRestart, true);

  // Re-posting identical preset -> requiresRestart: false
  const samePreset = await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
  assert.equal(samePreset.requiresRestart, false);

  // Re-posting full identical block -> requiresRestart: false
  const sameBlock = await settings.update({
    broadcastProcessing: fullBusPreset('classic-fm'),
  });
  assert.equal(sameBlock.requiresRestart, false);

  // Changing scope -> requiresRestart: true; re-posting same scope -> false
  const scopeChanged = await settings.update({ broadcastProcessing: { scope: 'music' } });
  assert.equal(scopeChanged.requiresRestart, true);
  const scopeSame = await settings.update({ broadcastProcessing: { scope: 'music' } });
  assert.equal(scopeSame.requiresRestart, false);

  // Changing voice preset -> requiresRestart: true; re-posting same voice preset -> false
  const voiceChanged = await settings.update({
    broadcastProcessing: { voice: { preset: 'warm-intimate' } },
  });
  assert.equal(voiceChanged.requiresRestart, true);
  const voiceSame = await settings.update({
    broadcastProcessing: { voice: { preset: 'warm-intimate' } },
  });
  assert.equal(voiceSame.requiresRestart, false);

  // Changing a single voice parameter -> requiresRestart: true; re-posting same -> false
  const tweakVoice = await settings.update({
    broadcastProcessing: { voice: { makeupGain: 1.35 } },
  });
  assert.equal(tweakVoice.requiresRestart, true);
  const sameVoiceTweak = await settings.update({
    broadcastProcessing: { voice: { makeupGain: 1.35 } },
  });
  assert.equal(sameVoiceTweak.requiresRestart, false);

  // Changing a single bus stage parameter -> requiresRestart: true
  const tweakLimiter = await settings.update({
    broadcastProcessing: { limiterCeilingDb: -1.5 },
  });
  assert.equal(tweakLimiter.requiresRestart, true);

  // Re-posting same limiter value -> requiresRestart: false
  const sameLimiter = await settings.update({
    broadcastProcessing: { limiterCeilingDb: -1.5 },
  });
  assert.equal(sameLimiter.requiresRestart, false);

  // Unrelated live settings update -> requiresRestart: false
  const unrelated = await settings.update({ stationDescription: 'SUB/WAVE Processing Test' });
  assert.equal(unrelated.requiresRestart, false);
});

// ---------------------------------------------------------------------------
// 6. Handoff file output (${STATE_DIR}/liquidsoap_broadcast_processing.txt)
// ---------------------------------------------------------------------------

test('save writes exact 24-line key=value handoff file for default off and classic-fm + music + crisp-radio', async () => {
  await coldLoad(undefined);
  await settings.update({ station: 'SUB/WAVE Default Handoff' });

  assert.ok(existsSync(LIQ_BROADCAST_PROCESSING_PATH), 'liquidsoap_broadcast_processing.txt not written');
  assert.equal(
    readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8'),
    [
      'preset=off',
      'stereo_width=0',
      'multiband_enabled=false',
      'multiband_drive=0',
      'multiband_low_gain_db=0',
      'multiband_mid_gain_db=0',
      'multiband_high_gain_db=0',
      'bus_comp_enabled=false',
      'bus_comp_threshold_db=-12',
      'bus_comp_ratio=2',
      'bus_comp_attack_ms=15',
      'bus_comp_release_ms=250',
      'bus_comp_gain_db=0',
      'limiter_ceiling_db=-1',
      'scope=master',
      'voice_preset=default',
      'voice_enabled=true',
      'voice_threshold_db=-18',
      'voice_ratio=4',
      'voice_attack_ms=5',
      'voice_release_ms=120',
      'voice_gain_db=7',
      'voice_makeup_gain=1.4',
      'dynamic_enabled=false',
      '',
    ].join('\n'),
  );

  await settings.update({
    broadcastProcessing: {
      preset: 'classic-fm',
      scope: 'music',
      voice: { preset: 'crisp-radio' },
    },
  });
  assert.equal(
    readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8'),
    [
      'preset=classic-fm',
      'stereo_width=0.25',
      'multiband_enabled=true',
      'multiband_drive=0.65',
      'multiband_low_gain_db=1.5',
      'multiband_mid_gain_db=0.5',
      'multiband_high_gain_db=1',
      'bus_comp_enabled=true',
      'bus_comp_threshold_db=-16',
      'bus_comp_ratio=2.5',
      'bus_comp_attack_ms=10',
      'bus_comp_release_ms=180',
      'bus_comp_gain_db=2',
      'limiter_ceiling_db=-0.8',
      'scope=music',
      'voice_preset=crisp-radio',
      'voice_enabled=true',
      'voice_threshold_db=-22',
      'voice_ratio=5',
      'voice_attack_ms=3',
      'voice_release_ms=80',
      'voice_gain_db=8.5',
      'voice_makeup_gain=1.5',
      'dynamic_enabled=false',
      '',
    ].join('\n'),
  );
});

test('ensureLiquidsoapSettingsFile creates missing broadcast processing file without clobbering existing files', async () => {
  await coldLoad(undefined);
  await settings.update({ jingleRatio: 42 });
  assert.ok(existsSync(LIQ_JINGLE_RATIO_PATH));
  assert.ok(existsSync(LIQ_BROADCAST_PROCESSING_PATH));

  // Simulate upgrade: all legacy files exist, only broadcast processing file is missing
  unlinkSync(LIQ_BROADCAST_PROCESSING_PATH);
  assert.equal(existsSync(LIQ_BROADCAST_PROCESSING_PATH), false);

  await settings.ensureLiquidsoapSettingsFile();
  assert.equal(existsSync(LIQ_BROADCAST_PROCESSING_PATH), true);
  assert.equal(readFileSync(LIQ_JINGLE_RATIO_PATH, 'utf8'), '42');
});

// ---------------------------------------------------------------------------
// 7. GET /settings + POST /settings route & validateSettingsBody() middleware
// ---------------------------------------------------------------------------

test('GET /settings serves broadcastProcessing and POST /settings enforces validateSettingsBody() 400 + fieldErrors', async () => {
  await coldLoad(undefined);

  const app = express();
  app.use(express.json());
  app.use(settingsCoreRouter);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const authorization = `Basic ${Buffer.from('test-admin:test-pass').toString('base64')}`;

  try {
    // Initial GET /settings returns default off preset + master scope + default voice
    const getRes1 = await fetch(`${base}/settings`, { headers: { authorization } });
    assert.equal(getRes1.status, 200);
    const getBody1 = await getRes1.json() as { values?: { broadcastProcessing?: unknown } };
    assert.deepEqual(getBody1.values?.broadcastProcessing, fullBusPreset('off'));

    // Valid POST /settings updates broadcastProcessing (bus, scope, voice) and GET /settings reflects it
    const postValid = await fetch(`${base}/settings`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        broadcastProcessing: {
          preset: 'modern-stream',
          scope: 'music',
          voice: { preset: 'warm-intimate' },
        },
      }),
    });
    assert.equal(postValid.status, 200);
    const postValidBody = await postValid.json() as {
      requiresRestart?: boolean;
      saved?: { broadcastProcessing?: unknown };
    };
    assert.equal(postValidBody.requiresRestart, true);
    assert.deepEqual(
      postValidBody.saved?.broadcastProcessing,
      fullBusPreset('modern-stream', 'music', BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate']),
    );

    const getRes2 = await fetch(`${base}/settings`, { headers: { authorization } });
    assert.equal(getRes2.status, 200);
    const getBody2 = await getRes2.json() as { values?: { broadcastProcessing?: unknown } };
    assert.deepEqual(
      getBody2.values?.broadcastProcessing,
      fullBusPreset('modern-stream', 'music', BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate']),
    );

    // Invalid POST /settings is rejected by validateSettingsBody() with 400 + dotted fieldErrors
    const postInvalid = await fetch(`${base}/settings`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        broadcastProcessing: {
          scope: 'invalid',
          stereoWidth: '0.25abc',
          multiband: { enabled: 'false', drive: 1.5 },
          busComp: { enabled: 1 },
          voice: { enabled: 'true', makeupGain: 9.9 },
        },
      }),
    });
    assert.equal(postInvalid.status, 400);
    const postInvalidBody = await postInvalid.json() as {
      error?: string;
      fieldErrors?: Record<string, string>;
    };
    assert.ok(postInvalidBody.error);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.scope']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.stereoWidth']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.multiband.enabled']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.multiband.drive']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.busComp.enabled']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.voice.enabled']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.voice.makeupGain']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ---------------------------------------------------------------------------
// 8. User custom presets (helpers, CRUD, matching, validation, load repair)
// ---------------------------------------------------------------------------

function makeCustomPreset(
  overrides: Partial<BroadcastProcessingCustomPreset> = {},
): BroadcastProcessingCustomPreset {
  return {
    id: 'custom:late-night-vinyl',
    name: 'Late Night Vinyl',
    stereoWidth: 0.15,
    multiband: {
      enabled: true,
      drive: 0.42,
      lowGainDb: 1.8,
      midGainDb: -0.2,
      highGainDb: -1.2,
    },
    busComp: {
      enabled: true,
      thresholdDb: -16,
      ratio: 2.2,
      attackMs: 22,
      releaseMs: 320,
      gainDb: 1.4,
    },
    limiterCeilingDb: -1.1,
    ...overrides,
  };
}

test('custom preset id/slug helpers handle normalization, length caps, fallbacks, and collisions', () => {
  assert.equal(isCustomBroadcastProcessingPresetId('custom:vinyl'), true);
  assert.equal(isCustomBroadcastProcessingPresetId('custom:a1-b2'), true);
  assert.equal(isCustomBroadcastProcessingPresetId('custom:'), false);
  assert.equal(isCustomBroadcastProcessingPresetId('custom:-bad'), false);
  assert.equal(isCustomBroadcastProcessingPresetId('custom:Bad_Caps'), false);
  assert.equal(isCustomBroadcastProcessingPresetId('classic-fm'), false);
  assert.equal(isCustomBroadcastProcessingPresetId('custom'), false);

  assert.equal(slugifyBroadcastProcessingPresetName('Late Night Vinyl!'), 'custom:late-night-vinyl');
  assert.equal(slugifyBroadcastProcessingPresetName('   !!!   '), 'custom:preset');

  const longSlug = slugifyBroadcastProcessingPresetName('A'.repeat(60));
  assert.equal(longSlug.length, 'custom:'.length + 36);
  assert.equal(isCustomBroadcastProcessingPresetId(longSlug), true);

  const existing = ['custom:late-night-vinyl', 'custom:late-night-vinyl-2'];
  assert.equal(
    slugifyBroadcastProcessingPresetName('Late Night Vinyl', existing),
    'custom:late-night-vinyl-3',
  );
  // Collision suffixing keeps total slug <= 40 chars
  const longExisting = [longSlug];
  const suffixed = slugifyBroadcastProcessingPresetName('A'.repeat(60), longExisting);
  assert.ok(suffixed.endsWith('-2'));
  assert.ok(suffixed.slice('custom:'.length).length <= 40);
  assert.equal(isCustomBroadcastProcessingPresetId(suffixed), true);
});

test('matchBroadcastProcessingPreset checks built-ins first, then customPresets in order', () => {
  const vinyl = makeCustomPreset();
  const twinClassic = makeCustomPreset({
    id: 'custom:my-classic',
    name: 'My Classic',
    stereoWidth: BROADCAST_PROCESSING_PRESETS['classic-fm'].stereoWidth,
    multiband: { ...BROADCAST_PROCESSING_PRESETS['classic-fm'].multiband },
    busComp: { ...BROADCAST_PROCESSING_PRESETS['classic-fm'].busComp },
    limiterCeilingDb: BROADCAST_PROCESSING_PRESETS['classic-fm'].limiterCeilingDb,
  });

  // Built-in wins over a custom preset with identical stage values
  assert.equal(
    matchBroadcastProcessingPreset(BROADCAST_PROCESSING_PRESETS['classic-fm'], [twinClassic, vinyl]),
    'classic-fm',
  );
  // Custom preset matches within 1e-6 epsilon
  assert.equal(
    matchBroadcastProcessingPreset(
      { ...vinyl, stereoWidth: vinyl.stereoWidth + 5e-7 },
      [twinClassic, vinyl],
    ),
    'custom:late-night-vinyl',
  );
  // Deviation beyond epsilon falls back to 'custom'
  assert.equal(
    matchBroadcastProcessingPreset(
      { ...vinyl, stereoWidth: vinyl.stereoWidth + 1e-3 },
      [twinClassic, vinyl],
    ),
    'custom',
  );
});

test('customPresets CRUD, preset selection, unknown custom id error, and no-restart on catalog-only changes', async () => {
  await coldLoad(undefined);
  const { setCache } = await import('../src/settings/store.js');
  const vinyl = makeCustomPreset();

  // Adding a custom preset without changing active bus params -> requiresRestart: false
  const added = await settings.update({
    broadcastProcessing: { customPresets: [vinyl] },
  });
  assert.equal(added.requiresRestart, false);
  assert.equal(added.saved.broadcastProcessing.preset, 'off');
  assert.deepEqual(added.saved.broadcastProcessing.customPresets, [vinyl]);

  // Applying the custom preset updates stage fields -> requiresRestart: true
  const applied = await settings.update({
    broadcastProcessing: { preset: vinyl.id },
  });
  assert.equal(applied.requiresRestart, true);
  assert.equal(applied.saved.broadcastProcessing.preset, vinyl.id);
  assert.equal(applied.saved.broadcastProcessing.stereoWidth, vinyl.stereoWidth);
  assert.deepEqual(applied.saved.broadcastProcessing.multiband, vinyl.multiband);
  assert.deepEqual(applied.saved.broadcastProcessing.busComp, vinyl.busComp);
  assert.equal(applied.saved.broadcastProcessing.limiterCeilingDb, vinyl.limiterCeilingDb);

  // Cold load preserves customPresets and re-derives preset to custom:late-night-vinyl
  setCache(null);
  const reloaded = (await settings.load()).broadcastProcessing;
  assert.equal(reloaded.preset, vinyl.id);
  assert.deepEqual(reloaded.customPresets, [vinyl]);

  // Deleting the active custom preset snaps preset back to 'custom' without changing DSP -> requiresRestart: false
  const deleted = await settings.update({
    broadcastProcessing: { customPresets: [] },
  });
  assert.equal(deleted.requiresRestart, false);
  assert.equal(deleted.saved.broadcastProcessing.preset, 'custom');
  assert.equal(deleted.saved.broadcastProcessing.stereoWidth, vinyl.stereoWidth);
  assert.deepEqual(deleted.saved.broadcastProcessing.customPresets, []);

  // Re-saving a custom preset matching the active 'custom' settings snaps preset back -> requiresRestart: false
  const resaved = await settings.update({
    broadcastProcessing: { customPresets: [vinyl] },
  });
  assert.equal(resaved.requiresRestart, false);
  assert.equal(resaved.saved.broadcastProcessing.preset, vinyl.id);

  // Referencing an unknown custom preset ID throws
  await assert.rejects(
    () => settings.update({ broadcastProcessing: { preset: 'custom:does-not-exist' } }),
    /broadcastProcessing\.preset references unknown custom preset "custom:does-not-exist"/,
  );
});

test('strict validation rejects invalid customPresets (count, shape, id, name, duplicates, stage bounds) with no raw zod messages', () => {
  const valid = makeCustomPreset();

  const cases: unknown[] = [
    'not-an-array',
    [null],
    [{ ...valid, id: 'classic-fm' }],
    [{ ...valid, id: 'custom:Bad_Id' }],
    [{ ...valid, name: '   ' }],
    [{ ...valid, name: 'x'.repeat(BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX + 1) }],
    [{ ...valid, stereoWidth: 9 }],
    [{ ...valid, multiband: 'bad' }],
    [{ ...valid, multiband: { ...valid.multiband, enabled: 'true' } }],
    [{ ...valid, multiband: { ...valid.multiband, drive: 2 } }],
    [{ ...valid, busComp: { ...valid.busComp, ratio: 99 } }],
    [{ ...valid, limiterCeilingDb: 0 }],
    // Duplicate id
    [valid, { ...valid, name: 'Different Name' }],
    // Case-insensitive duplicate name
    [valid, { ...valid, id: 'custom:other-id', name: 'late night vinyl' }],
    // Exceeds max count (21)
    Array.from({ length: BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX + 1 }, (_, i) =>
      makeCustomPreset({ id: `custom:p-${i}` as `custom:${string}`, name: `Preset ${i}` }),
    ),
  ];

  for (const bad of cases) {
    const failure = validateSettingsPatch({ broadcastProcessing: { customPresets: bad } });
    assert.ok(failure, `expected refusal for ${JSON.stringify(bad).slice(0, 120)}`);
    for (const msg of [failure.error, ...Object.values(failure.fieldErrors)]) {
      assert.ok(
        !/^Invalid input|^Invalid option|^Too big|^Too small|^Expected /.test(msg),
        `leaked raw zod message: ${msg}`,
      );
    }
  }
});

test('lenient load() repairs malformed customPresets and re-derives preset', async () => {
  const valid = makeCustomPreset();
  const loaded = await coldLoad({
    stereoWidth: valid.stereoWidth,
    multiband: valid.multiband,
    busComp: valid.busComp,
    limiterCeilingDb: valid.limiterCeilingDb,
    customPresets: [
      null,
      'junk',
      { id: 'bad-id', name: 'Bad Id' },
      { id: 'custom:empty-name', name: '   ' },
      {
        ...valid,
        name: `  ${valid.name}  `,
      },
      // Duplicate id -> dropped
      { ...valid, name: 'Dup Id' },
      // Case-insensitive duplicate name -> dropped
      { ...valid, id: 'custom:dup-name', name: 'LATE NIGHT VINYL' },
      // Partially malformed stage values -> repaired to defaults
      {
        id: 'custom:repaired',
        name: 'R'.repeat(60),
        stereoWidth: 99,
        multiband: { enabled: 'yes', drive: -5, lowGainDb: 2, midGainDb: 'x', highGainDb: 0 },
        busComp: { enabled: true, thresholdDb: 0, ratio: 3, attackMs: 20, releaseMs: 200, gainDb: 99 },
        limiterCeilingDb: 5,
      },
    ],
  });

  assert.equal(loaded.customPresets.length, 2);
  assert.deepEqual(loaded.customPresets[0], valid);
  assert.equal(loaded.preset, valid.id);

  const repaired = loaded.customPresets[1]!;
  assert.equal(repaired.id, 'custom:repaired');
  assert.equal(repaired.name.length, BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX);
  assert.equal(repaired.stereoWidth, DEFAULTS.broadcastProcessing.stereoWidth);
  assert.equal(repaired.multiband.enabled, false);
  assert.equal(repaired.multiband.drive, 0);
  assert.equal(repaired.multiband.lowGainDb, 2);
  assert.equal(repaired.busComp.enabled, true);
  assert.equal(repaired.busComp.thresholdDb, DEFAULTS.broadcastProcessing.busComp.thresholdDb);
  assert.equal(repaired.busComp.ratio, 3);
  assert.equal(repaired.busComp.gainDb, 0);
  assert.equal(repaired.limiterCeilingDb, DEFAULTS.broadcastProcessing.limiterCeilingDb);
});

test('schemas/show.ts broadcast processing preset twins stay in exact sync with schemas/settings.ts', () => {
  assert.deepEqual(
    [...SHOW_BROADCAST_PROCESSING_NAMED_PRESETS],
    [...BROADCAST_PROCESSING_NAMED_PRESETS],
  );
  assert.deepEqual(
    [...SHOW_VOICE_PROCESSING_NAMED_PRESETS],
    [...BROADCAST_PROCESSING_VOICE_NAMED_PRESETS],
  );
  assert.equal(
    SHOW_BROADCAST_PROCESSING_CUSTOM_ID_RE.source,
    BROADCAST_PROCESSING_CUSTOM_PRESET_ID_RE.source,
  );
  assert.equal(
    SHOW_BROADCAST_PROCESSING_CUSTOM_ID_RE.flags,
    BROADCAST_PROCESSING_CUSTOM_PRESET_ID_RE.flags,
  );
});
