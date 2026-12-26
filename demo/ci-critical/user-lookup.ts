// DEMO ONLY (HW7 stage G): a throwaway handler with planted security bugs so the DevDigest CI
// review raises a CRITICAL finding and the required check goes red. Never merge this file.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { exec } from 'node:child_process';
import { Client } from 'pg';

const db = new Client();

export async function lookupUser(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const name = url.searchParams.get('name') ?? '';

  // Untrusted query parameter concatenated straight into SQL.
  const result = await db.query("SELECT id, email, password_hash FROM users WHERE name = '" + name + "'");

  // Untrusted query parameter passed to a shell.
  exec('grep -r ' + name + ' /var/log/app', (_err, stdout) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ rows: result.rows, logs: stdout }));
  });
}
