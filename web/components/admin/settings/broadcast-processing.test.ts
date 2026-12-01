// Broadcast Audio Processing web settings tests: form hydration, 7 named presets
// + derived custom UX, custom auto-switching & snap-back, save-payload validation
// for all 11 numeric fields, restart path registration, and static render checks.
//
// Run: npm test -- broadcast-processing

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { settingsForm } from './form-state';
import { dangerSavePayload } from './save-payload';
import { dirtyPaths, restorePaths, samePath } from './form-diff';
import { ADVANCED_CARDS, RESTART_PATHS, SETTINGS_INDEX, sectionById } from './registry';
import {
  BROADCAST_PROCESSING_PRESET_META,
  BroadcastProcessingCard,
  applyBroadcastProcessingPreset,
  resolveBroadcastProcessingFormPreset,
  updateBroadcastProcessingForm,
} from './BroadcastProcessingCard';
import { cardAnchor } from '../ui';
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
  BROADCAST_PROCESSING_NAMED_PRESETS,
  BROADCAST_PROCESSING_PRESET_IDS,
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  broadcastProcessingPatchSchema,
} from '../../../lib/schemas.generated';
import type { FormUpdater, SettingsData } from './shared';

type Values = NonNullable<SettingsData['values']>;

const EXPECTED_NAMED_PRESET_ORDER = [
  'off',
  'subtle-glue',
  'modern-stream',
  'classic-fm',
  'club-punch',
  'late-night-warm',
  'public-radio',
] as const;

const noopSetForm: FormUpdater = () => {};

test('absent broadcastProcessing hydrates to transparent off defaults', () => {
  const form = settingsForm({} as Values);
  const off = BROADCAST_PROCESSING_PRESETS.off;
  assert.deepEqual(form.broadcastProcessing, {
    preset: 'off',
    stereoWidth: String(off.stereoWidth),
    multiband: {
      enabled: false,
      drive: String(off.multiband.drive),
      lowGainDb: String(off.multiband.lowGainDb),
      midGainDb: String(off.multiband.midGainDb),
      highGainDb: String(off.multiband.highGainDb),
    },
    busComp: {
      enabled: false,
      thresholdDb: String(off.busComp.thresholdDb),
      ratio: String(off.busComp.ratio),
      attackMs: String(off.busComp.attackMs),
      releaseMs: String(off.busComp.releaseMs),
      gainDb: String(off.busComp.gainDb),
    },
    limiterCeilingDb: String(off.limiterCeilingDb),
  });
});

test('named preset and custom values hydrate with accurate preset derivation', () => {
  for (const id of EXPECTED_NAMED_PRESET_ORDER) {
    const presetCfg = BROADCAST_PROCESSING_PRESETS[id];
    const hydrated = settingsForm({ broadcastProcessing: presetCfg } as Values);
    assert.equal(hydrated.broadcastProcessing.preset, id);
    assert.equal(hydrated.broadcastProcessing.stereoWidth, String(presetCfg.stereoWidth));
    assert.equal(hydrated.broadcastProcessing.multiband.enabled, presetCfg.multiband.enabled);
    assert.equal(hydrated.broadcastProcessing.multiband.drive, String(presetCfg.multiband.drive));
    assert.equal(hydrated.broadcastProcessing.busComp.enabled, presetCfg.busComp.enabled);
    assert.equal(hydrated.broadcastProcessing.busComp.thresholdDb, String(presetCfg.busComp.thresholdDb));
    assert.equal(hydrated.broadcastProcessing.limiterCeilingDb, String(presetCfg.limiterCeilingDb));
  }

  // Custom values (even if stored preset label was stale) resolve to 'custom'.
  const fm = BROADCAST_PROCESSING_PRESETS['classic-fm'];
  const hydratedCustom = settingsForm({
    broadcastProcessing: {
      ...fm,
      preset: 'classic-fm',
      stereoWidth: 0.33,
    },
  } as Values);
  assert.equal(hydratedCustom.broadcastProcessing.preset, 'custom');
  assert.equal(hydratedCustom.broadcastProcessing.stereoWidth, '0.33');

  // Partial nested objects fall back to 'off' defaults for missing fields.
  const partial = settingsForm({
    broadcastProcessing: {
      multiband: { enabled: true },
    },
  } as Values);
  assert.equal(partial.broadcastProcessing.preset, 'custom');
  assert.equal(partial.broadcastProcessing.multiband.enabled, true);
  assert.equal(partial.broadcastProcessing.multiband.drive, '0');
  assert.equal(partial.broadcastProcessing.limiterCeilingDb, '-1');
});

