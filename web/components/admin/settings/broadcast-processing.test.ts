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
import { ADVANCED_CARDS, RESTART_PATHS, SETTINGS_INDEX, effectiveRestartPaths, sectionById } from './registry';
import { BroadcastProcessingCard } from './BroadcastProcessingCard';
import {
  BROADCAST_PROCESSING_PRESET_META,
  BROADCAST_PROCESSING_VOICE_PRESET_META,
  applyBroadcastProcessingPreset,
  applyVoiceProcessingPreset,
  deleteCustomBroadcastProcessingPreset,
  formatCustomPresetTag,
  resolveBroadcastProcessingFormPreset,
  resolveBroadcastProcessingPresetLabel,
  resolveVoiceProcessingFormPreset,
  resolveVoiceProcessingPresetLabel,
  saveCustomBroadcastProcessingPreset,
  updateBroadcastProcessingForm,
  updateVoiceProcessingForm,
  validateCustomPresetName,
} from './broadcast-processing';
import { cardAnchor } from '../ui';
import {
  BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS,
  BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX,
  BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX,
  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS,
  BROADCAST_PROCESSING_NAMED_PRESETS,
  BROADCAST_PROCESSING_PRESET_IDS,
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  BROADCAST_PROCESSING_VOICE_NAMED_PRESETS,
  BROADCAST_PROCESSING_VOICE_PRESET_IDS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
  BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
  broadcastProcessingPatchSchema,
  type BroadcastProcessingCustomPreset,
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

const EXPECTED_VOICE_NAMED_PRESET_ORDER = [
  'default',
  'off',
  'warm-intimate',
  'crisp-radio',
] as const;

const noopSetForm: FormUpdater = () => {};

test('absent broadcastProcessing hydrates to transparent off + master scope + default voice', () => {
  const form = settingsForm({} as Values);
  const off = BROADCAST_PROCESSING_PRESETS.off;
  const voiceDef = BROADCAST_PROCESSING_VOICE_PRESETS.default;
  assert.deepEqual(form.broadcastProcessing, {
    preset: 'off',
    scope: 'master',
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
    voice: {
      preset: 'default',
      enabled: voiceDef.enabled,
      thresholdDb: String(voiceDef.thresholdDb),
      ratio: String(voiceDef.ratio),
      attackMs: String(voiceDef.attackMs),
      releaseMs: String(voiceDef.releaseMs),
      gainDb: String(voiceDef.gainDb),
      makeupGain: String(voiceDef.makeupGain),
    },
    customPresets: [],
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

test('dangerSavePayload serializes broadcastProcessing (including scope and voice) and rejects blank/invalid values for all 17 numeric fields', () => {
  const form = settingsForm({ crossfadeDuration: 8 } as Values);
  form.broadcastProcessing = applyBroadcastProcessingPreset(form.broadcastProcessing, 'late-night-warm');
  form.broadcastProcessing.scope = 'music';
  form.broadcastProcessing.voice = applyVoiceProcessingPreset(form.broadcastProcessing.voice, 'crisp-radio');

  const { patch, fieldErrors } = dangerSavePayload(form);
  assert.deepEqual(fieldErrors, {});
  assert.deepEqual(patch.broadcastProcessing, {
    ...BROADCAST_PROCESSING_PRESETS['late-night-warm'],
    scope: 'music',
    voice: BROADCAST_PROCESSING_VOICE_PRESETS['crisp-radio'],
    customPresets: [],
  });

  // Every single one of the 17 numeric fields (11 bus + 6 voice) must reject
  // blank/non-numeric input with a dotted fieldError rather than coercing to 0.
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
  bad.broadcastProcessing.voice.thresholdDb = '';
  bad.broadcastProcessing.voice.ratio = ' ';
  bad.broadcastProcessing.voice.attackMs = 'abc';
  bad.broadcastProcessing.voice.releaseMs = 'NaN';
  bad.broadcastProcessing.voice.gainDb = 'Infinity';
  bad.broadcastProcessing.voice.makeupGain = 'nope';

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
    'broadcastProcessing.voice.thresholdDb': 'enter a number',
    'broadcastProcessing.voice.ratio': 'enter a number',
    'broadcastProcessing.voice.attackMs': 'enter a number',
    'broadcastProcessing.voice.releaseMs': 'enter a number',
    'broadcastProcessing.voice.gainDb': 'enter a number',
    'broadcastProcessing.voice.makeupGain': 'enter a number',
  });
});

test('scope hydration and independence from bus preset and voice settings', () => {
  const musicHydrated = settingsForm({
    broadcastProcessing: {
      ...BROADCAST_PROCESSING_PRESETS['classic-fm'],
      scope: 'music',
      voice: BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate'],
    },
  } as Values);
  assert.equal(musicHydrated.broadcastProcessing.scope, 'music');
  assert.equal(musicHydrated.broadcastProcessing.preset, 'classic-fm');
  assert.equal(musicHydrated.broadcastProcessing.voice.preset, 'warm-intimate');

  // Unrecognized scope falls back to 'master'.
  const badScope = settingsForm({
    broadcastProcessing: { scope: 'invalid' as unknown as 'master' },
  } as Values);
  assert.equal(badScope.broadcastProcessing.scope, 'master');

  // Switching bus preset preserves both scope and voice.
  const switchedBus = applyBroadcastProcessingPreset(musicHydrated.broadcastProcessing, 'club-punch');
  assert.equal(switchedBus.preset, 'club-punch');
  assert.equal(switchedBus.scope, 'music');
  assert.deepEqual(switchedBus.voice, musicHydrated.broadcastProcessing.voice);

  // Switching scope preserves bus preset/values and voice without flipping preset to custom.
  const toggledScope = updateBroadcastProcessingForm(switchedBus, prev => ({
    ...prev,
    scope: 'master',
  }));
  assert.equal(toggledScope.scope, 'master');
  assert.equal(toggledScope.preset, 'club-punch');
  assert.deepEqual(toggledScope.voice, switchedBus.voice);
});

test('all 4 named voice presets fill, auto-switch to custom, snap back, and pass schema validation', () => {
  assert.deepEqual(BROADCAST_PROCESSING_VOICE_NAMED_PRESETS, EXPECTED_VOICE_NAMED_PRESET_ORDER);

  for (const id of BROADCAST_PROCESSING_VOICE_PRESET_IDS) {
    const meta = BROADCAST_PROCESSING_VOICE_PRESET_META[id];
    assert.ok(meta.label.length > 0, `missing voice label for ${id}`);
    assert.ok(meta.tag.length > 0, `missing voice tag for ${id}`);
    assert.ok(meta.description.length > 0, `missing voice description for ${id}`);
  }

  const inBounds = (v: number, b: { min: number; max: number }) => v >= b.min && v <= b.max;
  const baseVoice = settingsForm({} as Values).broadcastProcessing.voice;

  for (const id of BROADCAST_PROCESSING_VOICE_NAMED_PRESETS) {
    const expected = BROADCAST_PROCESSING_VOICE_PRESETS[id];
    assert.ok(inBounds(expected.thresholdDb, BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS), `${id} thresholdDb`);
    assert.ok(inBounds(expected.ratio, BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS), `${id} ratio`);
    assert.ok(inBounds(expected.attackMs, BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS), `${id} attackMs`);
    assert.ok(inBounds(expected.releaseMs, BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS), `${id} releaseMs`);
    assert.ok(inBounds(expected.gainDb, BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS), `${id} gainDb`);
    assert.ok(inBounds(expected.makeupGain, BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS), `${id} makeupGain`);

    const filled = applyVoiceProcessingPreset(baseVoice, id);
    assert.equal(filled.preset, id);
    assert.equal(filled.enabled, expected.enabled);
    assert.equal(filled.thresholdDb, String(expected.thresholdDb));
    assert.equal(filled.ratio, String(expected.ratio));
    assert.equal(filled.attackMs, String(expected.attackMs));
    assert.equal(filled.releaseMs, String(expected.releaseMs));
    assert.equal(filled.gainDb, String(expected.gainDb));
    assert.equal(filled.makeupGain, String(expected.makeupGain));

    // Tweaking a voice control flips to 'custom'; reverting snaps back.
    const tweakedGain = filled.gainDb === '6' ? '6.5' : '6';
    const tweaked = updateVoiceProcessingForm(filled, prev => ({ ...prev, gainDb: tweakedGain }));
    assert.equal(tweaked.preset, 'custom', `${id} should switch to custom on edit`);

    const snapped = updateVoiceProcessingForm(tweaked, prev => ({ ...prev, gainDb: filled.gainDb }));
    assert.equal(snapped.preset, id, `${id} should snap back on revert`);

    // Serialized payload passes Zod patch schema.
    const form = settingsForm({ crossfadeDuration: 8 } as Values);
    form.broadcastProcessing.voice = filled;
    const { patch, fieldErrors } = dangerSavePayload(form);
    assert.deepEqual(fieldErrors, {});
    const parsed = broadcastProcessingPatchSchema.safeParse(patch.broadcastProcessing);
    assert.equal(parsed.success, true, `voice ${id} failed broadcastProcessingPatchSchema`);
  }

  // Blank voice input resolves to 'custom'.
  const blankVoice = updateVoiceProcessingForm(baseVoice, prev => ({ ...prev, makeupGain: '' }));
  assert.equal(blankVoice.preset, 'custom');
  assert.equal(resolveVoiceProcessingFormPreset(blankVoice), 'custom');

  // Selecting 'custom' keeps current voice values intact.
  const crisp = applyVoiceProcessingPreset(baseVoice, 'crisp-radio');
  const asCustom = applyVoiceProcessingPreset(crisp, 'custom');
  assert.equal(asCustom.preset, 'custom');
  assert.equal(asCustom.thresholdDb, crisp.thresholdDb);
  assert.equal(asCustom.makeupGain, crisp.makeupGain);
});

test('registry wires broadcastProcessing into formKeys, RESTART_PATHS (without preset), ADVANCED_CARDS, and SETTINGS_INDEX', () => {
  const broadcast = sectionById('broadcast');
  assert.ok(broadcast, 'broadcast section missing');
  const broadcastKeys: readonly string[] = broadcast.formKeys;
  assert.ok(
    broadcastKeys.includes('broadcastProcessing'),
    'broadcastProcessing missing from broadcast formKeys',
  );

  // 'broadcastProcessing.preset' and 'broadcastProcessing.voice.preset' must NOT
  // be in RESTART_PATHS (prevents spurious restart warning when preset label flips
  // without changing stage parameters).
  assert.equal(
    RESTART_PATHS.includes('broadcastProcessing.preset'),
    false,
    'broadcastProcessing.preset must not be in RESTART_PATHS',
  );
  assert.equal(
    RESTART_PATHS.includes('broadcastProcessing.voice.preset'),
    false,
    'broadcastProcessing.voice.preset must not be in RESTART_PATHS',
  );
  assert.equal(
    RESTART_PATHS.includes('broadcastProcessing.customPresets'),
    false,
    'broadcastProcessing.customPresets must not be in RESTART_PATHS',
  );

  const expectedStageRestartPaths = [
    'broadcastProcessing.scope',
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
    'broadcastProcessing.voice.enabled',
    'broadcastProcessing.voice.thresholdDb',
    'broadcastProcessing.voice.ratio',
    'broadcastProcessing.voice.attackMs',
    'broadcastProcessing.voice.releaseMs',
    'broadcastProcessing.voice.gainDb',
    'broadcastProcessing.voice.makeupGain',
  ];
  assert.equal(expectedStageRestartPaths.length, 21);
  for (const path of expectedStageRestartPaths) {
    assert.ok(RESTART_PATHS.includes(path), `missing RESTART_PATHS entry: ${path}`);
  }

  const triggersRestart = (edited: ReturnType<typeof settingsForm>, baseline: ReturnType<typeof settingsForm>) =>
    RESTART_PATHS.some(path =>
      broadcast.formKeys.some(key => path === key || path.startsWith(`${key}.`))
      && !samePath(edited, baseline, path));

  // Selecting 'custom' on bus or voice without changing stage parameters must NOT warn restart.
  const fmBaseline = settingsForm({
    broadcastProcessing: BROADCAST_PROCESSING_PRESETS['classic-fm'],
  } as Values);
  const customNoOp = structuredClone(fmBaseline);
  customNoOp.broadcastProcessing = applyBroadcastProcessingPreset(customNoOp.broadcastProcessing, 'custom');
  customNoOp.broadcastProcessing.voice = applyVoiceProcessingPreset(customNoOp.broadcastProcessing.voice, 'custom');
  assert.equal(triggersRestart(customNoOp, fmBaseline), false);

  // Changing scope DOES warn restart.
  const scopeEdited = structuredClone(fmBaseline);
  scopeEdited.broadcastProcessing.scope = 'music';
  assert.equal(triggersRestart(scopeEdited, fmBaseline), true);

  // Changing voice preset (which changes real voice parameters) DOES warn restart.
  const voiceEdited = structuredClone(fmBaseline);
  voiceEdited.broadcastProcessing.voice = applyVoiceProcessingPreset(voiceEdited.broadcastProcessing.voice, 'off');
  assert.equal(triggersRestart(voiceEdited, fmBaseline), true);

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
  assert.ok(indexed.length >= 7, 'expected search index entries for scope, preset, 4 stages, and voice');
  assert.ok(indexed.some(e => e.label === 'Processing scope'), 'missing Processing scope index entry');
  assert.ok(indexed.some(e => e.label === 'DJ voice processing'), 'missing DJ voice processing index entry');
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

test('BroadcastProcessingCard renders dynamic signal-chain order for master vs music scope and voice active/bypassed state', () => {
  const masterForm = settingsForm({
    broadcastProcessing: {
      ...BROADCAST_PROCESSING_PRESETS['classic-fm'],
      scope: 'master',
      voice: BROADCAST_PROCESSING_VOICE_PRESETS.default,
    },
  } as Values);
  const masterHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: masterForm,
      setForm: noopSetForm,
      saved: masterForm.broadcastProcessing.scope === 'master' ? { scope: 'master', voice: BROADCAST_PROCESSING_VOICE_PRESETS.default } : undefined,
      fieldErrors: {},
    }),
  );

  // Master order: WIDENER -> DUCK (+ VOICE) -> MULTIBAND -> BUS GLUE -> LIMITER
  const mWidener = masterHtml.indexOf('WIDENER');
  const mDuck = masterHtml.indexOf('DUCK');
  const mMultiband = masterHtml.indexOf('MULTIBAND');
  const mBusGlue = masterHtml.indexOf('BUS GLUE');
  const mLimiter = masterHtml.indexOf('LIMITER');
  assert.ok(mWidener > 0 && mDuck > mWidener && mMultiband > mDuck && mBusGlue > mMultiband && mLimiter > mBusGlue);
  assert.match(masterHtml, /data-voice-active="true"/);
  assert.match(masterHtml, /\(\+ VOICE\)/);
  assert.match(masterHtml, /Station-wide \(master\)/);
  assert.match(masterHtml, /Music only/);

  // Music order: WIDENER -> MULTIBAND -> BUS GLUE -> DUCK (+ VOICE bypassed) -> LIMITER
  const musicForm = settingsForm({
    broadcastProcessing: {
      ...BROADCAST_PROCESSING_PRESETS['classic-fm'],
      scope: 'music',
      voice: BROADCAST_PROCESSING_VOICE_PRESETS.off,
    },
  } as Values);
  const musicHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: musicForm,
      setForm: noopSetForm,
      saved: { scope: 'music', voice: BROADCAST_PROCESSING_VOICE_PRESETS.off },
      fieldErrors: {},
    }),
  );

  const uWidener = musicHtml.indexOf('WIDENER');
  const uMultiband = musicHtml.indexOf('MULTIBAND');
  const uBusGlue = musicHtml.indexOf('BUS GLUE');
  const uDuck = musicHtml.indexOf('DUCK');
  const uLimiter = musicHtml.indexOf('LIMITER');
  assert.ok(uWidener > 0 && uMultiband > uWidener && uBusGlue > uMultiband && uDuck > uBusGlue && uLimiter > uDuck);
  assert.match(musicHtml, /data-voice-active="false"/);
  assert.match(musicHtml, /\(\+ VOICE bypassed\)/);
  assert.match(musicHtml, /on the music bus before ducking/);
  assert.match(musicHtml, /Reset to Standard/);
});

