import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readNight } from '../src/digest/read-night.js';

describe('run log reader', () => {
  let workspace: string;
  let runsDir: string;

  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), 'rig-reader-'));
    runsDir = join(workspace, 'runs');
    mkdirSync(runsDir);
  });

  afterEach(() => {
    rmSync(workspace, { force: true, recursive: true });
  });

  it('summarizes the October 28 fixture and keeps the ownerless job', () => {
    const digest = readNight('runs', '2026-10-28');
    expect(digest?.badLines).toBe(1);
    expect(digest?.counts).toEqual({ ok: 10, retry: 4, fail: 1 });
    expect(digest?.rows.map(({ job }) => job)).toEqual([
      'digest/render', 'fixtures/refresh', 'lane/sync', 'notes/backup', 'rig/rotate-logs',
    ]);
    expect(digest?.rows[0]?.owner).toBeNull();
    expect(digest?.rows[1]).toEqual({
      job: 'fixtures/refresh',
      owner: 'rook',
      runs: 4,
      retries: 3,
      failures: 0,
      lastStatus: 'ok',
      lastError: 'upstream 503',
      firstAt: '2026-10-29T01:30:00+01:00',
      lastAt: '2026-10-29T01:37:00+01:00',
    });
  });

  it('orders out-of-order events by instant, keeps their offsets, and counts invalid records', () => {
    const job = 'notes/backup';
    const firstAt = '2026-10-29T07:00:00+02:00';
    const lastAt = '2026-10-29T05:06:00Z';
    const runs = [
      JSON.stringify({ at: lastAt, job, status: 'ok', owner: null }),
      '',
      JSON.stringify({ at: '2026-10-29T05:05:00Z', job, status: 'fail', owner: 'rook', error: 'latest error' }),
      JSON.stringify({ at: firstAt, job, status: 'retry', owner: 'rook', error: 'first error' }),
      JSON.stringify({ at: firstAt, job, status: 'unknown', owner: 'rook' }),
      '',
    ];
    writeFileSync(join(runsDir, '2026-10-28.jsonl'), runs.join('\r\n'));

    expect(readNight(runsDir, '2026-10-28')).toEqual({
      rows: [{
        job, owner: null, runs: 3, retries: 1, failures: 1, lastStatus: 'ok',
        lastError: 'latest error', firstAt, lastAt,
      }],
      badLines: 2,
      counts: { ok: 1, retry: 1, fail: 1 },
    });
  });

  it('distinguishes empty nights, missing nights, and paths outside the runs directory', () => {
    writeFileSync(join(runsDir, '2026-10-28.jsonl'), '');
    writeFileSync(join(workspace, '2026-10-28.jsonl'), '');
    writeFileSync(join(runsDir, '2026-02-30.jsonl'), '');

    expect(readNight(runsDir, '2026-10-28')).toEqual({
      rows: [], badLines: 0, counts: { ok: 0, retry: 0, fail: 0 },
    });
    expect(readNight(runsDir, '2026-10-27')).toBeNull();
    expect(readNight(runsDir, '../2026-10-28')).toBeNull();
    expect(readNight(runsDir, '2026-02-30')).toBeNull();
  });
});
