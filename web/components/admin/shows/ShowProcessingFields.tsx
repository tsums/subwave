'use client';

import { useId } from 'react';
import { useController, type Control } from 'react-hook-form';
import { fieldAria } from '@/lib/form';
import { FieldDescription, FieldError } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BROADCAST_PROCESSING_NAMED_PRESETS,
  BROADCAST_PROCESSING_VOICE_NAMED_PRESETS,
  type BroadcastProcessingVoiceNamedPreset,
} from '@/lib/schemas.generated';
import {
  BROADCAST_PROCESSING_PRESET_META,
  BROADCAST_PROCESSING_VOICE_PRESET_META,
  resolveBroadcastProcessingPresetLabel,
  resolveVoiceProcessingPresetLabel,
  type PartialBroadcastProcessingConfig,
} from '../settings/broadcast-processing';
import { INHERIT_SENTINEL, type ShowsFormValues } from './types';

export type StationBroadcastProcessing = PartialBroadcastProcessingConfig | undefined;

/** Options for a show's broadcast audio processing override select. */
export function showAudioPresetOptions(
  currentValue: string | null,
  stationBp?: StationBroadcastProcessing,
): Array<{ value: string; label: string }> {
  const customPresets = stationBp?.customPresets ?? [];
  const stationLabel = resolveBroadcastProcessingPresetLabel(stationBp?.preset, customPresets);
  const options: Array<{ value: string; label: string }> = [
    { value: INHERIT_SENTINEL, label: `Station default (${stationLabel})` },
    ...BROADCAST_PROCESSING_NAMED_PRESETS.map(id => ({
      value: id,
      label: BROADCAST_PROCESSING_PRESET_META[id].label,
    })),
    ...customPresets.map(cp => ({
      value: cp.id,
      label: `${cp.name} (custom)`,
    })),
  ];
  if (
    currentValue
    && !(BROADCAST_PROCESSING_NAMED_PRESETS as readonly string[]).includes(currentValue)
    && !customPresets.some(cp => cp.id === currentValue)
  ) {
    options.push({
      value: currentValue,
      label: `${currentValue} (deleted — inherits station default)`,
    });
  }
  return options;
}

/** Options for a show's DJ voice processing override select. */
export function showVoicePresetOptions(
  stationBp?: StationBroadcastProcessing,
): Array<{ value: string; label: string }> {
  const stationLabel = resolveVoiceProcessingPresetLabel(stationBp?.voice?.preset);
  return [
    { value: INHERIT_SENTINEL, label: `Station default (${stationLabel})` },
    ...BROADCAST_PROCESSING_VOICE_NAMED_PRESETS.map(id => ({
      value: id,
      label: BROADCAST_PROCESSING_VOICE_PRESET_META[id].label,
    })),
  ];
}

/** Per-show broadcast audio processing and DJ voice preset overrides (Imaging section). */
export function ShowProcessingFields({
  control,
  index,
  stationBroadcastProcessing,
}: {
  control: Control<ShowsFormValues>;
  index: number;
  stationBroadcastProcessing?: StationBroadcastProcessing;
}) {
  const uid = useId();
  const audioName = `shows.${index}.broadcastProcessingPreset` as `shows.${number}.broadcastProcessingPreset`;
  const voiceName = `shows.${index}.voiceProcessingPreset` as `shows.${number}.voiceProcessingPreset`;
  const audioCtl = useController({ control, name: audioName });
  const voiceCtl = useController({ control, name: voiceName });
  const audioAria = fieldAria(`${uid}-${audioName}`, audioCtl.fieldState.error, { hasDescription: true });
  const voiceAria = fieldAria(`${uid}-${voiceName}`, voiceCtl.fieldState.error, { hasDescription: true });
  const audioOptions = showAudioPresetOptions(audioCtl.field.value ?? null, stationBroadcastProcessing);
  const voiceOptions = showVoicePresetOptions(stationBroadcastProcessing);

  return (
    <div className="grid items-start gap-6 border-t border-separator-strong pt-5 xl:grid-cols-2">
      <div className="field" data-invalid={audioAria.invalid || undefined}>
        <Label {...audioAria.labelProps}>audio processing preset</Label>
        <Select
          value={audioCtl.field.value ?? INHERIT_SENTINEL}
          onValueChange={val => audioCtl.field.onChange(val === INHERIT_SENTINEL ? null : val)}
        >
          <SelectTrigger
            {...audioAria.controlProps}
            onBlur={audioCtl.field.onBlur}
            ref={audioCtl.field.ref}
            aria-label="Audio processing preset"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {audioOptions.map(opt => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription {...audioAria.descriptionProps}>
          Override the station&apos;s broadcast audio processing preset while this show airs. Enabling per-show
          processing for the first time requires a one-time mixer restart.
        </FieldDescription>
        <FieldError
          {...audioAria.errorProps}
          errors={audioCtl.fieldState.error ? [audioCtl.fieldState.error] : undefined}
        />
      </div>

      <div className="field" data-invalid={voiceAria.invalid || undefined}>
        <Label {...voiceAria.labelProps}>DJ voice preset</Label>
        <Select
          value={voiceCtl.field.value ?? INHERIT_SENTINEL}
          onValueChange={val =>
            voiceCtl.field.onChange(
              val === INHERIT_SENTINEL ? null : (val as BroadcastProcessingVoiceNamedPreset),
            )
          }
        >
          <SelectTrigger
            {...voiceAria.controlProps}
            onBlur={voiceCtl.field.onBlur}
            ref={voiceCtl.field.ref}
            aria-label="DJ voice preset"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {voiceOptions.map(opt => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription {...voiceAria.descriptionProps}>
          Override the DJ voice compressor while this show airs, or inherit the station default.
        </FieldDescription>
        <FieldError
          {...voiceAria.errorProps}
          errors={voiceCtl.fieldState.error ? [voiceCtl.fieldState.error] : undefined}
        />
      </div>
    </div>
  );
}
