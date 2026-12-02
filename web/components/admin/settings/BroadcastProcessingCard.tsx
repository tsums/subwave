'use client';

import { fieldAria } from '../../../lib/form';
import { Card, Pill, Seg } from '../ui';
import {
  SettingsFieldError,
  type BroadcastProcessingForm,
  type BroadcastProcessingVoiceForm,
  type FormState,
  type FormUpdater,
  type SettingsFieldErrors,
} from './shared';
import {
  BROADCAST_PROCESSING_LIMITER_CEILING_BOUNDS,
  BROADCAST_PROCESSING_MULTIBAND_DRIVE_BOUNDS,
  BROADCAST_PROCESSING_STEREO_WIDTH_BOUNDS,
  type BroadcastProcessingPreset,
  type BroadcastProcessingScope,
  type BroadcastProcessingVoiceNamedPreset,
} from '../../../lib/schemas.generated';
import {
  applyBroadcastProcessingPreset,
  applyVoiceProcessingPreset,
  clampSliderValue,
  deleteCustomBroadcastProcessingPreset,
  findInvalidBusStageGroups,
  fmtBound,
  formatLimiterText,
  formatSignedDb,
  formatStereoWidthText,
  updateBroadcastProcessingForm,
  updateVoiceProcessingForm,
  type PartialBroadcastProcessingConfig,
} from './broadcast-processing';
import { BroadcastProcessingPresets } from './BroadcastProcessingPresets';
import {
  BUS_COMP_FIELDS,
  MULTIBAND_GAIN_FIELDS,
  NumberStageField,
  SignalChainStrip,
  SliderStageField,
  ToggleStageHeader,
} from './BroadcastProcessingStages';
import { BroadcastProcessingVoiceSection } from './BroadcastProcessingVoiceSection';

interface BroadcastProcessingCardProps {
  form: FormState;
  setForm: FormUpdater;
  saved?: PartialBroadcastProcessingConfig;
  fieldErrors: SettingsFieldErrors;
  dynamicEnabled?: boolean;
}

export function BroadcastProcessingCard({
  form,
  setForm,
  saved,
  fieldErrors,
  dynamicEnabled = false,
}: BroadcastProcessingCardProps) {
  const bp = form.broadcastProcessing;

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

  const saveCustomPreset = (nextForm: BroadcastProcessingForm) => {
    setForm(f => ({ ...f, broadcastProcessing: nextForm }));
  };

  const deleteCustomPreset = (id: string) => {
    setForm(f => ({
      ...f,
      broadcastProcessing: deleteCustomBroadcastProcessingPreset(f.broadcastProcessing, id),
    }));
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

  const errorKeys = Object.keys(fieldErrors);
  const hasMultibandFieldError = errorKeys.some(
    k => k.startsWith('broadcastProcessing.multiband.') && k !== 'broadcastProcessing.multiband.enabled',
  );
  const hasBusCompFieldError = errorKeys.some(
    k => k.startsWith('broadcastProcessing.busComp.') && k !== 'broadcastProcessing.busComp.enabled',
  );
  const invalidStages = findInvalidBusStageGroups(bp);
  const showMultibandControls = bp.multiband.enabled || hasMultibandFieldError || invalidStages.multiband;
  const showBusCompControls = bp.busComp.enabled || hasBusCompFieldError || invalidStages.busComp;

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
      right={
        dynamicEnabled
          ? <Pill tone="accent" dot>live switching active</Pill>
          : <Pill tone="ink">restart required</Pill>
      }
    >
      <div className="grid gap-4">
        <SignalChainStrip bp={bp} />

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
                {dynamicEnabled && ' Changing processing scope still requires a mixer restart.'}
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

        <BroadcastProcessingPresets
          bp={bp}
          saved={saved}
          fieldErrors={fieldErrors}
          onSelectPreset={selectPreset}
          onSaveCustomPreset={saveCustomPreset}
          onDeleteCustomPreset={deleteCustomPreset}
        />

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

          {showMultibandControls && (
            <div className="grid gap-3 border-l-2 border-[var(--separator-soft)] pl-3">
              {!bp.multiband.enabled && (
                <div role="alert" className="text-[12px] text-[var(--danger)]">
                  Multiband is off, but one or more fields below hold invalid values — fix them before saving.
                </div>
              )}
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

          {showBusCompControls && (
            <div className="grid gap-3 border-l-2 border-[var(--separator-soft)] pl-3">
              {!bp.busComp.enabled && (
                <div role="alert" className="text-[12px] text-[var(--danger)]">
                  Bus glue is off, but one or more fields below hold invalid values — fix them before saving.
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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

        <BroadcastProcessingVoiceSection
          voice={bp.voice}
          saved={saved}
          fieldErrors={fieldErrors}
          onSelectVoicePreset={selectVoicePreset}
          onUpdateVoice={updateVoice}
        />
      </div>
    </Card>
  );
}
