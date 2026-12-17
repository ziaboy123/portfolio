// Sign-in service for the client previews at daniyalzia.co.uk/clientpreview/<client>/.
//
// nginx serves each client's site straight from /var/www/clientpreview/<client>/, but before every file it asks
// this service (GET /clientpreview/_check) whether the visitor's cookie opens that client. When it doesn't, nginx
// hands the request here instead and the visitor gets the sign-in page. See README.md.
import http from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { statSync } from 'node:fs';
import { CLIENT_NAME, CLIENTS_FILE, hashPassword, readClients, saltOf, verifyPassword } from './auth.mjs';
import { homePage, signInPage } from './pages.mjs';

const PORT = Number(process.env.PORT || 3009);
const ORIGIN = process.env.PUBLIC_ORIGIN || 'https://daniyalzia.co.uk';
const SECRET = process.env.COOKIE_SECRET || '';
if (SECRET.length < 32) {
  console.error('COOKIE_SECRET is missing or too short. install.sh creates it in /etc/clientpreview/env.');
  process.exit(1);
}

const BASE = '/clientpreview';
const COOKIE = '__Secure-clientpreview';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const CLIENT_PATH = /^\/clientpreview\/([a-z0-9][a-z0-9-]{0,62})\//;

// ---------- Clients (re-read whenever the password command rewrites the file) ----------

let clients = {};
let clientsVersion = '';
function currentClients() {
  try {
    const { mtimeMs, ino } = statSync(CLIENTS_FILE);
    const version = `${ino}:${mtimeMs}`;
    if (version !== clientsVersion) {
      clients = readClients();
      clientsVersion = version;
    }
  } catch (err) {
    console.error(`Can't read ${CLIENTS_FILE}: ${err.message}`);
    clients = {}; // nobody gets in until the file is readable again
    clientsVersion = '';
  }
  return clients;
}
const clientRecord = (client) => (Object.hasOwn(currentClients(), client) ? clients[client] : null);

// ---------- Session cookie: <client>.<expiry>.<signature> ----------

const sign = (client, expires, record) =>
  createHmac('sha256', SECRET).update(`${client}.${expires}.${saltOf(record.hash)}`).digest('base64url');

function cookieValue(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === COOKIE) return part.slice(eq + 1).trim();
  }
  return '';
}

// Returns { client, expires } for a valid, unexpired session, else null.
function session(req) {
  const [client = '', expires = '', signature = ''] = cookieValue(req).split('.');
  if (!CLIENT_NAME.test(client) || !/^\d{1,12}$/.test(expires) || Number(expires) * 1000 <= Date.now()) return null;
  const record = clientRecord(client);
  if (!record) return null;
  const expected = Buffer.from(sign(client, expires, record));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { client, expires: new Date(Number(expires) * 1000) };
}

const sessionCookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=${BASE}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

// ---------- Limits on wrong passwords ----------
// Per visitor address: 5 tries per 15 minutes. Per client, from everyone together: 30 per hour, which stops a slow
// guess spread over many addresses. A try counts before its password is checked, so firing many at once doesn't help.
// Kept in memory only (a restart clears them); nginx also caps how fast sign-in requests arrive.

const limits = {
  address: { max: 5, windowMs: 15 * 60_000, tries: new Map() },
  client: { max: 30, windowMs: 60 * 60_000, tries: new Map() },
};

function recentTries(limit, key) {
  const now = Date.now();
  const recent = (limit.tries.get(key) || []).filter((t) => now - t < limit.windowMs);
  if (recent.length) limit.tries.set(key, recent);
  else limit.tries.delete(key);
  return recent;
}
const overLimit = (limit, key) => recentTries(limit, key).length >= limit.max;
const countTry = (limit, key) => limit.tries.set(key, [...recentTries(limit, key), Date.now()]);

setInterval(() => {
  for (const limit of Object.values(limits)) for (const key of limit.tries.keys()) recentTries(limit, key);
}, 10 * 60_000).unref();

// ---------- Requests ----------

function sendHtml(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(303, { Location: location, 'Content-Length': 0 });
  res.end();
}

