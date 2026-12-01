'use client';

import type { ChangeEvent } from 'react';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '../../ui/select';
import { Card, Pill, Seg } from '../ui';
import {
  SettingsFieldError,
  settingsFieldAria,
  type BroadcastProcessingForm,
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
  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS,
  BROADCAST_PROCESSING_PRESET_IDS,
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  matchBroadcastProcessingPreset,
  type BroadcastProcessingNamedPreset,
  type BroadcastProcessingPreset,
} from '../../../lib/schemas.generated';

export interface BroadcastProcessingPresetMeta {
  id: BroadcastProcessingPreset;
  label: string;
  description: string;
}

export const BROADCAST_PROCESSING_PRESET_META: Readonly<
  Record<BroadcastProcessingPreset, BroadcastProcessingPresetMeta>
> = {
  off: {
    id: 'off',
    label: 'Transparent',
    description:
      'Bypasses stereo widening, multiband compression, and bus glue with zero extra CPU cost. Only the always-on safety brick-wall limiter at −1.0 dBFS runs.',
  },
  'subtle-glue': {
    id: 'subtle-glue',
    label: 'Subtle Glue',
    description:
      'Gentle bus compression (1.8:1) and light stereo widening (+0.12) on the music bus for a cohesive broadcast mix without heavy colouration.',
  },
  'classic-fm': {
    id: 'classic-fm',
    label: 'Classic FM',
    description:
      'Punchy 3-band multiband compression, firmer bus glue (2.5:1), wider stereo image (+0.25), and a −0.8 dBFS ceiling for a polished radio sound.',
  },
  'late-night-warm': {
    id: 'late-night-warm',
    label: 'Late-Night Warm',
    description:
      'Relaxed multiband compression with a gentle low-end lift (+1.5 dB), rolled-off highs (−1.5 dB), soft bus glue, and subtle stereo width (+0.10).',
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    description:
      'Custom stage parameters. Adjust any stage below — matching a built-in preset snaps back automatically.',
  },
};

function isNamedPreset(preset: BroadcastProcessingPreset): preset is BroadcastProcessingNamedPreset {
  return preset !== 'custom';
}

function parseStrictFinite(raw: string): number | null {
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/**
 * Populate all individual stage controls when a named preset is chosen.
 * Choosing 'custom' preserves the operator's current stage values.
 */
export function applyBroadcastProcessingPreset(
  current: BroadcastProcessingForm,
  preset: BroadcastProcessingPreset,
): BroadcastProcessingForm {
  if (!isNamedPreset(preset)) {
    return { ...current, preset: 'custom' };
  }
  const p = BROADCAST_PROCESSING_PRESETS[preset];
  return {
    preset: p.preset,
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
  };
}

/**
 * Derive the matching named preset from the form's current stage controls, or
 * 'custom' whenever any numeric field is blank/invalid or no preset matches.
 */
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
    stereoWidth === null
    || drive === null
    || lowGainDb === null
    || midGainDb === null
    || highGainDb === null
    || thresholdDb === null
    || ratio === null
    || attackMs === null
    || releaseMs === null
    || gainDb === null
    || limiterCeilingDb === null
  ) {
    return 'custom';
  }

  return matchBroadcastProcessingPreset({
    stereoWidth,
    multiband: {
      enabled: next.multiband.enabled,
      drive,
      lowGainDb,
      midGainDb,
      highGainDb,
    },
    busComp: {
      enabled: next.busComp.enabled,
      thresholdDb,
      ratio,
      attackMs,
      releaseMs,
      gainDb,
    },
    limiterCeilingDb,
  });
}

/**
 * Apply an edit to any individual stage control and auto-update `preset` via
 * `matchBroadcastProcessingPreset`.
 */
export function updateBroadcastProcessingForm(
  current: BroadcastProcessingForm,
  updater: (prev: BroadcastProcessingForm) => BroadcastProcessingForm,
): BroadcastProcessingForm {
  const updated = updater(current);
  return {
    ...updated,
    preset: resolveBroadcastProcessingFormPreset(updated),
  };
}