test('BroadcastProcessingCard renders voice preset tiles, Custom voice pill + Reset to Standard, and voice fieldErrors', () => {
  // Named voice preset starts with voice parameters collapsed.
  const defaultForm = settingsForm({} as Values);
  const collapsedHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: defaultForm,
      setForm: noopSetForm,
      saved: { voice: BROADCAST_PROCESSING_VOICE_PRESETS.default },
      fieldErrors: {},
    }),
  );
  assert.match(collapsedHtml, /DJ voice processing/);
  assert.match(collapsedHtml, /Broadcast Standard/);
  assert.match(collapsedHtml, /Dry \(Bypass\)/);
  assert.match(collapsedHtml, /Warm &amp; Intimate/);
  assert.match(collapsedHtml, /Crisp Radio/);
  assert.match(collapsedHtml, /Tune voice parameters/);
  assert.doesNotMatch(collapsedHtml, /Reset to Standard/);
  assert.doesNotMatch(collapsedHtml, /id="bp-voice-threshold"/);

  // Custom voice preset auto-opens voice parameters and shows Custom pill + Reset to Standard.
  const customVoiceForm = settingsForm({
    broadcastProcessing: {
      voice: { ...BROADCAST_PROCESSING_VOICE_PRESETS.default, gainDb: 9.5 },
    },
  } as Values);
  assert.equal(customVoiceForm.broadcastProcessing.voice.preset, 'custom');
  const customHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: customVoiceForm,
      setForm: noopSetForm,
      saved: { voice: BROADCAST_PROCESSING_VOICE_PRESETS.default },
      fieldErrors: {},
    }),
  );
  assert.match(customHtml, />Custom</);
  assert.match(customHtml, /Reset to Standard/);
  assert.match(customHtml, /Hide voice parameters/);
  for (const id of [
    'bp-voice-threshold',
    'bp-voice-ratio',
    'bp-voice-attack',
    'bp-voice-release',
    'bp-voice-gain',
    'bp-voice-makeup',
  ]) {
    assert.match(customHtml, new RegExp(`id="${id}"`), `expected expanded voice field ${id}`);
  }

  // Voice fieldErrors auto-open voice parameters even on a named preset and wire invalid ARIA.
  const errHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: defaultForm,
      setForm: noopSetForm,
      saved: { voice: BROADCAST_PROCESSING_VOICE_PRESETS.default },
      fieldErrors: {
        'broadcastProcessing.voice.ratio': 'must be between 1 and 10',
        'broadcastProcessing.voice.makeupGain': 'enter a number',
      },
    }),
  );
  assert.match(errHtml, /Hide voice parameters/);
  assert.match(errHtml, /must be between 1 and 10/);
  assert.match(errHtml, /enter a number/);
  assert.match(errHtml, /id="bp-voice-ratio"/);
  assert.match(errHtml, /aria-invalid="true"/);
});

