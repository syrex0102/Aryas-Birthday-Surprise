# Project Arya — Two-Phone WebRTC STUN + TURN Real-Device Verification Plan

> Use this matrix with **two physical Android phones** (Phone A = Primary `Anup`, Phone B = Paired device e.g. `Arya`) after building and installing `app-release.apk`, deploying `coturn`, and configuring Supabase `TURN_URLS` + `TURN_SHARED_SECRET`.
> Do **not** check any box below unless observed on physical hardware.

---

## Pre-Flight Verification Checklist

1. **In-App NAT Probe (`CallHistoryModal` -> Test Network)** on both Phone A and Phone B:
   - [ ] `STUN` returns `srflxCount >= 1` (`stun:stun.l.google.com:19302`).
   - [ ] When `coturn` is deployed & configured, `TURN Active` appears and `relayCount >= 1`.
   - [ ] Protocol breakdown shows expected UDP/TCP/TLS relay candidates (`udp`, `tcp`, `tls`).
2. **Privacy & Identity**:
   - [ ] Caller & callee display permanent registered identities (`Anup` and paired name) on incoming, active, and call-history screens.
   - [ ] Screen-lock biometric prompt stays suppressed during active calls (both foreground & PiP).
   - [ ] Call signals in Supabase (`private_call_signals`) contain ciphertext only (`Signal v2`).

---

## 6-Case Physical Network Compatibility Matrix

| # | Phone A Network | Phone B Network | Call Type (Voice & Video) | Expected Preferred ICE Path | Expected Fallback / Recovery | Observed Candidate Type (`host` / `srflx` / `relay`) | Protocol (`udp` / `tcp` / `tls`) | Pass / Fail & Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Same Home Wi-Fi | Same Home Wi-Fi | Voice + Video | Direct LAN (`host`) or `srflx` | P2P preferred (`TURN` unused unless LAN isolated) | _Pending device run_ | _Pending_ | |
| 2 | Home Wi-Fi | Cellular 4G/5G | Voice + Video | `srflx` P2P or `relay` fallback | If symmetric mobile NAT blocks STUN, `coturn` UDP/TCP relay connects within < 5s | _Pending device run_ | _Pending_ | |
| 3 | Cellular 4G/5G | Home Wi-Fi | Voice + Video | `srflx` P2P or `relay` fallback | Same two-way audio + bidirectional video verified | _Pending device run_ | _Pending_ | |
| 4 | Cellular 4G/5G | Cellular 4G/5G (same carrier) | Voice + Video | `relay` (`coturn`) or `srflx` | Relay handles hairpinning/CG-NAT | _Pending device run_ | _Pending_ | |
| 5 | Carrier A Mobile Data | Carrier B Mobile Data | Voice + Video | `relay` (`coturn` UDP -> TCP/TLS fallback) | Cross-carrier NAT traversal verified | _Pending device run_ | _Pending_ | |
| 6 | Restrictive / Corporate Wi-Fi (UDP blocked) | Mobile Data / Symmetric NAT | Voice + Video | `turns:<host>:443?transport=tcp` or `:5349` relay | UDP blocked -> TCP/TLS `443` TURN succeeds | _Pending device run_ | _Pending_ | |

---

## Resilience, Fallback & Resource Checks

| Scenario | Steps | Expected Behavior | Status |
| --- | --- | --- | --- |
| **Mid-call Wi-Fi <-> Mobile Data Handover** | Start call on Wi-Fi; turn Wi-Fi off cleanly on Phone A mid-call | Native `onNetworkRouteChanged` + ICE state triggers `iceRestart: true`, refreshes TURN config if needed, renegotiates via Signal `renegotiate`, resumes media without hanging up | _NEEDS REAL-DEVICE TESTING_ |
| **UDP Blocked -> TCP / TLS 443 Fallback** | Block outbound UDP `3478` & `49152-65535` on test router/firewall | ICE selects `turn:...:3478?transport=tcp` or `turns:...:443?transport=tcp` relay candidate automatically | _NEEDS REAL-DEVICE TESTING_ |
| **Expired / Unauthorized TURN Rejection** | Test expired UNIX timestamp username or altered credential against `coturn` | `coturn` rejects `ALLOCATE` with `401 Unauthorized` / `438`; active long calls auto-refresh before TTL expiry | _Automated crypto check passes; live server NEEDS DEPLOYMENT_ |
| **Camera Switch, Mute, Speaker/BT, PiP** | Toggle mute, switch front/back camera, switch earpiece/speaker, press Home (PiP) | Two-way audio/video stays clear; fingerprint modal does NOT interrupt active call; microphone & camera stop immediately on End Call | _NEEDS REAL-DEVICE TESTING_ |
| **Low-RAM (3GB / 4GB) Thermal / Battery Check** | Run 10-min video call on 3–4 GB RAM Android device | Adaptive capture starts at `480x360 @ 18fps` (`3GB`) or `640x480 @ 24fps` (`4GB`), RTCRtpSender caps maxBitrate, clean teardown leaves 0 lingering tracks | _NEEDS REAL-DEVICE TESTING_ |
