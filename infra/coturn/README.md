# Project Arya — Self-Hosted coturn STUN/TURN Deployment Guide

> **Deployment Status Transparency**: This directory provides production configuration, Docker Compose manifests, and security runbooks for self-hosted `coturn`. It is **NOT** auto-deployed to a remote VM from this workspace; you must deploy it on your own Linux host and configure the Supabase Edge Function secrets before TURN relay becomes active on phones. Until `TURN_URLS` and `TURN_SHARED_SECRET` are set in Supabase, Project Arya runs in Google STUN P2P mode (`stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`) cleanly without faking TURN status.

---

## 1. Recommended Server Requirements

- **OS**: Ubuntu 22.04 LTS / 24.04 LTS or Debian 12 (x86_64 or ARM64).
- **Compute / RAM**:
  - Minimum for a 2-person private vault (`arya-coturn`): **1 vCPU, 1 GB RAM** (Oracle Cloud Always Free Micro / Ampere VM or ~$4–$6/mo VPS).
  - Recommended headroom if concurrent HD 720p video relays happen often: **2 vCPU, 2 GB RAM**.
- **Network**:
  - Static public IPv4 address (and optional IPv6).
  - Dedicated host or dedicated IP if binding port `443` for TLS fallback (`turns:...:443?transport=tcp`).
  - NTP time synchronization enabled (`timedatectl status` -> `System clock synchronized: yes`), because coturn time-limited HMAC timestamps fail if server clock drifts from Supabase UTC time.

---

## 2. Coturn Installation Options

### Option A — Docker Engine + Compose (Recommended)
```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
```

### Option B — Native `apt` Package (Without Docker)
```bash
sudo apt-get update && sudo apt-get install -y coturn
```
If running natively, copy `turnserver.conf` to `/etc/turnserver.conf`, append `static-auth-secret=...`, `realm=...`, `cert=...`, `pkey=...`, enable `TURNSERVER_ENABLED=1` in `/etc/default/coturn`, and `sudo systemctl enable --now coturn`.

---

## 3. Docker Compose Deployment (`infra/coturn`)

1. Generate a 256-bit shared secret (keep ONLY on server + Supabase secrets):
   ```bash
   openssl rand -hex 32
   ```
2. Copy the environment template and restrict permissions:
   ```bash
   cd infra/coturn
   cp .env.example .env
   chmod 600 .env
   chmod +x start-coturn.sh
   ```
3. Edit `.env` with:
   - `TURN_REALM=turn.your-domain.com`
   - `TURN_SHARED_SECRET=<generated-64-hex-char-secret>`
   - `TURN_EXTERNAL_IP=<PUBLIC_IP>/<PRIVATE_IP>` *(only if the VM is behind 1:1 NAT like AWS EC2 / Oracle Cloud / GCP)*
   - `TURN_CERT_DIR=/etc/letsencrypt/live/turn.your-domain.com`
4. Start and inspect container health:
   ```bash
   docker compose up -d
   docker compose ps
   docker compose logs -n 50 --no-log-prefix
   ```

---

## 4. DNS Configuration

1. Create an `A` record:
   - Name: `turn` (or subdomain of choice, e.g. `turn.your-domain.com`)
   - Value: `<YOUR_SERVER_PUBLIC_IPV4>`
   - TTL: `300`
2. *(Optional)* Add an `AAAA` record if the host has native public IPv6.
3. **CRITICAL**: If using Cloudflare or another CDN, set proxy status to **DNS Only** (gray cloud). Orange-cloud HTTP proxies drop raw UDP/TCP TURN traffic on `3478`, `5349`, and `49152–65535`.

---

## 5. TLS Certificate Installation (Let's Encrypt Certbot)

For `turns:turn.your-domain.com:5349?transport=tcp` and `turns:turn.your-domain.com:443?transport=tcp`:

```bash
sudo apt-get install -y certbot
sudo certbot certonly --standalone -d turn.your-domain.com --non-interactive --agree-tos -m you@example.com
```

Because Certbot uses `0600` root symlinks inside `/etc/letsencrypt/live/` -> `../../archive/`, bind-mount `/etc/letsencrypt` OR deploy a renewal hook copying readable certs into `./certs`:

```bash
sudo tee /etc/letsencrypt/renewal-hooks/deploy/arya-coturn.sh >/dev/null <<'EOF'
#!/bin/sh
DEST="/opt/arya/infra/coturn/certs"
mkdir -p "$DEST"
cp -L /etc/letsencrypt/live/turn.your-domain.com/fullchain.pem "$DEST/fullchain.pem"
cp -L /etc/letsencrypt/live/turn.your-domain.com/privkey.pem "$DEST/privkey.pem"
chmod 644 "$DEST/fullchain.pem"
chmod 640 "$DEST/privkey.pem"
docker restart arya-coturn >/dev/null 2>&1 || true
EOF
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/arya-coturn.sh
sudo /etc/letsencrypt/renewal-hooks/deploy/arya-coturn.sh
```

