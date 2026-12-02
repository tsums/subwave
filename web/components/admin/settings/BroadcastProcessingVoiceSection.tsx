'use client';

import { useState } from 'react';
import { fieldAria } from '../../../lib/form';
import { Btn, Pill } from '../ui';
import {
  SettingsFieldError,
  type BroadcastProcessingVoiceForm,
  type SettingsFieldErrors,
} from './shared';
import {
  BROADCAST_PROCESSING_VOICE_NAMED_PRESETS,
  type BroadcastProcessingVoiceNamedPreset,
} from '../../../lib/schemas.generated';
import {
  BROADCAST_PROCESSING_VOICE_PRESET_META,
  resolveVoiceProcessingPresetLabel,
  type PartialBroadcastProcessingConfig,
} from './broadcast-processing';
import { PresetTileButton } from './BroadcastProcessingPresets';
import {
  NumberStageField,
  ToggleStageHeader,
  VOICE_COMP_FIELDS,
} from './BroadcastProcessingStages';

interface BroadcastProcessingVoiceSectionProps {
  voice: BroadcastProcessingVoiceForm;
  saved?: PartialBroadcastProcessingConfig;
  fieldErrors: SettingsFieldErrors;
  onSelectVoicePreset: (preset: BroadcastProcessingVoiceNamedPreset) => void;
  onUpdateVoice: (updater: (prev: BroadcastProcessingVoiceForm) => BroadcastProcessingVoiceForm) => void;
}

export function BroadcastProcessingVoiceSection({
  voice,
  saved,
  fieldErrors,
  onSelectVoicePreset,
  onUpdateVoice,
}: BroadcastProcessingVoiceSectionProps) {
  const [voiceControlsOpen, setVoiceControlsOpen] = useState(false);

  const voicePresetMessage = fieldErrors['broadcastProcessing.voice.preset'];
  const voicePresetAria = fieldAria(
    'bp-voice-preset',
    voicePresetMessage ? { message: voicePresetMessage } : undefined,
    { hasDescription: true },
  );

  const activeVoicePresetMeta = BROADCAST_PROCESSING_VOICE_PRESET_META[voice.preset];
  const savedVoiceLabel = resolveVoiceProcessingPresetLabel(saved?.voice?.preset);
  const hasVoiceFieldError = Object.keys(fieldErrors).some(k => k.startsWith('broadcastProcessing.voice.'));
  const showVoiceControls = voiceControlsOpen || voice.preset === 'custom' || hasVoiceFieldError;

  return (
    <div className="grid gap-3 border-t border-[var(--separator-strong)] pt-4">
      <div className="field" data-invalid={voicePresetAria.invalid || undefined}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div {...voicePresetAria.labelledByProps} className="text-[13px] font-bold">
              DJ voice processing
            </div>
            {voice.preset === 'custom' && <Pill tone="accent" dot>Custom</Pill>}
            <span className="text-[12px] text-muted">
              saved: {savedVoiceLabel}
            </span>
          </div>
          {voice.preset !== 'default' && (
            <Btn sm onClick={() => onSelectVoicePreset('default')}>Reset to Standard</Btn>
          )}
        </div>

        <div role="group" {...voicePresetAria.groupProps} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {BROADCAST_PROCESSING_VOICE_NAMED_PRESETS.map(id => {
            const meta = BROADCAST_PROCESSING_VOICE_PRESET_META[id];
            return (
              <PresetTileButton
                key={id}
                label={meta.label}
                tag={meta.tag}
                active={voice.preset === id}
                onClick={() => onSelectVoicePreset(id)}
              />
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
            enabled={voice.enabled}
            errorPath="broadcastProcessing.voice.enabled"
            fieldErrors={fieldErrors}
            onChange={enabled => onUpdateVoice(prev => ({ ...prev, enabled }))}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {VOICE_COMP_FIELDS.map(spec => (
              <NumberStageField
                key={spec.key}
                id={spec.id}
                label={spec.label}
                value={voice[spec.key]}
                min={spec.bounds.min}
                max={spec.bounds.max}
                step={spec.step}
                unitLabel={spec.unitLabel}
                errorPath={`broadcastProcessing.voice.${spec.key}`}
                fieldErrors={fieldErrors}
                onChange={v => onUpdateVoice(prev => ({ ...prev, [spec.key]: v }))}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
