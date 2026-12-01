// Broadcast Audio Processing web settings tests: form hydration, preset
// selection, custom auto-switching, save-payload serialization, restart path
// registration, and bounds/defaults.
//
// Run: npm test -- broadcast-processing

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settingsForm } from './form-state';
import { dangerSavePayload } from './save-payload';
import { dirtyPaths, restorePaths, samePath } from './form-diff';
import { ADVANCED_CARDS, RESTART_PATHS, SETTINGS_INDEX, sectionById } from './registry';
import {
  BROADCAST_PROCESSING_PRESET_META,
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
import type { SettingsData } from './shared';

type Values = NonNullable<SettingsData['values']>;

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
  const fm = BROADCAST_PROCESSING_PRESETS['classic-fm'];
  const hydratedFm = settingsForm({ broadcastProcessing: fm } as Values);
  assert.equal(hydratedFm.broadcastProcessing.preset, 'classic-fm');
  assert.equal(hydratedFm.broadcastProcessing.stereoWidth, String(fm.stereoWidth));
  assert.equal(hydratedFm.broadcastProcessing.multiband.enabled, true);
  assert.equal(hydratedFm.broadcastProcessing.multiband.drive, String(fm.multiband.drive));
  assert.equal(hydratedFm.broadcastProcessing.busComp.thresholdDb, String(fm.busComp.thresholdDb));
  assert.equal(hydratedFm.broadcastProcessing.limiterCeilingDb, String(fm.limiterCeilingDb));

  // Custom values (even if stored preset label was stale) resolve to 'custom'.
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

test('selecting a named preset populates all individual stage controls', () => {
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

test('editing stage controls auto-switches to custom and snaps back to named presets', () => {
  const base = settingsForm({} as Values).broadcastProcessing;
  const fm = applyBroadcastProcessingPreset(base, 'classic-fm');
  assert.equal(fm.preset, 'classic-fm');

  // Tweaking stereoWidth switches preset to 'custom'.
  const tweaked = updateBroadcastProcessingForm(fm, prev => ({
    ...prev,
    stereoWidth: '0.3',
  }));
  assert.equal(tweaked.preset, 'custom');

  // Editing stereoWidth back to Classic FM snaps preset back to 'classic-fm'.
  const snapped = updateBroadcastProcessingForm(tweaked, prev => ({
    ...prev,
    stereoWidth: '0.25',
  }));
  assert.equal(snapped.preset, 'classic-fm');

  // Blank or non-numeric input resolves to 'custom' rather than matching a preset.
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

test('dangerSavePayload serializes broadcastProcessing and rejects blank numeric fields', () => {
  const form = settingsForm({ crossfadeDuration: 8 } as Values);
  form.broadcastProcessing = applyBroadcastProcessingPreset(form.broadcastProcessing, 'late-night-warm');

  const { patch, fieldErrors } = dangerSavePayload(form);
  assert.deepEqual(fieldErrors, {});
  assert.deepEqual(patch.broadcastProcessing, BROADCAST_PROCESSING_PRESETS['late-night-warm']);

  // Blank numeric fields produce dotted fieldErrors rather than silent 0 coercion.
  const bad = structuredClone(form);
  bad.broadcastProcessing.stereoWidth = ' ';
  bad.broadcastProcessing.multiband.drive = '';
  bad.broadcastProcessing.busComp.thresholdDb = 'abc';
  bad.broadcastProcessing.limiterCeilingDb = '';
  const failed = dangerSavePayload(bad);
  assert.deepEqual(failed.fieldErrors, {
    'broadcastProcessing.stereoWidth': 'enter a number',
    'broadcastProcessing.multiband.drive': 'enter a number',
    'broadcastProcessing.busComp.thresholdDb': 'enter a number',
    'broadcastProcessing.limiterCeilingDb': 'enter a number',
  });
});

test('registry wires broadcastProcessing into formKeys, RESTART_PATHS, ADVANCED_CARDS, and SETTINGS_INDEX', () => {
  const broadcast = sectionById('broadcast');
  assert.ok(broadcast, 'broadcast section missing');
  const broadcastKeys: readonly string[] = broadcast.formKeys;
  assert.ok(
    broadcastKeys.includes('broadcastProcessing'),
    'broadcastProcessing missing from broadcast formKeys',
  );

  const expectedRestartPaths = [
    'broadcastProcessing.preset',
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
  for (const path of expectedRestartPaths) {
    assert.ok(RESTART_PATHS.includes(path), `missing RESTART_PATHS entry: ${path}`);
  }

  // Dirty check & restart warning fire when editing broadcastProcessing.
  const baseline = settingsForm({} as Values);
  const edited = structuredClone(baseline);
  edited.broadcastProcessing = applyBroadcastProcessingPreset(edited.broadcastProcessing, 'subtle-glue');
  assert.deepEqual(dirtyPaths(edited, baseline, broadcast.formKeys), ['broadcastProcessing']);
  const triggersRestartWarn = RESTART_PATHS.some(path =>
    broadcast.formKeys.some(key => path === key || path.startsWith(`${key}.`))
    && !samePath(edited, baseline, path));
  assert.equal(triggersRestartWarn, true);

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
