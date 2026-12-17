#!/bin/bash
# Sets up the client preview area on the apps server, and is safe to run again (it then just refreshes the
# service and nginx files from this folder). Run as root:  bash /var/www/portfolio/clientpreview/install.sh
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SITE=/etc/nginx/sites-available/daniyalzia.co.uk

# Its own no-login user: it can read the password hashes and nothing else of note.
id clientpreview >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin clientpreview

# Settings. The cookie secret is made here and never shown; only root can read it (systemd passes it to the service).
install -d -m 750 -o root -g clientpreview /etc/clientpreview
if [[ ! -s /etc/clientpreview/env ]]; then
  (umask 077; printf 'COOKIE_SECRET=%s\n' "$(openssl rand -hex 32)" > /etc/clientpreview/env)
  echo "Made a new cookie secret in /etc/clientpreview/env."
fi
if [[ ! -e /etc/clientpreview/clients.json ]]; then
  echo '{}' > /etc/clientpreview/clients.json
  chown root:clientpreview /etc/clientpreview/clients.json
  chmod 640 /etc/clientpreview/clients.json
fi

# Where the client sites go (deploy clientpreview <client> fills these).
install -d -m 755 -o root -g root /var/www/clientpreview

# The service
install -m 644 "$HERE/clientpreview.service" /etc/systemd/system/clientpreview.service
systemctl daemon-reload
systemctl enable --quiet clientpreview
systemctl restart clientpreview

# nginx: http-level settings, the locations, and one include in the daniyalzia.co.uk server block.
# Anything that fails nginx -t is put back as it was.
backup=$(mktemp -d)
cp -p "$SITE" "$backup/site"
[[ -e /etc/nginx/conf.d/clientpreview.conf ]] && cp -p /etc/nginx/conf.d/clientpreview.conf "$backup/http"
[[ -e /etc/nginx/snippets/clientpreview.conf ]] && cp -p /etc/nginx/snippets/clientpreview.conf "$backup/snippet"
install -m 644 "$HERE/nginx-http.conf" /etc/nginx/conf.d/clientpreview.conf
install -m 644 "$HERE/nginx-site.conf" /etc/nginx/snippets/clientpreview.conf
if ! grep -q 'include snippets/clientpreview.conf;' "$SITE"; then
  [[ -e /root/daniyalzia.co.uk.nginx.bak-before-clientpreview ]] || cp -p "$SITE" /root/daniyalzia.co.uk.nginx.bak-before-clientpreview
  grep -q '^    proxy_busy_buffers_size 64k;$' "$SITE" || { echo "Can't find where to add the include in $SITE. Add 'include snippets/clientpreview.conf;' to its server block by hand."; exit 1; }
  sed -i '/^    proxy_busy_buffers_size 64k;$/a\
\
    # Client previews (password-protected client websites): see /var/www/portfolio/clientpreview\
    include snippets/clientpreview.conf;' "$SITE"
fi
if nginx -t 2>/dev/null; then
  systemctl reload nginx
  rm -rf "$backup"
else
  nginx -t || true
  cp -p "$backup/site" "$SITE"
  if [[ -e $backup/http ]]; then cp -p "$backup/http" /etc/nginx/conf.d/clientpreview.conf; else rm -f /etc/nginx/conf.d/clientpreview.conf; fi
  if [[ -e $backup/snippet ]]; then cp -p "$backup/snippet" /etc/nginx/snippets/clientpreview.conf; else rm -f /etc/nginx/snippets/clientpreview.conf; fi
  echo "nginx rejected the new config, so it was put back as it was (nothing reloaded)."
  exit 1
fi

systemctl is-active --quiet clientpreview && echo "Client previews are set up: clientpreview.service is running and nginx is reloaded."
