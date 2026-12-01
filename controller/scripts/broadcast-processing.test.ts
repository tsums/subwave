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
  broadcastProcessingPatchSchema,
  matchBroadcastProcessingPreset,
} = await import('../src/schemas/settings.js');
const { validateSettingsPatch } = await import('../src/settings/patch-registry.js');

async function coldLoad(broadcastProcessing: unknown) {
  const loaded = await coldLoadSettings(
    broadcastProcessing === undefined ? {} : { broadcastProcessing },
  );
  return loaded.broadcastProcessing;
}

// ---------------------------------------------------------------------------
// 1. Upgrade default & cold-load round trip
// ---------------------------------------------------------------------------

test('absent block defaults to transparent off preset (upgrade safety)', async () => {
  const bp = await coldLoad(undefined);
  assert.deepEqual(bp, BROADCAST_PROCESSING_PRESETS.off);
  assert.deepEqual(DEFAULTS.broadcastProcessing, BROADCAST_PROCESSING_PRESETS.off);
  assert.equal(bp.preset, 'off');
  assert.equal(bp.stereoWidth, 0);
  assert.equal(bp.multiband.enabled, false);
  assert.equal(bp.busComp.enabled, false);
  assert.equal(bp.limiterCeilingDb, -1);
});

test('configured values survive a cold load round trip', async () => {
  await coldLoad(undefined);
  const custom = {
    preset: 'custom' as const,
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
  };
  await settings.update({ broadcastProcessing: custom });

  // Force cold reload from disk (settings.json)
  const { setCache } = await import('../src/settings/store.js');
  setCache(null);
  const reloaded = (await settings.load()).broadcastProcessing;
  assert.deepEqual(reloaded, custom);
});

test('boundary values at both ends of every bound survive cold load', async () => {
  const minCfg = {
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
  };
  const loadedMin = await coldLoad(minCfg);
  assert.deepEqual(loadedMin, { preset: 'custom', ...minCfg });

  const maxCfg = {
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
  };
  const loadedMax = await coldLoad(maxCfg);
  assert.deepEqual(loadedMax, { preset: 'custom', ...maxCfg });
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
    assert.deepEqual(res.saved.broadcastProcessing, BROADCAST_PROCESSING_PRESETS[id]);
    setCache(null);
    const reloaded = (await settings.load()).broadcastProcessing;
    assert.deepEqual(reloaded, BROADCAST_PROCESSING_PRESETS[id]);
  }
});

test('posting { preset: custom } alone on a named preset is a no-op with requiresRestart: false', async () => {
  await coldLoad(undefined);
  await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });

  const noop = await settings.update({ broadcastProcessing: { preset: 'custom' } });
  assert.deepEqual(noop.saved.broadcastProcessing, BROADCAST_PROCESSING_PRESETS['classic-fm']);
  assert.equal(noop.requiresRestart, false);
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
    `broadcastProcessing.preset must be one of: ${BROADCAST_PROCESSING_PRESET_IDS.join(', ')}`,
  );

  // Both [min, max] out-of-range ends for all 11 numeric fields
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
  ];

  // Invalid booleans on multiband.enabled and busComp.enabled (must not coerce "false" -> true)
  const badBoolValues: unknown[] = ['false', '0', 'true', 1, 0, null, {}];
  const boolCases: Array<[Record<string, unknown>, string]> = [];
  for (const bad of badBoolValues) {
    boolCases.push([{ multiband: { enabled: bad } }, 'broadcastProcessing.multiband.enabled']);
    boolCases.push([{ busComp: { enabled: bad } }, 'broadcastProcessing.busComp.enabled']);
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
    [{ stereoWidth: '0.25abc' }, 'broadcastProcessing.stereoWidth'],
    [{ multiband: { enabled: 'false' } }, 'broadcastProcessing.multiband.enabled'],
    [{ busComp: { enabled: 1 } }, 'broadcastProcessing.busComp.enabled'],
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
  assert.deepEqual(res.saved.broadcastProcessing, BROADCAST_PROCESSING_PRESETS.off);
  assert.equal(res.requiresRestart, false);

  // Nested non-object blocks on an active preset preserve existing stage values
  await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
  const nestedNull = await settings.update({
    broadcastProcessing: { multiband: null, busComp: 'bad' },
  });
  assert.deepEqual(nestedNull.saved.broadcastProcessing, BROADCAST_PROCESSING_PRESETS['classic-fm']);
  assert.equal(nestedNull.requiresRestart, false);

  // Unknown nested keys (e.g. backup from a newer version) are stripped rather than refused
  const withUnknowns = await settings.update({
    broadcastProcessing: {
      futureKnob: 99,
      multiband: { futureBand: 12, drive: 0.5 },
      busComp: { futureRatio: 4 },
    },
  });
  assert.equal(withUnknowns.requiresRestart, true);
  assert.equal(withUnknowns.saved.broadcastProcessing.multiband.drive, 0.5);
  assert.equal('futureKnob' in withUnknowns.saved.broadcastProcessing, false);
  assert.equal('futureBand' in withUnknowns.saved.broadcastProcessing.multiband, false);
  assert.equal('futureRatio' in withUnknowns.saved.broadcastProcessing.busComp, false);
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
    },
  });
  assert.equal(Object.is(res.saved.broadcastProcessing.stereoWidth, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.drive, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.lowGainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.midGainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.multiband.highGainDb, 0), true);
  assert.equal(Object.is(res.saved.broadcastProcessing.busComp.gainDb, 0), true);

  // Also verify cold load normalizes -0 if passed in-memory
  const loaded = await coldLoad({
    stereoWidth: -0,
    multiband: { drive: -0, lowGainDb: -0, midGainDb: -0, highGainDb: -0 },
    busComp: { gainDb: -0 },
  });
  assert.equal(Object.is(loaded.stereoWidth, 0), true);
  assert.equal(Object.is(loaded.multiband.drive, 0), true);
  assert.equal(Object.is(loaded.multiband.lowGainDb, 0), true);
  assert.equal(Object.is(loaded.multiband.midGainDb, 0), true);
  assert.equal(Object.is(loaded.multiband.highGainDb, 0), true);
  assert.equal(Object.is(loaded.busComp.gainDb, 0), true);
});

