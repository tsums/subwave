'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import { cn } from '../../../lib/cn';
import { fieldAria } from '../../../lib/form';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Btn, Card, Pill, Seg } from '../ui';
import {
  SettingsFieldError,
  settingsFieldAria,
  type BroadcastProcessingBusCompForm,
  type BroadcastProcessingForm,
  type BroadcastProcessingMultibandForm,
  type BroadcastProcessingVoiceForm,
  type FormState,
  type FormUpdater,
  type SettingsData,
  type SettingsFieldErrors,
} from './shared';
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
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  BROADCAST_PROCESSING_VOICE_NAMED_PRESETS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
  BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
  isCustomBroadcastProcessingPresetId,
  matchBroadcastProcessingPreset,
  matchVoiceProcessingPreset,
  slugifyBroadcastProcessingPresetName,
  type BroadcastProcessingCustomPreset,
  type BroadcastProcessingNamedPreset,
  type BroadcastProcessingPreset,
  type BroadcastProcessingScope,
  type BroadcastProcessingVoiceNamedPreset,
  type BroadcastProcessingVoicePreset,
} from '../../../lib/schemas.generated';

export type BuiltInBroadcastProcessingPresetKey = BroadcastProcessingNamedPreset | 'custom';

export interface BroadcastProcessingPresetMeta {
  id: BuiltInBroadcastProcessingPresetKey;
  label: string;
  tag: string;
  description: string;
}

export const BROADCAST_PROCESSING_PRESET_META: Readonly<
  Record<BuiltInBroadcastProcessingPresetKey, BroadcastProcessingPresetMeta>
> = {
  off: {
    id: 'off',
    label: 'Transparent',
    tag: 'bypass',
    description:
      'Bypasses stereo widening, multiband compression, and bus glue with zero extra CPU cost. Only the always-on safety brick-wall limiter at −1.0 dBFS runs.',
  },
  'subtle-glue': {
    id: 'subtle-glue',
    label: 'Subtle Glue',
    tag: '1.8:1 · +0.12 width',
    description:
      'Gentle bus compression (1.8:1) and light stereo widening (+0.12) on the music bus for a cohesive broadcast mix without heavy colouration.',
  },
  'modern-stream': {
    id: 'modern-stream',
    label: 'Modern Stream',
    tag: 'airy · 1.6:1 glue',
    description:
      'Clean, airy multiband polish with crisp highs (+1.5 dB), transient-preserving bus glue (1.6:1, 30 ms attack), light widening (+0.18), and strict −1.0 dBFS codec headroom.',
  },
  'classic-fm': {
    id: 'classic-fm',
    label: 'Classic FM',
    tag: '3-band · 2.5:1',
    description:
      'Punchy 3-band multiband compression, firmer bus glue (2.5:1), wider stereo image (+0.25), and a −0.8 dBFS ceiling for a polished radio sound.',
  },
  'club-punch': {
    id: 'club-punch',
    label: 'Club Punch',
    tag: 'bass +3 dB · 2.8:1',
    description:
      'Bass-forward, high-drive multiband (+3.0 dB lows, −0.5 dB mids, +1.5 dB highs), wide stereo (+0.35), snappy kick-friendly bus glue (2.8:1), and a −0.6 dBFS ceiling.',
  },
  'late-night-warm': {
    id: 'late-night-warm',
    label: 'Late-Night Warm',
    tag: 'warm lows · soft highs',
    description:
      'Relaxed multiband compression with a gentle low-end lift (+1.5 dB), rolled-off highs (−1.5 dB), soft bus glue, and subtle stereo width (+0.10).',
  },
  'public-radio': {
    id: 'public-radio',
    label: 'Public Radio',
    tag: 'voice-forward · 3:1',
    description:
      'Voice-forward multiband (+1.5 dB mids, −1.5 dB lows, −0.5 dB highs), slightly narrowed music stereo (−0.15), and smooth 3:1 bus leveling for talk-heavy DJ shows.',
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    tag: 'modified',
    description:
      'Custom stage parameters. Adjust any stage below — matching a built-in preset snaps back automatically.',
  },
};

export interface BroadcastProcessingVoicePresetMeta {
  id: BroadcastProcessingVoicePreset;
  label: string;
  tag: string;
  description: string;
}

export const BROADCAST_PROCESSING_VOICE_PRESET_META: Readonly<
  Record<BroadcastProcessingVoicePreset, BroadcastProcessingVoicePresetMeta>
> = {
  default: {
    id: 'default',
    label: 'Broadcast Standard',
    tag: '4:1 · +7 dB · 1.4×',
    description:
      'Default DJ mic compression (4:1 at −18 dBFS, 5 ms attack, 120 ms release, +7 dB gain, 1.4× makeup) for clear, consistent speech over music.',
  },
  off: {
    id: 'off',
    label: 'Dry (Bypass)',
    tag: 'bypass',
    description:
      'Bypasses DJ voice compression and makeup gain completely with zero extra CPU cost.',
  },
  'warm-intimate': {
    id: 'warm-intimate',
    label: 'Warm & Intimate',
    tag: '2.5:1 · +4 dB · 1.2×',
    description:
      'Gentle voice leveling (2.5:1 at −20 dBFS, slower 12 ms attack and 200 ms release) for a natural, close-mic feel.',
  },
  'crisp-radio': {
    id: 'crisp-radio',
    label: 'Crisp Radio',
    tag: '5:1 · +8.5 dB · 1.5×',
    description:
      'Tight, punchy radio voice compression (5:1 at −22 dBFS, fast 3 ms attack and 80 ms release, 1.5× makeup) that cuts through dense mixes.',
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    tag: 'modified',
    description:
      'Custom DJ voice compressor parameters. Adjust any control below — matching a built-in preset snaps back automatically.',
  },
};

function isNamedPreset(preset: BroadcastProcessingPreset): preset is BroadcastProcessingNamedPreset {
  return preset !== 'custom' && !isCustomBroadcastProcessingPresetId(preset);
}

function isNamedVoicePreset(
  preset: BroadcastProcessingVoicePreset,
): preset is BroadcastProcessingVoiceNamedPreset {
  return preset !== 'custom';
}

