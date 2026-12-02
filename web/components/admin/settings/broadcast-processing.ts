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
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
  isCustomBroadcastProcessingPresetId,
  matchBroadcastProcessingPreset,
  matchVoiceProcessingPreset,
  slugifyBroadcastProcessingPresetName,
  type BroadcastProcessingConfig,
  type BroadcastProcessingCustomPreset,
  type BroadcastProcessingNamedPreset,
  type BroadcastProcessingPreset,
  type BroadcastProcessingVoiceNamedPreset,
  type BroadcastProcessingVoicePreset,
} from '../../../lib/schemas.generated';
import type {
  BroadcastProcessingBusCompForm,
  BroadcastProcessingForm,
  BroadcastProcessingMultibandForm,
  BroadcastProcessingVoiceForm,
} from './shared';

/** Partial station broadcast processing config as returned by GET /settings. */
export type PartialBroadcastProcessingConfig = Partial<
  Omit<BroadcastProcessingConfig, 'multiband' | 'busComp' | 'voice'>
> & {
  multiband?: Partial<BroadcastProcessingConfig['multiband']>;
  busComp?: Partial<BroadcastProcessingConfig['busComp']>;
  voice?: Partial<BroadcastProcessingConfig['voice']>;
};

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

export function isNamedBroadcastProcessingPreset(
  preset: BroadcastProcessingPreset,
): preset is BroadcastProcessingNamedPreset {
  return preset !== 'custom' && !isCustomBroadcastProcessingPresetId(preset);
}

