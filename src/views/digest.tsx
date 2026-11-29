import type { NightDigest } from '../digest/types.js';

export function DigestView({ night, digest }: { night: string; digest: NightDigest }) {
  return (
    <>
      <h1>morning digest · {night}</h1>
      {digest.badLines > 0 && (
        <p class="warn">{digest.badLines} bad {digest.badLines === 1 ? 'line' : 'lines'}</p>
      )}
      {digest.rows.length === 0 ? (
        <p class="mute">nothing ran</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">job</th>
              <th scope="col">owner</th>
              <th scope="col">runs</th>
              <th scope="col">retries</th>
              <th scope="col">last status</th>
              <th scope="col">last error</th>
              <th scope="col">first run</th>
              <th scope="col">last run</th>
            </tr>
          </thead>
          <tbody>
            {digest.rows.map((row) => {
              const failed = row.failures > 0;
              const status = failed && row.lastStatus !== 'fail'
                ? `${row.lastStatus} (${row.failures} failed)`
                : row.lastStatus;

              return (
                <tr key={row.job}>
                  <th scope="row">{row.job}</th>
                  <td>{row.owner ?? '—'}</td>
                  <td>{row.runs}</td>
                  <td>{row.retries >= 3 ? <strong class="warn">{row.retries}</strong> : row.retries}</td>
                  <td>{failed ? <strong class="warn">{status}</strong> : status}</td>
                  <td>{row.lastError ?? '—'}</td>
                  <td><time datetime={row.firstAt}>{row.firstAt}</time></td>
                  <td><time datetime={row.lastAt}>{row.lastAt}</time></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
