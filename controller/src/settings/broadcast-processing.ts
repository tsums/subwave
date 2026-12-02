// Broadcast audio processing settings: lenient load-path repair, strict patch
// application, restart gating, and per-show effective config resolution.
//
// Part of the settings/ split — see ../settings.ts for the public barrel.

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
  BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
  BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
  isCustomBroadcastProcessingPresetId,
  matchBroadcastProcessingPreset,
  matchVoiceProcessingPreset,
  type BroadcastProcessingConfig,
  type BroadcastProcessingCustomPreset,
  type BroadcastProcessingNamedPreset,
  type BroadcastProcessingPatch,
  type BroadcastProcessingScope,
  type BroadcastProcessingVoiceNamedPreset,
} from '../schemas/settings.js';
import { DEFAULTS } from './defaults.js';
import { resolveActiveShow } from './persona.js';
import { get } from './store.js';

type BusStageFields = Omit<BroadcastProcessingConfig, 'preset' | 'scope' | 'voice' | 'customPresets'>;

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const normZero = (n: number): number => (n === 0 ? 0 : n);

const repairNum = (v: unknown, fallback: number, b: { min: number; max: number }): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= b.min && v <= b.max
    ? normZero(v)
    : fallback;

const repairBool = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : fallback;

function repairBusFields(
  raw: Record<string, unknown>,
  def: BroadcastProcessingConfig,
): BusStageFields {
  const rawMb = asRecord(raw.multiband);
  const rawBc = asRecord(raw.busComp);
  return {
    stereoWidth: repairNum(raw.stereoWidth, def.stereoWidth, BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS),
    multiband: {
      enabled: repairBool(rawMb.enabled, def.multiband.enabled),
      drive: repairNum(rawMb.drive, def.multiband.drive, BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS),
      lowGainDb: repairNum(rawMb.lowGainDb, def.multiband.lowGainDb, BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS),
      midGainDb: repairNum(rawMb.midGainDb, def.multiband.midGainDb, BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS),
      highGainDb: repairNum(rawMb.highGainDb, def.multiband.highGainDb, BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS),
    },
    busComp: {
      enabled: repairBool(rawBc.enabled, def.busComp.enabled),
      thresholdDb: repairNum(rawBc.thresholdDb, def.busComp.thresholdDb, BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS),
      ratio: repairNum(rawBc.ratio, def.busComp.ratio, BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS),
      attackMs: repairNum(rawBc.attackMs, def.busComp.attackMs, BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS),
      releaseMs: repairNum(rawBc.releaseMs, def.busComp.releaseMs, BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS),
      gainDb: repairNum(rawBc.gainDb, def.busComp.gainDb, BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS),
    },
    limiterCeilingDb: repairNum(raw.limiterCeilingDb, def.limiterCeilingDb, BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS),
  };
}

// Composed explicitly (never spread DEFAULTS) so every field survives cold
// load; out-of-range or wrong-type values repair to defaults, and preset is
// re-derived via matchBroadcastProcessingPreset so stored state is never
// contradictory.
export function repairBroadcastProcessingForLoad(rawInput: unknown): BroadcastProcessingConfig {
  const def = DEFAULTS.broadcastProcessing;
  const raw = asRecord(rawInput);
  const rawVoice = asRecord(raw.voice);
  const scope: BroadcastProcessingScope = raw.scope === 'music' ? 'music' : 'master';
  const fields = repairBusFields(raw, def);
  const voiceFields = {
    enabled: repairBool(rawVoice.enabled, def.voice.enabled),
    thresholdDb: repairNum(rawVoice.thresholdDb, def.voice.thresholdDb, BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS),
    ratio: repairNum(rawVoice.ratio, def.voice.ratio, BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS),
    attackMs: repairNum(rawVoice.attackMs, def.voice.attackMs, BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS),
    releaseMs: repairNum(rawVoice.releaseMs, def.voice.releaseMs, BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS),
    gainDb: repairNum(rawVoice.gainDb, def.voice.gainDb, BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS),
    makeupGain: repairNum(rawVoice.makeupGain, def.voice.makeupGain, BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS),
  };

  const customPresets: BroadcastProcessingCustomPreset[] = [];
  if (Array.isArray(raw.customPresets)) {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    for (const entry of raw.customPresets) {
      if (customPresets.length >= BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX) break;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      if (typeof rec.id !== 'string' || !isCustomBroadcastProcessingPresetId(rec.id)) continue;
      if (seenIds.has(rec.id)) continue;
      if (typeof rec.name !== 'string') continue;
      const name = rec.name.trim().slice(0, BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX);
      if (!name) continue;
      const nameKey = name.toLowerCase();
      if (seenNames.has(nameKey)) continue;
      seenIds.add(rec.id);
      seenNames.add(nameKey);
      customPresets.push({
        id: rec.id,
        name,
        ...repairBusFields(rec, def),
      });
    }
  }

  return {
    preset: matchBroadcastProcessingPreset(fields, customPresets),
    scope,
    ...fields,
    voice: {
      preset: matchVoiceProcessingPreset(voiceFields),
      ...voiceFields,
    },
    customPresets,
  };
}