export function isNamedVoiceProcessingPreset(
  preset: BroadcastProcessingVoicePreset,
): preset is BroadcastProcessingVoiceNamedPreset {
  return preset !== 'custom';
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function inBounds(v: number, bounds: { min: number; max: number }): boolean {
  return v >= bounds.min && v <= bounds.max;
}

export function clampSliderValue(raw: string, min: number, max: number, fallback: number): number {
  const parsed = parseStrictFinite(raw);
  return parsed === null ? fallback : Math.min(max, Math.max(min, parsed));
}

export function fmtBound(v: number, signed = false): string {
  if (v < 0) return `−${Math.abs(v)}`;
  return v > 0 && signed ? `+${v}` : String(v);
}

export function formatSignedDb(raw: string): string {
  const n = parseStrictFinite(raw);
  if (n === null) return raw.trim() || '—';
  return n === 0 ? '0 dB' : `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)} dB`;
}

export function formatStereoWidthText(v: number): string {
  if (v === 0) return '0 (bypassed)';
  return v > 0 ? `+${v.toFixed(2)} (wide)` : `−${Math.abs(v).toFixed(2)} (mono)`;
}

export function formatLimiterText(v: number): string {
  return v === 0 ? '0.0 dBFS' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} dBFS`;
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
  if (isNamedBroadcastProcessingPreset(preset)) return BROADCAST_PROCESSING_PRESET_META[preset].label;
  if (isCustomBroadcastProcessingPresetId(preset)) {
    const match = customPresets.find(cp => cp.id === preset);
    if (match) return match.name;
  }
  return BROADCAST_PROCESSING_PRESET_META.custom.label;
}

/** Resolve an operator-facing label for any DJ voice preset id. */
export function resolveVoiceProcessingPresetLabel(
  preset: BroadcastProcessingVoicePreset | undefined,
): string {
  if (preset && preset in BROADCAST_PROCESSING_VOICE_PRESET_META) {
    return BROADCAST_PROCESSING_VOICE_PRESET_META[preset].label;
  }
  return BROADCAST_PROCESSING_VOICE_PRESET_META.default.label;
}

export type BusStageValues = Omit<BroadcastProcessingCustomPreset, 'id' | 'name'>;

/** Parse all 11 bus stage values as finite numbers (without bounds checks). */
export function parseRawBusStageValues(bp: BroadcastProcessingForm): BusStageValues | null {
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

  return {
    stereoWidth,
    multiband: { enabled: bp.multiband.enabled, drive, lowGainDb, midGainDb, highGainDb },
    busComp: { enabled: bp.busComp.enabled, thresholdDb, ratio, attackMs, releaseMs, gainDb },
    limiterCeilingDb,
  };
}

/** Parse and bounds-check all 11 bus stage values for snapshotting into a custom preset. */
export function parseBusStageValues(bp: BroadcastProcessingForm): BusStageValues | null {
  const raw = parseRawBusStageValues(bp);
  if (!raw) return null;

  if (
    !inBounds(raw.stereoWidth, BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS)
    || !inBounds(raw.multiband.drive, BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS)
    || !inBounds(raw.multiband.lowGainDb, BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS)
    || !inBounds(raw.multiband.midGainDb, BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS)
    || !inBounds(raw.multiband.highGainDb, BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS)
    || !inBounds(raw.busComp.thresholdDb, BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS)
    || !inBounds(raw.busComp.ratio, BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS)
    || !inBounds(raw.busComp.attackMs, BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS)
    || !inBounds(raw.busComp.releaseMs, BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS)
    || !inBounds(raw.busComp.gainDb, BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS)
    || !inBounds(raw.limiterCeilingDb, BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS)
  ) {
    return null;
  }

  return raw;
}

function validBoundedNumber(raw: string, bounds: { min: number; max: number }): boolean {
  const n = parseStrictFinite(raw);
  return n !== null && inBounds(n, bounds);
}

/** Report which bus stage groups currently hold blank, non-numeric, or out-of-range values. */
export function findInvalidBusStageGroups(bp: BroadcastProcessingForm): {
  multiband: boolean;
  busComp: boolean;
  other: boolean;
} {
  const multiband = !(
    validBoundedNumber(bp.multiband.drive, BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS)
    && validBoundedNumber(bp.multiband.lowGainDb, BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS)
    && validBoundedNumber(bp.multiband.midGainDb, BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS)
    && validBoundedNumber(bp.multiband.highGainDb, BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS)
  );
  const busComp = !(
    validBoundedNumber(bp.busComp.thresholdDb, BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS)
    && validBoundedNumber(bp.busComp.ratio, BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS)
    && validBoundedNumber(bp.busComp.attackMs, BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS)
    && validBoundedNumber(bp.busComp.releaseMs, BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS)
    && validBoundedNumber(bp.busComp.gainDb, BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS)
  );
  const other = !(
    validBoundedNumber(bp.stereoWidth, BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS)
    && validBoundedNumber(bp.limiterCeilingDb, BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS)
  );
  return { multiband, busComp, other };
}

/** Convert numeric bus stage values to stringified form fields. */
export function busStagesToFormFields(stages: BusStageValues): {
  stereoWidth: string;
  multiband: BroadcastProcessingMultibandForm;
  busComp: BroadcastProcessingBusCompForm;
  limiterCeilingDb: string;
} {
  return {
    stereoWidth: String(stages.stereoWidth),
    multiband: {
      enabled: stages.multiband.enabled,
      drive: String(stages.multiband.drive),
      lowGainDb: String(stages.multiband.lowGainDb),
      midGainDb: String(stages.multiband.midGainDb),
      highGainDb: String(stages.multiband.highGainDb),
    },
    busComp: {
      enabled: stages.busComp.enabled,
      thresholdDb: String(stages.busComp.thresholdDb),
      ratio: String(stages.busComp.ratio),
      attackMs: String(stages.busComp.attackMs),
      releaseMs: String(stages.busComp.releaseMs),
      gainDb: String(stages.busComp.gainDb),
    },
    limiterCeilingDb: String(stages.limiterCeilingDb),
  };
}

/** Convert numeric voice stage values to stringified form fields. */
export function voiceStagesToFormFields(
  voice: Omit<BroadcastProcessingConfig['voice'], 'preset'>,
  preset: BroadcastProcessingVoicePreset,
): BroadcastProcessingVoiceForm {
  return {
    preset,
    enabled: voice.enabled,
    thresholdDb: String(voice.thresholdDb),
    ratio: String(voice.ratio),
    attackMs: String(voice.attackMs),
    releaseMs: String(voice.releaseMs),
    gainDb: String(voice.gainDb),
    makeupGain: String(voice.makeupGain),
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
  if (isNamedBroadcastProcessingPreset(preset)) {
    const p = BROADCAST_PROCESSING_PRESETS[preset];
    return {
      preset: p.preset,
      scope: current.scope,
      ...busStagesToFormFields(p),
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
      ...busStagesToFormFields(cp),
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
  if (!isNamedVoiceProcessingPreset(preset)) return { ...current, preset: 'custom' };
  const p = BROADCAST_PROCESSING_VOICE_PRESETS[preset];
  return voiceStagesToFormFields(p, p.preset);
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

/** Derive the matching named or custom preset from current stage controls, or 'custom'. */
export function resolveBroadcastProcessingFormPreset(
  next: BroadcastProcessingForm,
): BroadcastProcessingPreset {
  const raw = parseRawBusStageValues(next);
  if (!raw) return 'custom';
  return matchBroadcastProcessingPreset(raw, next.customPresets);
}

/** Apply an edit to any stage control and auto-update `preset`. */
export function updateBroadcastProcessingForm(
  current: BroadcastProcessingForm,
  updater: (prev: BroadcastProcessingForm) => BroadcastProcessingForm,
): BroadcastProcessingForm {
  const updated = updater(current);
  return { ...updated, preset: resolveBroadcastProcessingFormPreset(updated) };
}
