import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DigestRow, NightDigest, ReadNight, RunStatus } from './types.js';

type RunEvent = {
  at: string;
  timestamp: number;
  job: string;
  owner: string | null;
  status: RunStatus;
  error: string | null;
};

type JobRuns = {
  first: RunEvent;
  last: RunEvent;
  lastError: RunEvent | null;
  counts: NightDigest['counts'];
};

function parseRun(line: string): RunEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }

  if (
    typeof value !== 'object' || value === null ||
    !('at' in value) || typeof value.at !== 'string' ||
    !('job' in value) || typeof value.job !== 'string' ||
    !('owner' in value) || (value.owner !== null && typeof value.owner !== 'string') ||
    !('status' in value) || (value.status !== 'ok' && value.status !== 'retry' && value.status !== 'fail')
  ) {
    return null;
  }

  const timestamp = Date.parse(value.at);
  const error = 'error' in value ? value.error : null;
  if (!Number.isFinite(timestamp) || (error !== null && typeof error !== 'string')) {
    return null;
  }

  return { at: value.at, timestamp, job: value.job, owner: value.owner, status: value.status, error };
}

function readRunLog(runsDir: string, night: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) return null;
  const date = new Date(`${night}T00:00:00Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== night) return null;

  try {
    return readFileSync(join(runsDir, `${night}.jsonl`), 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export const readNight: ReadNight = (runsDir, night) => {
  const content = readRunLog(runsDir, night);
  if (content === null) return null;

  const lines = content.split('\n');
  if (lines.at(-1) === '') lines.pop();

  const jobs = new Map<string, JobRuns>();
  const counts = { ok: 0, retry: 0, fail: 0 };
  let badLines = 0;

  for (const line of lines) {
    const event = parseRun(line);
    if (!event) {
      badLines += 1;
      continue;
    }

    counts[event.status] += 1;
    let runs = jobs.get(event.job);
    if (!runs) {
      runs = { first: event, last: event, lastError: null, counts: { ok: 0, retry: 0, fail: 0 } };
      jobs.set(event.job, runs);
    }

    runs.counts[event.status] += 1;
    if (event.timestamp < runs.first.timestamp) runs.first = event;
    if (event.timestamp >= runs.last.timestamp) runs.last = event;
    if (event.error !== null && (!runs.lastError || event.timestamp >= runs.lastError.timestamp)) {
      runs.lastError = event;
    }
  }

  const rows = Array.from(jobs, ([job, runs]): DigestRow => ({
    job,
    owner: runs.last.owner,
    runs: runs.counts.ok + runs.counts.retry + runs.counts.fail,
    retries: runs.counts.retry,
    failures: runs.counts.fail,
    lastStatus: runs.last.status,
    lastError: runs.lastError?.error ?? null,
    firstAt: runs.first.at,
    lastAt: runs.last.at,
  })).sort((left, right) => left.job.localeCompare(right.job, 'en'));

  return { rows, badLines, counts };
};