const SAMPLE_CUSTOM_PRESET: BroadcastProcessingCustomPreset = {
  id: 'custom:late-night-vinyl',
  name: 'Late Night Vinyl',
  stereoWidth: 0.14,
  multiband: { enabled: true, drive: 0.4, lowGainDb: 2.0, midGainDb: 0, highGainDb: -1.5 },
  busComp: { enabled: true, thresholdDb: -14, ratio: 2.2, attackMs: 25, releaseMs: 220, gainDb: 1.5 },
  limiterCeilingDb: -0.9,
};

test('custom presets hydrate, match, select, diverge, snap back, delete, and serialize cleanly', () => {
  // Hydrating stage values matching a saved custom preset derives its custom:* id.
  const hydrated = settingsForm({
    crossfadeDuration: 8,
    broadcastProcessing: {
      preset: 'custom:late-night-vinyl',
      scope: 'music',
      stereoWidth: SAMPLE_CUSTOM_PRESET.stereoWidth,
      multiband: SAMPLE_CUSTOM_PRESET.multiband,
      busComp: SAMPLE_CUSTOM_PRESET.busComp,
      limiterCeilingDb: SAMPLE_CUSTOM_PRESET.limiterCeilingDb,
      voice: BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate'],
      customPresets: [SAMPLE_CUSTOM_PRESET],
    },
  } as Values);
  assert.equal(hydrated.broadcastProcessing.preset, 'custom:late-night-vinyl');
  assert.equal(hydrated.broadcastProcessing.customPresets.length, 1);
  assert.equal(
    resolveBroadcastProcessingPresetLabel(
      hydrated.broadcastProcessing.preset,
      hydrated.broadcastProcessing.customPresets,
    ),
    'Late Night Vinyl',
  );

  // Tweaking a stage switches away from custom:* to 'custom'; reverting snaps back to custom:*.
  const tweaked = updateBroadcastProcessingForm(hydrated.broadcastProcessing, prev => ({
    ...prev,
    stereoWidth: '0.22',
  }));
  assert.equal(tweaked.preset, 'custom');
  const snapped = updateBroadcastProcessingForm(tweaked, prev => ({
    ...prev,
    stereoWidth: String(SAMPLE_CUSTOM_PRESET.stereoWidth),
  }));
  assert.equal(snapped.preset, 'custom:late-night-vinyl');

  // Switching to built-in preserves customPresets; selecting custom:* repopulates stages and preserves scope & voice.
  const onOff = applyBroadcastProcessingPreset(hydrated.broadcastProcessing, 'off');
  assert.equal(onOff.preset, 'off');
  assert.equal(onOff.customPresets.length, 1);
  const reselected = applyBroadcastProcessingPreset(onOff, 'custom:late-night-vinyl');
  assert.equal(reselected.preset, 'custom:late-night-vinyl');
  assert.equal(reselected.scope, 'music');
  assert.equal(reselected.voice.preset, 'warm-intimate');
  assert.equal(reselected.stereoWidth, String(SAMPLE_CUSTOM_PRESET.stereoWidth));
  assert.equal(reselected.busComp.ratio, String(SAMPLE_CUSTOM_PRESET.busComp.ratio));

  // Selecting an unknown custom:* id falls back to 'custom'.
  const missing = applyBroadcastProcessingPreset(onOff, 'custom:does-not-exist');
  assert.equal(missing.preset, 'custom');

  // Deleting an active custom preset removes it and flips preset to 'custom' while keeping stage values.
  const afterDelete = deleteCustomBroadcastProcessingPreset(reselected, 'custom:late-night-vinyl');
  assert.equal(afterDelete.customPresets.length, 0);
  assert.equal(afterDelete.preset, 'custom');
  assert.equal(afterDelete.stereoWidth, String(SAMPLE_CUSTOM_PRESET.stereoWidth));

  // dangerSavePayload serializes customPresets and passes broadcastProcessingPatchSchema.
  const { patch, fieldErrors } = dangerSavePayload(hydrated);
  assert.deepEqual(fieldErrors, {});
  assert.deepEqual(patch.broadcastProcessing.customPresets, [SAMPLE_CUSTOM_PRESET]);
  const parsed = broadcastProcessingPatchSchema.safeParse(patch.broadcastProcessing);
  assert.equal(parsed.success, true, 'custom preset payload failed broadcastProcessingPatchSchema');
});

