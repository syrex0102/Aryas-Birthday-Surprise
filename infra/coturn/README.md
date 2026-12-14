# Free Self-Hosted TURN Server (`coturn`) for Project Arya

Project Arya voice & video calls already use WebRTC DTLS-SRTP + Google STUN (`stun.l.google.com:19302`), which connects directly on Wi-Fi and most mobile networks without any paid service.

When both phones are behind strict symmetric cellular NATs or university/corporate firewalls, WebRTC needs a TURN relay. This directory provides a **100% free open-source `coturn` configuration** matching the exact short-lived HMAC-SHA1 credential generator in `supabase/functions/private-vault/index.ts`.

## Setup Steps (Zero Paid Third-Party SaaS)

1. Pick any free-tier Linux VM you control (for example Oracle Cloud Always Free Ampere/AMD VM or a home Ubuntu host with UDP/TCP 3478 forwarded).
2. Generate a random secret:
   ```bash
   openssl rand -hex 32
   ```
3. Put that secret in `turnserver.conf` (`static-auth-secret=...`) and set `realm=` to your host/IP.
4. Start `coturn`:
   ```bash
   docker compose up -d
   ```
5. Register the relay URL and secret in Supabase Edge Function secrets:
   ```bash
   supabase secrets set TURN_URLS="turn:YOUR_HOST_OR_IP:3478?transport=udp,turn:YOUR_HOST_OR_IP:3478?transport=tcp" TURN_SHARED_SECRET="YOUR_SECRET" TURN_USERNAME_TTL_SEC="3600"
   ```
6. Open **Messenger -> Call History -> Test NAT / ICE Reachability** in the app to verify live `srflx` + `relay` candidate gathering.

> Note: Never hardcode static TURN credentials in the mobile app bundle. `private-vault` mints short-lived 1-hour HMAC credentials dynamically per authorized device.