function parseStrictFinite(raw: string): number | null {
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function inBounds(v: number, bounds: { min: number; max: number }): boolean {
  return v >= bounds.min && v <= bounds.max;
}

/** Concise stage summary tag for a user-saved custom preset tile. */
export function formatCustomPresetTag(cp: BroadcastProcessingCustomPreset): string {
  const parts: string[] = [];
  if (cp.multiband.enabled) parts.push('3-band');
  if (cp.busComp.enabled) parts.push(`${cp.busComp.ratio}:1`);
  if (cp.stereoWidth !== 0) {
    parts.push(`${cp.stereoWidth > 0 ? '+' : '−'}${Math.abs(cp.stereoWidth).toFixed(2)} width`);
  }
  if (parts.length === 0) return 'transparent';
  return parts.join(' · ');
}

/** Resolve an operator-facing label for any built-in, custom:*, or 'custom' preset id. */
export function resolveBroadcastProcessingPresetLabel(
  preset: BroadcastProcessingPreset | undefined,
  customPresets: readonly BroadcastProcessingCustomPreset[] = [],
): string {
  if (!preset) return BROADCAST_PROCESSING_PRESET_META.off.label;
  if (isNamedPreset(preset)) return BROADCAST_PROCESSING_PRESET_META[preset].label;
  if (isCustomBroadcastProcessingPresetId(preset)) {
    const match = customPresets.find(cp => cp.id === preset);
    if (match) return match.name;
  }
  return BROADCAST_PROCESSING_PRESET_META.custom.label;
}

/** Parse and bounds-check all 11 bus stage values for snapshotting into a custom preset. */
export function parseBusStageValues(
  bp: BroadcastProcessingForm,
): Omit<BroadcastProcessingCustomPreset, 'id' | 'name'> | null {
  const stereoWidth = parseStrictFinite(bp.stereoWidth);
  const drive = parseStrictFinite(bp.multiband.drive);
  const lowGainDb = parseStrictFinite(bp.multiband.lowGainDb);
  const midGainDb = parseStrictFinite(bp.multiband.midGainDb);
  const highGainDb = parseStrictFinite(bp.multiband.highGainDb);
  const thresholdDb = parseStrictFinite(bp.busComp.thresholdDb);
  const ratio = parseStrictFinite(bp.busComp.ratio);
  const attackMs = parseStrictFinite(bp.busComp.attackMs);
  const releaseMs = parseStrictFinite(bp.busComp.releaseMs);
  const gainDb = parseStrictFinite(bp.busComp.gainDb);
  const limiterCeilingDb = parseStrictFinite(bp.limiterCeilingDb);

  if (
    stereoWidth === null || drive === null || lowGainDb === null || midGainDb === null
    || highGainDb === null || thresholdDb === null || ratio === null || attackMs === null
    || releaseMs === null || gainDb === null || limiterCeilingDb === null
  ) {
    return null;
  }

  if (
    !inBounds(stereoWidth, BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS)
    || !inBounds(drive, BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS)
    || !inBounds(lowGainDb, BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS)
    || !inBounds(midGainDb, BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS)
    || !inBounds(highGainDb, BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS)
    || !inBounds(thresholdDb, BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS)
    || !inBounds(ratio, BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS)
    || !inBounds(attackMs, BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS)
    || !inBounds(releaseMs, BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS)
    || !inBounds(gainDb, BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS)
    || !inBounds(limiterCeilingDb, BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS)
  ) {
    return null;
  }

  return {
    stereoWidth,
    multiband: { enabled: bp.multiband.enabled, drive, lowGainDb, midGainDb, highGainDb },
    busComp: { enabled: bp.busComp.enabled, thresholdDb, ratio, attackMs, releaseMs, gainDb },
    limiterCeilingDb,
  };
}

/** Validate a proposed custom preset name against length, cap, and case-insensitive uniqueness. */
export function validateCustomPresetName(
  rawName: string,
  customPresets: readonly BroadcastProcessingCustomPreset[],
): string | null {
  const name = rawName.trim();
  if (!name) return 'Enter a preset name.';
  if (name.length > BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX) {
    return `Name must be at most ${BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX} characters.`;
  }
  if (customPresets.length >= BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX) {
    return `Maximum of ${BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX} custom presets reached.`;
  }
  const lower = name.toLowerCase();
  if (customPresets.some(cp => cp.name.trim().toLowerCase() === lower)) {
    return 'A custom preset with that name already exists.';
  }
  return null;
}

/** Snapshot current bus stage values into a new custom preset and select/match it. */
export function saveCustomBroadcastProcessingPreset(
  current: BroadcastProcessingForm,
  rawName: string,
): { form: BroadcastProcessingForm; created: BroadcastProcessingCustomPreset } | { error: string } {
  const nameError = validateCustomPresetName(rawName, current.customPresets);
  if (nameError) return { error: nameError };

  const parsed = parseBusStageValues(current);
  if (!parsed) return { error: 'Enter valid in-range stage values before saving a preset.' };

  const name = rawName.trim();
  const id = slugifyBroadcastProcessingPresetName(name, current.customPresets.map(cp => cp.id));
  const created: BroadcastProcessingCustomPreset = { id, name, ...parsed };
  const nextCustomPresets = [...current.customPresets, created];
  const next: BroadcastProcessingForm = {
    ...current,
    customPresets: nextCustomPresets,
  };
  const resolved = resolveBroadcastProcessingFormPreset(next);
  return {
    form: { ...next, preset: resolved },
    created,
  };
}

/** Remove a user custom preset by id and re-derive the active preset token. */
export function deleteCustomBroadcastProcessingPreset(
  current: BroadcastProcessingForm,
  id: string,
): BroadcastProcessingForm {
  const nextCustomPresets = current.customPresets.filter(cp => cp.id !== id);
  const next: BroadcastProcessingForm = {
    ...current,
    customPresets: nextCustomPresets,
  };
  return { ...next, preset: resolveBroadcastProcessingFormPreset(next) };
}

/** Populate all individual stage controls when a built-in or custom preset is chosen, preserving scope, voice, and customPresets. */
export function applyBroadcastProcessingPreset(
  current: BroadcastProcessingForm,
  preset: BroadcastProcessingPreset,
): BroadcastProcessingForm {
  if (isNamedPreset(preset)) {
    const p = BROADCAST_PROCESSING_PRESETS[preset];
    return {
      preset: p.preset,
      scope: current.scope,
      stereoWidth: String(p.stereoWidth),
      multiband: {
        enabled: p.multiband.enabled,
        drive: String(p.multiband.drive),
        lowGainDb: String(p.multiband.lowGainDb),
        midGainDb: String(p.multiband.midGainDb),
        highGainDb: String(p.multiband.highGainDb),
      },
      busComp: {
        enabled: p.busComp.enabled,
        thresholdDb: String(p.busComp.thresholdDb),
        ratio: String(p.busComp.ratio),
        attackMs: String(p.busComp.attackMs),
        releaseMs: String(p.busComp.releaseMs),
        gainDb: String(p.busComp.gainDb),
      },
      limiterCeilingDb: String(p.limiterCeilingDb),
      voice: current.voice,
      customPresets: current.customPresets,
    };
  }
  if (isCustomBroadcastProcessingPresetId(preset)) {
    const cp = current.customPresets.find(p => p.id === preset);
    if (!cp) return { ...current, preset: 'custom' };
    return {
      preset: cp.id,
      scope: current.scope,
      stereoWidth: String(cp.stereoWidth),
      multiband: {
        enabled: cp.multiband.enabled,
        drive: String(cp.multiband.drive),
        lowGainDb: String(cp.multiband.lowGainDb),
        midGainDb: String(cp.multiband.midGainDb),
        highGainDb: String(cp.multiband.highGainDb),
      },
      busComp: {
        enabled: cp.busComp.enabled,
        thresholdDb: String(cp.busComp.thresholdDb),
        ratio: String(cp.busComp.ratio),
        attackMs: String(cp.busComp.attackMs),
        releaseMs: String(cp.busComp.releaseMs),
        gainDb: String(cp.busComp.gainDb),
      },
      limiterCeilingDb: String(cp.limiterCeilingDb),
      voice: current.voice,
      customPresets: current.customPresets,
    };
  }
  return { ...current, preset: 'custom' };
}

/** Populate all voice controls when a named voice preset is chosen. */
export function applyVoiceProcessingPreset(
  current: BroadcastProcessingVoiceForm,
  preset: BroadcastProcessingVoicePreset,
): BroadcastProcessingVoiceForm {
  if (!isNamedVoicePreset(preset)) return { ...current, preset: 'custom' };
  const p = BROADCAST_PROCESSING_VOICE_PRESETS[preset];
  return {
    preset: p.preset,
    enabled: p.enabled,
    thresholdDb: String(p.thresholdDb),
    ratio: String(p.ratio),
    attackMs: String(p.attackMs),
    releaseMs: String(p.releaseMs),
    gainDb: String(p.gainDb),
    makeupGain: String(p.makeupGain),
  };
}

/** Derive the matching named voice preset from current voice controls, or 'custom'. */
export function resolveVoiceProcessingFormPreset(
  next: BroadcastProcessingVoiceForm,
): BroadcastProcessingVoicePreset {
  const thresholdDb = parseStrictFinite(next.thresholdDb);
  const ratio = parseStrictFinite(next.ratio);
  const attackMs = parseStrictFinite(next.attackMs);
  const releaseMs = parseStrictFinite(next.releaseMs);
  const gainDb = parseStrictFinite(next.gainDb);
  const makeupGain = parseStrictFinite(next.makeupGain);

  if (
    thresholdDb === null || ratio === null || attackMs === null
    || releaseMs === null || gainDb === null || makeupGain === null
  ) {
    return 'custom';
  }

  return matchVoiceProcessingPreset({
    enabled: next.enabled,
    thresholdDb,
    ratio,
    attackMs,
    releaseMs,
    gainDb,
    makeupGain,
  });
}

/** Apply an edit to any voice control and auto-update `voice.preset`. */
export function updateVoiceProcessingForm(
  current: BroadcastProcessingVoiceForm,
  updater: (prev: BroadcastProcessingVoiceForm) => BroadcastProcessingVoiceForm,
): BroadcastProcessingVoiceForm {
  const updated = updater(current);
  return { ...updated, preset: resolveVoiceProcessingFormPreset(updated) };
}

/** Derive the matching named preset from current stage controls, or 'custom'. */
export function resolveBroadcastProcessingFormPreset(
  next: BroadcastProcessingForm,
): BroadcastProcessingPreset {
  const stereoWidth = parseStrictFinite(next.stereoWidth);
  const drive = parseStrictFinite(next.multiband.drive);
  const lowGainDb = parseStrictFinite(next.multiband.lowGainDb);
  const midGainDb = parseStrictFinite(next.multiband.midGainDb);
  const highGainDb = parseStrictFinite(next.multiband.highGainDb);
  const thresholdDb = parseStrictFinite(next.busComp.thresholdDb);
  const ratio = parseStrictFinite(next.busComp.ratio);
  const attackMs = parseStrictFinite(next.busComp.attackMs);
  const releaseMs = parseStrictFinite(next.busComp.releaseMs);
  const gainDb = parseStrictFinite(next.busComp.gainDb);
  const limiterCeilingDb = parseStrictFinite(next.limiterCeilingDb);

  if (
    stereoWidth === null || drive === null || lowGainDb === null || midGainDb === null
    || highGainDb === null || thresholdDb === null || ratio === null || attackMs === null
    || releaseMs === null || gainDb === null || limiterCeilingDb === null
  ) {
    return 'custom';
  }

  return matchBroadcastProcessingPreset({
    stereoWidth,
    multiband: { enabled: next.multiband.enabled, drive, lowGainDb, midGainDb, highGainDb },
    busComp: { enabled: next.busComp.enabled, thresholdDb, ratio, attackMs, releaseMs, gainDb },
    limiterCeilingDb,
  }, next.customPresets);
}

/** Apply an edit to any stage control and auto-update `preset`. */
export function updateBroadcastProcessingForm(
  current: BroadcastProcessingForm,
  updater: (prev: BroadcastProcessingForm) => BroadcastProcessingForm,
): BroadcastProcessingForm {
  const updated = updater(current);
  return { ...updated, preset: resolveBroadcastProcessingFormPreset(updated) };
}

function clampSliderValue(raw: string, min: number, max: number, fallback: number): number {
  const parsed = parseStrictFinite(raw);
  return parsed === null ? fallback : Math.min(max, Math.max(min, parsed));
}

function fmtBound(v: number, signed = false): string {
  if (v < 0) return `−${Math.abs(v)}`;
  return v > 0 && signed ? `+${v}` : String(v);
}

function formatSignedDb(raw: string): string {
  const n = parseStrictFinite(raw);
  if (n === null) return raw.trim() || '—';
  return n === 0 ? '0 dB' : `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)} dB`;
}

function formatStereoWidthText(v: number): string {
  if (v === 0) return '0 (bypassed)';
  return v > 0 ? `+${v.toFixed(2)} (wide)` : `−${Math.abs(v).toFixed(2)} (mono)`;
}

function formatLimiterText(v: number): string {
  return v === 0 ? '0.0 dBFS' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} dBFS`;
}

type MultibandGainKey = Exclude<keyof BroadcastProcessingMultibandForm, 'enabled' | 'drive'>;
type BusCompNumKey = Exclude<keyof BroadcastProcessingBusCompForm, 'enabled'>;
type VoiceNumKey = Exclude<keyof BroadcastProcessingVoiceForm, 'preset' | 'enabled'>;

const MULTIBAND_GAIN_FIELDS: ReadonlyArray<{
  key: MultibandGainKey;
  id: string;
  label: string;
  bounds: { min: number; max: number };
}> = [
  { key: 'lowGainDb', id: 'bp-mb-low', label: 'Low gain', bounds: BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS },
  { key: 'midGainDb', id: 'bp-mb-mid', label: 'Mid gain', bounds: BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS },
  { key: 'highGainDb', id: 'bp-mb-high', label: 'High gain', bounds: BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS },
];

const BUS_COMP_FIELDS: ReadonlyArray<{
  key: BusCompNumKey;
  id: string;
  label: string;
  step: number;
  bounds: { min: number; max: number };
  unitLabel: string;
}> = [
  {
    key: 'thresholdDb', id: 'bp-bus-threshold', label: 'Threshold', step: 0.5,
    bounds: BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS,
    unitLabel: `dBFS (${fmtBound(BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.min)} to ${fmtBound(BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.max)})`,
  },
  {
    key: 'ratio', id: 'bp-bus-ratio', label: 'Ratio', step: 0.1,
    bounds: BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS,
    unitLabel: `:1 (${BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.min} to ${BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.max})`,
  },
  {
    key: 'attackMs', id: 'bp-bus-attack', label: 'Attack', step: 1,
    bounds: BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS,
    unitLabel: `ms (${BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.min} to ${BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.max})`,
  },
  {
    key: 'releaseMs', id: 'bp-bus-release', label: 'Release', step: 10,
    bounds: BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS,
    unitLabel: `ms (${BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.min} to ${BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.max})`,
  },
  {
    key: 'gainDb', id: 'bp-bus-gain', label: 'Makeup gain', step: 0.5,
    bounds: BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS,
    unitLabel: `dB (${fmtBound(BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.min)} to ${fmtBound(BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.max, true)})`,
  },
];

const VOICE_COMP_FIELDS: ReadonlyArray<{
  key: VoiceNumKey;
  id: string;
  label: string;
  step: number;
  bounds: { min: number; max: number };
  unitLabel: string;
}> = [
  {
    key: 'thresholdDb', id: 'bp-voice-threshold', label: 'Threshold', step: 0.5,
    bounds: BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
    unitLabel: `dBFS (${fmtBound(BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS.min)} to ${fmtBound(BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS.max)})`,
  },
  {
    key: 'ratio', id: 'bp-voice-ratio', label: 'Ratio', step: 0.1,
    bounds: BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
    unitLabel: `:1 (${BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS.min} to ${BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS.max})`,
  },
  {
    key: 'attackMs', id: 'bp-voice-attack', label: 'Attack', step: 1,
    bounds: BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
    unitLabel: `ms (${BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS.min} to ${BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS.max})`,
  },
  {
    key: 'releaseMs', id: 'bp-voice-release', label: 'Release', step: 10,
    bounds: BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
    unitLabel: `ms (${BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS.min} to ${BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS.max})`,
  },
  {
    key: 'gainDb', id: 'bp-voice-gain', label: 'Compressor gain', step: 0.5,
    bounds: BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
    unitLabel: `dB (${fmtBound(BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS.min)} to ${fmtBound(BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS.max, true)})`,
  },
  {
    key: 'makeupGain', id: 'bp-voice-makeup', label: 'Output makeup', step: 0.05,
    bounds: BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
    unitLabel: `× (${BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS.min} to ${BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS.max})`,
  },
];

function SliderStageField({
  id, label, badge, value, min, max, step, fallback, sliderLabel, valueText, rangeLabel,
  readout, hint, errorPath, fieldErrors, onChange,
}: {
  id: string; label: string; badge?: ReactNode; value: string;
  min: number; max: number; step: number; fallback: number;
  sliderLabel: string; valueText: string; rangeLabel: string;
  readout?: string; hint?: ReactNode; errorPath: string;
  fieldErrors: SettingsFieldErrors; onChange: (value: string) => void;
}) {
  const aria = settingsFieldAria(id, fieldErrors[errorPath]);
  const sliderVal = clampSliderValue(value, min, max, fallback);
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value);

  if (readout !== undefined) {
    return (
      <div className="field" data-invalid={aria.invalid || undefined}>
        <div className="flex items-center justify-between gap-2">
          <Label {...aria.labelProps}>{label}</Label>
          <span className="font-mono text-[12px] text-ink tabular-nums">{readout}</span>
        </div>
        <input
          {...aria.controlProps}
          type="range" min={min} max={max} step={step} value={sliderVal}
          onChange={handleChange} aria-valuetext={valueText}
          className="w-full accent-[var(--accent)]"
        />
        <span className="text-[11px] text-muted">{rangeLabel}</span>
        <SettingsFieldError path={errorPath} errors={fieldErrors} {...aria.errorProps} />
      </div>
    );
  }

  return (
    <div className="field" data-invalid={aria.invalid || undefined}>
      <div className="flex items-center gap-2">
        <Label {...aria.labelProps}>{label}</Label>
        {badge}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="range" min={min} max={max} step={step} value={sliderVal}
          onChange={handleChange} aria-label={sliderLabel} aria-valuetext={valueText}
          className="max-w-[260px] min-w-[140px] flex-1 accent-[var(--accent)]"
        />
        <Input
          {...aria.controlProps}
          className="mono-num w-24" type="number" min={min} max={max} step={step}
          value={value} onChange={handleChange}
        />
        <span className="text-[12px] text-muted">{rangeLabel}</span>
      </div>
      <SettingsFieldError path={errorPath} errors={fieldErrors} {...aria.errorProps} />
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

function NumberStageField({
  id, label, value, min, max, step, unitLabel, errorPath, fieldErrors, onChange,
}: {
  id: string; label: string; value: string; min: number; max: number; step: number;
  unitLabel: string; errorPath: string; fieldErrors: SettingsFieldErrors;
  onChange: (value: string) => void;
}) {
  const aria = settingsFieldAria(id, fieldErrors[errorPath]);
  return (
    <div className="field" data-invalid={aria.invalid || undefined}>
      <Label {...aria.labelProps}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          {...aria.controlProps}
          className="mono-num w-24" type="number" min={min} max={max} step={step}
          value={value} onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        />
        <span className="text-[12px] text-muted">{unitLabel}</span>
      </div>
      <SettingsFieldError path={errorPath} errors={fieldErrors} {...aria.errorProps} />
    </div>
  );
}

function ToggleStageHeader({
  id, title, hint, enabled, errorPath, fieldErrors, onChange,
}: {
  id: string; title: string; hint: ReactNode; enabled: boolean;
  errorPath: string; fieldErrors: SettingsFieldErrors; onChange: (enabled: boolean) => void;
}) {
  const message = fieldErrors[errorPath];
  const aria = fieldAria(id, message ? { message } : undefined, { hasDescription: true });
  return (
    <div className="field" data-invalid={aria.invalid || undefined}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
        <div>
          <div {...aria.labelledByProps} className="text-[13px] font-bold">{title}</div>
          <div {...aria.descriptionProps} className="field-hint mt-1 max-w-[520px]">{hint}</div>
        </div>
        <Seg
          {...aria.groupProps}
          accent
          value={enabled ? 'on' : 'off'}
          options={[{ id: 'off', label: 'Off' }, { id: 'on', label: 'On' }]}
          onChange={v => onChange(v === 'on')}
        />
      </div>
      <SettingsFieldError path={errorPath} errors={fieldErrors} {...aria.errorProps} />
    </div>
  );
}

interface BroadcastProcessingCardProps {
  form: FormState;
  setForm: FormUpdater;
  saved?: NonNullable<SettingsData['values']>['broadcastProcessing'];
  fieldErrors: SettingsFieldErrors;
}

export function BroadcastProcessingCard({
  form, setForm, saved, fieldErrors,
}: BroadcastProcessingCardProps) {
  const bp = form.broadcastProcessing;
  const [voiceControlsOpen, setVoiceControlsOpen] = useState(false);
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [savePresetName, setSavePresetName] = useState('');
  const [savePresetError, setSavePresetError] = useState<string | null>(null);

  const updateStage = (updater: (prev: BroadcastProcessingForm) => BroadcastProcessingForm) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: updateBroadcastProcessingForm(f.broadcastProcessing, updater),
    }));
  };

  const selectPreset = (preset: BroadcastProcessingPreset) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: applyBroadcastProcessingPreset(f.broadcastProcessing, preset),
    }));
  };

  const deleteCustomPreset = (id: string) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: deleteCustomBroadcastProcessingPreset(f.broadcastProcessing, id),
    }));
  };

  const canSavePreset = parseBusStageValues(bp) !== null;
  const customPresetsFull = bp.customPresets.length >= BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX;

  const handleSaveCustomPreset = () => {
    const result = saveCustomBroadcastProcessingPreset(bp, savePresetName);
    if ('error' in result) {
      setSavePresetError(result.error);
      return;
    }
    setForm(f => ({
      ...f,
      broadcastProcessing: result.form,
    }));
    setSavePresetOpen(false);
    setSavePresetName('');
    setSavePresetError(null);
  };

  const selectScope = (scope: BroadcastProcessingScope) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: { ...f.broadcastProcessing, scope },
    }));
  };

  const updateVoice = (updater: (prev: BroadcastProcessingVoiceForm) => BroadcastProcessingVoiceForm) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: {
        ...f.broadcastProcessing,
        voice: updateVoiceProcessingForm(f.broadcastProcessing.voice, updater),
      },
    }));
  };

  const selectVoicePreset = (preset: BroadcastProcessingVoiceNamedPreset) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: {
        ...f.broadcastProcessing,
        voice: applyVoiceProcessingPreset(f.broadcastProcessing.voice, preset),
      },
    }));
  };

  const scopeMessage = fieldErrors['broadcastProcessing.scope'];
  const scopeAria = fieldAria(
    'bp-scope',
    scopeMessage ? { message: scopeMessage } : undefined,
    { hasDescription: true },
  );

  const presetMessage = fieldErrors['broadcastProcessing.preset'];
  const presetAria = fieldAria(
    'bp-preset',
    presetMessage ? { message: presetMessage } : undefined,
    { hasDescription: true },
  );

  const voicePresetMessage = fieldErrors['broadcastProcessing.voice.preset'];
  const voicePresetAria = fieldAria(
    'bp-voice-preset',
    voicePresetMessage ? { message: voicePresetMessage } : undefined,
    { hasDescription: true },
  );

  const activeCustomPreset = isCustomBroadcastProcessingPresetId(bp.preset)
    ? bp.customPresets.find(cp => cp.id === bp.preset) ?? null
    : null;
  const activePresetDescription = activeCustomPreset
    ? `Saved custom preset “${activeCustomPreset.name}” (${formatCustomPresetTag(activeCustomPreset)}). Adjust any stage below to diverge.`
    : isNamedPreset(bp.preset)
      ? BROADCAST_PROCESSING_PRESET_META[bp.preset].description
      : BROADCAST_PROCESSING_PRESET_META.custom.description;
  const savedPresetLabel = resolveBroadcastProcessingPresetLabel(
    saved?.preset,
    saved?.customPresets ?? bp.customPresets,
  );

  const activeVoicePresetMeta = BROADCAST_PROCESSING_VOICE_PRESET_META[bp.voice.preset];
  const savedVoicePresetId = (saved?.voice?.preset && saved.voice.preset in BROADCAST_PROCESSING_VOICE_PRESET_META
    ? saved.voice.preset
    : 'default') as BroadcastProcessingVoicePreset;

  const hasVoiceFieldError = Object.keys(fieldErrors).some(k => k.startsWith('broadcastProcessing.voice.'));
  const showVoiceControls = voiceControlsOpen || bp.voice.preset === 'custom' || hasVoiceFieldError;

  const stereoVal = parseStrictFinite(bp.stereoWidth);
  const widenerNode = { kind: 'stage' as const, num: '01', label: 'WIDENER', active: stereoVal !== null && stereoVal !== 0 };
  const multibandNode = { kind: 'stage' as const, num: '02', label: 'MULTIBAND', active: bp.multiband.enabled };
  const busGlueNode = { kind: 'stage' as const, num: '03', label: 'BUS GLUE', active: bp.busComp.enabled };
  const limiterNode = { kind: 'stage' as const, num: '04', label: 'LIMITER', active: true };
  const duckVoiceNode = { kind: 'duck' as const, key: 'duck-voice', voiceActive: bp.voice.enabled };

  const signalNodes = bp.scope === 'music'
    ? [widenerNode, multibandNode, busGlueNode, duckVoiceNode, limiterNode]
    : [widenerNode, duckVoiceNode, multibandNode, busGlueNode, limiterNode];

  const stereoSliderVal = clampSliderValue(
    bp.stereoWidth,
    BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min,
    BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max,
    0,
  );
  const driveSliderVal = clampSliderValue(
    bp.multiband.drive,
    BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min,
    BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max,
    0,
  );
  const limiterSliderVal = clampSliderValue(
    bp.limiterCeilingDb,
    BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min,
    BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max,
    -1,
  );

  return (
    <Card
      title="Broadcast audio processing"
      sub="stereo widener, 3-band multiband, bus glue, safety limiter and DJ voice chain"
      right={<Pill tone="ink">restart required</Pill>}
    >
      <div className="grid gap-4">
        {/* Signal chain topology strip */}
        <div
          aria-label="Broadcast signal chain"
          className="flex flex-wrap items-center gap-1.5 border border-[var(--separator-strong)] bg-[var(--ink-softer)] px-2.5 py-2"
        >
          {signalNodes.map((node, i) => (
            <div key={node.kind === 'stage' ? node.num : node.key} className="inline-flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true" className="text-[11px] text-muted">→</span>}
              {node.kind === 'stage' ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.12em] uppercase',
                    node.active
                      ? 'border-ink bg-ink text-bg'
                      : 'border-[var(--separator-strong)] text-muted opacity-60',
                  )}
                >
                  <span>{node.num}</span>
                  <span>{node.label}</span>
                </span>
              ) : (
                <span
                  data-voice-active={node.voiceActive ? 'true' : 'false'}
                  className={cn(
                    'inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.12em] uppercase',
                    node.voiceActive
                      ? 'border-[var(--accent)] bg-[var(--ink-soft)] text-ink'
                      : 'border-[var(--separator-strong)] text-muted opacity-60',
                  )}
                >
                  <span>DUCK</span>
                  <span className={node.voiceActive ? 'text-vermilion' : 'text-muted'}>
                    {node.voiceActive ? '(+ VOICE)' : '(+ VOICE bypassed)'}
                  </span>
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Processing scope toggle */}
        <div className="field" data-invalid={scopeAria.invalid || undefined}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
            <div>
              <div {...scopeAria.labelledByProps} className="text-[13px] font-bold">
                Processing scope
              </div>
              <div {...scopeAria.descriptionProps} className="field-hint mt-1 max-w-[520px]">
                {bp.scope === 'music'
                  ? 'Multiband and bus glue run on the music bus before ducking so DJ voice stays untouched by bus compression. The safety limiter still guards the final output.'
                  : 'Multiband and bus glue run on the full broadcast bus (music, DJ voice, and beds) after ducking, before the idle gate.'}
              </div>
            </div>
            <Seg
              {...scopeAria.groupProps}
              accent
              value={bp.scope}
              options={[
                { id: 'master', label: 'Station-wide (master)' },
                { id: 'music', label: 'Music only' },
              ]}
              onChange={v => selectScope(v as BroadcastProcessingScope)}
            />
          </div>
          <SettingsFieldError path="broadcastProcessing.scope" errors={fieldErrors} {...scopeAria.errorProps} />
        </div>

        {/* Preset tile grid */}
        <div className="field" data-invalid={presetAria.invalid || undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div {...presetAria.labelledByProps} className="text-[13px] font-bold">
                Processing preset
              </div>
              {bp.preset === 'custom' && <Pill tone="accent" dot>Custom</Pill>}
              <span className="text-[12px] text-muted">
                saved: {savedPresetLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Btn
                sm
                type="button"
                disabled={customPresetsFull || !canSavePreset}
                onClick={() => {
                  setSavePresetOpen(o => !o);
                  setSavePresetError(null);
                }}
                title={
                  customPresetsFull
                    ? `Maximum of ${BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX} custom presets reached`
                    : !canSavePreset
                      ? 'Enter valid in-range stage values to save a preset'
                      : 'Save current stage settings as a reusable custom preset'
                }
              >
                Save as preset…
              </Btn>
              {bp.preset !== 'off' && (
                <Btn sm onClick={() => selectPreset('off')}>Reset to Transparent</Btn>
              )}
            </div>
          </div>

          {savePresetOpen && (
            <div className="grid gap-1.5 border border-[var(--separator-strong)] bg-[var(--ink-softer)] p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="bp-custom-preset-name"
                  aria-label="Custom preset name"
                  type="text"
                  maxLength={BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX}
                  placeholder="e.g. Late Night Vinyl"
                  value={savePresetName}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    setSavePresetName(e.target.value);
                    setSavePresetError(null);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveCustomPreset();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setSavePresetOpen(false);
                      setSavePresetName('');
                      setSavePresetError(null);
                    }
                  }}
                  className="min-w-[180px] flex-1"
                />
                <Btn sm tone="accent" type="button" onClick={handleSaveCustomPreset}>
                  Save
                </Btn>
                <Btn
                  sm
                  type="button"
                  onClick={() => {
                    setSavePresetOpen(false);
                    setSavePresetName('');
                    setSavePresetError(null);
                  }}
                >
                  Cancel
                </Btn>
              </div>
              {savePresetError && (
                <div role="alert" className="text-[12px] text-[var(--danger)]">
                  {savePresetError}
                </div>
              )}
            </div>
          )}

          <div role="group" {...presetAria.groupProps} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BROADCAST_PROCESSING_NAMED_PRESETS.map(id => {
              const meta = BROADCAST_PROCESSING_PRESET_META[id];
              const active = bp.preset === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectPreset(id)}
                  className={cn(
                    'flex flex-col items-start gap-0.5 border border-ink px-3 py-2 text-left transition-colors',
                    active
                      ? 'bg-ink text-bg'
                      : 'bg-[var(--card-bg)] text-ink hover:bg-[var(--ink-soft)]',
                  )}
                >
                  <span className="text-[12px] leading-tight font-bold">{meta.label}</span>
                  <span className={cn('font-mono text-[10px] tracking-[0.04em]', active ? 'opacity-80' : 'text-muted')}>
                    {meta.tag}
                  </span>
                </button>
              );
            })}
          </div>

          {bp.customPresets.length > 0 && (
            <div className="mt-2 grid gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.06em] text-muted uppercase">
                <span>Saved custom presets</span>
                <span className="font-mono font-normal">
                  {bp.customPresets.length}/{BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX}
                </span>
              </div>
              <div role="group" aria-label="Saved custom presets" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {bp.customPresets.map(cp => {
                  const active = bp.preset === cp.id;
                  return (
                    <div key={cp.id} className="relative flex">
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectPreset(cp.id)}
                        className={cn(
                          'flex min-w-0 flex-1 flex-col items-start gap-0.5 border border-ink px-3 py-2 pr-8 text-left transition-colors',
                          active
                            ? 'bg-ink text-bg'
                            : 'bg-[var(--card-bg)] text-ink hover:bg-[var(--ink-soft)]',
                        )}
                      >
                        <span className="flex max-w-full items-center gap-1.5 text-[12px] leading-tight font-bold">
                          <span className="truncate">{cp.name}</span>
                          <span
                            className={cn(
                              'flex-none font-mono text-[9px] font-normal tracking-[0.06em] uppercase',
                              active ? 'opacity-75' : 'text-muted',
                            )}
                          >
                            custom
                          </span>
                        </span>
                        <span
                          className={cn(
                            'font-mono text-[10px] tracking-[0.04em]',
                            active ? 'opacity-80' : 'text-muted',
                          )}
                        >
                          {formatCustomPresetTag(cp)}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete preset ${cp.name}`}
                        title={`Delete preset ${cp.name}`}
                        onClick={() => deleteCustomPreset(cp.id)}
                        className={cn(
                          'absolute top-1.5 right-1.5 flex size-5 items-center justify-center text-[13px] leading-none transition-colors',
                          active
                            ? 'text-bg/80 hover:bg-bg/20 hover:text-bg'
                            : 'text-muted hover:bg-[var(--ink-soft)] hover:text-ink',
                        )}
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <SettingsFieldError path="broadcastProcessing.preset" errors={fieldErrors} {...presetAria.errorProps} />
          <SettingsFieldError path="broadcastProcessing.customPresets" errors={fieldErrors} />
          <div {...presetAria.descriptionProps} className="field-hint">
            {activePresetDescription}
          </div>
        </div>

        {/* Stage 1: Stereo Width */}
        <div className="grid gap-2 border-t border-[var(--separator-soft)] pt-3">
          <SliderStageField
            id="bp-stereo-width"
            label="Stereo width"
            value={bp.stereoWidth}
            min={BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min}
            max={BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max}
            step={0.01}
            fallback={0}
            sliderLabel="Stereo width slider"
            valueText={formatStereoWidthText(stereoSliderVal)}
            rangeLabel={`${fmtBound(BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min)} mono · 0 bypass · ${fmtBound(BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max, true)} wide`}
            hint={
              <>
                Runs on the music bus <strong>before</strong> ducking so DJ voice stays centered.{' '}
                <code>0</code> bypasses with zero CPU cost.
              </>
            }
            errorPath="broadcastProcessing.stereoWidth"
            fieldErrors={fieldErrors}
            onChange={v => updateStage(prev => ({ ...prev, stereoWidth: v }))}
          />
        </div>

        {/* Stage 2: Multiband Compressor */}
        <div className="grid gap-3 border-t border-[var(--separator-soft)] pt-3">
          <ToggleStageHeader
            id="bp-mb-enabled"
            title="Multiband compressor"
            hint={
              bp.scope === 'music'
                ? '3-band compressor (low <200 Hz, mid 200–3000 Hz, high >3000 Hz) on the music bus before ducking. Off bypasses completely.'
                : '3-band compressor (low <200 Hz, mid 200–3000 Hz, high >3000 Hz) on the full broadcast bus after ducking, before the idle gate. Off bypasses completely.'
            }
            enabled={bp.multiband.enabled}
            errorPath="broadcastProcessing.multiband.enabled"
            fieldErrors={fieldErrors}
            onChange={enabled => updateStage(prev => ({ ...prev, multiband: { ...prev.multiband, enabled } }))}
          />

          {bp.multiband.enabled && (
            <div className="grid gap-3 border-l-2 border-[var(--separator-soft)] pl-3">
              <SliderStageField
                id="bp-mb-drive"
                label="Drive"
                value={bp.multiband.drive}
                min={BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min}
                max={BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max}
                step={0.05}
                fallback={0}
                sliderLabel="Multiband drive slider"
                valueText={`${Math.round(driveSliderVal * 100)}% (${driveSliderVal.toFixed(2)})`}
                rangeLabel={`${BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min} to ${BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max}`}
                errorPath="broadcastProcessing.multiband.drive"
                fieldErrors={fieldErrors}
                onChange={v => updateStage(prev => ({ ...prev, multiband: { ...prev.multiband, drive: v } }))}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {MULTIBAND_GAIN_FIELDS.map(spec => {
                  const val = bp.multiband[spec.key];
                  const formatted = formatSignedDb(val);
                  return (
                    <SliderStageField
                      key={spec.key}
                      id={spec.id}
                      label={spec.label}
                      value={val}
                      min={spec.bounds.min}
                      max={spec.bounds.max}
                      step={0.5}
                      fallback={0}
                      sliderLabel={spec.label}
                      valueText={formatted}
                      readout={formatted}
                      rangeLabel={`${fmtBound(spec.bounds.min)} to ${fmtBound(spec.bounds.max, true)} dB`}
                      errorPath={`broadcastProcessing.multiband.${spec.key}`}
                      fieldErrors={fieldErrors}
                      onChange={v =>
                        updateStage(prev => ({ ...prev, multiband: { ...prev.multiband, [spec.key]: v } }))
                      }
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Stage 3: Bus Glue Compressor */}
        <div className="grid gap-3 border-t border-[var(--separator-soft)] pt-3">
          <ToggleStageHeader
            id="bp-bus-enabled"
            title="Bus glue compressor"
            hint={
              bp.scope === 'music'
                ? 'Broadband glue compressor on the music bus after multiband, before ducking. Off bypasses completely.'
                : 'Broadband glue compressor on the full broadcast bus (music and voice) after multiband, before the idle gate. Off bypasses completely.'
            }
            enabled={bp.busComp.enabled}
            errorPath="broadcastProcessing.busComp.enabled"
            fieldErrors={fieldErrors}
            onChange={enabled => updateStage(prev => ({ ...prev, busComp: { ...prev.busComp, enabled } }))}
          />

          {bp.busComp.enabled && (
            <div className="grid grid-cols-1 gap-3 border-l-2 border-[var(--separator-soft)] pl-3 sm:grid-cols-2 lg:grid-cols-3">
              {BUS_COMP_FIELDS.map(spec => (
                <NumberStageField
                  key={spec.key}
                  id={spec.id}
                  label={spec.label}
                  value={bp.busComp[spec.key]}
                  min={spec.bounds.min}
                  max={spec.bounds.max}
                  step={spec.step}
                  unitLabel={spec.unitLabel}
                  errorPath={`broadcastProcessing.busComp.${spec.key}`}
                  fieldErrors={fieldErrors}
                  onChange={v =>
                    updateStage(prev => ({ ...prev, busComp: { ...prev.busComp, [spec.key]: v } }))
                  }
                />
              ))}
            </div>
          )}
        </div>

        {/* Stage 4: Safety Limiter Ceiling */}
        <div className="grid gap-2 border-t border-[var(--separator-soft)] pt-3">
          <SliderStageField
            id="bp-limiter-ceiling"
            label="Safety limiter ceiling"
            badge={<Pill>always on</Pill>}
            value={bp.limiterCeilingDb}
            min={BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min}
            max={BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max}
            step={0.1}
            fallback={-1}
            sliderLabel="Safety limiter ceiling slider"
            valueText={formatLimiterText(limiterSliderVal)}
            rangeLabel={`dBFS (${fmtBound(BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min)} to ${fmtBound(BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max)})`}
            hint={
              <>
                Final brick-wall limiter after the idle gate so MP3, Opus, and AAC inter-sample peaks
                never clip listener decoders (default <code>−1.0 dBFS</code>).
              </>
            }
            errorPath="broadcastProcessing.limiterCeilingDb"
            fieldErrors={fieldErrors}
            onChange={v => updateStage(prev => ({ ...prev, limiterCeilingDb: v }))}
          />
        </div>

        {/* DJ Voice Processing */}
        <div className="grid gap-3 border-t border-[var(--separator-strong)] pt-4">
          <div className="field" data-invalid={voicePresetAria.invalid || undefined}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div {...voicePresetAria.labelledByProps} className="text-[13px] font-bold">
                  DJ voice processing
                </div>
                {bp.voice.preset === 'custom' && <Pill tone="accent" dot>Custom</Pill>}
                <span className="text-[12px] text-muted">
                  saved: {BROADCAST_PROCESSING_VOICE_PRESET_META[savedVoicePresetId].label}
                </span>
              </div>
              {bp.voice.preset !== 'default' && (
                <Btn sm onClick={() => selectVoicePreset('default')}>Reset to Standard</Btn>
              )}
            </div>

            <div role="group" {...voicePresetAria.groupProps} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BROADCAST_PROCESSING_VOICE_NAMED_PRESETS.map(id => {
                const meta = BROADCAST_PROCESSING_VOICE_PRESET_META[id];
                const active = bp.voice.preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectVoicePreset(id)}
                    className={cn(
                      'flex flex-col items-start gap-0.5 border border-ink px-3 py-2 text-left transition-colors',
                      active
                        ? 'bg-ink text-bg'
                        : 'bg-[var(--card-bg)] text-ink hover:bg-[var(--ink-soft)]',
                    )}
                  >
                    <span className="text-[12px] leading-tight font-bold">{meta.label}</span>
                    <span className={cn('font-mono text-[10px] tracking-[0.04em]', active ? 'opacity-80' : 'text-muted')}>
                      {meta.tag}
                    </span>
                  </button>
                );
              })}
            </div>

            <SettingsFieldError path="broadcastProcessing.voice.preset" errors={fieldErrors} {...voicePresetAria.errorProps} />
            <div {...voicePresetAria.descriptionProps} className="field-hint">
              {activeVoicePresetMeta.description}
            </div>
          </div>

          <div className="flex items-center">
            <Btn
              sm
              type="button"
              aria-expanded={showVoiceControls}
              onClick={() => setVoiceControlsOpen(o => !o)}
            >
              {showVoiceControls ? 'Hide voice parameters' : 'Tune voice parameters'}
            </Btn>
          </div>

          {showVoiceControls && (
            <div className="grid gap-3 border-l-2 border-[var(--separator-soft)] pl-3">
              <ToggleStageHeader
                id="bp-voice-enabled"
                title="Voice compressor"
                hint="Compresses and levels DJ voice and intro lines before ducking into the mix. Off bypasses completely."
                enabled={bp.voice.enabled}
                errorPath="broadcastProcessing.voice.enabled"
                fieldErrors={fieldErrors}
                onChange={enabled => updateVoice(prev => ({ ...prev, enabled }))}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {VOICE_COMP_FIELDS.map(spec => (
                  <NumberStageField
                    key={spec.key}
                    id={spec.id}
                    label={spec.label}
                    value={bp.voice[spec.key]}
                    min={spec.bounds.min}
                    max={spec.bounds.max}
                    step={spec.step}
                    unitLabel={spec.unitLabel}
                    errorPath={`broadcastProcessing.voice.${spec.key}`}
                    fieldErrors={fieldErrors}
                    onChange={v => updateVoice(prev => ({ ...prev, [spec.key]: v }))}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
