# Project Arya — Infrastructure, Push, and Incoming-Call Architecture

Date: 2026-12-19
Branch: `freebuff-development`

## 1. Current audit

Project Arya already uses Supabase as the single backend:

- Postgres tables under `supabase/migrations` for devices, pairing, Signal keys,
  encrypted chat, diary, shared records, calls, and reading progress.
- Supabase Auth with per-device anonymous users.
- Supabase Realtime broadcast for `space-update`, `typing`, `presence`, and
  `listen_sync`.
- Supabase Edge Function `private-vault` using the service role for privileged
  operations and device authorization.
- Supabase Storage for encrypted chat attachments.
- `expo-notifications` for local notifications.
- Android native module `aaru-audio-system` with a local incoming-call ring and
  full-screen notification when JS is alive.
- Server-side Signal Protocol v2 E2EE. The server sees ciphertext only.
- Local encrypted private-space snapshot stored in AsyncStorage. It contains
  the durable chat/diary outbox (`chatOutboxIds`, `diaryOutboxIds`).
- Encrypted chat backup export/import (`arya-e2ee-chat-backup-v2`) in the
  Messenger extra panel.

Before this change, there was no working remote push transport. The
`private_push_tokens` table existed in the live database but had no current
client or Edge Function use in this branch.

## 2. Providers: chosen and rejected

### Chosen

| Provider | Responsibility | Why |
| --- | --- | --- |
| Supabase PostgreSQL / Auth / Realtime / Edge Functions / Storage | Single authoritative source of truth, auth, encrypted sync, privileged server actions, encrypted attachments | Already integrated; RLS and per-device auth exist; avoids split writes |
| Expo Push Service (over FCM on Android) | Remote notification transport for background messages and incoming calls | Already using `expo-notifications`; no FCM server key in the app; fits Expo SDK 54 |
| Firebase Cloud Messaging (FCM) | Android delivery underneath Expo Push | Free transport; requires one Firebase project and FCM V1 credentials |
| Local AsyncStorage + Expo SecureStore | Encrypted local snapshot, durable queue, token cache | Already integrated; works offline and survives restarts |

### Evaluated but not integrated

| Provider | Current free-tier notes (checked 2026-12-19) | Decision |
| --- | --- | --- |
| Firebase Firestore / Realtime Database / Auth | Spark plan is free with quotas; FCM itself is no-cost. | Not selected as a second database. It would duplicate the authoritative encrypted data model and add migration risk. FCM is used only as push transport. |
| Appwrite | Free project: 1 database, 1 bucket, 2 functions, 5 GB bandwidth, 2 GB storage, 750K function executions, 75K MAU shared across up to 2 projects; pauses after 1 week of inactivity. | Not selected. No concrete workload that Supabase does not already cover. |
| Cloudflare D1 / R2 / Workers / Durable Objects | R2 free: 10 GB-month storage, 1M Class A and 10M Class B operations/month, free egress. D1 has separate limits. | Not selected. R2 is only justified if attachment volume exceeds Supabase Storage free limits. It must be backup or independent object storage, never a second writable message database. |
| Turso | Free: 100 databases, 5 GB storage, 500M rows read and 10M rows written/month, 3 GB syncs/month, 1-day point-in-time restore. | Not selected. Local SQLite is not currently used; adding distributed SQLite would add a second database for no measured need. |
| Neon | Free: 100 projects, 100 CU-hours/project/month, 1 GB storage/project (20 GB account cap), 5 GB egress/project, scale to zero after 5 minutes. | Not selected. Another Postgres would duplicate Supabase Postgres. |
| Upstash Redis | Free: 1 database, 250 MB data, 10 GB bandwidth, 500K commands/month. | Not selected. Current rate limits are already in Postgres; no measured cache or coordination bottleneck. |

Do not add a provider only to increase the provider count. None of these free
tiers is promised as lifetime-free. Recheck official pricing before relying on
a limit.

## 3. Data responsibility map

| Data | Authoritative store | Notes |
| --- | --- | --- |
| Device registration and pairing | `private_vault_devices`, `private_vault_pairing_requests` | Server-authorized per anonymous auth user |
| Message metadata and ciphertext | `private_chat_messages`, `private_chat_envelopes` | Ciphertext only; Signal v2 envelopes |
| Delivery / read / edit / delete state | `private_chat_messages` fields and Signal status | Existing sync paths unchanged |
| Diary entries | `private_diary_entries` | Ciphertext and wrapped keys |
| Shared features, memories, music metadata | `private_shared_records` | Encrypted payloads |
| Calls and signaling | `private_call_sessions`, `private_call_signals` | Encrypted offer/answer/ICE signals |
| Push tokens and notification prefs | `private_push_tokens` | Service-role only; token is not a message body |
| Push deduplication | `private_push_events` | Short-lived (`message`, `incoming_call`, `call_dismiss`) |
| Local offline state and outbox | Encrypted AsyncStorage snapshot | Survives process restart; not a second server database |
| Encrypted user backup | Local `.aryabak` export file | Passphrase held by user; key not stored in backup |

