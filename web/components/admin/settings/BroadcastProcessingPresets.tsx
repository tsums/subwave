'use client';

import { useEffect, useRef, useState, type ChangeEvent, type Ref } from 'react';
import { cn } from '../../../lib/cn';
import { fieldAria } from '../../../lib/form';
import { Input } from '../../ui/input';
import { Btn, Pill } from '../ui';
import {
  SettingsFieldError,
  type BroadcastProcessingForm,
  type SettingsFieldErrors,
} from './shared';
import {
  BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX,
  BROADCAST_PROCESSING_CUSTOM_PRESET_NAME_MAX,
  BROADCAST_PROCESSING_NAMED_PRESETS,
  isCustomBroadcastProcessingPresetId,
  type BroadcastProcessingPreset,
} from '../../../lib/schemas.generated';
import {
  BROADCAST_PROCESSING_PRESET_META,
  findInvalidBusStageGroups,
  formatCustomPresetTag,
  isNamedBroadcastProcessingPreset,
  parseBusStageValues,
  resolveBroadcastProcessingPresetLabel,
  saveCustomBroadcastProcessingPreset,
  type PartialBroadcastProcessingConfig,
} from './broadcast-processing';

export function PresetTileButton({
  label,
  tag,
  badge,
  active,
  onClick,
  className,
  ref,
}: {
  label: string;
  tag: string;
  badge?: string;
  active: boolean;
  onClick: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex flex-col items-start gap-0.5 border border-ink px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
        active
          ? 'bg-ink text-bg'
          : 'bg-[var(--card-bg)] text-ink hover:bg-[var(--ink-soft)]',
        className,
      )}
    >
      <span className="flex max-w-full items-center gap-1.5 text-[12px] leading-tight font-bold">
        <span className="truncate">{label}</span>
        {badge && (
          <span
            className={cn(
              'flex-none font-mono text-[9px] font-normal tracking-[0.06em] uppercase',
              active ? 'opacity-75' : 'text-muted',
            )}
          >
            {badge}
          </span>
        )}
      </span>
      <span className={cn('font-mono text-[10px] tracking-[0.04em]', active ? 'opacity-80' : 'text-muted')}>
        {tag}
      </span>
    </button>
  );
}

interface BroadcastProcessingPresetsProps {
  bp: BroadcastProcessingForm;
  saved?: PartialBroadcastProcessingConfig;
  fieldErrors: SettingsFieldErrors;
  onSelectPreset: (preset: BroadcastProcessingPreset) => void;
  onSaveCustomPreset: (nextForm: BroadcastProcessingForm) => void;
  onDeleteCustomPreset: (id: string) => void;
}