function cloneCustomPreset(cp: BroadcastProcessingCustomPreset): BroadcastProcessingCustomPreset {
  return {
    id: cp.id,
    name: cp.name,
    stereoWidth: normZero(cp.stereoWidth),
    multiband: {
      enabled: cp.multiband.enabled,
      drive: normZero(cp.multiband.drive),
      lowGainDb: normZero(cp.multiband.lowGainDb),
      midGainDb: normZero(cp.multiband.midGainDb),
      highGainDb: normZero(cp.multiband.highGainDb),
    },
    busComp: {
      enabled: cp.busComp.enabled,
      thresholdDb: normZero(cp.busComp.thresholdDb),
      ratio: normZero(cp.busComp.ratio),
      attackMs: normZero(cp.busComp.attackMs),
      releaseMs: normZero(cp.busComp.releaseMs),
      gainDb: normZero(cp.busComp.gainDb),
    },
    limiterCeilingDb: normZero(cp.limiterCeilingDb),
  };
}

export function applyBroadcastProcessingPatch(
  cur: BroadcastProcessingConfig,
  bp: BroadcastProcessingPatch,
): BroadcastProcessingConfig {
  const candidateCustomPresets: BroadcastProcessingCustomPreset[] =
    bp.customPresets !== undefined
      ? bp.customPresets.map(cloneCustomPreset)
      : (cur.customPresets || []).map(cloneCustomPreset);

  let busSeed: Omit<BroadcastProcessingConfig, 'scope' | 'voice' | 'customPresets'> = cur;
  if (bp.preset !== undefined && bp.preset !== 'custom') {
    if (isCustomBroadcastProcessingPresetId(bp.preset)) {
      const found = candidateCustomPresets.find((cp) => cp.id === bp.preset);
      if (!found) {
        throw new Error(`broadcastProcessing.preset references unknown custom preset "${bp.preset}"`);
      }
      busSeed = {
        preset: found.id,
        stereoWidth: found.stereoWidth,
        multiband: { ...found.multiband },
        busComp: { ...found.busComp },
        limiterCeilingDb: found.limiterCeilingDb,
      };
    } else {
      busSeed = BROADCAST_PROCESSING_PRESETS[bp.preset];
    }
  }
  const voiceSeed =
    bp.voice?.preset !== undefined && bp.voice.preset !== 'custom'
      ? BROADCAST_PROCESSING_VOICE_PRESETS[bp.voice.preset]
      : cur.voice;

  const candidate: BroadcastProcessingConfig = {
    preset: busSeed.preset,
    scope: cur.scope,
    stereoWidth: busSeed.stereoWidth,
    multiband: { ...busSeed.multiband },
    busComp: { ...busSeed.busComp },
    limiterCeilingDb: busSeed.limiterCeilingDb,
    voice: { ...voiceSeed },
    customPresets: candidateCustomPresets,
  };

  if (bp.scope !== undefined) candidate.scope = bp.scope;
  if (bp.stereoWidth !== undefined) candidate.stereoWidth = normZero(bp.stereoWidth);
  if (bp.multiband !== undefined) {
    if (bp.multiband.enabled !== undefined) candidate.multiband.enabled = bp.multiband.enabled;
    if (bp.multiband.drive !== undefined) candidate.multiband.drive = normZero(bp.multiband.drive);
    if (bp.multiband.lowGainDb !== undefined) candidate.multiband.lowGainDb = normZero(bp.multiband.lowGainDb);
    if (bp.multiband.midGainDb !== undefined) candidate.multiband.midGainDb = normZero(bp.multiband.midGainDb);
    if (bp.multiband.highGainDb !== undefined) candidate.multiband.highGainDb = normZero(bp.multiband.highGainDb);
  }
  if (bp.busComp !== undefined) {
    if (bp.busComp.enabled !== undefined) candidate.busComp.enabled = bp.busComp.enabled;
    if (bp.busComp.thresholdDb !== undefined) candidate.busComp.thresholdDb = normZero(bp.busComp.thresholdDb);
    if (bp.busComp.ratio !== undefined) candidate.busComp.ratio = normZero(bp.busComp.ratio);
    if (bp.busComp.attackMs !== undefined) candidate.busComp.attackMs = normZero(bp.busComp.attackMs);
    if (bp.busComp.releaseMs !== undefined) candidate.busComp.releaseMs = normZero(bp.busComp.releaseMs);
    if (bp.busComp.gainDb !== undefined) candidate.busComp.gainDb = normZero(bp.busComp.gainDb);
  }
  if (bp.limiterCeilingDb !== undefined) candidate.limiterCeilingDb = normZero(bp.limiterCeilingDb);
  if (bp.voice !== undefined) {
    if (bp.voice.enabled !== undefined) candidate.voice.enabled = bp.voice.enabled;
    if (bp.voice.thresholdDb !== undefined) candidate.voice.thresholdDb = normZero(bp.voice.thresholdDb);
    if (bp.voice.ratio !== undefined) candidate.voice.ratio = normZero(bp.voice.ratio);
    if (bp.voice.attackMs !== undefined) candidate.voice.attackMs = normZero(bp.voice.attackMs);
    if (bp.voice.releaseMs !== undefined) candidate.voice.releaseMs = normZero(bp.voice.releaseMs);
    if (bp.voice.gainDb !== undefined) candidate.voice.gainDb = normZero(bp.voice.gainDb);
    if (bp.voice.makeupGain !== undefined) candidate.voice.makeupGain = normZero(bp.voice.makeupGain);
  }

  candidate.preset = matchBroadcastProcessingPreset(candidate, candidateCustomPresets);
  candidate.voice.preset = matchVoiceProcessingPreset(candidate.voice);
  return candidate;
}