test('saveCustomBroadcastProcessingPreset validates names, caps, bounds, and slugs without triggering restart', () => {
  const baseline = settingsForm({
    crossfadeDuration: 8,
    broadcastProcessing: {
      ...BROADCAST_PROCESSING_PRESETS['classic-fm'],
      stereoWidth: 0.31,
    },
  } as Values);
  assert.equal(baseline.broadcastProcessing.preset, 'custom');

  // Empty / whitespace name rejected.
  assert.ok('error' in saveCustomBroadcastProcessingPreset(baseline.broadcastProcessing, '   '));
  // Over 40 chars rejected.
  assert.ok(
    validateCustomPresetName('x'.repeat(BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX + 1), []) !== null,
  );

  // Valid save mints slug id, appends custom preset, and selects it.
  const saved = saveCustomBroadcastProcessingPreset(baseline.broadcastProcessing, '  My Vinyl Warmth  ');
  assert.ok('form' in saved);
  assert.equal(saved.created.id, 'custom:my-vinyl-warmth');
  assert.equal(saved.created.name, 'My Vinyl Warmth');
  assert.equal(saved.form.preset, 'custom:my-vinyl-warmth');
  assert.equal(saved.form.customPresets.length, 1);

  // Case-insensitive duplicate name rejected.
  const dup = saveCustomBroadcastProcessingPreset(saved.form, 'my vinyl warmth');
  assert.ok('error' in dup);

  // Max 20 presets cap enforced.
  const fullList: BroadcastProcessingCustomPreset[] = Array.from(
    { length: BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX },
    (_, i) => ({
      ...SAMPLE_CUSTOM_PRESET,
      id: `custom:preset-${i + 1}` as `custom:${string}`,
      name: `Preset ${i + 1}`,
    }),
  );
  assert.ok(validateCustomPresetName('One Too Many', fullList) !== null);

  // Out-of-bounds stage value prevents saving.
  const outOfRange = { ...baseline.broadcastProcessing, stereoWidth: '9.9' };
  assert.ok('error' in saveCustomBroadcastProcessingPreset(outOfRange, 'Bad Range'));

  // Saving a custom preset without changing active stage values must NOT trigger a RESTART_PATHS match.
  const broadcast = sectionById('broadcast')!;
  const withCustom = structuredClone(baseline);
  withCustom.broadcastProcessing = saved.form;
  const triggersRestart = RESTART_PATHS.some(path =>
    broadcast.formKeys.some(key => path === key || path.startsWith(`${key}.`))
    && !samePath(withCustom, baseline, path));
  assert.equal(triggersRestart, false);
});

