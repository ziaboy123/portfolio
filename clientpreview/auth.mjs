// Shared by the sign-in service (server.mjs) and the password command (passwords.mjs):
// client names, password hashing and the file that holds the hashes.
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, statSync, chownSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export const CLIENTS_FILE = process.env.CLIENTPREVIEW_CLIENTS || '/etc/clientpreview/clients.json';
export const SITES_DIR = process.env.CLIENTPREVIEW_SITES || '/var/www/clientpreview';

// A client's name is its address (/clientpreview/<name>/) and its folder, so: lowercase letters, digits and hyphens.
// nginx matches the same pattern (nginx-site.conf).
export const CLIENT_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const RESERVED_NAMES = new Set(['login', 'logout']);

// scrypt at N=2^15, r=8 uses 32 MB and about a tenth of a second per check: slow for anyone guessing, unnoticeable when signing in.
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_BYTES = 32;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize('NFC'), salt, KEY_BYTES, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  const [kind, N, r, p, salt, key] = String(stored).split('$');
  if (kind !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await scryptAsync(password.normalize('NFC'), Buffer.from(salt, 'base64url'), expected.length,
    { N: Number(N), r: Number(r), p: Number(p), maxmem: COST.maxmem });
  return timingSafeEqual(actual, expected);
}

// The salt changes with every new password, so signing it into session cookies ends old sessions on a password change.
export function saltOf(stored) {
  return String(stored).split('$')[4] || '';
}

// { "<client>": { "hash": "scrypt$...", "updated": "<ISO date>" } }
export function readClients() {
  return JSON.parse(readFileSync(CLIENTS_FILE, 'utf8'));
}

// Written to a temporary file and renamed into place, so the service never reads half a file.
// Keeps the folder's group (clientpreview), which is what lets the service read it.
export function writeClients(clients) {
  const tmp = `${CLIENTS_FILE}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(clients, null, 2)}\n`, { mode: 0o640 });
  const { gid } = statSync(dirname(CLIENTS_FILE));
  if (process.getuid?.() === 0) chownSync(tmp, 0, gid);
  renameSync(tmp, CLIENTS_FILE);
}
