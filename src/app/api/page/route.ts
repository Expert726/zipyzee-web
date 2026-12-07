// Web page to PDF: fetches a public web page for the browser (a browser can't read another site's page itself: CORS).
// Only the HTML comes back; the browser builds the PDF (components/custom/UrlToPdf.tsx). Nothing is stored or logged.
// Safety (this must never become a door into private networks): http(s) only, ports 80 / 443, and the address the
// connection actually goes to must be public (no localhost, private, link-local, carrier-NAT or cloud metadata
// addresses). That's checked in the socket's own DNS lookup, so a host can't answer "public" to a check and "private"
// to the connection (DNS rebinding). Every redirect (5 at most) is checked the same way; 15 s and 5 MB at most; HTML only.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const UA = 'Mozilla/5.0 (compatible; ZipyZeeWebToPdf/1.0)';

function privateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
  );
}
function privateV6(ip: string): boolean {
  const x = ip.toLowerCase();
  if (x === '::' || x === '::1') return true;
  const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
}
const isPrivate = (ip: string) => (isIP(ip) === 6 ? privateV6(ip) : privateV4(ip));

class Stop extends Error {}

/** The socket's DNS lookup: refuses to connect anywhere private. */
const safeLookup = (hostname: string, options: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err, '');
    const list = addrs as LookupAddress[];
    if (!list.length || list.some((a) => isPrivate(a.address))) return cb(Object.assign(new Error('blocked'), { code: 'EBLOCKED' }), '');
    if ((options as { all?: boolean }).all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
};

function checkUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Stop('bad-url');
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) throw new Stop('bad-url');
  if (u.port && u.port !== '80' && u.port !== '443') throw new Stop('blocked');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || /\.(localhost|local|internal)$/i.test(host)) throw new Stop('blocked');
  if (isIP(host) && isPrivate(host)) throw new Stop('blocked');
  return u;
}

type Got = { status: number; location?: string; type: string; body?: string };

function get(u: URL, signal: AbortSignal): Promise<Got> {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      u,
      {
        method: 'GET',
        lookup: safeLookup as never,
        signal,
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en,ur;q=0.8' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const type = String(res.headers['content-type'] ?? '');
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, location: res.headers.location, type });
        }
        if (status < 200 || status >= 300 || !/text\/html|application\/xhtml/i.test(type)) {
          res.resume();
          return resolve({ status, type });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            req.destroy(new Stop('too-big'));
            return;
          }
          chunks.push(c);
        });
        res.on('end', () => {
          const all = Buffer.concat(chunks);
          // the page's own charset when it says one, else UTF-8
          const charset = /charset=([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(all.subarray(0, 2048).toString('latin1'))?.[1] ?? 'utf-8';
          let body: string;
          try {
            body = new TextDecoder(charset).decode(all);
          } catch {
            body = new TextDecoder('utf-8').decode(all);
          }
          resolve({ status, type, body });
        });
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end();
  });
}

const fail = (code: string, status: number) => Response.json({ error: code }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: Request) {
  const target = new URL(req.url).searchParams.get('url') ?? '';
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let url = checkUrl(target);
    for (let hop = 0; ; hop++) {
      const got = await get(url, signal);
      if (got.location) {
        if (hop >= MAX_REDIRECTS) return fail('redirects', 502);
        url = checkUrl(new URL(got.location, url).toString());
        continue;
      }
      if (got.status === 401 || got.status === 403) return fail('login', 502);
      if (got.status < 200 || got.status >= 300) return fail('status', 502);
      if (got.body === undefined) return fail('not-html', 415);
      return Response.json({ html: got.body, url: url.toString() }, { headers: { 'Cache-Control': 'no-store' } });
    }
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err instanceof Stop) return fail(err.message, err.message === 'bad-url' ? 400 : err.message === 'too-big' ? 413 : 403);
    if (err?.code === 'EBLOCKED' || err?.message === 'blocked') return fail('blocked', 403);
    if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN') return fail('not-found', 502);
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return fail('timeout', 504);
    if (err?.message === 'too-big') return fail('too-big', 413);
    return fail('network', 502);
  }
}