// ---------------------------------------------------------------------------
// 4. Lenient load() repair
// ---------------------------------------------------------------------------

test('lenient load() repairs malformed blocks, out-of-range numbers, and mismatched presets', async () => {
  for (const bad of [null, 'corrupt', 42, []]) {
    const bp = await coldLoad(bad);
    assert.deepEqual(bp, BROADCAST_PROCESSING_PRESETS.off);
  }

  // Out-of-range / wrong-type fields repair individually to defaults, valid fields survive
  const partial = await coldLoad({
    preset: 'classic-fm', // mismatched against repaired fields -> should recompute to 'custom'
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
  });

  assert.equal(partial.preset, 'custom');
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

  // Stored fields matching a named preset with a wrong preset label snap to the true preset
  const classicValuesWrongLabel = {
    ...structuredClone(BROADCAST_PROCESSING_PRESETS['classic-fm']),
    preset: 'off',
  };
  const repairedLabel = await coldLoad(classicValuesWrongLabel);
  assert.equal(repairedLabel.preset, 'classic-fm');
});

// ---------------------------------------------------------------------------
// 5. Change-gated requiresRestart
// ---------------------------------------------------------------------------

test('requiresRestart is true only when at least one effective audio parameter changes', async () => {
  await coldLoad(undefined);

  // Switching off -> classic-fm changes parameters -> requiresRestart: true
  const toClassic = await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
  assert.equal(toClassic.requiresRestart, true);

  // Re-posting identical preset -> requiresRestart: false
  const samePreset = await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
  assert.equal(samePreset.requiresRestart, false);

  // Re-posting full identical block -> requiresRestart: false
  const sameBlock = await settings.update({
    broadcastProcessing: structuredClone(BROADCAST_PROCESSING_PRESETS['classic-fm']),
  });
  assert.equal(sameBlock.requiresRestart, false);

  // Changing a single stage parameter -> requiresRestart: true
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

test('save writes exact 14-line key=value handoff file for off and classic-fm', async () => {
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
      '',
    ].join('\n'),
  );

  await settings.update({ broadcastProcessing: { preset: 'classic-fm' } });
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
    // Initial GET /settings returns default off preset
    const getRes1 = await fetch(`${base}/settings`, { headers: { authorization } });
    assert.equal(getRes1.status, 200);
    const getBody1 = await getRes1.json() as { values?: { broadcastProcessing?: unknown } };
    assert.deepEqual(getBody1.values?.broadcastProcessing, BROADCAST_PROCESSING_PRESETS.off);

    // Valid POST /settings updates broadcastProcessing and GET /settings reflects it
    const postValid = await fetch(`${base}/settings`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ broadcastProcessing: { preset: 'modern-stream' } }),
    });
    assert.equal(postValid.status, 200);
    const postValidBody = await postValid.json() as {
      requiresRestart?: boolean;
      saved?: { broadcastProcessing?: unknown };
    };
    assert.equal(postValidBody.requiresRestart, true);
    assert.deepEqual(
      postValidBody.saved?.broadcastProcessing,
      BROADCAST_PROCESSING_PRESETS['modern-stream'],
    );

    const getRes2 = await fetch(`${base}/settings`, { headers: { authorization } });
    assert.equal(getRes2.status, 200);
    const getBody2 = await getRes2.json() as { values?: { broadcastProcessing?: unknown } };
    assert.deepEqual(
      getBody2.values?.broadcastProcessing,
      BROADCAST_PROCESSING_PRESETS['modern-stream'],
    );

    // Invalid POST /settings is rejected by validateSettingsBody() with 400 + dotted fieldErrors
    const postInvalid = await fetch(`${base}/settings`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        broadcastProcessing: {
          stereoWidth: '0.25abc',
          multiband: { enabled: 'false', drive: 1.5 },
          busComp: { enabled: 1 },
        },
      }),
    });
    assert.equal(postInvalid.status, 400);
    const postInvalidBody = await postInvalid.json() as {
      error?: string;
      fieldErrors?: Record<string, string>;
    };
    assert.ok(postInvalidBody.error);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.stereoWidth']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.multiband.enabled']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.multiband.drive']);
    assert.ok(postInvalidBody.fieldErrors?.['broadcastProcessing.busComp.enabled']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