> Note: Run Docker health check (`docker inspect --format='{{.State.Health.Status}}' arya-coturn`) after restart.

---

## 6. Firewall & Cloud Security Rules

Open the following **inbound** rules in BOTH OS firewall (`ufw`) AND your cloud provider's VPC Security Group / Network ACL:

| Port / Range | Protocol | Purpose |
| --- | --- | --- |
| `3478` | UDP & TCP | Standard STUN / TURN listening port |
| `5349` | TCP & UDP | TURN over TLS (`turns:`) |
| `443` | TCP | Optional HTTPS-port TLS fallback (`alt-tls-listening-port=443`) for strict enterprise/carrier firewalls |
| `49152:65535` | UDP | Allocated WebRTC relay media port range |

**Do NOT expose port `9641`** (`TURN_METRICS_PORT`) publicly; `start-coturn.sh` binds it to `127.0.0.1` only.

Example `ufw` rules:
```bash
sudo ufw allow 3478/udp
sudo ufw allow 3478/tcp
sudo ufw allow 5349/tcp
sudo ufw allow 5349/udp
sudo ufw allow 443/tcp
sudo ufw allow 49152:65535/udp
sudo ufw reload
```

*(On Oracle Cloud Ubuntu images, also check persistent `iptables` rules with `sudo iptables -L INPUT -n --line-numbers`.)*

---

## 7. Supabase Secrets Configuration

Set secrets strictly on the trusted backend (never in `.env` files committed to Git, `app.json`, or `EXPO_PUBLIC_*`):

```bash
supabase secrets set \
  --project-ref zihqtkwwrehfuxoujzsb \
  TURN_URLS="turn:turn.your-domain.com:3478?transport=udp,turn:turn.your-domain.com:3478?transport=tcp,turns:turn.your-domain.com:5349?transport=tcp,turns:turn.your-domain.com:443?transport=tcp" \
  TURN_SHARED_SECRET="<SAME-64-HEX-CHAR-SECRET-AS-COTURN>" \
  TURN_USERNAME_TTL_SEC="1800" \
  STUN_URLS="stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302"
```

Verify in Supabase Dashboard -> Edge Functions -> `private-vault` -> Secrets.  
Re-test `call-ice-config` behavior after setting secrets: `turnConfigured` transitions from `false` to `true`.

---

## 8. Temporary TURN Credential Architecture

1. Authorized vault device calls authenticated Edge Function action `call-ice-config` (`verify_jwt: true` + `authorizeDevice(...)` + Postgres DB rate limit `24/300s` per device and `48/300s` per vault).
2. `private-vault` generates short-lived credentials using `coturn`'s `use-auth-secret` algorithm:
   - `expiryEpoch = floor(now / 1000) + ttlSeconds` *(default `1800s`, clamped server-side `120..7200s`)*
   - `username = "${expiryEpoch}:${deviceId}"`
   - `credential = Base64(HMAC-SHA1(TURN_SHARED_SECRET, username))`
3. Only time-limited `username` + `credential` + `iceServers` + `expiresAtIso` are returned over HTTPS/TLS.
4. `TURN_SHARED_SECRET` never enters the Android APK, JS bundle, AsyncStorage, or GitHub.
5. For long calls exceeding the TTL window, `CallManagerContext` automatically detects upcoming credential expiry or network drops and refreshes `call-ice-config` cleanly via `pc.setConfiguration(...)` / `iceRestart`.

---

## 9. Android Application Integration & E2EE Boundary

- **STUN/TURN Config**: Client fetches `call-ice-config` cleanly via `VaultSyncService.ts` -> `buildRtcConfiguration(...)` in `artifacts/mobile/services/calls/callHelpers.ts`.
  - Default STUN (`stun:stun.l.google.com:19302`) is always preserved first.
  - Extra configurable STUN servers can be set safely via `expo.extra.extraStunUrls` in non-secret build config.
  - Direct P2P (`iceTransportPolicy: 'all'`) is preferred; TURN `relay` is selected by ICE when NAT/firewalls block direct paths, with automatic `relay` fallback on repeated ICE failure when TURN is active.
