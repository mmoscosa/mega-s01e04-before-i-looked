import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { NightDigest } from '../src/digest/types.js';

const config = { adapter: 'shim', installed: '2026-10-29T14:06:00+01:00', beatEverySeconds: 60 };
const night = '2026-10-28';
const pagePath = `/digest/${night}`;
const apiPath = `/api/digest/${night}`;
let runsDir: string;

function saveNight(contents: string) {
  writeFileSync(join(runsDir, `${night}.jsonl`), contents);
}

describe('digest routes', () => {
  beforeEach(() => {
    runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-'));
  });

  afterEach(() => {
    rmSync(runsDir, { recursive: true, force: true });
  });

  it('shows the same ordered jobs in HTML and JSON', async () => {
    saveNight([
      '{"at":"2026-10-28T23:00:00+01:00","job":"zeta/job","owner":"rook","status":"fail","error":"<em>failed</em>"}',
      '{"at":"2026-10-28T23:01:00+01:00","job":"alpha/job","owner":null,"status":"retry","error":"busy"}',
      '{"at":"2026-10-28T23:02:00+01:00","job":"alpha/job","owner":null,"status":"retry","error":"busy"}',
      '{"at":"2026-10-28T23:03:00+01:00","job":"alpha/job","owner":null,"status":"retry","error":"busy"}',
      '{"at":"2026-10-28T23:04:00+01:00","job":"alpha/job","owner":null,"status":"ok"}',
    ].join('\n') + '\n');

    const app = createApp({ ...config, runsDir });
    const [page, api] = await Promise.all([app.request(pagePath), app.request(apiPath)]);
    expect(page.status).toBe(200);
    expect(api.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');
    expect(api.headers.get('content-type')).toContain('application/json');

    const expected: NightDigest = {
      rows: [
        {
          job: 'alpha/job', owner: null, runs: 4, retries: 3, failures: 0, lastStatus: 'ok', lastError: 'busy',
          firstAt: '2026-10-28T23:01:00+01:00', lastAt: '2026-10-28T23:04:00+01:00',
        },
        {
          job: 'zeta/job', owner: 'rook', runs: 1, retries: 0, failures: 1, lastStatus: 'fail',
          lastError: '<em>failed</em>', firstAt: '2026-10-28T23:00:00+01:00', lastAt: '2026-10-28T23:00:00+01:00',
        },
      ],
      badLines: 0,
      counts: { ok: 1, retry: 3, fail: 1 },
    };
    expect(await api.json()).toEqual(expected);

    const html = await page.text();
    expect(html.match(/(?:alpha|zeta)\/job/g)).toEqual(expected.rows.map(({ job }) => job));
    expect(html).toContain('—');
    expect(html).toContain('>2026-10-28T23:04:00+01:00<');
    expect(html).toContain('&lt;em&gt;failed&lt;/em&gt;');
    expect(html).not.toContain('<em>failed</em>');
    expect(html).not.toMatch(/<script\b/i);
    expect(html.match(/class="[^"]*\bwarn\b[^"]*"/g)).toHaveLength(2);
  });

  it.each([pagePath, apiPath])('returns 404 for a missing night at %s', async (path) => {
    const response = await createApp({ ...config, runsDir }).request(path);
    expect(response.status).toBe(404);
  });

  it('returns a present, empty digest when the file has no runs', async () => {
    saveNight('');
    const app = createApp({ ...config, runsDir });
    const [page, api] = await Promise.all([app.request(pagePath), app.request(apiPath)]);

    expect(page.status).toBe(200);
    expect(await page.text()).toContain('nothing ran');
    expect(api.status).toBe(200);
    expect(await api.json()).toEqual({ rows: [], badLines: 0, counts: { ok: 0, retry: 0, fail: 0 } });
  });

  it('counts a malformed line and still renders later valid runs', async () => {
    saveNight('{"job":\n{"at":"2026-10-28T23:00:00+01:00","job":"after/bad-line","owner":null,"status":"ok"}\n');
    const app = createApp({ ...config, runsDir });
    const [page, api] = await Promise.all([app.request(pagePath), app.request(apiPath)]);

    expect(page.status).toBe(200);
    expect(await page.text()).toContain('after/bad-line');
    expect(api.status).toBe(200);
    expect(await api.json()).toMatchObject({
      badLines: 1,
      counts: { ok: 1, retry: 0, fail: 0 },
      rows: [{ job: 'after/bad-line' }],
    });
  });
});

it('links both official sample nights to their digests from the status board', async () => {
  const app = createApp({ ...config, runsDir: 'runs' });
  const board = await app.request('/');
  expect(board.status).toBe(200);
  const html = await board.text();

  for (const path of ['/digest/2026-10-27', pagePath]) {
    expect(html).toContain(`href="${path}"`);
    expect((await app.request(path)).status).toBe(200);
  }
});
