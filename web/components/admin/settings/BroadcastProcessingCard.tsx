'use client';

import type { ChangeEvent, ReactNode } from 'react';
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
  BROADCAST_PROCESSING_NAMED_PRESETS,
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  matchBroadcastProcessingPreset,
  type BroadcastProcessingNamedPreset,
  type BroadcastProcessingPreset,
} from '../../../lib/schemas.generated';

export interface BroadcastProcessingPresetMeta {
  id: BroadcastProcessingPreset;
  label: string;
  tag: string;
  description: string;
}

export const BROADCAST_PROCESSING_PRESET_META: Readonly<
  Record<BroadcastProcessingPreset, BroadcastProcessingPresetMeta>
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

function isNamedPreset(preset: BroadcastProcessingPreset): preset is BroadcastProcessingNamedPreset {
  return preset !== 'custom';
}

function parseStrictFinite(raw: string): number | null {
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** Populate all individual stage controls when a named preset is chosen. */
export function applyBroadcastProcessingPreset(
  current: BroadcastProcessingForm,
  preset: BroadcastProcessingPreset,
): BroadcastProcessingForm {
  if (!isNamedPreset(preset)) return { ...current, preset: 'custom' };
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
  });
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

  const updateStage = (updater: (prev: BroadcastProcessingForm) => BroadcastProcessingForm) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: updateBroadcastProcessingForm(f.broadcastProcessing, updater),
    }));
  };

  const selectPreset = (preset: BroadcastProcessingNamedPreset) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: applyBroadcastProcessingPreset(f.broadcastProcessing, preset),
    }));
  };

  const presetMessage = fieldErrors['broadcastProcessing.preset'];
  const presetAria = fieldAria(
    'bp-preset',
    presetMessage ? { message: presetMessage } : undefined,
    { hasDescription: true },
  );

  const activePresetMeta = BROADCAST_PROCESSING_PRESET_META[bp.preset];
  const savedPresetId = (saved?.preset && saved.preset in BROADCAST_PROCESSING_PRESET_META
    ? saved.preset
    : 'off') as BroadcastProcessingPreset;

  const stereoVal = parseStrictFinite(bp.stereoWidth);
  const signalStages = [
    { num: '01', label: 'WIDENER', active: stereoVal !== null && stereoVal !== 0 },
    { num: '02', label: 'MULTIBAND', active: bp.multiband.enabled },
    { num: '03', label: 'BUS GLUE', active: bp.busComp.enabled },
    { num: '04', label: 'LIMITER', active: true },
  ] as const;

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
      sub="stereo widener, 3-band multiband, bus glue and safety limiter"
      right={<Pill tone="ink">restart required</Pill>}
    >
      <div className="grid gap-4">
        {/* Signal chain topology strip */}
        <div
          aria-label="Broadcast signal chain"
          className="flex flex-wrap items-center gap-1.5 border border-[var(--separator-strong)] bg-[var(--ink-softer)] px-2.5 py-2"
        >
          {signalStages.map((stage, i) => (
            <div key={stage.num} className="inline-flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true" className="text-[11px] text-muted">→</span>}
              <span
                className={cn(
                  'inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.12em] uppercase',
                  stage.active
                    ? 'border-ink bg-ink text-bg'
                    : 'border-[var(--separator-strong)] text-muted opacity-60',
                )}
              >
                <span>{stage.num}</span>
                <span>{stage.label}</span>
              </span>
            </div>
          ))}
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
                saved: {BROADCAST_PROCESSING_PRESET_META[savedPresetId].label}
              </span>
            </div>
            {bp.preset !== 'off' && (
              <Btn sm onClick={() => selectPreset('off')}>Reset to Transparent</Btn>
            )}
          </div>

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

          <SettingsFieldError path="broadcastProcessing.preset" errors={fieldErrors} {...presetAria.errorProps} />
          <div {...presetAria.descriptionProps} className="field-hint">
            {activePresetMeta.description}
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
            hint="3-band compressor (low <200 Hz, mid 200–3000 Hz, high >3000 Hz) on the main bus before the idle gate. Off bypasses completely."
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
            hint="Broadband glue compressor on the full broadcast bus (music and voice) after multiband, before the idle gate. Off bypasses completely."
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
      </div>
    </Card>
  );
}
