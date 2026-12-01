// Live per-show broadcast audio processing sync.
//
// Writes ${STATE_DIR}/liquidsoap_broadcast_processing.txt for the on-air show
// (session.onAirShow()) and, when dynamic_enabled is active, sends
// `processing.reload` over Liquidsoap telnet so radio.liq updates its live DSP
// refs without restarting.
//
// Idempotent on the exact formatted content string (unless forceReload: true or
// after a mixer restart clears lastWritten), mirroring jingle-show-sync.ts.

import * as session from './session.js';
import * as settings from '../settings.js';
import { onCacheChange } from '../settings/store.js';
import { writeFileAtomic } from '../util/atomic-file.js';
import {
  LIQ_BROADCAST_PROCESSING_PATH,
  formatBroadcastProcessingFile,
} from '../settings/liquidsoap.js';
import {
  onMixerRestart,
  reloadBroadcastProcessing,
} from './liquidsoap-control.js';

export type ProcessingReloadResult = 'ok' | 'static' | 'failed';

let lastWritten: string | null = null;
let log: (line: string) => void = () => {};
let started = false;
let reloadFn: () => Promise<ProcessingReloadResult> = reloadBroadcastProcessing;

async function apply(
  reason: string,
  opts: { forceReload?: boolean } = {},
): Promise<boolean> {
  try {
    const s = settings.get();
    const show = session.onAirShow();
    const effective = settings.effectiveBroadcastProcessing(show, s);
    const dynamicEnabled = settings.hasAnyShowProcessingOverride(s);
    const content = formatBroadcastProcessingFile(effective, { dynamicEnabled });

    if (!opts.forceReload && content === lastWritten) return false;

    await writeFileAtomic(LIQ_BROADCAST_PROCESSING_PATH, content);
    lastWritten = content;

    if (dynamicEnabled) {
      const outcome = await reloadFn();
      log(
        `[processing] synced broadcast processing (${reason}): preset=${effective.preset} voice=${effective.voice.preset} reload=${outcome}`,
      );
    }
    return true;
  } catch (err) {
    log(`[processing] broadcast processing sync failed (${reason}): ${(err as Error).message}`);
    return false;
  }
}

// Boot, after session.recover: write the handoff file for the recovered on-air
// show and reload the mixer if dynamic mode is active.
export function initProcessingShowSync(): Promise<boolean> {
  return apply('boot');
}

export function startProcessingShowSync(
  opts: { log?: (line: string) => void } = {},
): void {
  if (opts.log) log = opts.log;
  if (started) return;
  started = true;
  session.onRoll(() => {
    void apply('show roll');
  });
  onCacheChange(() => {
    void apply('settings');
  });
  onMixerRestart(() => {
    lastWritten = null;
    void apply('mixer restart');
  });
}

export function syncProcessingShow(
  reason: string,
  opts?: { forceReload?: boolean },
): Promise<boolean> {
  return apply(reason, opts);
}

// Tests only.
export function _resetForTests(opts?: {
  reload?: () => Promise<ProcessingReloadResult>;
  log?: (line: string) => void;
}): void {
  lastWritten = null;
  reloadFn = opts?.reload ?? reloadBroadcastProcessing;
  log = opts?.log ?? (() => {});
}
