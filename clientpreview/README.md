# Client previews

Private previews of client websites at `https://daniyalzia.co.uk/clientpreview/<client>/`, each behind its own password, for showing a client their site before it goes live on their own domain.

## How it works

- A client's site is a plain static build (HTML, CSS, JS, images, PDFs) in `/var/www/clientpreview/<client>/` on the apps server. nginx serves it directly.
- Before serving any file there, nginx asks `clientpreview.service` (this folder's `server.mjs`, on 127.0.0.1:3009) whether the visitor's cookie opens that client (`auth_request`). If not, the visitor gets the sign-in page instead of the file. Nothing in the client's own site takes part.
- Passwords are stored only as scrypt hashes in `/etc/clientpreview/clients.json` (root:clientpreview 640). Each password opens only its own client.
- Signing in sets one cookie, `__Secure-clientpreview` (HttpOnly, Secure, SameSite=Lax, Path=/clientpreview, 7 days). It holds the client's name and an expiry, signed with HMAC-SHA256 using `COOKIE_SECRET` from `/etc/clientpreview/env` (root only, made on the server by `install.sh`). The signature also covers the password's salt, so changing or removing a client's password signs everyone out of that client.
- Wrong passwords: 5 per visitor address per 15 minutes and 30 per client per hour, kept in memory. nginx also limits sign-in requests per address.
- Every response under `/clientpreview` carries `X-Robots-Tag: noindex, nofollow` and `Cache-Control: private, no-store`, so nothing is indexed and Cloudflare never caches a signed-in copy. None of it is in the sitemap.

## Files

| File | Installed as |
|---|---|
| `server.mjs`, `pages.mjs`, `auth.mjs` | run in place by `clientpreview.service` (no npm packages) |
| `passwords.mjs` | the password command, run as root (the Mac's `clientpreview` command calls it over SSH) |
| `clientpreview.service` | `/etc/systemd/system/clientpreview.service` |
| `nginx-http.conf` | `/etc/nginx/conf.d/clientpreview.conf` |
| `nginx-site.conf` | `/etc/nginx/snippets/clientpreview.conf`, included in the daniyalzia.co.uk server block |
| `install.sh` | one-time setup, safe to run again after changing the service or nginx files |
| `test.sh` | end-to-end test on a throwaway nginx and service on 127.0.0.1; touches nothing live |

## Adding a client

1. Build their site for the base path `/clientpreview/<client>/` (Astro: `base: '/clientpreview/<client>/'`).
2. Add a recipe for them under `clientpreview)` in `~/Claude/bin/deploy.sh` (folder, build command, output folder).
3. On the Mac: `clientpreview password <client>`, then `deploy clientpreview <client>`.
4. Send them the address and, separately, the password.

`clientpreview list` shows every client; `clientpreview remove <client>` deletes a client's password and published site.

## Changing this code

Run `bash clientpreview/test.sh` as root on the server (from a copy in /tmp is fine), then `deploy portfolio`, which restarts the service. After changing `clientpreview.service` or either nginx file, run `bash /var/www/portfolio/clientpreview/install.sh` on the server too.
