// Per-show broadcast audio & DJ voice processing overrides tests:
// hydrateShow, showPayload, INHERIT_SENTINEL mapping, built-in + custom + deleted
// custom preset handling, schema validation, and ShowEditor processing render.
//
// Run: npm test -- show-processing

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useForm } from 'react-hook-form';
import {
  BROADCAST_PROCESSING_NAMED_PRESETS,
  BROADCAST_PROCESSING_VOICE_NAMED_PRESETS,
  showSchema,
  type BroadcastProcessingCustomPreset,
} from '@/lib/schemas.generated';
import { hydrateShow, normalizeShowProcessingPresets, showPayload } from './lib';
import { INHERIT_SENTINEL, type Show, type ShowsFormValues } from './types';
import {
  ShowProcessingFields,
  showAudioPresetOptions,
  showVoicePresetOptions,
  type StationBroadcastProcessing,
} from './ShowProcessingFields';

const CUSTOM_VINYL: BroadcastProcessingCustomPreset = {
  id: 'custom:late-night-vinyl',
  name: 'Late Night Vinyl',
  stereoWidth: 0.14,
  multiband: { enabled: true, drive: 0.4, lowGainDb: 2.0, midGainDb: 0, highGainDb: -1.5 },
  busComp: { enabled: true, thresholdDb: -14, ratio: 2.2, attackMs: 25, releaseMs: 220, gainDb: 1.5 },
  limiterCeilingDb: -0.9,
};

const STATION_BP: StationBroadcastProcessing = {
  preset: 'classic-fm',
  scope: 'master',
  voice: { preset: 'warm-intimate' },
  customPresets: [CUSTOM_VINYL],
};

const SHOW_CTX = {
  personaIds: ['host'],
  moodNames: [],
  themeIds: [],
  minTrackSeconds: 30,
};

test('hydrateShow and showPayload default absent processing overrides to null', () => {
  const show = hydrateShow({ id: 's_late', name: 'Late Shift', personaId: 'host', topic: 'Ambient' });
  assert.equal(show.broadcastProcessingPreset, null);
  assert.equal(show.voiceProcessingPreset, null);

  const payload = showPayload(show);
  assert.equal(payload.broadcastProcessingPreset, null);
  assert.equal(payload.voiceProcessingPreset, null);

  const parsed = showSchema(SHOW_CTX).safeParse(payload);
  assert.equal(parsed.success, true);
});

test('hydrateShow and showPayload round-trip built-in, custom, and deleted custom presets', () => {
  for (const preset of [...BROADCAST_PROCESSING_NAMED_PRESETS, 'custom:late-night-vinyl', 'custom:deleted-preset']) {
    const show = hydrateShow({
      id: 's_audio',
      name: 'Audio Show',
      personaId: 'host',
      topic: 'Club',
      broadcastProcessingPreset: preset,
      voiceProcessingPreset: 'crisp-radio',
    });
    assert.equal(show.broadcastProcessingPreset, preset);
    assert.equal(show.voiceProcessingPreset, 'crisp-radio');

    const payload = showPayload(show);
    assert.equal(payload.broadcastProcessingPreset, preset);
    assert.equal(payload.voiceProcessingPreset, 'crisp-radio');

    const parsed = showSchema(SHOW_CTX).safeParse(payload);
    assert.equal(parsed.success, true, `showSchema failed for broadcastProcessingPreset=${preset}`);
  }

  for (const vp of BROADCAST_PROCESSING_VOICE_NAMED_PRESETS) {
    const show = hydrateShow({
      id: 's_voice',
      name: 'Voice Show',
      personaId: 'host',
      topic: 'Talk',
      voiceProcessingPreset: vp,
    });
    assert.equal(show.voiceProcessingPreset, vp);
    const parsed = showSchema(SHOW_CTX).safeParse(showPayload(show));
    assert.equal(parsed.success, true, `showSchema failed for voiceProcessingPreset=${vp}`);
  }

  // Blank audio preset and unknown voice preset coerce to null.
  const bad = hydrateShow({
    id: 's_bad',
    name: 'Bad',
    personaId: 'host',
    topic: 'Test',
    broadcastProcessingPreset: '   ',
    voiceProcessingPreset: 'not-a-preset' as unknown as Show['voiceProcessingPreset'],
  });
  assert.equal(bad.broadcastProcessingPreset, null);
  assert.equal(bad.voiceProcessingPreset, null);
});

