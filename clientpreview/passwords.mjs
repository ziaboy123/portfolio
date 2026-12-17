// Client preview passwords. Run as root on the server (the Mac's `clientpreview` command does this over SSH):
//
//   node passwords.mjs set <client>      set or change a client's password: you type it, only a scrypt hash is stored
//   node passwords.mjs list              every client, when its password was set and when its site was published
//   node passwords.mjs remove <client>   delete a client's password and its published site (asks first)
//   node passwords.mjs has <client>      exit status 0 if the client has a password (used by deploy)
import { existsSync, rmSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { CLIENT_NAME, RESERVED_NAMES, SITES_DIR, hashPassword, readClients, writeClients } from './auth.mjs';

const MIN_LENGTH = 12;
const [command, client] = process.argv.slice(2);
const previewUrl = (name) => `https://daniyalzia.co.uk/clientpreview/${name}/`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function checkName(name) {
  if (!name) fail(`Usage: ${command} <client>`);
  if (!CLIENT_NAME.test(name) || RESERVED_NAMES.has(name)) {
    fail('A client name is lowercase letters, digits and hyphens (for example sabrina or acme-studio), and not "login" or "logout".');
  }
}

// Reads a line from the terminal without showing it.
function askHidden(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) fail('Run this from a terminal (ssh -t) so the password can be typed.');
  return new Promise((resolve) => {
    let value = '';
    const finish = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') { finish(); return resolve(value); }
        if (ch === '\u0003') { finish(); process.exit(130); } // Ctrl-C
        if (ch === '\u007f' || ch === '\b') value = Array.from(value).slice(0, -1).join('');
        else if (ch >= ' ') value += ch;
      }
    };
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.on('data', onData);
    stdin.resume();
  });
}

async function confirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

const formatDate = (date) => date.toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
});

function publishedAt(name) {
  try { return statSync(`${SITES_DIR}/${name}/index.html`).mtime; } catch { return null; }
}

const clients = readClients();

switch (command) {
  case 'set': {
    checkName(client);
    const existed = Object.hasOwn(clients, client);
    console.log(existed ? `Changing the password for ${client}.` : `Adding a new client: ${client}.`);
    const password = await askHidden('Password: ');
    if (Array.from(password).length < MIN_LENGTH) fail(`Use at least ${MIN_LENGTH} characters. Nothing was changed.`);
    if ((await askHidden('Type it again: ')) !== password) fail('The two didn’t match. Nothing was changed.');
    clients[client] = { hash: await hashPassword(password), updated: new Date().toISOString() };
    writeClients(clients);
    console.log(existed ? 'Saved. Anyone signed in to this preview has been signed out and needs the new password.' : 'Saved.');
    console.log(`Preview address: ${previewUrl(client)}`);
    if (!publishedAt(client)) console.log(`Nothing is published there yet: deploy clientpreview ${client}`);
    break;
  }
  case 'list': {
    const names = Object.keys(clients).sort();
    if (!names.length) { console.log('No clients yet. Add one with: clientpreview password <client>'); break; }
    const rows = names.map((name) => {
      const published = publishedAt(name);
      return [name, formatDate(new Date(clients[name].updated)), published ? formatDate(published) : 'not published'];
    });
    const header = ['Client', 'Password set', 'Site published'];
    const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
    for (const row of [header, ...rows]) console.log(row.map((cell, i) => cell.padEnd(widths[i])).join('   ').trimEnd());
    break;
  }
  case 'remove': {
    checkName(client);
    const site = `${SITES_DIR}/${client}`;
    if (!Object.hasOwn(clients, client) && !existsSync(site)) fail(`There's no client called ${client}.`);
    if (!(await confirm(`Remove ${client}? Its password and its published site (${site}) will be deleted.`))) break;
    delete clients[client];
    writeClients(clients);
    rmSync(site, { recursive: true, force: true });
    console.log(`Removed ${client}. Anyone signed in to it has been signed out.`);
    break;
  }
  case 'has':
    process.exit(client && Object.hasOwn(clients, client) ? 0 : 1);
    break;
  default:
    fail('Usage: node passwords.mjs set|list|remove|has <client>');
}