test('all 7 named presets are in canonical order and populate all stage controls', () => {
  assert.deepEqual(BROADCAST_PROCESSING_NAMED_PRESETS, EXPECTED_NAMED_PRESET_ORDER);

  const base = settingsForm({} as Values).broadcastProcessing;

  for (const id of BROADCAST_PROCESSING_NAMED_PRESETS) {
    const next = applyBroadcastProcessingPreset(base, id);
    const expected = BROADCAST_PROCESSING_PRESETS[id];
    assert.equal(next.preset, id);
    assert.equal(next.stereoWidth, String(expected.stereoWidth));
    assert.equal(next.multiband.enabled, expected.multiband.enabled);
    assert.equal(next.multiband.drive, String(expected.multiband.drive));
    assert.equal(next.multiband.lowGainDb, String(expected.multiband.lowGainDb));
    assert.equal(next.multiband.midGainDb, String(expected.multiband.midGainDb));
    assert.equal(next.multiband.highGainDb, String(expected.multiband.highGainDb));
    assert.equal(next.busComp.enabled, expected.busComp.enabled);
    assert.equal(next.busComp.thresholdDb, String(expected.busComp.thresholdDb));
    assert.equal(next.busComp.ratio, String(expected.busComp.ratio));
    assert.equal(next.busComp.attackMs, String(expected.busComp.attackMs));
    assert.equal(next.busComp.releaseMs, String(expected.busComp.releaseMs));
    assert.equal(next.busComp.gainDb, String(expected.busComp.gainDb));
    assert.equal(next.limiterCeilingDb, String(expected.limiterCeilingDb));
  }

  // Selecting 'custom' keeps current stage values intact.
  const warm = applyBroadcastProcessingPreset(base, 'late-night-warm');
  const asCustom = applyBroadcastProcessingPreset(warm, 'custom');
  assert.equal(asCustom.preset, 'custom');
  assert.equal(asCustom.stereoWidth, warm.stereoWidth);
  assert.deepEqual(asCustom.multiband, warm.multiband);
  assert.deepEqual(asCustom.busComp, warm.busComp);
  assert.equal(asCustom.limiterCeilingDb, warm.limiterCeilingDb);
});

test('editing stage controls auto-switches to custom and snaps back to all 7 named presets', () => {
  const base = settingsForm({} as Values).broadcastProcessing;

  for (const id of EXPECTED_NAMED_PRESET_ORDER) {
    const presetForm = applyBroadcastProcessingPreset(base, id);
    assert.equal(presetForm.preset, id);

    // Tweaking stereoWidth away from the preset's value switches to 'custom'.
    const tweakedValue = presetForm.stereoWidth === '0.11' ? '0.12' : '0.11';
    const tweaked = updateBroadcastProcessingForm(presetForm, prev => ({
      ...prev,
      stereoWidth: tweakedValue,
    }));
    assert.equal(tweaked.preset, 'custom', `${id} should switch to custom on edit`);

    // Restoring stereoWidth snaps back to the named preset.
    const snapped = updateBroadcastProcessingForm(tweaked, prev => ({
      ...prev,
      stereoWidth: presetForm.stereoWidth,
    }));
    assert.equal(snapped.preset, id, `${id} should snap back on revert`);
  }

  // Blank or non-numeric input resolves to 'custom' rather than matching a preset.
  const fm = applyBroadcastProcessingPreset(base, 'classic-fm');
  const blanked = updateBroadcastProcessingForm(fm, prev => ({
    ...prev,
    limiterCeilingDb: '',
  }));
  assert.equal(blanked.preset, 'custom');
  assert.equal(resolveBroadcastProcessingFormPreset(blanked), 'custom');

  // Toggling busComp on from 'off' switches to 'custom'; toggling back snaps to 'off'.
  const toggled = updateBroadcastProcessingForm(base, prev => ({
    ...prev,
    busComp: { ...prev.busComp, enabled: true },
  }));
  assert.equal(toggled.preset, 'custom');
  const reverted = updateBroadcastProcessingForm(toggled, prev => ({
    ...prev,
    busComp: { ...prev.busComp, enabled: false },
  }));
  assert.equal(reverted.preset, 'off');
});

