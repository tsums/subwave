// Per-show broadcast audio processing overrides + startup-gated live switching
// (processing-show-sync.ts, persona.ts, routes/shows.ts, liquidsoap-control.ts).
//
// Run: `npm test -- processing-show-sync`.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { coldLoadSettings } from './test-utils/settings.js';
import { createTempDir } from './test-utils/temp-dir.js';
import type { BroadcastProcessingCustomPreset } from '../src/schemas/settings.js';

const stateRoot = createTempDir(path.join(tmpdir(), 'subwave-processing-show-sync-'));
process.env.STATE_DIR = stateRoot;
process.env.ADMIN_USER = 'test-admin';
process.env.ADMIN_PASS = 'test-pass';
// Fail fast on any background Subsonic probe triggered by scheduler.ts's onRoll listener.
process.env.NAVIDROME_URL = 'http://127.0.0.1:1';

// Start a local mock Liquidsoap telnet server BEFORE importing liquidsoap-control
// so HOST/PORT bind to it at module init time.
let telnetReply = 'OK';
const telnetCommands: string[] = [];
const telnetServer = net.createServer((sock) => {
  let buf = '';
  let handled = false;
  sock.on('data', (chunk) => {
    if (handled) return;
    buf += chunk.toString();
    if (buf.includes('\n')) {
      handled = true;
      const cmd = buf.split('\n')[0]!.trim();
      telnetCommands.push(cmd);
      if (!sock.writableEnded) {
        if (cmd === 'processing.reload') {
          sock.end(`${telnetReply}\r\nEND\r\n`);
        } else {
          sock.end('OK\r\nEND\r\n');
        }
      }
    }
  });
});
await new Promise<void>((resolve) => telnetServer.listen(0, '127.0.0.1', resolve));
telnetServer.unref();
const telnetPort = (telnetServer.address() as AddressInfo).port;
process.env.LIQUIDSOAP_HOST = '127.0.0.1';
process.env.LIQUIDSOAP_PORT = String(telnetPort);

const express = (await import('express')).default;
const settings = await import('../src/settings.js');
const { LIQ_BROADCAST_PROCESSING_PATH, formatBroadcastProcessingFile } = await import(
  '../src/settings/liquidsoap.js'
);
const {
  BROADCAST_PROCESSING_PRESETS,
  BROADCAST_PROCESSING_VOICE_PRESETS,
} = await import('../src/schemas/settings.js');
const { repairShowForLoad, showSchema } = await import('../src/schemas/show.js');
const { reloadBroadcastProcessing } = await import('../src/broadcast/liquidsoap-control.js');
const session = await import('../src/broadcast/session.js');
const processingSync = await import('../src/broadcast/processing-show-sync.js');
const { router: showsRouter } = await import('../src/routes/shows.js');

test.after(async () => {
  telnetServer.close();
});

const CUSTOM_VINYL: BroadcastProcessingCustomPreset = {
  id: 'custom:late-night-vinyl',
  name: 'Late Night Vinyl',
  stereoWidth: 0.14,
  multiband: {
    enabled: true,
    drive: 0.38,
    lowGainDb: 1.6,
    midGainDb: 0,
    highGainDb: -1.4,
  },
  busComp: {
    enabled: true,
    thresholdDb: -15,
    ratio: 2.1,
    attackMs: 24,
    releaseMs: 310,
    gainDb: 1.2,
  },
  limiterCeilingDb: -1.1,
};