test('BroadcastProcessingCard renders custom preset tiles, custom tag, delete button, and Save as preset action', () => {
  const form = settingsForm({
    broadcastProcessing: {
      preset: 'custom:late-night-vinyl',
      stereoWidth: SAMPLE_CUSTOM_PRESET.stereoWidth,
      multiband: SAMPLE_CUSTOM_PRESET.multiband,
      busComp: SAMPLE_CUSTOM_PRESET.busComp,
      limiterCeilingDb: SAMPLE_CUSTOM_PRESET.limiterCeilingDb,
      customPresets: [SAMPLE_CUSTOM_PRESET],
    },
  } as Values);
  const html = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form,
      setForm: noopSetForm,
      saved: {
        preset: 'custom:late-night-vinyl',
        customPresets: [SAMPLE_CUSTOM_PRESET],
      },
      fieldErrors: {},
    }),
  );

  assert.match(html, /Save as preset…/);
  assert.match(html, /Saved custom presets/);
  assert.match(html, /1\/20/);
  assert.match(html, /Late Night Vinyl/);
  assert.match(html, /saved: Late Night Vinyl/);
  assert.match(html, /aria-label="Delete preset Late Night Vinyl"/);
  assert.match(html, /size-6/);
  assert.match(html, /focus-visible:outline-2/);
  assert.match(html, new RegExp(formatCustomPresetTag(SAMPLE_CUSTOM_PRESET).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // Custom tile is selected (aria-pressed="true") and no "Custom" modified pill is shown.
  assert.match(html, /aria-pressed="true"/);
  assert.doesNotMatch(html, />Custom</);
});