// Where to go after signing in: only somewhere inside that client's own preview.
function safeNext(client, candidate) {
  const home = `${BASE}/${client}/`;
  const ok = typeof candidate === 'string' && candidate.length < 2000 && candidate.startsWith(home)
    && !/[\\\u0000-\u001f\u007f]|\.\.|\/\//.test(candidate.slice(home.length - 1));
  return ok ? candidate : home;
}

function decoded(path) {
  try { return decodeURIComponent(path); } catch { return path; }
}

function readForm(req) {
  return new Promise((resolve) => {
    if (!String(req.headers['content-type']).startsWith('application/x-www-form-urlencoded')) return resolve(null);
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 4096) { resolve(null); req.destroy(); }
    });
    req.on('end', () => resolve(new URLSearchParams(body)));
    req.on('error', () => resolve(null));
  });
}

// Checked for unknown clients too, so a wrong name takes as long to refuse as a wrong password.
const UNKNOWN_CLIENT_HASH = await hashPassword(randomBytes(32).toString('hex'));

async function signIn(req, res) {
  const origin = req.headers.origin;
  if (origin && origin !== ORIGIN) return sendHtml(res, 403, 'Forbidden');
  const form = await readForm(req);
  const client = form?.get('client') || '';
  if (!CLIENT_NAME.test(client)) return redirect(res, `${BASE}/`);
  const next = safeNext(client, form.get('next'));
  const address = req.headers['x-client-ip'] || 'unknown';

  if (overLimit(limits.address, address) || overLimit(limits.client, client)) {
    console.log(`sign-in refused for ${client}: too many wrong passwords`);
    return sendHtml(res, 429, signInPage({ client, next, error: 'Too many attempts. Try again later.' }));
  }
  countTry(limits.address, address);
  countTry(limits.client, client);

  const record = clientRecord(client);
  const password = form.get('password') || '';
  const matches = await verifyPassword(password, record ? record.hash : UNKNOWN_CLIENT_HASH);
  if (!record || !matches || !password) {
    console.log(`sign-in failed for ${client}`);
    return sendHtml(res, 401, signInPage({ client, next, error: 'Incorrect password.' }));
  }

  limits.address.tries.delete(address);
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  res.setHeader('Set-Cookie', sessionCookie(`${client}.${expires}.${sign(client, expires, record)}`, SESSION_SECONDS));
  console.log(`signed in to ${client}`);
  redirect(res, next);
}

function signOut(req, res) {
  res.setHeader('Set-Cookie', sessionCookie('', 0));
  sendHtml(res, 200, homePage({ signedOut: true }));
}

async function route(req, res) {
  const url = new URL(req.url, ORIGIN);
  const path = url.pathname;

  // nginx's question before serving a file: does this visitor's cookie open the client in X-Preview-Client?
  if (path === `${BASE}/_check`) {
    const wanted = req.headers['x-preview-client'];
    res.writeHead(wanted && session(req)?.client === wanted ? 204 : 401).end();
    return;
  }
  if (path === `${BASE}/login`) return req.method === 'POST' ? signIn(req, res) : redirect(res, `${BASE}/`);
  if (path === `${BASE}/logout`) return signOut(req, res);
  if (path === `${BASE}/`) {
    const current = session(req);
    return sendHtml(res, 200, homePage({ client: current?.client, until: current?.expires }));
  }

  // Any other address under a client's folder only reaches here when nginx refused it: ask for the password.
  // nginx matched the decoded address (%62 = b), so decode it the same way to find the client.
  const match = decoded(path).match(CLIENT_PATH);
  if (match) return sendHtml(res, 401, signInPage({ client: match[1], next: safeNext(match[1], url.pathname) }));
  sendHtml(res, 404, 'Not found');
}

http
  .createServer((req, res) => {
    route(req, res).catch((err) => {
      console.error(err);
      if (!res.headersSent) sendHtml(res, 500, 'Something went wrong.');
      else res.destroy();
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Client preview sign-in listening on 127.0.0.1:${PORT}`));
