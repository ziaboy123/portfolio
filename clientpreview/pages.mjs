// The pages the sign-in service shows, styled like the rest of daniyalzia.co.uk (same colours, type and buttons
// as app/globals.css). Plain HTML forms, no JavaScript.

const STYLE = `
:root {
  color-scheme: dark;
  --bg: #000; --tile: #0d0d0f; --hairline-hi: rgba(255, 255, 255, 0.16);
  --fg: #f5f5f7; --fg-2: #a1a1a6; --fg-3: #86868b; --brand-hi: #dc2626; --link: #ff5f57;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --font-ui: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', Inter, 'Segoe UI', 'Helvetica Neue', system-ui, sans-serif;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  min-height: 100vh; display: flex; flex-direction: column;
  background: var(--bg); color: var(--fg); font-family: var(--font-ui);
  -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility;
}
::selection { background: rgba(220, 38, 38, 0.35); color: #fff; }
a { color: inherit; }
:focus-visible { outline: 2px solid var(--fg); outline-offset: 3px; border-radius: 6px; }
.bar { width: 100%; max-width: 1120px; height: 52px; margin: 0 auto; padding: 0 22px; display: flex; align-items: center; }
.mark { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600; letter-spacing: -0.02em; text-decoration: none; }
.mark-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--brand-hi); box-shadow: 0 0 12px rgba(220, 38, 38, 0.8); }
main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 40px 22px 96px; }
.panel { width: 100%; max-width: 400px; }
h1 { font-size: clamp(36px, 7vw, 48px); font-weight: 700; letter-spacing: -0.045em; line-height: 1.04; }
.lede { margin-top: 14px; font-size: 17px; line-height: 1.47; letter-spacing: -0.01em; color: var(--fg-2); }
form.signin { margin-top: 36px; display: flex; flex-direction: column; }
label { font-size: 14px; font-weight: 500; color: var(--fg-2); margin-bottom: 8px; }
input {
  width: 100%; height: 50px; padding: 0 16px; border-radius: 12px;
  border: 1px solid var(--hairline-hi); background: var(--tile); color: var(--fg);
  font: inherit; font-size: 17px; transition: border-color 0.2s var(--ease);
}
input:focus { outline: none; border-color: rgba(255, 255, 255, 0.45); }
input[aria-invalid="true"] { border-color: var(--link); }
.error { margin-top: 10px; font-size: 14px; color: var(--link); }
.note { margin-top: 14px; font-size: 13px; color: var(--fg-3); text-align: center; }
.btn {
  display: inline-flex; align-items: center; justify-content: center; height: 50px; padding: 0 24px;
  border: 1px solid transparent; border-radius: 980px; font: inherit; font-size: 17px; font-weight: 500; letter-spacing: -0.01em;
  text-decoration: none; cursor: pointer; transition: background 0.25s var(--ease), transform 0.25s var(--ease);
}
.btn:active { transform: scale(0.97); }
.btn-primary { background: var(--fg); color: #000; }
.btn-primary:hover { background: #fff; }
.btn-secondary { background: rgba(255, 255, 255, 0.08); color: var(--fg); border-color: rgba(255, 255, 255, 0.08); }
.btn-secondary:hover { background: rgba(255, 255, 255, 0.14); }
form.signin .btn { margin-top: 20px; width: 100%; }
.actions { margin-top: 32px; display: flex; flex-wrap: wrap; gap: 12px; }
footer { padding: 22px; text-align: center; font-size: 12px; color: var(--fg-3); }
footer a { text-decoration: none; }
footer a:hover { text-decoration: underline; text-underline-offset: 3px; }
`;

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// sabrina -> Sabrina, acme-studio -> Acme Studio
export const displayName = (client) => client.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

function layout(title, body) {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#000000">
<title>${escapeHtml(title)} — Daniyal Zia</title>
<style>${STYLE}</style>
</head>
<body>
<header class="bar"><a class="mark" href="/"><span class="mark-dot" aria-hidden="true"></span>Daniyal Zia</a></header>
<main><div class="panel">
${body}
</div></main>
<footer><a href="/privacy">Privacy</a></footer>
</body>
</html>
`;
}

export function signInPage({ client, next, error }) {
  const invalid = error ? ' aria-invalid="true" aria-describedby="error"' : '';
  return layout('Private preview', `<h1>Private preview.</h1>
<p class="lede">This website is still being built and isn’t public yet. Enter the password you were given to view it.</p>
<form class="signin" method="post" action="/clientpreview/login">
<input type="hidden" name="client" value="${escapeHtml(client)}">
<input type="hidden" name="next" value="${escapeHtml(next)}">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus${invalid}>
${error ? `<p class="error" id="error" role="alert">${escapeHtml(error)}</p>` : ''}
<button class="btn btn-primary" type="submit">View preview</button>
<p class="note">You’ll stay signed in on this device for 7 days.</p>
</form>`);
}

export function homePage({ client, until, signedOut }) {
  if (client) {
    const date = until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' }).replace(' ', '&nbsp;');
    return layout('Client previews', `<h1>Client previews.</h1>
<p class="lede">You’re signed in to the ${escapeHtml(displayName(client))} preview until ${date}.</p>
<div class="actions">
<a class="btn btn-primary" href="/clientpreview/${escapeHtml(client)}/">Open the preview</a>
<form method="post" action="/clientpreview/logout"><button class="btn btn-secondary" type="submit">Sign out</button></form>
</div>`);
  }
  if (signedOut) {
    return layout('Signed out', `<h1>Signed out.</h1>
<p class="lede">To view the preview again, open the link you were sent and enter the password.</p>`);
  }
  return layout('Client previews', `<h1>Client previews.</h1>
<p class="lede">Private previews of websites I’m building for clients. To see yours, open the link you were sent.</p>`);
}
