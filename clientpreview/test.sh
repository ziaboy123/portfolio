#!/bin/bash
# End-to-end check of the client preview gate: a throwaway copy of the nginx config and the service on 127.0.0.1
# (ports 18080 and 3019), with made-up clients "alpha" and "beta" and random passwords. Touches nothing live.
# Run as root on the apps server (it needs nginx and Node 22):  bash clientpreview/test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
NODE=${NODE:-/opt/node-v22.23.2/bin/node}
T=$(mktemp -d /tmp/clientpreview-test.XXXXXX)
chmod 755 "$T"
SVC=
cleanup() {
  [[ -f $T/nginx.pid ]] && kill "$(cat "$T/nginx.pid")" 2>/dev/null
  [[ -n $SVC ]] && kill "$SVC" 2>/dev/null
  rm -rf "$T"
}
trap cleanup EXIT

export COOKIE_SECRET=$(openssl rand -hex 32) CLIENTPREVIEW_CLIENTS=$T/clients.json PORT=3019
export PW_ALPHA=$(openssl rand -hex 12) PW_BETA=$(openssl rand -hex 12)

mkdir -p "$T"/www/clientpreview/{alpha/about,beta} "$T/tmp"
echo '<p>alpha home</p>' > "$T/www/clientpreview/alpha/index.html"
echo '<p>alpha about</p>' > "$T/www/clientpreview/alpha/about/index.html"
echo 'body {}' > "$T/www/clientpreview/alpha/style.css"
echo '<p>alpha not found</p>' > "$T/www/clientpreview/alpha/404.html"
echo 'hidden' > "$T/www/clientpreview/alpha/.env"
echo '<p>beta home</p>' > "$T/www/clientpreview/beta/index.html"
chmod -R a+rX "$T/www"

set_passwords() {
  "$NODE" --input-type=module -e "
    import { hashPassword, writeClients } from '$HERE/auth.mjs';
    const at = new Date().toISOString();
    writeClients({ alpha: { hash: await hashPassword(process.env.PW_ALPHA), updated: at },
                   beta: { hash: await hashPassword(process.env.PW_BETA), updated: at } });"
}
set_passwords

"$NODE" "$HERE/server.mjs" > "$T/service.log" 2>&1 &
SVC=$!

sed -e 's/127\.0\.0\.1:3009/127.0.0.1:3019/g' -e "s#root /var/www;#root $T/www;#" "$HERE/nginx-site.conf" > "$T/site.conf"
cat > "$T/nginx.conf" <<EOF
pid $T/nginx.pid;
error_log $T/error.log;
events {}
http {
    include /etc/nginx/mime.types;
    access_log off;
    client_body_temp_path $T/tmp/body;
    proxy_temp_path $T/tmp/proxy;
    fastcgi_temp_path $T/tmp/fastcgi;
    uwsgi_temp_path $T/tmp/uwsgi;
    scgi_temp_path $T/tmp/scgi;
    include /etc/nginx/conf.d/arena-client-ip.conf;
    include $HERE/nginx-http.conf;
    server {
        listen 127.0.0.1:18080;
        server_name daniyalzia.co.uk;
        add_header X-Site-Header "inherited" always;
        include $T/site.conf;
        location / { return 200 "portfolio\n"; }
    }
}
EOF
nginx -q -t -c "$T/nginx.conf" -p "$T/" || exit 1
nginx -c "$T/nginx.conf" -p "$T/"
for _ in $(seq 50); do curl -s -o /dev/null http://127.0.0.1:3019/clientpreview/ && break; sleep 0.1; done