// Whether any show declares a per-show bus or voice audio processing override.
// Gates dynamic_enabled in liquidsoap_broadcast_processing.txt so stations
// without per-show overrides keep the zero-CPU static bypass graph in radio.liq.
export function hasAnyShowProcessingOverride(
  s: { shows?: Array<{ broadcastProcessingPreset?: unknown; voiceProcessingPreset?: unknown }> } | null | undefined = get(),
): boolean {
  const shows = s?.shows;
  if (!Array.isArray(shows)) return false;
  return shows.some(
    (sh) =>
      (typeof sh?.broadcastProcessingPreset === 'string' && sh.broadcastProcessingPreset.length > 0)
      || (typeof sh?.voiceProcessingPreset === 'string' && sh.voiceProcessingPreset.length > 0),
  );
}

// Effective broadcast audio processing config for the active show (or null for
// autonomous programming). Bus and voice overrides resolve independently;
// missing or deleted custom preset IDs fall back cleanly to the station default.
// Always inherits station scope and customPresets, and returns a fresh object.
export function effectiveBroadcastProcessing(
  show: { broadcastProcessingPreset?: unknown; voiceProcessingPreset?: unknown } | null | undefined = resolveActiveShow(),
  s: { broadcastProcessing?: BroadcastProcessingConfig } | null | undefined = get(),
): BroadcastProcessingConfig {
  const station = s?.broadcastProcessing ?? DEFAULTS.broadcastProcessing;
  const customPresets = Array.isArray(station.customPresets) ? station.customPresets : [];

  let bus: Omit<BroadcastProcessingConfig, 'scope' | 'voice' | 'customPresets'> = {
    preset: station.preset,
    stereoWidth: station.stereoWidth,
    multiband: { ...station.multiband },
    busComp: { ...station.busComp },
    limiterCeilingDb: station.limiterCeilingDb,
  };

  const showBusId = typeof show?.broadcastProcessingPreset === 'string' ? show.broadcastProcessingPreset : null;
  if (showBusId) {
    if (Object.prototype.hasOwnProperty.call(BROADCAST_PROCESSING_PRESETS, showBusId)) {
      const named = BROADCAST_PROCESSING_PRESETS[showBusId as BroadcastProcessingNamedPreset];
      bus = {
        preset: named.preset,
        stereoWidth: named.stereoWidth,
        multiband: { ...named.multiband },
        busComp: { ...named.busComp },
        limiterCeilingDb: named.limiterCeilingDb,
      };
    } else {
      const custom = customPresets.find((cp) => cp.id === showBusId);
      if (custom) {
        bus = {
          preset: custom.id,
          stereoWidth: custom.stereoWidth,
          multiband: { ...custom.multiband },
          busComp: { ...custom.busComp },
          limiterCeilingDb: custom.limiterCeilingDb,
        };
      }
    }
  }

  const showVoiceId = typeof show?.voiceProcessingPreset === 'string' ? show.voiceProcessingPreset : null;
  const voice =
    showVoiceId && Object.prototype.hasOwnProperty.call(BROADCAST_PROCESSING_VOICE_PRESETS, showVoiceId)
      ? { ...BROADCAST_PROCESSING_VOICE_PRESETS[showVoiceId as BroadcastProcessingVoiceNamedPreset] }
      : { ...station.voice };

  return {
    ...bus,
    scope: station.scope,
    voice,
    customPresets: customPresets.map((cp) => ({
      ...cp,
      multiband: { ...cp.multiband },
      busComp: { ...cp.busComp },
    })),
  };
}