test('showAudioPresetOptions and showVoicePresetOptions map INHERIT_SENTINEL, built-ins, custom, and deleted fallback', () => {
  const audioOpts = showAudioPresetOptions(null, STATION_BP);
  assert.deepEqual(audioOpts[0], {
    value: INHERIT_SENTINEL,
    label: 'Station default (Classic FM)',
  });
  // 1 inherit + 7 built-ins + 1 custom = 9 options
  assert.equal(audioOpts.length, 1 + BROADCAST_PROCESSING_NAMED_PRESETS.length + 1);
  assert.ok(audioOpts.some(o => o.value === 'off' && o.label === 'Transparent'));
  assert.ok(audioOpts.some(o => o.value === 'club-punch' && o.label === 'Club Punch'));
  assert.ok(audioOpts.some(o => o.value === 'custom:late-night-vinyl' && o.label === 'Late Night Vinyl (custom)'));

  // Station running a custom preset reflects its name in Station default (...)
  const customStationOpts = showAudioPresetOptions(null, {
    ...STATION_BP,
    preset: 'custom:late-night-vinyl',
  });
  assert.deepEqual(customStationOpts[0], {
    value: INHERIT_SENTINEL,
    label: 'Station default (Late Night Vinyl)',
  });

  // Deleted custom preset referenced by a show gets a clear fallback option.
  const deletedOpts = showAudioPresetOptions('custom:old-deleted', STATION_BP);
  assert.equal(deletedOpts.length, audioOpts.length + 1);
  assert.deepEqual(deletedOpts[deletedOpts.length - 1], {
    value: 'custom:old-deleted',
    label: 'custom:old-deleted (deleted — inherits station default)',
  });

  // Voice preset options: Station default + 4 built-ins.
  const voiceOpts = showVoicePresetOptions(STATION_BP);
  assert.deepEqual(voiceOpts[0], {
    value: INHERIT_SENTINEL,
    label: 'Station default (Warm & Intimate)',
  });
  assert.equal(voiceOpts.length, 1 + BROADCAST_PROCESSING_VOICE_NAMED_PRESETS.length);
  assert.ok(voiceOpts.some(o => o.value === 'default' && o.label === 'Broadcast Standard'));
  assert.ok(voiceOpts.some(o => o.value === 'off' && o.label === 'Dry (Bypass)'));
  assert.ok(voiceOpts.some(o => o.value === 'warm-intimate' && o.label === 'Warm & Intimate'));
  assert.ok(voiceOpts.some(o => o.value === 'crisp-radio' && o.label === 'Crisp Radio'));

  // Absent station config falls back to Transparent and Broadcast Standard.
  assert.equal(showAudioPresetOptions(null, undefined)[0]?.label, 'Station default (Transparent)');
  assert.equal(showVoicePresetOptions(undefined)[0]?.label, 'Station default (Broadcast Standard)');
});

function renderProcessingFields(show: Show, stationBp?: StationBroadcastProcessing): string {
  function Harness() {
    const form = useForm<ShowsFormValues>({ defaultValues: { shows: [show] } });
    return createElement(ShowProcessingFields, {
      control: form.control,
      index: 0,
      stationBroadcastProcessing: stationBp,
    });
  }
  return renderToStaticMarkup(createElement(Harness));
}

test('ShowEditor processing section renders audio and voice override selects with labels and ARIA', () => {
  const inheritShow = hydrateShow({
    id: 's_inherit',
    name: 'Inherit Show',
    personaId: 'host',
    topic: 'Default',
  });
  const html = renderProcessingFields(inheritShow, STATION_BP);
  assert.match(html, /audio processing preset/i);
  assert.match(html, /DJ voice preset/i);
  assert.match(html, /aria-label="Audio processing preset"/);
  assert.match(html, /aria-label="DJ voice preset"/);
  assert.match(html, /one-time mixer restart/);
  assert.match(html, /Override the DJ voice compressor/);

  // Rendering with a deleted custom preset does not throw and keeps valid markup.
  const deletedShow = hydrateShow({
    id: 's_deleted',
    name: 'Deleted Custom',
    personaId: 'host',
    topic: 'Fallback',
    broadcastProcessingPreset: 'custom:removed-preset',
    voiceProcessingPreset: 'crisp-radio',
  });
  const deletedHtml = renderProcessingFields(deletedShow, STATION_BP);
  assert.match(deletedHtml, /aria-label="Audio processing preset"/);
  assert.match(deletedHtml, /aria-label="DJ voice preset"/);
});

test('normalizeShowProcessingPresets trims audio preset and validates voice preset', () => {
  assert.deepEqual(normalizeShowProcessingPresets({}), {
    broadcastProcessingPreset: null,
    voiceProcessingPreset: null,
  });
  assert.deepEqual(
    normalizeShowProcessingPresets({
      broadcastProcessingPreset: '  custom:late-night-vinyl  ',
      voiceProcessingPreset: 'crisp-radio',
    }),
    {
      broadcastProcessingPreset: 'custom:late-night-vinyl',
      voiceProcessingPreset: 'crisp-radio',
    },
  );
  assert.deepEqual(
    normalizeShowProcessingPresets({
      broadcastProcessingPreset: '   ',
      voiceProcessingPreset: 'custom' as unknown as Show['voiceProcessingPreset'],
    }),
    {
      broadcastProcessingPreset: null,
      voiceProcessingPreset: null,
    },
  );
});