export function BroadcastProcessingPresets({
  bp,
  saved,
  fieldErrors,
  onSelectPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
}: BroadcastProcessingPresetsProps) {
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [savePresetName, setSavePresetName] = useState('');
  const [savePresetError, setSavePresetError] = useState<string | null>(null);

  const savePresetBtnRef = useRef<HTMLButtonElement | null>(null);
  const customTileRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const pendingFocusTargetRef = useRef<string | 'save-button' | null>(null);

  const canSavePreset = parseBusStageValues(bp) !== null;
  const invalidStages = findInvalidBusStageGroups(bp);
  const customPresetsFull = bp.customPresets.length >= BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX;

  // Clear stale save-preset validation error when stage values are edited or become valid.
  useEffect(() => {
    setSavePresetError(null);
  }, [
    canSavePreset,
    bp.stereoWidth,
    bp.limiterCeilingDb,
    bp.multiband.enabled,
    bp.multiband.drive,
    bp.multiband.lowGainDb,
    bp.multiband.midGainDb,
    bp.multiband.highGainDb,
    bp.busComp.enabled,
    bp.busComp.thresholdDb,
    bp.busComp.ratio,
    bp.busComp.attackMs,
    bp.busComp.releaseMs,
    bp.busComp.gainDb,
  ]);

  // Restore keyboard focus after deleting a custom preset so focus never drops to document.body.
  useEffect(() => {
    const target = pendingFocusTargetRef.current;
    if (!target) return;
    pendingFocusTargetRef.current = null;
    if (target === 'save-button') {
      savePresetBtnRef.current?.focus();
      return;
    }
    const tileEl = customTileRefs.current.get(target);
    if (tileEl) {
      tileEl.focus();
    } else {
      savePresetBtnRef.current?.focus();
    }
  }, [bp.customPresets]);

  const handleSaveCustomPreset = () => {
    const result = saveCustomBroadcastProcessingPreset(bp, savePresetName);
    if ('error' in result) {
      setSavePresetError(result.error);
      return;
    }
    onSaveCustomPreset(result.form);
    setSavePresetOpen(false);
    setSavePresetName('');
    setSavePresetError(null);
  };

  const handleDeleteCustomPreset = (id: string, index: number) => {
    const nextPreset = bp.customPresets[index + 1] ?? bp.customPresets[index - 1] ?? null;
    pendingFocusTargetRef.current = nextPreset ? nextPreset.id : 'save-button';
    onDeleteCustomPreset(id);
  };

  const presetMessage = fieldErrors['broadcastProcessing.preset'];
  const presetAria = fieldAria(
    'bp-preset',
    presetMessage ? { message: presetMessage } : undefined,
    { hasDescription: true },
  );

  const activeCustomPreset = isCustomBroadcastProcessingPresetId(bp.preset)
    ? bp.customPresets.find(cp => cp.id === bp.preset) ?? null
    : null;
  const activePresetDescription = activeCustomPreset
    ? `Saved custom preset “${activeCustomPreset.name}” (${formatCustomPresetTag(activeCustomPreset)}). Adjust any stage below to diverge.`
    : isNamedBroadcastProcessingPreset(bp.preset)
      ? BROADCAST_PROCESSING_PRESET_META[bp.preset].description
      : BROADCAST_PROCESSING_PRESET_META.custom.description;
  const savedPresetLabel = resolveBroadcastProcessingPresetLabel(
    saved?.preset,
    saved?.customPresets ?? bp.customPresets,
  );

  const invalidDisabledStages: string[] = [];
  if (!bp.multiband.enabled && invalidStages.multiband) invalidDisabledStages.push('Multiband');
  if (!bp.busComp.enabled && invalidStages.busComp) invalidDisabledStages.push('Bus glue');

  const savePresetTitle = customPresetsFull
    ? `Maximum of ${BROADCAST_PROCESSING_CUSTOM_PRESETS_MAX} custom presets reached`
    : !canSavePreset
      ? invalidDisabledStages.length > 0
        ? `${invalidDisabledStages.join(' and ')} ${invalidDisabledStages.length === 1 ? 'is' : 'are'} off but ${invalidDisabledStages.length === 1 ? 'holds' : 'hold'} invalid values — fix them to save a preset`
        : 'Enter valid in-range stage values to save a preset'
      : 'Save current stage settings as a reusable custom preset';

  return (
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
            ref={savePresetBtnRef}
            sm
            type="button"
            disabled={customPresetsFull || !canSavePreset}
            onClick={() => {
              setSavePresetOpen(o => !o);
              setSavePresetError(null);
            }}
            title={savePresetTitle}
          >
            Save as preset…
          </Btn>
          {bp.preset !== 'off' && (
            <Btn sm onClick={() => onSelectPreset('off')}>Reset to Transparent</Btn>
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
          return (
            <PresetTileButton
              key={id}
              label={meta.label}
              tag={meta.tag}
              active={bp.preset === id}
              onClick={() => onSelectPreset(id)}
            />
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
            {bp.customPresets.map((cp, index) => {
              const active = bp.preset === cp.id;
              return (
                <div key={cp.id} className="relative flex">
                  <PresetTileButton
                    ref={el => {
                      if (el) customTileRefs.current.set(cp.id, el);
                      else customTileRefs.current.delete(cp.id);
                    }}
                    label={cp.name}
                    badge="custom"
                    tag={formatCustomPresetTag(cp)}
                    active={active}
                    onClick={() => onSelectPreset(cp.id)}
                    className="min-w-0 flex-1 pr-9"
                  />
                  <button
                    type="button"
                    aria-label={`Delete preset ${cp.name}`}
                    title={`Delete preset ${cp.name}`}
                    onClick={() => handleDeleteCustomPreset(cp.id, index)}
                    className={cn(
                      'absolute top-1 right-1 flex size-6 items-center justify-center text-[14px] leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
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
  );
}