function broadcastProcessingDspEquals(
  a: BroadcastProcessingConfig,
  b: BroadcastProcessingConfig,
): boolean {
  return (
    a.scope === b.scope
    && a.stereoWidth === b.stereoWidth
    && a.multiband.enabled === b.multiband.enabled
    && a.multiband.drive === b.multiband.drive
    && a.multiband.lowGainDb === b.multiband.lowGainDb
    && a.multiband.midGainDb === b.multiband.midGainDb
    && a.multiband.highGainDb === b.multiband.highGainDb
    && a.busComp.enabled === b.busComp.enabled
    && a.busComp.thresholdDb === b.busComp.thresholdDb
    && a.busComp.ratio === b.busComp.ratio
    && a.busComp.attackMs === b.busComp.attackMs
    && a.busComp.releaseMs === b.busComp.releaseMs
    && a.busComp.gainDb === b.busComp.gainDb
    && a.limiterCeilingDb === b.limiterCeilingDb
    && a.voice.preset === b.voice.preset
    && a.voice.enabled === b.voice.enabled
    && a.voice.thresholdDb === b.voice.thresholdDb
    && a.voice.ratio === b.voice.ratio
    && a.voice.attackMs === b.voice.attackMs
    && a.voice.releaseMs === b.voice.releaseMs
    && a.voice.gainDb === b.voice.gainDb
    && a.voice.makeupGain === b.voice.makeupGain
  );
}

// Broadcast processing restart gating — evaluated after both
// broadcastProcessing and shows (and the orphan sweep) have landed:
//   - Flipping dynamic_enabled (false <-> true) requires a one-time restart.
//   - In static mode (!nextDynamic), any active DSP/scope/voice parameter change
//     requires a restart (customPresets catalog-only edits never do, including
//     label-only preset snaps between 'custom' and 'custom:<slug>').
//   - In dynamic mode (prevDynamic && nextDynamic), only scope changes require
//     a restart; all other bus/voice/show changes reload live via telnet.
export function broadcastProcessingRequiresRestart(
  cur: {
    broadcastProcessing: BroadcastProcessingConfig;
    shows?: Array<{ broadcastProcessingPreset?: unknown; voiceProcessingPreset?: unknown }>;
  },
  next: {
    broadcastProcessing: BroadcastProcessingConfig;
    shows?: Array<{ broadcastProcessingPreset?: unknown; voiceProcessingPreset?: unknown }>;
  },
): boolean {
  const prevDynamic = hasAnyShowProcessingOverride(cur);
  const nextDynamic = hasAnyShowProcessingOverride(next);
  if (prevDynamic !== nextDynamic) return true;
  if (!nextDynamic) {
    return !broadcastProcessingDspEquals(cur.broadcastProcessing, next.broadcastProcessing);
  }
  return next.broadcastProcessing.scope !== cur.broadcastProcessing.scope;
}