test('dangerSavePayload serializes broadcastProcessing and rejects blank/invalid values for all 11 numeric fields', () => {
  const form = settingsForm({ crossfadeDuration: 8 } as Values);
  form.broadcastProcessing = applyBroadcastProcessingPreset(form.broadcastProcessing, 'late-night-warm');

  const { patch, fieldErrors } = dangerSavePayload(form);
  assert.deepEqual(fieldErrors, {});
  assert.deepEqual(patch.broadcastProcessing, BROADCAST_PROCESSING_PRESETS['late-night-warm']);

  // Every single one of the 11 numeric fields must reject blank/non-numeric input
  // with a dotted fieldError rather than silently coercing to 0.
  const bad = structuredClone(form);
  bad.broadcastProcessing.stereoWidth = ' ';
  bad.broadcastProcessing.multiband.drive = '';
  bad.broadcastProcessing.multiband.lowGainDb = 'abc';
  bad.broadcastProcessing.multiband.midGainDb = ' ';
  bad.broadcastProcessing.multiband.highGainDb = 'NaN';
  bad.broadcastProcessing.busComp.thresholdDb = 'abc';
  bad.broadcastProcessing.busComp.ratio = '';
  bad.broadcastProcessing.busComp.attackMs = '  ';
  bad.broadcastProcessing.busComp.releaseMs = 'Infinity';
  bad.broadcastProcessing.busComp.gainDb = 'nope';
  bad.broadcastProcessing.limiterCeilingDb = '';

  const failed = dangerSavePayload(bad);
  assert.deepEqual(failed.fieldErrors, {
    'broadcastProcessing.stereoWidth': 'enter a number',
    'broadcastProcessing.multiband.drive': 'enter a number',
    'broadcastProcessing.multiband.lowGainDb': 'enter a number',
    'broadcastProcessing.multiband.midGainDb': 'enter a number',
    'broadcastProcessing.multiband.highGainDb': 'enter a number',
    'broadcastProcessing.busComp.thresholdDb': 'enter a number',
    'broadcastProcessing.busComp.ratio': 'enter a number',
    'broadcastProcessing.busComp.attackMs': 'enter a number',
    'broadcastProcessing.busComp.releaseMs': 'enter a number',
    'broadcastProcessing.busComp.gainDb': 'enter a number',
    'broadcastProcessing.limiterCeilingDb': 'enter a number',
  });
});

test('registry wires broadcastProcessing into formKeys, RESTART_PATHS (without preset), ADVANCED_CARDS, and SETTINGS_INDEX', () => {
  const broadcast = sectionById('broadcast');
  assert.ok(broadcast, 'broadcast section missing');
  const broadcastKeys: readonly string[] = broadcast.formKeys;
  assert.ok(
    broadcastKeys.includes('broadcastProcessing'),
    'broadcastProcessing missing from broadcast formKeys',
  );

  // 'broadcastProcessing.preset' must NOT be in RESTART_PATHS (prevents spurious
  // restart warning when preset label flips without changing stage parameters).
  assert.equal(
    RESTART_PATHS.includes('broadcastProcessing.preset'),
    false,
    'broadcastProcessing.preset must not be in RESTART_PATHS',
  );

  const expectedStageRestartPaths = [
    'broadcastProcessing.stereoWidth',
    'broadcastProcessing.multiband.enabled',
    'broadcastProcessing.multiband.drive',
    'broadcastProcessing.multiband.lowGainDb',
    'broadcastProcessing.multiband.midGainDb',
    'broadcastProcessing.multiband.highGainDb',
    'broadcastProcessing.busComp.enabled',
    'broadcastProcessing.busComp.thresholdDb',
    'broadcastProcessing.busComp.ratio',
    'broadcastProcessing.busComp.attackMs',
    'broadcastProcessing.busComp.releaseMs',
    'broadcastProcessing.busComp.gainDb',
    'broadcastProcessing.limiterCeilingDb',
  ];
  assert.equal(expectedStageRestartPaths.length, 13);
  for (const path of expectedStageRestartPaths) {
    assert.ok(RESTART_PATHS.includes(path), `missing RESTART_PATHS entry: ${path}`);
  }

  const triggersRestart = (edited: ReturnType<typeof settingsForm>, baseline: ReturnType<typeof settingsForm>) =>
    RESTART_PATHS.some(path =>
      broadcast.formKeys.some(key => path === key || path.startsWith(`${key}.`))
      && !samePath(edited, baseline, path));

  // Selecting 'custom' from a named preset without changing stage parameters must NOT warn restart.
  const fmBaseline = settingsForm({
    broadcastProcessing: BROADCAST_PROCESSING_PRESETS['classic-fm'],
  } as Values);
  const customNoOp = structuredClone(fmBaseline);
  customNoOp.broadcastProcessing = applyBroadcastProcessingPreset(customNoOp.broadcastProcessing, 'custom');
  assert.equal(triggersRestart(customNoOp, fmBaseline), false);

  // Changing to another preset (which changes real stage parameters) DOES warn restart.
  const baseline = settingsForm({} as Values);
  const edited = structuredClone(baseline);
  edited.broadcastProcessing = applyBroadcastProcessingPreset(edited.broadcastProcessing, 'subtle-glue');
  assert.deepEqual(dirtyPaths(edited, baseline, broadcast.formKeys), ['broadcastProcessing']);
  assert.equal(triggersRestart(edited, baseline), true);

  // Discard restores broadcastProcessing to baseline.
  const restored = restorePaths(edited, baseline, broadcast.formKeys);
  assert.deepEqual(restored.broadcastProcessing, baseline.broadcastProcessing);

  // Advanced disclosure and search index alignment.
  const anchor = cardAnchor('Broadcast audio processing');
  assert.equal(anchor, 'broadcast-audio-processing');
  assert.ok(
    (ADVANCED_CARDS.broadcast ?? []).includes(anchor),
    'broadcast-audio-processing missing from ADVANCED_CARDS.broadcast',
  );
  const indexed = SETTINGS_INDEX.filter(
    e => e.section === 'broadcast' && cardAnchor(e.card) === anchor,
  );
  assert.ok(indexed.length >= 5, 'expected search index entries for preset and all 4 stages');
});