function clampSliderValue(raw: string, min: number, max: number, fallback: number): number {
  const parsed = parseStrictFinite(raw);
  if (parsed === null) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

interface BroadcastProcessingCardProps {
  form: FormState;
  setForm: FormUpdater;
  saved?: NonNullable<SettingsData['values']>['broadcastProcessing'];
  fieldErrors: SettingsFieldErrors;
}

export function BroadcastProcessingCard({
  form,
  setForm,
  saved,
  fieldErrors,
}: BroadcastProcessingCardProps) {
  const bp = form.broadcastProcessing;

  const updateStage = (updater: (prev: BroadcastProcessingForm) => BroadcastProcessingForm) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: updateBroadcastProcessingForm(f.broadcastProcessing, updater),
    }));
  };

  const selectPreset = (value: string) => {
    const preset = value as BroadcastProcessingPreset;
    setForm(f => ({
      ...f,
      broadcastProcessing: applyBroadcastProcessingPreset(f.broadcastProcessing, preset),
    }));
  };

  const presetAria = settingsFieldAria('bp-preset', fieldErrors['broadcastProcessing.preset']);
  const stereoWidthAria = settingsFieldAria('bp-stereo-width', fieldErrors['broadcastProcessing.stereoWidth']);
  const mbDriveAria = settingsFieldAria('bp-mb-drive', fieldErrors['broadcastProcessing.multiband.drive']);
  const mbLowAria = settingsFieldAria('bp-mb-low', fieldErrors['broadcastProcessing.multiband.lowGainDb']);
  const mbMidAria = settingsFieldAria('bp-mb-mid', fieldErrors['broadcastProcessing.multiband.midGainDb']);
  const mbHighAria = settingsFieldAria('bp-mb-high', fieldErrors['broadcastProcessing.multiband.highGainDb']);
  const busThresholdAria = settingsFieldAria('bp-bus-threshold', fieldErrors['broadcastProcessing.busComp.thresholdDb']);
  const busRatioAria = settingsFieldAria('bp-bus-ratio', fieldErrors['broadcastProcessing.busComp.ratio']);
  const busAttackAria = settingsFieldAria('bp-bus-attack', fieldErrors['broadcastProcessing.busComp.attackMs']);
  const busReleaseAria = settingsFieldAria('bp-bus-release', fieldErrors['broadcastProcessing.busComp.releaseMs']);
  const busGainAria = settingsFieldAria('bp-bus-gain', fieldErrors['broadcastProcessing.busComp.gainDb']);
  const limiterAria = settingsFieldAria('bp-limiter-ceiling', fieldErrors['broadcastProcessing.limiterCeilingDb']);

  const activePresetMeta = BROADCAST_PROCESSING_PRESET_META[bp.preset];
  const savedPresetId = (saved?.preset && saved.preset in BROADCAST_PROCESSING_PRESET_META
    ? saved.preset
    : 'off') as BroadcastProcessingPreset;
  const savedPresetLabel = BROADCAST_PROCESSING_PRESET_META[savedPresetId].label;

  return (
    <Card
      title="Broadcast audio processing"
      sub="stereo widener, 3-band multiband, bus glue and safety limiter"
    >
      <div className="grid gap-4">
        {/* Preset selector */}
        <div className="field">
          <div className="flex items-center gap-2">
            <Label {...presetAria.labelProps}>Processing preset</Label>
            <Pill tone="ink">restart required</Pill>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={bp.preset} onValueChange={selectPreset}>
              <SelectTrigger {...presetAria.controlProps} className="w-56" aria-label="Broadcast processing preset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BROADCAST_PROCESSING_PRESET_IDS.map(id => (
                  <SelectItem key={id} value={id}>
                    {BROADCAST_PROCESSING_PRESET_META[id].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-[12px] text-muted">
              saved: {savedPresetLabel}
            </span>
          </div>
          <SettingsFieldError
            path="broadcastProcessing.preset"
            errors={fieldErrors}
            id={presetAria.errorProps.id}
          />
          <div className="field-hint">
            {activePresetMeta.description} Saving changes flags a mixer restart; apply it with the Mixer card below.
          </div>
        </div>

        {/* Stage 1: Stereo Width */}
        <div className="grid gap-2 border-t border-[var(--separator-soft)] pt-3">
          <div className="field">
            <div className="flex items-center gap-2">
              <Label {...stereoWidthAria.labelProps}>Stereo width</Label>
              <Pill tone="ink">restart required</Pill>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="range"
                min={BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min}
                max={BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max}
                step={0.01}
                value={clampSliderValue(
                  bp.stereoWidth,
                  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min,
                  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max,
                  0,
                )}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  updateStage(prev => ({ ...prev, stereoWidth: e.target.value }))
                }
                aria-label="Stereo width slider"
                className="w-48 accent-[var(--accent)]"
              />
              <Input
                {...stereoWidthAria.controlProps}
                className="mono-num w-24"
                type="number"
                min={BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min}
                max={BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max}
                step={0.01}
                value={bp.stereoWidth}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  updateStage(prev => ({ ...prev, stereoWidth: e.target.value }))
                }
              />
              <span className="text-[12px] text-muted">
                {BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.min} to +{BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS.max}
              </span>
            </div>
            <SettingsFieldError
              path="broadcastProcessing.stereoWidth"
              errors={fieldErrors}
              id={stereoWidthAria.errorProps.id}
            />
            <div className="field-hint">
              Runs on the music bus <strong>before</strong> ducking so DJ voice and intros stay centered.
              Negative values narrow toward mono, positive values widen the stereo image, and <code>0</code>{' '}
              bypasses the operator with zero CPU cost.
            </div>
          </div>
        </div>

        {/* Stage 2: Multiband Compressor */}
        <div className="grid gap-3 border-t border-[var(--separator-soft)] pt-3">
          <div className="field">
            <div className="flex items-center gap-2">
              <Label>Multiband compressor</Label>
              <Pill tone="ink">restart required</Pill>
            </div>
            <div className="flex items-center gap-2">
              <Seg
                options={[
                  { id: 'on', label: 'On' },
                  { id: 'off', label: 'Off' },
                ]}
                value={bp.multiband.enabled ? 'on' : 'off'}
                onChange={id =>
                  updateStage(prev => ({
                    ...prev,
                    multiband: { ...prev.multiband, enabled: id === 'on' },
                  }))
                }
              />
            </div>
            <SettingsFieldError path="broadcastProcessing.multiband.enabled" errors={fieldErrors} />
            <div className="field-hint">
              3-band broadcast compressor (low &lt;200 Hz, mid 200–3000 Hz, high &gt;3000 Hz) on the main bus
              before the idle gate. Off bypasses the operator completely.
            </div>
          </div>

          <div className="grid gap-3 border-l-2 border-[var(--separator-soft)] pl-3">
            <div className="field">
              <Label {...mbDriveAria.labelProps}>Drive</Label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="range"
                  min={BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min}
                  max={BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max}
                  step={0.05}
                  disabled={!bp.multiband.enabled}
                  value={clampSliderValue(
                    bp.multiband.drive,
                    BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min,
                    BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max,
                    0,
                  )}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      multiband: { ...prev.multiband, drive: e.target.value },
                    }))
                  }
                  aria-label="Multiband drive slider"
                  className="w-48 accent-[var(--accent)]"
                />
                <Input
                  {...mbDriveAria.controlProps}
                  className="mono-num w-24"
                  type="number"
                  disabled={!bp.multiband.enabled}
                  min={BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min}
                  max={BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max}
                  step={0.05}
                  value={bp.multiband.drive}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      multiband: { ...prev.multiband, drive: e.target.value },
                    }))
                  }
                />
                <span className="text-[12px] text-muted">
                  {BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.min} to {BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS.max}
                </span>
              </div>
              <SettingsFieldError
                path="broadcastProcessing.multiband.drive"
                errors={fieldErrors}
                id={mbDriveAria.errorProps.id}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="field">
                <Label {...mbLowAria.labelProps}>Low gain</Label>
                <div className="flex items-center gap-2">
                  <Input
                    {...mbLowAria.controlProps}
                    className="mono-num w-24"
                    type="number"
                    disabled={!bp.multiband.enabled}
                    min={BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS.min}
                    max={BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS.max}
                    step={0.5}
                    value={bp.multiband.lowGainDb}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      updateStage(prev => ({
                        ...prev,
                        multiband: { ...prev.multiband, lowGainDb: e.target.value },
                      }))
                    }
                  />
                  <span className="text-[12px] text-muted">
                    dB ({BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS.min} to +{BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS.max})
                  </span>
                </div>
                <SettingsFieldError
                  path="broadcastProcessing.multiband.lowGainDb"
                  errors={fieldErrors}
                  id={mbLowAria.errorProps.id}
                />
              </div>

              <div className="field">
                <Label {...mbMidAria.labelProps}>Mid gain</Label>
                <div className="flex items-center gap-2">
                  <Input
                    {...mbMidAria.controlProps}
                    className="mono-num w-24"
                    type="number"
                    disabled={!bp.multiband.enabled}
                    min={BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS.min}
                    max={BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS.max}
                    step={0.5}
                    value={bp.multiband.midGainDb}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      updateStage(prev => ({
                        ...prev,
                        multiband: { ...prev.multiband, midGainDb: e.target.value },
                      }))
                    }
                  />
                  <span className="text-[12px] text-muted">
                    dB ({BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS.min} to +{BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS.max})
                  </span>
                </div>
                <SettingsFieldError
                  path="broadcastProcessing.multiband.midGainDb"
                  errors={fieldErrors}
                  id={mbMidAria.errorProps.id}
                />
              </div>

              <div className="field">
                <Label {...mbHighAria.labelProps}>High gain</Label>
                <div className="flex items-center gap-2">
                  <Input
                    {...mbHighAria.controlProps}
                    className="mono-num w-24"
                    type="number"
                    disabled={!bp.multiband.enabled}
                    min={BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS.min}
                    max={BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS.max}
                    step={0.5}
                    value={bp.multiband.highGainDb}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      updateStage(prev => ({
                        ...prev,
                        multiband: { ...prev.multiband, highGainDb: e.target.value },
                      }))
                    }
                  />
                  <span className="text-[12px] text-muted">
                    dB ({BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS.min} to +{BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS.max})
                  </span>
                </div>
                <SettingsFieldError
                  path="broadcastProcessing.multiband.highGainDb"
                  errors={fieldErrors}
                  id={mbHighAria.errorProps.id}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Stage 3: Bus Glue Compressor */}
        <div className="grid gap-3 border-t border-[var(--separator-soft)] pt-3">
          <div className="field">
            <div className="flex items-center gap-2">
              <Label>Bus glue compressor</Label>
              <Pill tone="ink">restart required</Pill>
            </div>
            <div className="flex items-center gap-2">
              <Seg
                options={[
                  { id: 'on', label: 'On' },
                  { id: 'off', label: 'Off' },
                ]}
                value={bp.busComp.enabled ? 'on' : 'off'}
                onChange={id =>
                  updateStage(prev => ({
                    ...prev,
                    busComp: { ...prev.busComp, enabled: id === 'on' },
                  }))
                }
              />
            </div>
            <SettingsFieldError path="broadcastProcessing.busComp.enabled" errors={fieldErrors} />
            <div className="field-hint">
              Broadband glue compressor on the full broadcast bus (music and voice) immediately after multiband,
              before the idle gate. Off bypasses the operator completely.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-l-2 border-[var(--separator-soft)] pl-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="field">
              <Label {...busThresholdAria.labelProps}>Threshold</Label>
              <div className="flex items-center gap-2">
                <Input
                  {...busThresholdAria.controlProps}
                  className="mono-num w-24"
                  type="number"
                  disabled={!bp.busComp.enabled}
                  min={BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.min}
                  max={BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.max}
                  step={0.5}
                  value={bp.busComp.thresholdDb}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      busComp: { ...prev.busComp, thresholdDb: e.target.value },
                    }))
                  }
                />
                <span className="text-[12px] text-muted">
                  dBFS ({BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.min} to {BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS.max})
                </span>
              </div>
              <SettingsFieldError
                path="broadcastProcessing.busComp.thresholdDb"
                errors={fieldErrors}
                id={busThresholdAria.errorProps.id}
              />
            </div>

            <div className="field">
              <Label {...busRatioAria.labelProps}>Ratio</Label>
              <div className="flex items-center gap-2">
                <Input
                  {...busRatioAria.controlProps}
                  className="mono-num w-24"
                  type="number"
                  disabled={!bp.busComp.enabled}
                  min={BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.min}
                  max={BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.max}
                  step={0.1}
                  value={bp.busComp.ratio}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      busComp: { ...prev.busComp, ratio: e.target.value },
                    }))
                  }
                />
                <span className="text-[12px] text-muted">
                  :1 ({BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.min} to {BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS.max})
                </span>
              </div>
              <SettingsFieldError
                path="broadcastProcessing.busComp.ratio"
                errors={fieldErrors}
                id={busRatioAria.errorProps.id}
              />
            </div>

            <div className="field">
              <Label {...busAttackAria.labelProps}>Attack</Label>
              <div className="flex items-center gap-2">
                <Input
                  {...busAttackAria.controlProps}
                  className="mono-num w-24"
                  type="number"
                  disabled={!bp.busComp.enabled}
                  min={BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.min}
                  max={BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.max}
                  step={1}
                  value={bp.busComp.attackMs}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      busComp: { ...prev.busComp, attackMs: e.target.value },
                    }))
                  }
                />
                <span className="text-[12px] text-muted">
                  ms ({BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.min} to {BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS.max})
                </span>
              </div>
              <SettingsFieldError
                path="broadcastProcessing.busComp.attackMs"
                errors={fieldErrors}
                id={busAttackAria.errorProps.id}
              />
            </div>

            <div className="field">
              <Label {...busReleaseAria.labelProps}>Release</Label>
              <div className="flex items-center gap-2">
                <Input
                  {...busReleaseAria.controlProps}
                  className="mono-num w-24"
                  type="number"
                  disabled={!bp.busComp.enabled}
                  min={BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.min}
                  max={BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.max}
                  step={10}
                  value={bp.busComp.releaseMs}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      busComp: { ...prev.busComp, releaseMs: e.target.value },
                    }))
                  }
                />
                <span className="text-[12px] text-muted">
                  ms ({BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.min} to {BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS.max})
                </span>
              </div>
              <SettingsFieldError
                path="broadcastProcessing.busComp.releaseMs"
                errors={fieldErrors}
                id={busReleaseAria.errorProps.id}
              />
            </div>

            <div className="field">
              <Label {...busGainAria.labelProps}>Makeup gain</Label>
              <div className="flex items-center gap-2">
                <Input
                  {...busGainAria.controlProps}
                  className="mono-num w-24"
                  type="number"
                  disabled={!bp.busComp.enabled}
                  min={BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.min}
                  max={BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.max}
                  step={0.5}
                  value={bp.busComp.gainDb}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    updateStage(prev => ({
                      ...prev,
                      busComp: { ...prev.busComp, gainDb: e.target.value },
                    }))
                  }
                />
                <span className="text-[12px] text-muted">
                  dB ({BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.min} to +{BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS.max})
                </span>
              </div>
              <SettingsFieldError
                path="broadcastProcessing.busComp.gainDb"
                errors={fieldErrors}
                id={busGainAria.errorProps.id}
              />
            </div>
          </div>
        </div>

        {/* Stage 4: Safety Limiter Ceiling */}
        <div className="grid gap-2 border-t border-[var(--separator-soft)] pt-3">
          <div className="field">
            <div className="flex items-center gap-2">
              <Label {...limiterAria.labelProps}>Safety limiter ceiling</Label>
              <Pill tone="ink">restart required</Pill>
              <Pill>always on</Pill>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="range"
                min={BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min}
                max={BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max}
                step={0.1}
                value={clampSliderValue(
                  bp.limiterCeilingDb,
                  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min,
                  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max,
                  -1,
                )}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  updateStage(prev => ({ ...prev, limiterCeilingDb: e.target.value }))
                }
                aria-label="Safety limiter ceiling slider"
                className="w-48 accent-[var(--accent)]"
              />
              <Input
                {...limiterAria.controlProps}
                className="mono-num w-24"
                type="number"
                min={BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min}
                max={BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max}
                step={0.1}
                value={bp.limiterCeilingDb}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  updateStage(prev => ({ ...prev, limiterCeilingDb: e.target.value }))
                }
              />
              <span className="text-[12px] text-muted">
                dBFS ({BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.min} to {BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS.max})
              </span>
            </div>
            <SettingsFieldError
              path="broadcastProcessing.limiterCeilingDb"
              errors={fieldErrors}
              id={limiterAria.errorProps.id}
            />
            <div className="field-hint">
              The final brick-wall safety limiter runs after the idle gate and is always on so MP3, Opus, and AAC
              inter-sample peaks never clip listener decoders (default <code>−1.0 dBFS</code>).
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
