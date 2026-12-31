import { resolve4 } from 'node:dns/promises';
import { request } from 'node:https';
import { connect } from 'node:net';
import { TLSSocket } from 'node:tls';

const TIMEOUT_MS = 5_000;
const CERTIFICATE_WARNING_DAYS = 14;

export type Level = 'ok' | 'warning' | 'error';

export type NameCheck = {
  name: string;
  addresses: string[];
  /** HTTP status of https://<name>/. */
  status?: number;
  certificateExpires?: string;
  level: Level;
  /** What is wrong; undefined when nothing is. */
  problem?: string;
};

type Answer = { status: number; certificateExpires?: string };

const REASONS: Record<string, string> = {
  ENOTFOUND: 'not in DNS',
  ENODATA: 'not in DNS',
  EHOSTUNREACH: 'no machine at this address',
  ECONNREFUSED: 'nothing listens on port 443',
  ABORT_ERR: 'no answer',
  ETIMEOUT: 'DNS does not answer',
  CERT_HAS_EXPIRED: 'certificate expired',
  ERR_TLS_CERT_ALTNAME_INVALID: 'certificate is for another name',
};

function reason(error: any): string {
  return REASONS[error?.code] ?? error?.code ?? String(error?.message);
}

/** Asks for the first page, without following redirects. */
function ask(name: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: name,
        path: '/',
        // A new connection, to always see the certificate.
        agent: false,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'User-Agent': 'backstage-check' },
      },
      response => {
        const { valid_to } = (
          response.socket as TLSSocket
        ).getPeerCertificate();
        response.destroy();
        resolve({
          status: response.statusCode ?? 0,
          certificateExpires: valid_to && new Date(valid_to).toISOString(),
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

export function judge(
  { status, certificateExpires }: Answer,
  now: number,
): { level: Level; problem?: string } {
  if (status >= 500) {
    return { level: 'error', problem: `answers with error ${status}` };
  }
  const days = certificateExpires
    ? (Date.parse(certificateExpires) - now) / 86_400_000
    : Infinity;
  if (days < CERTIFICATE_WARNING_DAYS) {
    return {
      level: 'warning',
      problem: `certificate expires in ${Math.floor(days)} days`,
    };
  }
  // Not a problem: a login (401, 403), or nothing to see on the first page
  // (404), as for an S3 server.
  if (status >= 400 && ![401, 403, 404].includes(status)) {
    return { level: 'warning', problem: `answers with ${status}` };
  }
  return { level: 'ok' };
}

export async function checkName(name: string): Promise<NameCheck> {
  let addresses: string[] = [];
  try {
    addresses = await resolve4(name);
    const answer = await ask(name);
    return { name, addresses, ...answer, ...judge(answer, Date.now()) };
  } catch (error) {
    return { name, addresses, level: 'error', problem: reason(error) };
  }
}

/** Whether something accepts connections there. */
export function checkPort(address: string, port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect({ host: address, port, timeout: TIMEOUT_MS });
    const done = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.on('connect', () => done(true));
    socket.on('error', () => done(false));
    socket.on('timeout', () => done(false));
  });
}