test('all presets satisfy schema bounds, patch validation, and UI metadata coverage', () => {
  for (const id of BROADCAST_PROCESSING_PRESET_IDS) {
    const meta = BROADCAST_PROCESSING_PRESET_META[id];
    assert.ok(meta.label.length > 0, `missing label for ${id}`);
    assert.ok(meta.tag.length > 0, `missing tag for ${id}`);
    assert.ok(meta.description.length > 0, `missing description for ${id}`);
  }

  const inBounds = (v: number, b: { min: number; max: number }) => v >= b.min && v <= b.max;

  for (const id of BROADCAST_PROCESSING_NAMED_PRESETS) {
    const p = BROADCAST_PROCESSING_PRESETS[id];
    assert.ok(inBounds(p.stereoWidth, BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS), `${id} stereoWidth`);
    assert.ok(inBounds(p.multiband.drive, BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS), `${id} multiband.drive`);
    assert.ok(inBounds(p.multiband.lowGainDb, BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS), `${id} multiband.lowGainDb`);
    assert.ok(inBounds(p.multiband.midGainDb, BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS), `${id} multiband.midGainDb`);
    assert.ok(inBounds(p.multiband.highGainDb, BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS), `${id} multiband.highGainDb`);
    assert.ok(inBounds(p.busComp.thresholdDb, BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS), `${id} busComp.thresholdDb`);
    assert.ok(inBounds(p.busComp.ratio, BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS), `${id} busComp.ratio`);
    assert.ok(inBounds(p.busComp.attackMs, BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS), `${id} busComp.attackMs`);
    assert.ok(inBounds(p.busComp.releaseMs, BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS), `${id} busComp.releaseMs`);
    assert.ok(inBounds(p.busComp.gainDb, BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS), `${id} busComp.gainDb`);
    assert.ok(inBounds(p.limiterCeilingDb, BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS), `${id} limiterCeilingDb`);

    // Serialized dangerSavePayload must pass the mirrored Zod patch schema.
    const form = settingsForm({ crossfadeDuration: 8 } as Values);
    form.broadcastProcessing = applyBroadcastProcessingPreset(form.broadcastProcessing, id);
    const { patch, fieldErrors } = dangerSavePayload(form);
    assert.deepEqual(fieldErrors, {});
    const parsed = broadcastProcessingPatchSchema.safeParse(patch.broadcastProcessing);
    assert.equal(parsed.success, true, `${id} failed broadcastProcessingPatchSchema`);
  }
});

