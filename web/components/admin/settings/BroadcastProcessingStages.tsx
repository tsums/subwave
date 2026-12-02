'use client';

import type { ChangeEvent, ReactNode } from 'react';
import { cn } from '../../../lib/cn';
import { fieldAria } from '../../../lib/form';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Seg } from '../ui';
import {
  SettingsFieldError,
  settingsFieldAria,
  type BroadcastProcessingBusCompForm,
  type BroadcastProcessingForm,
  type BroadcastProcessingMultibandForm,
  type BroadcastProcessingVoiceForm,
  type SettingsFieldErrors,
} from './shared';
import {
  BROADCAST_PROCESSING_BUS_COMP_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_GAIN_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RATIO_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_BUS_COMP_THRESHOLD_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_ATTACK_BOUNDS,
  BROADCAST_PROCESSING_VOICE_GAIN_BOUNDS,
  BROADCAST_PROCESSING_VOICE_MAKEUP_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RATIO_BOUNDS,
  BROADCAST_PROCESSING_VOICE_RELEASE_BOUNDS,
  BROADCAST_PROCESSING_VOICE_THRESHOLD_BOUNDS,
} from '../../../lib/schemas.generated';
import { clampSliderValue, fmtBound, parseStrictFinite } from './broadcast-processing';

export type MultibandGainKey = Exclude<keyof BroadcastProcessingMultibandForm, 'enabled' | 'drive'>;
export type BusCompNumKey = Exclude<keyof BroadcastProcessingBusCompForm, 'enabled'>;
export type VoiceNumKey = Exclude<keyof BroadcastProcessingVoiceForm, 'preset' | 'enabled'>;

export const MULTIBAND_GAIN_FIELDS: ReadonlyArray<{
  key: MultibandGainKey;
  id: string;
  label: string;
  bounds: { min: number; max: number };
}> = [
  { key: 'lowGainDb', id: 'bp-mb-low', label: 'Low gain', bounds: BROADCAST_PROCESSING_MULTIBAND_LOW_GAIN_BOUNDS },
  { key: 'midGainDb', id: 'bp-mb-mid', label: 'Mid gain', bounds: BROADCAST_PROCESSING_MULTIBAND_MID_GAIN_BOUNDS },
  { key: 'highGainDb', id: 'bp-mb-high', label: 'High gain', bounds: BROADCAST_PROCESSING_MULTIBAND_HIGH_GAIN_BOUNDS },
];

export const BUS_COMP_FIELDS: ReadonlyArray<{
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

export const VOICE_COMP_FIELDS: ReadonlyArray<{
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

export function SliderStageField({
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

export function NumberStageField({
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

export function ToggleStageHeader({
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

export function SignalChainStrip({ bp }: { bp: BroadcastProcessingForm }) {
  const stereoVal = parseStrictFinite(bp.stereoWidth);
  const widenerNode = { kind: 'stage' as const, num: '01', label: 'WIDENER', active: stereoVal !== null && stereoVal !== 0 };
  const multibandNode = { kind: 'stage' as const, num: '02', label: 'MULTIBAND', active: bp.multiband.enabled };
  const busGlueNode = { kind: 'stage' as const, num: '03', label: 'BUS GLUE', active: bp.busComp.enabled };
  const limiterNode = { kind: 'stage' as const, num: '04', label: 'LIMITER', active: true };
  const duckVoiceNode = { kind: 'duck' as const, key: 'duck-voice', voiceActive: bp.voice.enabled };

  const signalNodes = bp.scope === 'music'
    ? [widenerNode, multibandNode, busGlueNode, duckVoiceNode, limiterNode]
    : [widenerNode, duckVoiceNode, multibandNode, busGlueNode, limiterNode];

  return (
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
  );
}