No plaintext message body is copied to a push provider, push payload, or
secondary database.

## 4. Synchronization and failure behavior

The existing sync model is preserved:

- Stable IDs and idempotent `chat-send`, `diary-upsert`, and call operations.
- Per-device outbox in the encrypted local snapshot.
- Bounded retry/backoff already in `PrivateSpaceContext`.
- Realtime broadcast is a wakeup only. Backup polling catches missed events.
- Server timestamps and sequence numbers order records.
- No automatic provider switching. If Supabase is unavailable, writes remain in
  the local outbox and retry when service returns. The app does not write to a
  second database.
- Quota or outage errors use the existing offline/retry UI. Push failures do not
  fail message sending or call signaling.

## 5. Backup and restore

Existing app feature: Messenger → Extra panel → Backup.

- Export creates an encrypted `.aryabak` file protected by a user passphrase
  (`arya-e2ee-chat-backup-v2`). The passphrase is not stored in the file.
- Import asks for the passphrase, decrypts locally, and imports messages into the
  local private-space snapshot.
- Supabase Free does not include the Pro daily backup retention. Treat local
  encrypted exports as the user-controlled backup, and take a `pg_dump` before
  schema changes for operator rollback.
- Restore has not been tested on a physical device in this change. Do not claim
  a verified restore until it is tested with a real exported file.

Operator rollback for this migration:

```sql
-- Removes only the new push infrastructure added by this change.
drop table if exists public.private_push_events;
alter table public.private_push_tokens
  drop constraint if exists private_push_tokens_device_fkey;
-- Optional: remove new columns only after confirming the old table is enough:
-- alter table public.private_push_tokens
--   drop column if exists auth_user_id,
--   drop column if exists app_project_id,
--   drop column if exists enabled,
--   drop column if exists notification_prefs,
--   drop column if exists last_seen_at;
```

Edge Function rollback: redeploy the previous `private-vault` version from the
Supabase dashboard, then rebuild the previous mobile APK.

## 6. Security

- RLS is enabled on `private_push_tokens` and `private_push_events`.
- `public`, `anon`, and `authenticated` have all privileges revoked. Only
  `service_role` can read/write these tables.
- `push-register` requires `authorizeDevice`, uses a rate limit, validates the
  Expo token format, and rejects a token owned by another auth user.
- Push tokens are not secrets, but they are still kept behind service-role
  endpoints and out of logs.
- No FCM service-account JSON, service-role key, or Expo access token is in the
  mobile bundle or repository.
- Push payloads contain event type, IDs, and generic text only. No message
  plaintext, call offer, or Signal key is placed in a push.
- E2EE is unchanged. The server still stores ciphertext only.

## 7. Push notification implementation

Database migration:
`supabase/migrations/20261219000000_push_notifications_and_call_alerts.sql`

Edge Function actions in `supabase/functions/private-vault/index.ts`:

- `push-register`: validates the device and token, stores/updates the token
  against the authenticated user and device.
- `push-unregister`: removes the device token.
- `push-update-prefs`: updates the device notification preferences.

Payload transport:

- Edge Function sends to `https://exp.host/--/api/v2/push/send`.
- Optional `EXPO_ACCESS_TOKEN` adds the Expo Authorization header.
- Invalid `DeviceNotRegistered` tokens are deleted from the database.
- Messages are deduplicated with `private_push_events`:
  - `message:<messageId>`
  - `call:<callId>:ring`
  - `call:<callId>:dismiss`

Message push:

- Sent after a new `chat-send` insert and envelope save.
- Recipient devices exclude the sender device and revoked devices.
- Generic body: `You have a new private message`. No plaintext.
- Data: `{ type: 'chat_message', vaultId, messageId, eventId }`.
- Android channel: `private-messages`.
- Respects the stored `messages` and `sound` preferences.

Incoming-call push:

- Sent after a new `call-initiate` session insert.
- Generic title/body: `Incoming private voice call` or
  `Incoming private video call`.
- Data: `{ type: 'incoming_call', vaultId, callId, callType, callerDeviceId,
  callerRole, eventId }`.
- Android channel: `incoming-calls`, high priority, 75-second TTL.
- Dismiss push is sent on `call-answer` (accept/reject/cancel/missed) and
  `call-update` (ended/failed), using `call_dismiss` data with the same call ID.

Client token lifecycle (`services/notifications/pushRegistration.ts`):

- On private-space unlock, after identity is ready, the client requests
  notification permission, gets the Expo push token with the EAS project ID, and
  calls `push-register`.
- The token and sanitized notification preferences are sent.
- `Notifications.addPushTokenListener` re-registers when Android rotates the
  token.
- Preference changes re-register the token so the server preferences stay in
  sync.
- Android channels `private-messages` and `incoming-calls` are created.
- Notification tap: `chat_message` and `incoming_call` open `/messenger`.
- `call_dismiss` received while JS is alive dismisses the notification and stops
  the native incoming-call ring.