function baseShow(overrides: Record<string, unknown> = {}) {
  return {
    id: 's_late_show',
    name: 'Late Show',
    topic: 'Late night vinyl',
    personaId: 'dj_a',
    guestPersonaIds: [],
    banter: false,
    pauseTalk: false,
    programme: false,
    segmentSkill: '',
    preparationSkill: '',
    moods: [],
    themeId: '',
    genres: [],
    energies: [],
    eras: [],
    vocals: '',
    filtersStrict: false,
    maxTrackSeconds: null,
    minTrackLengthSeconds: null,
    fadeAtShowEnd: null,
    playlistIds: [],
    playlistStrict: false,
    playlistExhaust: false,
    playlistInOrder: false,
    excludedPlaylistIds: [],
    excludeExplicit: false,
    excludedAlbumKinds: [],
    tags: [],
    allowedJingles: [],
    allowedBeds: [],
    description: '',
    broadcastProcessingPreset: null,
    voiceProcessingPreset: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. Show schema & repairShowForLoad
// ---------------------------------------------------------------------------

test('showSchema accepts built-in, custom:*, null, and empty string; rejects invalid values; repairShowForLoad repairs to null', () => {
  const schema = showSchema({
    personaIds: ['dj_a'],
    moodNames: null,
    themeIds: null,
    minTrackSeconds: null,
  });

  // Defaults to null when omitted or empty string
  const omitted = schema.parse({ name: 'Test', personaId: 'dj_a' });
  assert.equal(omitted.broadcastProcessingPreset, null);
  assert.equal(omitted.voiceProcessingPreset, null);

  const emptied = schema.parse({
    name: 'Test',
    personaId: 'dj_a',
    broadcastProcessingPreset: '',
    voiceProcessingPreset: '',
  });
  assert.equal(emptied.broadcastProcessingPreset, null);
  assert.equal(emptied.voiceProcessingPreset, null);

  // Accepts built-in and custom:* bus preset + built-in voice preset
  const named = schema.parse({
    name: 'Test',
    personaId: 'dj_a',
    broadcastProcessingPreset: 'classic-fm',
    voiceProcessingPreset: 'warm-intimate',
  });
  assert.equal(named.broadcastProcessingPreset, 'classic-fm');
  assert.equal(named.voiceProcessingPreset, 'warm-intimate');

  const custom = schema.parse({
    name: 'Test',
    personaId: 'dj_a',
    broadcastProcessingPreset: 'custom:late-night-vinyl',
    voiceProcessingPreset: 'crisp-radio',
  });
  assert.equal(custom.broadcastProcessingPreset, 'custom:late-night-vinyl');
  assert.equal(custom.voiceProcessingPreset, 'crisp-radio');

  // Rejects 'custom' sentinel, unknown preset, bad custom slug, invalid voice
  assert.equal(
    schema.safeParse({ name: 'Test', personaId: 'dj_a', broadcastProcessingPreset: 'custom' }).success,
    false,
  );
  assert.equal(
    schema.safeParse({ name: 'Test', personaId: 'dj_a', broadcastProcessingPreset: 'mega-bass' }).success,
    false,
  );
  assert.equal(
    schema.safeParse({ name: 'Test', personaId: 'dj_a', broadcastProcessingPreset: 'custom:Bad_Slug' }).success,
    false,
  );
  assert.equal(
    schema.safeParse({ name: 'Test', personaId: 'dj_a', voiceProcessingPreset: 'custom' }).success,
    false,
  );
  assert.equal(
    schema.safeParse({ name: 'Test', personaId: 'dj_a', voiceProcessingPreset: 'podcast' }).success,
    false,
  );

  // repairShowForLoad preserves valid values and repairs invalid ones to null
  const repairedValid = repairShowForLoad(
    { name: 'Test', personaId: 'dj_a', broadcastProcessingPreset: 'custom:vinyl', voiceProcessingPreset: 'off' },
    ['dj_a'],
  );
  assert.equal(repairedValid.broadcastProcessingPreset, 'custom:vinyl');
  assert.equal(repairedValid.voiceProcessingPreset, 'off');

  const repairedBad = repairShowForLoad(
    { name: 'Test', personaId: 'dj_a', broadcastProcessingPreset: 'bogus', voiceProcessingPreset: 'bogus' },
    ['dj_a'],
  );
  assert.equal(repairedBad.broadcastProcessingPreset, null);
  assert.equal(repairedBad.voiceProcessingPreset, null);
});

// ---------------------------------------------------------------------------
// 2. effectiveBroadcastProcessing & hasAnyShowProcessingOverride
// ---------------------------------------------------------------------------

test('effectiveBroadcastProcessing resolves built-in, custom, voice, deleted custom fallback, and preserves scope', async () => {
  const loaded = await coldLoadSettings({
    broadcastProcessing: {
      ...structuredClone(BROADCAST_PROCESSING_PRESETS['modern-stream']),
      scope: 'music',
      voice: { ...BROADCAST_PROCESSING_VOICE_PRESETS.default },
      customPresets: [CUSTOM_VINYL],
    },
  });

  // Autonomous (null show) -> station default
  const autoEff = settings.effectiveBroadcastProcessing(null, loaded);
  assert.equal(autoEff.preset, 'modern-stream');
  assert.equal(autoEff.scope, 'music');
  assert.equal(autoEff.voice.preset, 'default');

  // Show with built-in bus + voice overrides
  const builtinEff = settings.effectiveBroadcastProcessing(
    { broadcastProcessingPreset: 'club-punch', voiceProcessingPreset: 'crisp-radio' },
    loaded,
  );
  assert.equal(builtinEff.preset, 'club-punch');
  assert.equal(builtinEff.stereoWidth, BROADCAST_PROCESSING_PRESETS['club-punch'].stereoWidth);
  assert.equal(builtinEff.scope, 'music'); // always inherits station scope
  assert.deepEqual(builtinEff.voice, BROADCAST_PROCESSING_VOICE_PRESETS['crisp-radio']);

  // Show with custom bus override + inherited voice
  const customEff = settings.effectiveBroadcastProcessing(
    { broadcastProcessingPreset: CUSTOM_VINYL.id, voiceProcessingPreset: null },
    loaded,
  );
  assert.equal(customEff.preset, CUSTOM_VINYL.id);
  assert.equal(customEff.stereoWidth, CUSTOM_VINYL.stereoWidth);
  assert.deepEqual(customEff.multiband, CUSTOM_VINYL.multiband);
  assert.equal(customEff.voice.preset, 'default');
  assert.equal(customEff.scope, 'music');

  // Show referencing a deleted custom preset -> gracefully falls back to station bus default
  const deletedEff = settings.effectiveBroadcastProcessing(
    { broadcastProcessingPreset: 'custom:deleted-preset', voiceProcessingPreset: 'warm-intimate' },
    loaded,
  );
  assert.equal(deletedEff.preset, 'modern-stream');
  assert.equal(deletedEff.stereoWidth, BROADCAST_PROCESSING_PRESETS['modern-stream'].stereoWidth);
  assert.deepEqual(deletedEff.voice, BROADCAST_PROCESSING_VOICE_PRESETS['warm-intimate']);

  // hasAnyShowProcessingOverride checks both bus and voice
  assert.equal(settings.hasAnyShowProcessingOverride({ shows: [] }), false);
  assert.equal(
    settings.hasAnyShowProcessingOverride({ shows: [baseShow()] }),
    false,
  );
  assert.equal(
    settings.hasAnyShowProcessingOverride({ shows: [baseShow({ broadcastProcessingPreset: 'classic-fm' })] }),
    true,
  );
  assert.equal(
    settings.hasAnyShowProcessingOverride({ shows: [baseShow({ voiceProcessingPreset: 'warm-intimate' })] }),
    true,
  );
});

// ---------------------------------------------------------------------------
// 3. dynamic_enabled flip requiresRestart & dynamic-mode restart rules
// ---------------------------------------------------------------------------

test('dynamic_enabled flip triggers requiresRestart once; once dynamic, only scope changes require restart', async () => {
  const s = await coldLoadSettings({});
  const hostId = s.personas[0]!.id;

  // Adding a show WITHOUT processing override -> stays static, requiresRestart: false
  const noOverride = await settings.update({
    shows: [baseShow({ id: 's_plain', name: 'Plain Show', personaId: hostId })],
  });
  assert.equal(noOverride.requiresRestart, false);
  assert.ok(readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes('dynamic_enabled=false\n'));

  // Enabling the FIRST show processing override -> flips false -> true -> requiresRestart: true
  const firstOverride = await settings.update({
    shows: [
      baseShow({
        id: 's_plain',
        name: 'Plain Show',
        personaId: hostId,
        broadcastProcessingPreset: 'classic-fm',
      }),
    ],
  });
  assert.equal(firstOverride.requiresRestart, true);
  assert.ok(readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes('dynamic_enabled=true\n'));

  // While dynamic, changing station bus preset or voice preset reloads live -> requiresRestart: false!
  const liveBusChange = await settings.update({
    broadcastProcessing: { preset: 'club-punch', voice: { preset: 'crisp-radio' } },
  });
  assert.equal(liveBusChange.requiresRestart, false);

  // While dynamic, changing show override to another preset -> requiresRestart: false
  const liveShowChange = await settings.update({
    shows: [
      baseShow({
        id: 's_plain',
        name: 'Plain Show',
        personaId: hostId,
        broadcastProcessingPreset: 'late-night-warm',
      }),
    ],
  });
  assert.equal(liveShowChange.requiresRestart, false);

  // While dynamic, changing scope STILL requires a restart (graph topology)
  const scopeChange = await settings.update({
    broadcastProcessing: { scope: 'music' },
  });
  assert.equal(scopeChange.requiresRestart, true);

  // Removing the last show override -> flips true -> false -> requiresRestart: true
  const backToStatic = await settings.update({
    shows: [baseShow({ id: 's_plain', name: 'Plain Show', personaId: hostId })],
  });
  assert.equal(backToStatic.requiresRestart, true);
  assert.ok(readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes('dynamic_enabled=false\n'));
});

// ---------------------------------------------------------------------------
// 4. POST /shows and DELETE /shows/:id return requiresRestart on dynamic flip
// ---------------------------------------------------------------------------

test('POST /shows and DELETE /shows/:id return requiresRestart when dynamic_enabled flips', async () => {
  const s = await coldLoadSettings({});
  const hostId = s.personas[0]!.id;

  const app = express();
  app.use(express.json());
  app.use(showsRouter);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const authorization = `Basic ${Buffer.from('test-admin:test-pass').toString('base64')}`;

  try {
    // POST /shows with override -> flips static -> dynamic -> requiresRestart: true
    const createRes = await fetch(`${base}/shows`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        show: {
          id: 's_vinyl',
          name: 'Vinyl Hour',
          personaId: hostId,
          broadcastProcessingPreset: 'late-night-warm',
          voiceProcessingPreset: 'warm-intimate',
        },
      }),
    });
    assert.equal(createRes.status, 200);
    const createBody = await createRes.json() as { requiresRestart?: boolean; show?: { id: string } };
    assert.equal(createBody.requiresRestart, true);
    assert.equal(createBody.show?.id, 's_vinyl');

    // POST /shows editing override while already dynamic -> requiresRestart: false
    const editRes = await fetch(`${base}/shows`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        show: {
          id: 's_vinyl',
          name: 'Vinyl Hour',
          personaId: hostId,
          broadcastProcessingPreset: 'classic-fm',
          voiceProcessingPreset: null,
        },
      }),
    });
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json() as { requiresRestart?: boolean };
    assert.equal(editBody.requiresRestart, false);

    // DELETE /shows/:id removing the last override -> flips dynamic -> static -> requiresRestart: true
    const delRes = await fetch(`${base}/shows/s_vinyl`, {
      method: 'DELETE',
      headers: { authorization },
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json() as { requiresRestart?: boolean };
    assert.equal(delBody.requiresRestart, true);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ---------------------------------------------------------------------------
// 5. reloadBroadcastProcessing telnet mapping + processing-show-sync lifecycle
// ---------------------------------------------------------------------------

test('reloadBroadcastProcessing maps OK / STATIC / ERROR over telnet', async () => {
  telnetCommands.length = 0;

  telnetReply = 'OK';
  assert.equal(await reloadBroadcastProcessing(), 'ok');
  assert.equal(telnetCommands.at(-1), 'processing.reload');

  telnetReply = 'STATIC';
  assert.equal(await reloadBroadcastProcessing(), 'static');

  telnetReply = 'ERROR';
  assert.equal(await reloadBroadcastProcessing(), 'failed');
});

test('processing-show-sync writes effective file and reloads on show roll, cache change, and forceReload, while skipping unchanged writes', async () => {
  const s = await coldLoadSettings({});
  const hostId = s.personas[0]!.id;

  const logs: string[] = [];
  let reloadCalls = 0;
  processingSync._resetForTests({
    reload: async () => {
      reloadCalls += 1;
      return 'ok';
    },
    log: (line) => logs.push(line),
  });

  // Set up two shows: one with club-punch + crisp-radio, one with no override
  await settings.update({
    broadcastProcessing: { preset: 'subtle-glue' },
    shows: [
      baseShow({
        id: 's_club',
        name: 'Club Night',
        personaId: hostId,
        broadcastProcessingPreset: 'club-punch',
        voiceProcessingPreset: 'crisp-radio',
      }),
      baseShow({
        id: 's_chill',
        name: 'Chill Hour',
        personaId: hostId,
      }),
    ],
  });

  // Start sync listeners
  processingSync.startProcessingShowSync({ log: (line) => logs.push(line) });

  // Roll session into Club Night (no-show -> s_club)
  const clubShow = settings.resolveShowById('s_club')!;
  const persona = settings.get().personas[0]!;
  await session.recover({
    at: new Date().toISOString(),
    time: { period: 'night', vibe: 'late' },
    dominantMood: 'energetic',
    weather: null,
    festival: null,
    activeShow: clubShow,
    persona,
  } as any);

  // Boot init writes club-punch + crisp-radio + dynamic_enabled=true and reloads
  const wroteBoot = await processingSync.initProcessingShowSync();
  assert.equal(wroteBoot, true);
  assert.equal(reloadCalls, 1);
  assert.equal(
    readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8'),
    formatBroadcastProcessingFile(
      settings.effectiveBroadcastProcessing(clubShow, settings.get()),
      { dynamicEnabled: true },
    ),
  );

  // Repeat sync with unchanged state is idempotent (no rewrite, no telnet reload)
  const wroteRepeat = await processingSync.syncProcessingShow('noop');
  assert.equal(wroteRepeat, false);
  assert.equal(reloadCalls, 1);

  // forceReload bypasses idempotency cache (e.g., after mixer restart)
  const wroteForce = await processingSync.syncProcessingShow('mixer restart', { forceReload: true });
  assert.equal(wroteForce, true);
  assert.equal(reloadCalls, 2);

  // Roll session to Chill Hour (inherits station default 'subtle-glue') -> onRoll triggers sync
  const chillShow = settings.resolveShowById('s_chill')!;
  await session.maybeRoll({
    at: new Date(Date.now() + 60_000).toISOString(),
    time: { period: 'night', vibe: 'late' },
    dominantMood: 'calm',
    weather: null,
    festival: null,
    activeShow: chillShow,
    persona,
  } as any);
  // Let microtask/async apply finish
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(reloadCalls, 3);
  assert.equal(
    readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8'),
    formatBroadcastProcessingFile(
      settings.effectiveBroadcastProcessing(chillShow, settings.get()),
      { dynamicEnabled: true },
    ),
  );

  // Live settings change on station preset while on Chill Hour -> onCacheChange triggers sync
  await settings.update({ broadcastProcessing: { preset: 'modern-stream' } });
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(reloadCalls, 4);
  assert.ok(readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes('preset=modern-stream\n'));
  assert.ok(logs.some((l) => l.includes('reload=ok')));
});

test('processing-show-sync retries after failed telnet reload and serializes overlapping apply() calls', async () => {
  const s = await coldLoadSettings({});
  const hostId = s.personas[0]!.id;

  const logs: string[] = [];
  let inFlightCount = 0;
  let maxConcurrent = 0;
  let reloadCalls = 0;
  let nextOutcome: 'ok' | 'static' | 'failed' = 'failed';
  let releaseFirstReload: (() => void) | null = null;
  let firstReloadEntered: (() => void) | null = null;

  processingSync._resetForTests({
    reload: async () => {
      reloadCalls += 1;
      inFlightCount += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlightCount);
      try {
        if (firstReloadEntered) {
          const notify = firstReloadEntered;
          firstReloadEntered = null;
          notify();
          await new Promise<void>((resolve) => {
            releaseFirstReload = resolve;
          });
        }
        return nextOutcome;
      } finally {
        inFlightCount -= 1;
      }
    },
    log: (line) => logs.push(line),
  });

  // Start sync if not already started (idempotent)
  processingSync.startProcessingShowSync({ log: (line) => logs.push(line) });

  const persona = s.personas[0]!;
  await settings.update({
    broadcastProcessing: { preset: 'subtle-glue' },
    shows: [
      baseShow({
        id: 's_retry',
        name: 'Retry Show',
        personaId: hostId,
        broadcastProcessingPreset: 'classic-fm',
      }),
      baseShow({
        id: 's_retry_b',
        name: 'Retry Show B',
        personaId: hostId,
        broadcastProcessingPreset: 'club-punch',
      }),
    ],
  });
  const retryShow = settings.resolveShowById('s_retry')!;
  await session.recover({
    at: new Date().toISOString(),
    time: { period: 'night', vibe: 'late' },
    dominantMood: 'calm',
    weather: null,
    festival: null,
    activeShow: retryShow,
    persona,
  } as any);

  // 1. Failed telnet reload must NOT commit lastWritten -> next call retries
  reloadCalls = 0;
  nextOutcome = 'failed';
  const failedResult = await processingSync.syncProcessingShow('first attempt');
  assert.equal(failedResult, false);
  assert.equal(reloadCalls, 1);

  // Same content, now reload succeeds -> retries and commits lastWritten
  nextOutcome = 'ok';
  const retryResult = await processingSync.syncProcessingShow('second attempt');
  assert.equal(retryResult, true);
  assert.equal(reloadCalls, 2);

  // Third call with unchanged content is now skipped (idempotent)
  const noopResult = await processingSync.syncProcessingShow('third attempt');
  assert.equal(noopResult, false);
  assert.equal(reloadCalls, 2);

  // 2. Overlapping concurrent apply() calls serialize without interleaving and
  // coalesce to the latest state (B overwrites A, never A clobbering B)
  reloadCalls = 0;
  maxConcurrent = 0;
  const enteredFirst = new Promise<void>((resolve) => {
    firstReloadEntered = resolve;
  });

  // Trigger A (forceReload so it runs even though content is unchanged)
  const callA = processingSync.syncProcessingShow('call-A', { forceReload: true });
  await enteredFirst;

  // While callA is paused inside reloadFn(), roll to show B (club-punch)
  // and trigger callB concurrently.
  const updatedShow = baseShow({
    id: 's_retry_b',
    name: 'Retry Show B',
    personaId: hostId,
    broadcastProcessingPreset: 'club-punch',
  });
  await session.maybeRoll({
    at: new Date(Date.now() + 120_000).toISOString(),
    time: { period: 'night', vibe: 'late' },
    dominantMood: 'energetic',
    weather: null,
    festival: null,
    activeShow: updatedShow,
    persona,
  } as any);
  const callB = processingSync.syncProcessingShow('call-B');

  // Release callA's reloadFn() and wait for both promises
  releaseFirstReload!();
  await Promise.all([callA, callB]);

  assert.equal(maxConcurrent, 1, 'reloadFn must never run concurrently');
  assert.equal(reloadCalls, 2, 'coalesced queue should run callA then latest state B');
  assert.ok(
    readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes('preset=club-punch\n'),
    'final file on disk must reflect newer state B, not stale A',
  );
});

test('writeLiquidsoapSettings does not clobber session.onAirShow() when it differs from resolveActiveShow()', async () => {
  const s = await coldLoadSettings({});
  const hostId = s.personas[0]!.id;
  const persona = s.personas[0]!;

  let reloadCalls = 0;
  processingSync._resetForTests({
    reload: async () => {
      reloadCalls += 1;
      return 'ok';
    },
  });
  processingSync.startProcessingShowSync();

  // Schedule s_scheduled (classic-fm) for EVERY hour of the week so
  // resolveActiveShow(new Date(), s) always returns s_scheduled, while
  // session.onAirShow() is s_onair (club-punch) — e.g. boundary overrun.
  const fullWeek: Record<number, string[]> = {};
  for (let d = 0; d < 7; d += 1) {
    fullWeek[d] = Array.from({ length: 24 }, () => 's_scheduled');
  }

  await settings.update({
    broadcastProcessing: { preset: 'subtle-glue' },
    shows: [
      baseShow({
        id: 's_scheduled',
        name: 'Scheduled Show',
        personaId: hostId,
        broadcastProcessingPreset: 'classic-fm',
      }),
      baseShow({
        id: 's_onair',
        name: 'On-Air Overrun Show',
        personaId: hostId,
        broadcastProcessingPreset: 'club-punch',
      }),
    ],
    schedule: fullWeek,
  });

  const onAirShow = settings.resolveShowById('s_onair')!;
  const scheduledShow = settings.resolveActiveShow(new Date(), settings.get());
  assert.equal(scheduledShow?.id, 's_scheduled');

  await session.recover({
    at: new Date().toISOString(),
    time: { period: 'night', vibe: 'late' },
    dominantMood: 'energetic',
    weather: null,
    festival: null,
    activeShow: onAirShow,
    persona,
  } as any);
  await processingSync.initProcessingShowSync();
  assert.ok(readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes('preset=club-punch\n'));

  // Trigger a settings.update() (which invokes writeLiquidsoapSettings) on an
  // unrelated key: LIQ_BROADCAST_PROCESSING_PATH must remain club-punch
  // (session.onAirShow()), NOT classic-fm (resolveActiveShow()).
  reloadCalls = 0;
  await settings.update({ station: 'Subwave Overrun Test' });

  const fileAfter = readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8');
  assert.ok(fileAfter.includes('preset=club-punch\n'), `expected club-punch, got:\n${fileAfter}`);
  assert.equal(fileAfter.includes('preset=classic-fm\n'), false);
  assert.equal(reloadCalls, 0, 'unchanged on-air processing should not re-trigger telnet reload');
});

test('deleting an active custom preset on an on-air show falls back to station default and triggers processing.reload', async () => {
  const s = await coldLoadSettings({});
  const hostId = s.personas[0]!.id;
  const persona = s.personas[0]!;

  let reloadCalls = 0;
  processingSync._resetForTests({
    reload: async () => {
      reloadCalls += 1;
      return 'ok';
    },
  });
  processingSync.startProcessingShowSync();

  await settings.update({
    broadcastProcessing: {
      preset: 'modern-stream',
      customPresets: [CUSTOM_VINYL],
    },
    shows: [
      baseShow({
        id: 's_custom_live',
        name: 'Vinyl Live',
        personaId: hostId,
        broadcastProcessingPreset: CUSTOM_VINYL.id,
      }),
    ],
  });

  const vinylShow = settings.resolveShowById('s_custom_live')!;
  await session.recover({
    at: new Date().toISOString(),
    time: { period: 'night', vibe: 'late' },
    dominantMood: 'warm',
    weather: null,
    festival: null,
    activeShow: vinylShow,
    persona,
  } as any);
  await processingSync.initProcessingShowSync();
  assert.ok(
    readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8').includes(`preset=${CUSTOM_VINYL.id}\n`),
  );

  // Delete the custom preset while the show referencing it is on air
  reloadCalls = 0;
  await settings.update({
    broadcastProcessing: {
      customPresets: [],
    },
  });

  const afterDelete = readFileSync(LIQ_BROADCAST_PROCESSING_PATH, 'utf8');
  assert.ok(
    afterDelete.includes('preset=modern-stream\n'),
    `expected fallback to station default modern-stream, got:\n${afterDelete}`,
  );
  assert.equal(reloadCalls, 1, 'deleting active custom preset should trigger live processing.reload');
});