- **Security Distinction (Honest E2EE Boundary)**:
  - **Messenger & Diary**: Genuine device-to-device Signal Protocol / X3DH + Double Ratchet + AEAD ciphertext (`libsignal-client` / Tink HPKE) encrypted before leaving the device.
  - **Calling Signaling (`offer`, `answer`, `renegotiate`, `ice`, `hangup`, `busy`)**: Encrypted per authorized device with Signal Protocol E2EE before hitting Supabase (`private_call_signals`).
  - **WebRTC Audio/Video Media**: Encrypted point-to-point with **DTLS-SRTP**. Because Project Arya uses peer-to-peer WebRTC (no SFU media server), neither Supabase nor `coturn` decrypts RTP packets — `coturn` strictly forwards encrypted DTLS-SRTP UDP/TCP/TLS datagrams. However, `coturn` and network observers can observe IP addresses, packet sizes, timing, and call participation metadata; also frame-level SFrame insertable-streams transforms beyond `DTLS-SRTP` are not integrated in `react-native-webrtc`.

---

## 10. Server Monitoring

- **Health Status**:
  ```bash
  docker compose ps
  docker inspect --format='{{json .State.Health}}' arya-coturn
  ```
- **Prometheus Metrics (Localhost Only)**:
  ```bash
  curl -s http://127.0.0.1:9641/metrics | grep -E 'turn_traffic|turn_total_allocations|turn_status'
  ```
- **Active Bandwidth & Allocations**: Inspect `turn_traffic_rcvb` / `turn_traffic_sentb` metrics or `ss -uapn | grep 3478`.
- **Log Auditing**:
  ```bash
  docker compose logs -f --tail=100
  ```
  `simple-log` avoids plaintext payload logging; never pipe `TURN_SHARED_SECRET` to stdout.

---

## 11. Troubleshooting

| Symptom | Likely Root Cause | Fix |
| --- | --- | --- |
| `401 Unauthorized` / `438 Stale Nonce` on TURN allocate | `TURN_SHARED_SECRET` mismatch between `.env` and Supabase secrets, OR server UTC clock drift > ~5s | Verify exact secret hash (`echo -n "$TURN_SHARED_SECRET" \| sha256sum`) and run `chrony`/`systemd-timesyncd` |
| Works on same Wi-Fi, `relay` candidate missing (`relay:0`) | UDP `3478` or `49152–65535` blocked by cloud Security Group / UFW | Open both OS `ufw` AND cloud ingress ports `3478/udp+tcp`, `5349/tcp`, `443/tcp`, `49152:65535/udp` |
| `relay` candidate contains private IP `10.x` or `172.x` | VM behind 1:1 NAT missing `TURN_EXTERNAL_IP` | Set `TURN_EXTERNAL_IP=<PUBLIC_IP>/<PRIVATE_IP>` in `.env` and restart `coturn` |
| `turns:` TLS `5349` or `443` fails handshake | Expired/missing cert permissions or hostname mismatch vs `TURN_REALM` | Ensure `fullchain.pem`/`privkey.pem` match `TURN_REALM` SAN and run Certbot hook |
| One mobile carrier blocks UDP completely | Aggressive carrier CG-NAT firewall blocking non-443 UDP/TCP | Ensure `turns:<host>:443?transport=tcp` is in `TURN_URLS` and `TURN_ALT_TLS_PORT=443` on `coturn` |

---

## 12. Credential Rotation

Rotate `TURN_SHARED_SECRET` every 90 days (or immediately on suspected server exposure):
1. Generate new 64-hex secret (`openssl rand -hex 32`).
2. Update Supabase secret first (`TURN_SHARED_SECRET=<new>`) — newly initiated calls get credentials signed by the new secret.
3. Wait <= `TURN_USERNAME_TTL_SEC` (30 min max) or immediately reload `.env` on `coturn` and run `docker compose up -d` if zero active call overlap is required.
4. Confirm in `CallHistoryModal` -> **Test Network** that `relayCount >= 1` succeeds with zero failures.

---

## 13. Backup, Recovery & Cost Transparency

- **Stateless Recovery**: `coturn` stores zero persistent user state (credentials are stateless HMAC-SHA1 timestamps). Backing up `.env` (encrypted offline via password manager) + `turnserver.conf` + `docker-compose.yml` enables full node rebuild in < 5 minutes on any fresh Linux VM; Certbot re-issues TLS certs if lost.
- **Unavoidable External Costs (No Paid SaaS Added Automatically)**:
  - **Host / Bandwidth**: **$0/mo** on Oracle Cloud Always Free (Arm Ampere/Micro within free egress allowance, up to 10 TB/mo egress) or **~$4–$6/mo** on basic VPS providers (Hetzner, DigitalOcean, Linode, Vultr). Voice calls consume ~3–6 MB/min when relayed; HD video calls consume ~15–45 MB/min when relayed.
  - **Domain Name**: **~$10–$15/yr** for a custom DNS domain needed for valid `turns:` TLS certificates (or $0 with existing domain).
  - **TLS Certificates**: **$0** via Let's Encrypt Certbot.