test('BroadcastProcessingCard renders collapsed stages for off, single restart pill, 7 tiles, and signal chain', () => {
  const form = settingsForm({} as Values);
  const html = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form,
      setForm: noopSetForm,
      saved: BROADCAST_PROCESSING_PRESETS.off,
      fieldErrors: {},
    }),
  );

  // Single "restart required" pill in Card header (not repeated 5×).
  const restartMatches = html.match(/restart required/g) ?? [];
  assert.equal(restartMatches.length, 1, 'expected exactly one restart required pill');

  // Signal chain strip.
  assert.match(html, /Broadcast signal chain/);
  assert.match(html, /01.*WIDENER/);
  assert.match(html, /02.*MULTIBAND/);
  assert.match(html, /03.*BUS GLUE/);
  assert.match(html, /04.*LIMITER/);

  // All 7 named presets rendered as buttons; no Reset button or Custom badge on 'off'.
  for (const id of EXPECTED_NAMED_PRESET_ORDER) {
    assert.match(html, new RegExp(BROADCAST_PROCESSING_PRESET_META[id].label));
  }
  assert.doesNotMatch(html, /Reset to Transparent/);
  assert.doesNotMatch(html, />Custom</);

  // Multiband and Bus Glue parameter grids are collapsed when stages are Off.
  assert.doesNotMatch(html, /id="bp-mb-drive"/);
  assert.doesNotMatch(html, /id="bp-mb-low"/);
  assert.doesNotMatch(html, /id="bp-bus-threshold"/);
  assert.doesNotMatch(html, /id="bp-bus-ratio"/);

  // Stage Seg toggles are wired with aria-labelledby + aria-describedby.
  assert.match(html, /aria-labelledby="bp-mb-enabled-label"/);
  assert.match(html, /aria-describedby="bp-mb-enabled-description"/);
  assert.match(html, /aria-labelledby="bp-bus-enabled-label"/);
  assert.match(html, /aria-describedby="bp-bus-enabled-description"/);

  // Stereo Width center-zero cue and aria-valuetext.
  assert.match(html, /−0\.5 mono · 0 bypass · \+0\.5 wide/);
  assert.match(html, /aria-valuetext="0 \(bypassed\)"/);
});

test('BroadcastProcessingCard renders expanded stages, dB readouts, and Reset button for classic-fm', () => {
  const form = settingsForm({
    broadcastProcessing: BROADCAST_PROCESSING_PRESETS['classic-fm'],
  } as Values);
  const html = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form,
      setForm: noopSetForm,
      saved: BROADCAST_PROCESSING_PRESETS['classic-fm'],
      fieldErrors: {},
    }),
  );

  assert.match(html, /Reset to Transparent/);
  assert.doesNotMatch(html, />Custom</);

  // All 4 multiband + 5 bus glue fields are expanded and present.
  for (const id of [
    'bp-mb-drive',
    'bp-mb-low',
    'bp-mb-mid',
    'bp-mb-high',
    'bp-bus-threshold',
    'bp-bus-ratio',
    'bp-bus-attack',
    'bp-bus-release',
    'bp-bus-gain',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `expected expanded field ${id}`);
  }

  // Formatted dB readouts for Classic FM multiband gains (+1.5 dB, +0.5 dB, +1.0 dB).
  assert.match(html, /\+1\.5 dB/);
  assert.match(html, /\+0\.5 dB/);
  assert.match(html, /\+1\.0 dB/);
});

test('BroadcastProcessingCard renders Custom pill, Reset button, and field errors with invalid ARIA', () => {
  const form = settingsForm({
    broadcastProcessing: {
      ...BROADCAST_PROCESSING_PRESETS['club-punch'],
      stereoWidth: 0.42,
    },
  } as Values);
  assert.equal(form.broadcastProcessing.preset, 'custom');

  const html = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form,
      setForm: noopSetForm,
      saved: BROADCAST_PROCESSING_PRESETS['club-punch'],
      fieldErrors: {
        'broadcastProcessing.stereoWidth': 'must be between -0.5 and 0.5',
        'broadcastProcessing.busComp.ratio': 'enter a number',
      },
    }),
  );

  assert.match(html, /Custom/);
  assert.match(html, /Reset to Transparent/);
  assert.match(html, /must be between -0\.5 and 0\.5/);
  assert.match(html, /enter a number/);
  assert.match(html, /data-invalid="true"/);
  assert.match(html, /aria-invalid="true"/);
  // Club Punch midGainDb is -0.5 → formatted with real minus sign.
  assert.match(html, /−0\.5 dB/);
});