test('BroadcastProcessingCard surfaces hidden errors when Multiband or Bus Glue is toggled Off', () => {
  // Post-save fieldErrors on disabled stages auto-expand those stages and show inline alerts.
  const offForm = settingsForm({} as Values);
  assert.equal(offForm.broadcastProcessing.multiband.enabled, false);
  assert.equal(offForm.broadcastProcessing.busComp.enabled, false);

  const errHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: offForm,
      setForm: noopSetForm,
      saved: BROADCAST_PROCESSING_PRESETS.off,
      fieldErrors: {
        'broadcastProcessing.multiband.drive': 'enter a number',
        'broadcastProcessing.busComp.ratio': 'must be between 1 and 10',
      },
    }),
  );
  assert.match(errHtml, /id="bp-mb-drive"/);
  assert.match(errHtml, /enter a number/);
  assert.match(errHtml, /id="bp-bus-ratio"/);
  assert.match(errHtml, /must be between 1 and 10/);
  assert.match(errHtml, /Multiband is off, but one or more fields below hold invalid values/);
  assert.match(errHtml, /Bus glue is off, but one or more fields below hold invalid values/);

  // Pre-save invalid text inside a disabled stage also auto-expands it and explains why Save as preset is disabled.
  const invalidOff = structuredClone(offForm);
  invalidOff.broadcastProcessing.multiband.drive = '';
  const preSaveHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form: invalidOff,
      setForm: noopSetForm,
      saved: BROADCAST_PROCESSING_PRESETS.off,
      fieldErrors: {},
    }),
  );
  assert.match(preSaveHtml, /id="bp-mb-drive"/);
  assert.match(preSaveHtml, /Multiband is off but holds invalid values/);
  // Bus glue has valid defaults and stays collapsed.
  assert.doesNotMatch(preSaveHtml, /id="bp-bus-ratio"/);
});