## 8. Call signalling flow

1. Caller device authenticates with Supabase anonymous session.
2. Edge Function `call-initiate` verifies the caller is an authorized device in
   the paired vault.
3. A unique `call_id`, type, and 75-second ringing window are created.
4. The encrypted offer is stored in `private_call_signals`.
5. The Edge Function sends an Expo push to authorized peer devices.
6. Recipient opens the notification or the app sees the call on Realtime/poll.
7. Accept/reject/cancel/missed are handled by `call-answer`; ended/failed by
   `call-update`. Push dismiss stops other ringing alerts.
8. WebRTC signaling continues to use the existing encrypted call-signal path.
9. Stale ringing sessions are marked missed after 75 seconds.

## 9. Android and Expo configuration

Changed in `artifacts/mobile/app.json`:

- Added `android.permission.USE_FULL_SCREEN_INTENT` so the existing native
  incoming-call notification can request full-screen presentation where Android
  allows it.

Existing permissions already present: `POST_NOTIFICATIONS`, `VIBRATE`,
`WAKE_LOCK`, `CAMERA`, `RECORD_AUDIO`, `INTERNET`, Bluetooth/network permissions.

### Firebase setup status (2026-12-19)

Completed:

- Firebase project: `project-arya-7c30c` (Spark free plan).
- Android package: `com.anupmandlik2.aryasbirthday`.
- `google-services.json` is copied to `artifacts/mobile/google-services.json`.
- `artifacts/mobile/app.json` sets `android.googleServicesFile` to
  `./google-services.json`.
- The file is kept out of Git with `.gitignore`, but included in EAS builds
  because `.easignore` does not exclude it.

### Manual setup still required (cannot be done without your accounts)

1. In Firebase settings → Service accounts, generate a new private key JSON.
   Do not commit it and do not place it in the mobile project.
2. Upload that key to Expo: run `eas credentials`, choose Android → production →
   Google Service Account → Manage FCM V1 push key → upload. Or use the Expo
   dashboard Credentials page.
3. Optional: add an Expo access token as a Supabase secret:

   ```sh
   npx supabase secrets set EXPO_ACCESS_TOKEN=<expo-access-token> --project-ref zihqtkwwrehfuxoujzsb
   ```

4. Build a new APK/AAB. `expo-notifications` push behavior does not work in Expo
   Go; use a development/preview/production build.

The database migration and `private-vault` Edge Function deployment for this
change are already applied to the linked Supabase project.

## 10. Tests performed

Run on this machine:

- `npx tsc --noEmit` in `artifacts/mobile` — passed.
- Focused Node tests: calls, sync, audio — 41 passed, 0 failed.
- Edge Function bundle check with `esbuild` — passed.
- Live Supabase migration applied with `supabase db query --remote` — passed.
- `private-vault` Edge Function deployed with `supabase functions deploy` —
  passed.
- Database columns for `private_push_tokens` and `private_push_events` verified
  with a read-only query.

Not performed:

- No physical two-phone test.
- No real FCM delivery test because no Firebase project, `google-services.json`,
  or FCM V1 service-account key exists in this workspace.
- No real notification permission, battery saver, OEM background, lock-screen,
  force-stop, token refresh, or call-answer test.
- No physical-device backup restore test.

Do not treat build, typecheck, or unit tests as proof of device delivery.

## 11. Known Android limits

- If the user force-stops the app in Android Settings, Android can block FCM
  delivery until the app is opened again.
- Notification permission can be denied. Android 13+ requires `POST_NOTIFICATIONS`.
- Android 14+ restricts full-screen intents for non-calling apps and may require
  the user to allow the permission in Settings.
- OEM battery optimization can delay or block background delivery. Do not tell
  users to disable security protections; give clear guidance for notification
  permission and battery settings.
- Expo remote push can show a high-priority notification on a locked phone, but
  Answer/Decline call controls inside a notification on a fully killed process
  need a native FCM data-message service and CallStyle notification. The current
  native CallStyle/full-screen ring works when the JS process is alive. A push
  tap opens the app and joins the real WebRTC call after unlock; one-tap answer
  from a killed app is not claimed.
- Delivery is best-effort, not guaranteed, in every device state.

## 12. Deployment and rollback

Deploy order:

1. Apply migration:
   `npx supabase db query --remote --yes -f supabase/migrations/20261219000000_push_notifications_and_call_alerts.sql`
2. Deploy Edge Function:
   `npx supabase functions deploy private-vault --project-ref zihqtkwwrehfuxoujzsb --yes`
3. Configure Firebase + FCM V1 credentials in Expo.
4. Rebuild Android app with the new config and install it.

Rollback order:

1. Stop sending pushes by redeploying the previous `private-vault` function.
2. Keep or drop `private_push_tokens`/`private_push_events` with the SQL above.
3. Rebuild/install the previous APK if needed.