# ---------- helpers ----------
URL=http://127.0.0.1:18080
passed=0; failed=0
check() { # check <what> <expected> <actual>
  if [[ $3 == "$2" ]]; then passed=$((passed + 1)); echo "  ok    $1"
  else failed=$((failed + 1)); echo "  FAIL  $1: expected '$2', got '$3'"; fi
}
get() { curl -s -H 'Host: daniyalzia.co.uk' "$@"; }
code() { get -o /dev/null -w '%{http_code}' "$@"; }
header() { local name=$1; shift; get -D - -o /dev/null "$@" | hdr "$name"; }
hdr() { tr -d '\r' | grep -i "^$1:" | head -1 | cut -d' ' -f2-; }
status() { head -1 | cut -d' ' -f2; }
# signin <visitor address> <client> <password> [next] [more curl arguments]: prints the response headers
signin() {
  printf %s "$3" > "$T/password"
  get -D - -o "$T/signin-body" -H "CF-Connecting-IP: $1" --data-urlencode "client=$2" \
    --data-urlencode "password@$T/password" --data-urlencode "next=${4:-/clientpreview/$2/}" "${@:5}" "$URL/clientpreview/login"
}
sign_cookie() { # sign_cookie <client> <expiry, unix seconds>: a correctly signed cookie, made with the test secret
  "$NODE" --input-type=module -e "
    import { createHmac } from 'node:crypto';
    import { readClients, saltOf } from '$HERE/auth.mjs';
    const [client, exp] = ['$1', '$2'];
    const sig = createHmac('sha256', process.env.COOKIE_SECRET).update(client + '.' + exp + '.' + saltOf(readClients()[client].hash)).digest('base64url');
    console.log('__Secure-clientpreview=' + client + '.' + exp + '.' + sig);"
}

echo "Signed out"
check "a client's page asks for the password" 401 "$(code "$URL/clientpreview/alpha/")"
check "and shows the sign-in form" 1 "$(get "$URL/clientpreview/alpha/" | grep -c 'name="password"')"
check "a CSS file isn't served" 401 "$(code "$URL/clientpreview/alpha/style.css")"
check "nor to a HEAD request" 401 "$(code -I "$URL/clientpreview/alpha/style.css")"
check "noindex header" "noindex, nofollow" "$(header X-Robots-Tag "$URL/clientpreview/alpha/")"
check "no-store header" "private, no-store" "$(header Cache-Control "$URL/clientpreview/alpha/")"
check "the site's own headers still apply" inherited "$(header X-Site-Header "$URL/clientpreview/alpha/")"
check "the rest of the site gets neither header" "" "$(header X-Robots-Tag "$URL/")$(header Cache-Control "$URL/")"
check "the check endpoint can't be reached from outside" 404 "$(code "$URL/clientpreview/_check")"
check "/clientpreview gets its slash" https://daniyalzia.co.uk/clientpreview/ "$(header Location "$URL/clientpreview")"
check "/clientpreview/alpha gets its slash" https://daniyalzia.co.uk/clientpreview/alpha/ "$(header Location "$URL/clientpreview/alpha")"
check "a malformed client name is 404" 404 "$(code "$URL/clientpreview/Alpha/")"
check "the landing page loads" 200 "$(code "$URL/clientpreview/")"
check "the address is escaped in the form" 0 "$(get "$URL/clientpreview/alpha/%22%3E%3Cscript%3E" | grep -c '"><script>')"

echo "Signing in"
check "a wrong password is refused" 401 "$(signin 192.0.2.1 alpha wrong-password | status)"
check "with a plain error" 1 "$(grep -c 'Incorrect password.' "$T/signin-body")"
check "an unknown client is refused the same way" 401 "$(signin 192.0.2.2 gamma "$PW_ALPHA" | status)"
response=$(signin 192.0.2.3 alpha "$PW_ALPHA" /clientpreview/alpha/about/)
check "the right password signs in" 303 "$(status <<<"$response")"
check "and goes back to the page asked for" /clientpreview/alpha/about/ "$(hdr Location <<<"$response")"
set_cookie=$(hdr Set-Cookie <<<"$response")
check "cookie: Path=/clientpreview, 7 days, HttpOnly, Secure, SameSite=Lax" 1 \
  "$(grep -c '^__Secure-clientpreview=alpha\.[0-9]*\.[A-Za-z0-9_-]*; Path=/clientpreview; Max-Age=604800; HttpOnly; Secure; SameSite=Lax$' <<<"$set_cookie")"