test('dynamicEnabled switches header pill, scope hint, and filters non-scope restart warnings', () => {
  const form = settingsForm({
    broadcastProcessing: BROADCAST_PROCESSING_PRESETS['classic-fm'],
  } as Values);

  const dynamicHtml = renderToStaticMarkup(
    createElement(BroadcastProcessingCard, {
      form,
      setForm: noopSetForm,
      saved: BROADCAST_PROCESSING_PRESETS['classic-fm'],
      fieldErrors: {},
      dynamicEnabled: true,
    }),
  );
  assert.match(dynamicHtml, /live switching active/);
  assert.doesNotMatch(dynamicHtml, /restart required/);
  assert.match(dynamicHtml, /Changing processing scope still requires a mixer restart\./);

  // effectiveRestartPaths(true) drops non-scope broadcastProcessing.* paths but keeps scope and non-processing paths.
  const dynamicPaths = effectiveRestartPaths(true);
  assert.equal(dynamicPaths.includes('broadcastProcessing.scope'), true);
  assert.equal(dynamicPaths.includes('crossfadeDuration'), true);
  assert.equal(dynamicPaths.includes('broadcastProcessing.stereoWidth'), false);
  assert.equal(dynamicPaths.includes('broadcastProcessing.multiband.drive'), false);
  assert.equal(dynamicPaths.includes('broadcastProcessing.busComp.ratio'), false);
  assert.equal(dynamicPaths.includes('broadcastProcessing.limiterCeilingDb'), false);
  assert.equal(dynamicPaths.includes('broadcastProcessing.voice.ratio'), false);

  // effectiveRestartPaths(false) returns the full RESTART_PATHS list.
  assert.deepEqual(effectiveRestartPaths(false), RESTART_PATHS);
});

test('resolveVoiceProcessingPresetLabel resolves named, custom, and absent presets', () => {
  assert.equal(resolveVoiceProcessingPresetLabel(undefined), 'Broadcast Standard');
  assert.equal(resolveVoiceProcessingPresetLabel('default'), 'Broadcast Standard');
  assert.equal(resolveVoiceProcessingPresetLabel('off'), 'Dry (Bypass)');
  assert.equal(resolveVoiceProcessingPresetLabel('warm-intimate'), 'Warm & Intimate');
  assert.equal(resolveVoiceProcessingPresetLabel('crisp-radio'), 'Crisp Radio');
  assert.equal(resolveVoiceProcessingPresetLabel('custom'), 'Custom');
});
