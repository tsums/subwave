// Live per-show broadcast audio processing sync.
//
// Single serialized owner of ${STATE_DIR}/liquidsoap_broadcast_processing.txt
// once started: writes the effective config for the on-air show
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
  setBroadcastProcessingWriter,
} from '../settings/liquidsoap.js';
import {
  onMixerRestart,
  reloadBroadcastProcessing,
} from './liquidsoap-control.js';

export type ProcessingReloadResult = 'ok' | 'static' | 'failed';

interface ApplyRequest {
  reason: string;
  forceReload: boolean;
  skipReload: boolean;
}

let lastWritten: string | null = null;
let generation = 0;
let log: (line: string) => void = () => {};
let started = false;
let reloadFn: () => Promise<ProcessingReloadResult> = reloadBroadcastProcessing;

// Single-flight coalescing queue: at most one runOnce() runs at a time so
// overlapping triggers (show roll + settings save, rapid saves, restart) never
// interleave writeFileAtomic and reloadFn().
let activeDrain: Promise<boolean> | null = null;
let pending: ApplyRequest | null = null;

async function runOnce(req: ApplyRequest): Promise<boolean> {
  const gen = generation;
  try {
    const s = settings.get();
    const show = session.onAirShow();
    const effective = settings.effectiveBroadcastProcessing(show, s);
    const dynamicEnabled = settings.hasAnyShowProcessingOverride(s);
    const content = formatBroadcastProcessingFile(effective, { dynamicEnabled });

    if (!req.forceReload && content === lastWritten) return false;

    await writeFileAtomic(LIQ_BROADCAST_PROCESSING_PATH, content);

    if (dynamicEnabled && !req.skipReload) {
      const outcome = await reloadFn();
      log(
        `[processing] synced broadcast processing (${req.reason}): preset=${effective.preset} voice=${effective.voice.preset} reload=${outcome}`,
      );
      if (outcome === 'ok' && gen === generation) {
        lastWritten = content;
      }
      return outcome === 'ok';
    }

    if (!dynamicEnabled && gen === generation) {
      lastWritten = content;
    }
    return true;
  } catch (err) {
    log(`[processing] broadcast processing sync failed (${req.reason}): ${(err as Error).message}`);
    return false;
  }
}

function apply(
  reason: string,
  opts: { forceReload?: boolean; skipReload?: boolean } = {},
): Promise<boolean> {
  const req: ApplyRequest = {
    reason,
    forceReload: Boolean(opts.forceReload),
    skipReload: Boolean(opts.skipReload),
  };

  if (activeDrain) {
    pending = pending
      ? {
          reason: req.reason,
          forceReload: pending.forceReload || req.forceReload,
          // If any coalesced caller wants a telnet reload, do not skip it.
          skipReload: pending.skipReload && req.skipReload,
        }
      : req;
    return activeDrain;
  }

  const run = (async () => {
    let wroteAny = await runOnce(req);
    while (pending) {
      const next = pending;
      pending = null;
      const wroteNext = await runOnce(next);
      wroteAny = wroteAny || wroteNext;
    }
    return wroteAny;
  })().finally(() => {
    activeDrain = null;
  });

  activeDrain = run;
  return run;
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
  // Take single ownership of live LIQ_BROADCAST_PROCESSING_PATH writes so
  // writeLiquidsoapSettings() routes through this serialized on-air writer.
  setBroadcastProcessingWriter(async () => {
    await apply('settings');
  });
  session.onRoll(() => {
    void apply('show roll');
  });
  onCacheChange(() => {
    void apply('settings');
  });
  // onMixerRestart fires both as shutdown begins and when the telnet port
  // drops — refresh the handoff file for the restarting mixer without
  // telneting a dying/dead port, and clear lastWritten so the next live sync
  // after recovery always reloads cleanly.
  onMixerRestart(() => {
    generation += 1;
    lastWritten = null;
    void apply('mixer restart', { skipReload: true });
  });
}

export function syncProcessingShow(
  reason: string,
  opts?: { forceReload?: boolean; skipReload?: boolean },
): Promise<boolean> {
  return apply(reason, opts);
}

// Tests only.
export function _resetForTests(opts?: {
  reload?: () => Promise<ProcessingReloadResult>;
  log?: (line: string) => void;
}): void {
  generation += 1;
  lastWritten = null;
  pending = null;
  activeDrain = null;
  reloadFn = opts?.reload ?? reloadBroadcastProcessing;
  log = opts?.log ?? (() => {});
}