C="Cookie: ${set_cookie%%;*}"
check "signed in, the page is served" "<p>alpha home</p>" "$(get -H "$C" "$URL/clientpreview/alpha/")"
check "so are its files" text/css "$(header Content-Type -H "$C" "$URL/clientpreview/alpha/style.css")"
check "and they aren't cached" "private, no-store" "$(header Cache-Control -H "$C" "$URL/clientpreview/alpha/style.css")"
check "a folder without its slash gets one" /clientpreview/alpha/about/ "$(header Location -H "$C" "$URL/clientpreview/alpha/about")"
check "a missing page shows the site's own 404" "404 <p>alpha not found</p>" \
  "$(code -H "$C" "$URL/clientpreview/alpha/nope") $(get -H "$C" "$URL/clientpreview/alpha/nope")"
check "dotfiles are never served" 404 "$(code -H "$C" "$URL/clientpreview/alpha/.env")"
check "the landing page offers to sign out" 1 "$(get -H "$C" "$URL/clientpreview/" | grep -c '>Sign out<')"
check "next= can't leave the client's preview" /clientpreview/alpha/ "$(signin 192.0.2.4 alpha "$PW_ALPHA" https://example.com/ | hdr Location)"
check "not even as //host" /clientpreview/alpha/ "$(signin 192.0.2.5 alpha "$PW_ALPHA" //example.com/x | hdr Location)"
check "a sign-in posted from another site is refused" 403 "$(signin 192.0.2.6 alpha "$PW_ALPHA" '' -H 'Origin: https://example.com' | status)"

echo "One client per password"
check "alpha's cookie doesn't open beta" 401 "$(code -H "$C" "$URL/clientpreview/beta/")"
check "not through ../" 401 "$(code --path-as-is -H "$C" "$URL/clientpreview/alpha/../beta/")"
check "not through %-encoding" 401 "$(code -H "$C" "$URL/clientpreview/%62eta/index.html")"
value=${set_cookie#*=}; value=${value%%;*}
check "not by renaming the cookie's client" 401 "$(code -H "Cookie: __Secure-clientpreview=beta.${value#alpha.}" "$URL/clientpreview/beta/")"
check "an expired cookie is refused" 401 "$(code -H "Cookie: $(sign_cookie alpha $(($(date +%s) - 60)))" "$URL/clientpreview/alpha/")"
check "a cookie made with the right secret works (control)" 200 "$(code -H "Cookie: $(sign_cookie alpha $(($(date +%s) + 60)))" "$URL/clientpreview/alpha/")"
PW_ALPHA=$(openssl rand -hex 12) set_passwords
check "changing a password signs that client out" 401 "$(code -H "$C" "$URL/clientpreview/alpha/")"
check "signing out clears the cookie" 1 "$(get -D - -o /dev/null -X POST "$URL/clientpreview/logout" | hdr Set-Cookie | grep -c 'Max-Age=0;')"

echo "Limits"
for _ in 1 2 3 4 5; do signin 198.51.100.7 beta wrong-password >/dev/null; done
check "after 5 wrong passwords, one address must wait" 429 "$(signin 198.51.100.7 beta "$PW_BETA" | status)"
check "another address still signs in" 303 "$(signin 198.51.100.8 beta "$PW_BETA" | status)"
codes=$(for _ in $(seq 8); do code -H 'CF-Connecting-IP: 198.51.100.9' "$URL/clientpreview/login"; echo -n ' '; done)
check "nginx slows a flood of sign-in requests" "303 303 303 303 303 303 429 429 " "$codes"

echo
echo "$passed passed, $failed failed"
if ((failed)); then echo "--- service log"; cat "$T/service.log"; echo "--- nginx errors"; cat "$T/error.log"; fi
exit $((failed > 0))
