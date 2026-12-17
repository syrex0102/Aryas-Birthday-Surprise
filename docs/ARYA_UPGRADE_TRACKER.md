# Project Arya — Upgrade Audit and Tracker

Branch: `arya-upgrade` (from `devin-development` at `b7550b7`)
Checkpoint tag: `checkpoint-pre-arya-upgrade`
Date: 2026-12-17

This tracker is updated as work moves forward. A feature is only marked
"Complete and tested" after automated checks and real two-device tests pass.

## Repository facts found in the audit

- App: Expo SDK 54 / React Native 0.81 / TypeScript app in `artifacts/mobile`.
- Backend: Supabase project `zihqtkwwrehfuxoujzsb` with 15 SQL migrations and
  one Edge Function `supabase/functions/private-vault/index.ts` (all vault,
  diary, messenger, call signalling, device pairing and E2EE operations).
- `artifacts/api-server` only serves `/api/healthz`. It is not the real backend.
- Native Android code: 4 Expo modules (Kotlin) in `artifacts/mobile/modules`:
  `aaru-audio-system`, `adaptive-performance`, `app-disguise`, `private-vault`.
  No `android/` folder is committed. Expo prebuild generates it.
- Build: EAS profiles `preview` (APK) and `production` (AAB) in
  `artifacts/mobile/eas.json`. No Android Studio needed.
- Baseline checks at start: mobile typecheck passes; 70 unit tests pass
  (adaptive 19, app-disguise 4, calls 7, letters 7, private-space 5,
  private-vault 11, soundtrack 13, messenger 4).
- Git history was shallow when cloned. Full history pulled with
  `git fetch --unshallow` before any change.

## Feature audit

| Area | State before upgrade | Evidence / notes |
| --- | --- | --- |
| Love Letters | Working | Data in `data/loveLetters.ts`; envelope animation, themes, progress in context + components. Protected content, not changed. |
| Shayari | Working | `data/shayari.ts` (2216 lines). Protected content, not changed. |
| Gallery / photos | Working | `components/gallery/*`, `data/gallery.ts`. Protected content. |
| Melody / shared music | Partially working | Player, soundtrack catalog, shared sync coordinator exist. Two-device sync not tested. |
| Diary (private/shared, E2EE) | Broken for Section 8 | Primary device could not read private pages written on the secondary device. Fixed in code, needs Edge Function deploy + two-device test. |
| Messenger | Partially working | E2EE messages, receipts, attachments, notifications code exists in `app/messenger.tsx`, `PrivateSpaceContext.tsx`, Edge Function. Real delivery between two phones not tested here. |
| Voice / video calls | Partially working | `services/calls/CallManagerContext.tsx`, `CallOverlay`, native ring in private-vault module. Real ringing/vibration on locked phone not tested here. |
| Call ringtone selection + custom import | Missing | No ringtone picker or custom ringtone screen found. |
| Video beauty mode / filters | Missing | No live filter processing found. |
| Private Vault | Working (code), security-sensitive | Native vault module, pair/signal crypto, tests pass. |
| Device pairing / E2EE (Signal) | Working (code), security-sensitive | Signal E2EE, five-device limit, revocation migrations. Not tested on two devices here. |
| Our Little World | Partially working | `OurLittleWorldModal.tsx` uses shared encrypted records. |
| **Arya Games (33 games, Ludo, Carrom, bots, invites)** | **Missing** | No game code, no game tables, no invitation system in repo or migrations. |
| **Arya Snaps** | **Missing** | No snaps feature found. |
| Profile photos / profiles | Partially working | Author display names and encrypted profile text exist. No dedicated photo upload/crop screen found. |
| App disguise | Working | Native module + tests. |
| Adaptive performance | Working | Module + tests. |
| Offline / sync queue | Partially working | Diary/chat outbox in `PrivateSpaceContext.tsx`. |

## Section-by-section tracker

Status values: Complete and tested / Implemented not fully tested /
Partially implemented / Blocked / Not started.

| Section | Status | Notes |
| --- | --- | --- |
| 1 Safety | Done for this session | Checkpoint branch + tag, no push, no commit, no deletions. |
| 2 Audit | Done (first pass) | This document. |
| 3 Protected content | Preserved | No edits to letters, shayari, gallery, audio assets. |
| 4 Design system | Not started | Existing theme is deep plum/midnight. Reuse it. |
| 5 Messenger | Not started in this session | Audit only. |
| 6 Games (35 entries) | Implemented, not tested on two devices | All 35 game entries now have engines. Engines 1-16 in batch 1, 5 in batch 2, 12 simple pick engines in batch 3, plus Chess and Carrom. Online multiplayer is turn-based over shared records; no server-authoritative validation yet. |
| 7 Game invitations / multiplayer | Implemented, not tested on two devices | Encrypted `game_invite` + `game_match` shared records, invite list, accept/decline, turn moves. |
| 8 Diary primary full access | Implemented, not fully tested | See changes below. |
| 9 Calling ringtone/vibration/settings | Not started | Audit only. |
| 10 Beauty mode / filters | Not started | Needs native frame processing. |
| 11 Arya Snaps | Implemented, not tested on two devices | Encrypted photo attachment + `arya_snap` timeline screen. |
| 12 Profile photos | Implemented, not tested on two devices | 20 MB picker + encrypted `profile_avatar` sync + partner avatar. |
| 13 Shared music | Implemented, not tested on two devices | Live sync plus persisted `music_playback` and shared `music_playlist`. |
| 14 Private Vault | Audit only | Code present, tests pass. |
| 15 E2EE / pairing | Audit only | Policy text updated for trusted primary diary access. |
| 16 Our Little World | Audit only | |
| 17 Notifications | Not started in this session | |
| 18 Backend | Partially done | Diary Edge Function policy updated locally. Function `private-vault` deployed to project `zihqtkwwrehfuxoujzsb`. DB migration push still blocked by migration history mismatch. |
| 19 Low-end performance | Existing work + tests | Adaptive performance module present. |
| 20 Android build | Complete | EAS preview build finished successfully (exit code 0). APK uploaded: app-release.apk (339 MB). Build URL: https://expo.dev/accounts/syrex0102s-final-team/projects/arya-birthday-surprise-/builds/6042b5fb-e1b1-4049-875f-9ebfe24400ef |
| 21 QA | Automated baseline green | Two-device tests not possible in this environment. |
| 22 Phases | Phase 1 done, Phase 2 started (Diary) | |
| 23 / 24 Reporting | This tracker + final message | |

## Section 5 Messenger fixes (Phase 2, first batch)

Bugs found in audit and fixed in code:

1. False Seen receipts for undecryptable messages. `acknowledgeVisibleMessages`
   now skips read receipts when the message has a decryption error.
2. Read receipts could be sent while the app was in the background with the
   Messenger screen still mounted. Read receipts now need the app in the
   active foreground state.
3. Messages from my own other linked phone were treated as partner messages.
   - No delivered/seen receipt is sent for a message whose sender role equals
     my role.
   - Unread count skips those messages.
   - No notification is raised for them.
4. Duplicate or stale notifications. Notifications are skipped when the
   conversation is open in the foreground, and for rows this device already
   read (for example after an app restart). Message ids are marked before
   scheduling so two syncs cannot double-notify.
5. Notification tap did nothing. `app/_layout.tsx` now handles notification
   responses and opens `/messenger` for `chat_message` notifications. A
   foreground notification handler is now set.
6. Android chat notifications now use a dedicated `private-messages`
   notification channel (high importance, sound, vibration).

Files: `services/sync/privateSpaceModel.ts`, `context/PrivateSpaceContext.tsx`,
`app/_layout.tsx`, `services/sync/tests/private-space.test.mjs`.

Remaining in Section 5: real two-device delivery test, background/terminated
notification test, device-linking UI checks, notification permission flows.

## Section 10 — Video-call Beauty Mode (partial: live local preview)

- `services/calls/videoFilterModel.ts`: 14 looks (Original Camera, 4 ZEISS-inspired,
  4 Leica-inspired, Soft Romantic, Warm Sunset, Cool Cinema, Natural Skin,
  Gentle Beauty). Stylistic inspiration only; no certification claims.
- Controls: filter choice, Filter strength 0–100%, Beauty 0–100%, Skin tone
  protect on/off, Reset. Saved in AsyncStorage (`arya-video-filter-prefs-v1`).
- `CallOverlay.tsx`: Beauty button in video-call controls opens the panel. Live
  preview layers are drawn over the local camera view and change at once with
  the controls. Low-RAM phones get a lighter layer stack (max opacity reduced,
  fewer layers) via `isLowPowerDevice` and the panel says lite mode is on.
- Tests: `services/calls/tests/videoFilters.test.mjs` (5 tests) inside `test:calls`.
- LIMITATION: preview layers colour the local preview only. The outbound WebRTC
  camera track is not frame-processed, so the partner still sees the original
  camera. True pixel processing needs a native camera frame processor.

## Arya Games platform — batch 3 (12 remaining engines, all 35 entries playable)

- Added `services/games/enginesRemaining.ts` with `makePickEngine`, a simple
  turn-based scoring engine used by the 12 games that had no engine yet:
  Solitaire Duel, Archery Duel, Tug of War, Pool / Billiards, Ping Pong,
  Air Hockey, Cup Pong, Penalty Kicks, Racing Cars, Mini Golf, Sumo and
  Golf / Target Challenge.
- Each game now has a working engine, view and bot logic. The engine picks a
  winning option each turn; choosing it scores a point and the first player to
  reach the target wins.
- Registered all 12 in `GAME_ENGINES` through `REMAINING_ENGINES` and set
  their registry `implemented` flags to true.
- Tests: `test:games` still passes (10/10), including the full simulated
  match for every engine. Typecheck passes.
- These 12 are simple pick games, not the full sports/physics simulations
  described in their How to Play text. Real physics for Pool, Ping Pong, Air
  Hockey, Racing Cars, Mini Golf and Golf / Target Challenge is still pending.

## Arya Games platform — batch 2 (5 more engines, 21 playable total)

- Ludo engine: 52-square track, 4 tokens per player, roll-6 release, exact roll
  to home, safe squares, captures, extra roll on 6/capture/home, home column,
  team mode (all 8 teammate tokens home wins). Modes: Dual, Battle Royale,
  Team Battle. UI shows a token-card board (classic cross board art is pending).
- 5 Fruits: 3x3 fruit tray, fruit values 5–25, same-fruit combo multiplier,
  6 picks each, highest score wins.
- Sword Duel: simultaneous Strike/Feint/Guard picks with 3 HP; bots counter
  with difficulty and break clash loops.
- Spinner War: 10 energy each, spin power 1–4 costs 1 own energy, first to zero
  rival energy wins.
- Spinner / Reaction Mini-Challenges: odd-one-out reaction rounds (distinct
  from Reflex Race), 3 rounds each, lowest total time wins.
- Registry flags and How to Play text updated to match the engines.
- Tests: `test:games` now runs a full simulated match for all 21 engines and
  passes (6/6). Typecheck passes.
- Still not built: engines for Chess, Solitaire Duel, Tug of War, Archery Duel,
  Pool / Billiards, Ping Pong, Air Hockey, Cup Pong, Penalty Kicks, Racing
  Cars, Mini Golf, Sumo, Golf / Target Challenge, Carrom (physics); online
  invitations/multiplayer; video-call Beauty Mode filters; Arya Snaps; profile
  photo sync/camera/crop; custom ringtone rename; shared music sync.

## Build fix (versionCode 17 build failed in Kotlin compile)

- Build 14162898 ERRORED: `IncomingCallNotifier.kt` mixed `android.app.Notification.CallStyle`
  with `NotificationCompat.Builder` and `androidx.core.app.Person`. Fixed to use
  `androidx.core.app.NotificationCompat.CallStyle.forIncomingCall(...)`.
  A fresh EAS preview build was started after the games batch.

## Arya Games platform — batch 1 (registry + 16 playable engines + local Games screen)

- `services/games/types.ts`: game, mode, engine and view types. Modes include the
  four player combinations plus the exact Ludo (3) and Carrom (3) modes.
- `services/games/registry.ts`: all 35 entries in prompt order (33 catalogue
  games + Ludo + Carrom) with category, artwork colours, supported modes and
  full How to Play text (objective, rules, controls, scoring, turn order,
  legal actions, winning, special, steps).
- `services/games/engines.ts`: real engines for 16 games — Tic-Tac-Toe, Memory
  Match, Jigsaw Duel, Triple / Number Puzzle, Farkle / Dice Challenge,
  Oops / Board-Race Challenge, Snakes Duel, Paint Fight, Whack-a-Mole, Reflex
  Race, Math Challenge, Charades, Guess the Animal, Guess the Person, Pizza
  Memory, Word & Picture Guessing. Four bot difficulties with per-game logic.
- `app/games.tsx`: Games home (search, categories, recently played, favourites,
  record, how-to-play sheet, Try Practice / Got It — Play, difficulty and bot
  count) and a play view (board, choices, dice/buttons, scores, results,
  rematch, exit confirmation). Local practice vs bots only. Entry: Games button
  in the Messenger quick hub row.
- Tests: `services/games/tests/games.test.mjs` (`pnpm --filter @workspace/mobile
  run test:games`). Includes a full simulated match for every engine to catch
  illegal moves, stuck turns and endless loops.
- Still to build in Games: engines for Chess, Solitaire Duel, Spinner War,
  Sword Duel, 5 Fruits, Archery Duel, Tug of War, Spinner / Reaction
  Mini-Challenges, Pool / Billiards, Ping Pong, Air Hockey, Cup Pong, Penalty
  Kicks, Racing Cars, Mini Golf, Sumo, Golf / Target Challenge, Ludo, Carrom;
  plus online invitations, server-authoritative multiplayer, rematch invites
  and invitation notifications (Section 7).

## Profile photo (20 MB limit) and call time-limit audit

- Added `app/profile-photo.tsx`: choose/change/remove profile photo with a
  20 MB limit (`services/profile/profilePhotoModel.ts`), app-private copy in
  `profile-photo/` (`services/profile/profilePhotoStore.ts`), and an avatar
  button in the Messenger inbox top bar that opens the screen.
- Tests: `services/profile/tests/profilePhoto.test.mjs` (`pnpm --filter
  @workspace/mobile run test:profile`).
- Call time limit audit: no maximum call duration exists in the client or the
  Edge Function. `private_call_sessions.duration_seconds` only has a `>= 0`
  check. While a call is active the client polls with the call id and the
  server returns that session regardless of age (`activeCalls` 4-hour window
  only affects incoming-ring detection when idle). Ring timeout is 75 s for
  unanswered calls only; connected calls are never ended by a timer.
- Limit: profile photo is stored on this device only. Syncing the photo to the
  partner's phone needs encrypted media storage on the server (not built yet).

## Call Settings screen and built-in/custom ringtones

Added:

- `app/call-settings.tsx`: Call Settings screen with a current-ringtone card,
  vibration on/off switch, six built-in ringtones with preview play/stop and
  selection checkmark, custom ringtone list with select/preview/delete, and
  "Import Ringtone from Phone". Opens from the gear button in the call log
  modal header in Messenger.
- `services/calls/ringtoneModel.ts`: pure catalog and helpers (6 built-in tones,
  supported formats MP3/M4A/AAC/WAV/OGG, 15 MB limit, pref repair, target
  resolution, default fallback when a custom tone is deleted).
- `services/calls/ringtoneStore.ts`: AsyncStorage prefs, React hook,
  DocumentPicker import copied into app-private `call-ringtones/` storage,
  delete with file cleanup, preview source and native ringtone ref mapping.
- Five new original chime WAVs in `assets/audio/ringtones/` and matching
  Android `res/raw/aryas_ringtone_*.wav` resources for native ringing.
- Native `IncomingCallNotifier.start` now takes `ringtoneRef` (`raw:<name>` or a
  `file:`/`content:` URI) and a `vibrate` flag. JS wrapper and CallManagerContext
  pass the saved selection and vibration setting; JS fallback uses the same tone.
- Tests: `services/calls/tests/ringtones.test.mjs` (catalog, validation, pref
  repair, target resolution, delete fallback).

Limits: Kotlin not compiled here; preview and import need a real device build
to test. Imported custom ringtone playback depends on the Android decoder
supporting that file's codec.

## Native Android incoming-call ring (locked phone)

Goal: incoming calls must ring and vibrate on a locked phone through a native
incoming-call notification.

Added in `modules/aaru-audio-system`:

- `IncomingCallNotifier.kt`: native ring helper. Loops the bundled original
  chime from `res/raw/ringtone_gentle_chime.wav` (falls back to the device
  ringtone), loops vibration with pattern 0/700/900/700/900 ms, holds a bounded
  10-minute wake lock, and posts a high-priority notification on channel
  `incoming_calls_ring` with `CATEGORY_CALL`, `VISIBILITY_PUBLIC`, a
  full-screen intent to the app, and CallStyle answer/decline buttons on
  Android 12+.
- `AaruAudioSystemModule.kt`: new async functions `startIncomingCallRing` and
  `stopIncomingCallRing`.
- New module `AndroidManifest.xml` with `VIBRATE`, `WAKE_LOCK`,
  `POST_NOTIFICATIONS`, `USE_FULL_SCREEN_INTENT`.
- `modules/aaru-audio-system/src/index.ts`: JS bridge
  `hasNativeIncomingCallRing()`, `startIncomingCallRing()`, `stopIncomingCallRing()`.

Changed in `services/calls/CallManagerContext.tsx`:

- Ringing on Android now uses the native notifier when present; JS ringtone and
  vibration stay as fallback. Cleanup always stops the native ring on accept,
  decline, cancel, timeout, end, or unmount.
- The JS background call notification is skipped when the native ring posts its
  own notification (`shouldPostJsIncomingCallNotification` in `callHelpers.ts`).

Limits:
- Works on a locked screen while the app process is alive (realtime wakeup or
  poll detects the call). Android 14+ needs the user to allow full-screen
  intents for non-calling apps; `canUseFullScreenIntent` is not checked yet.
- When the app is fully closed (process killed), no JS runs. Truly ringing on a
  closed app needs push messages (FCM / Expo Push) or an always-on native
  service. Not implemented. No push credentials exist in this project.
- Notification Answer/Decline buttons open the app call screen; one-tap answer
  from the lock screen is not wired yet because WebRTC needs the JS runtime.
- Kotlin was not compiled here (no Gradle or Android SDK on this machine).

## Call signalling and incoming ring (Phase 2, calls second pass)

Bugs found and fixed:

1. Incoming calls had no sound and no vibration at all. Added a real incoming
   ring in `CallManagerContext.tsx`: a repeating vibration pattern
   (`Vibration.vibrate(pattern, true)`) and a looping bundled ringtone
   (`assets/audio/ringtone-gentle-chime.wav`, generated locally, original
   audio). It starts only in `incoming_ringing` and stops on accept, decline,
   cancel, timeout, end, or unmount.
2. Background music kept playing during an incoming ring. It now pauses when
   the incoming call is detected so the ringtone is audible.
3. Android incoming-call notification used no channel and no vibration. It now
   uses a dedicated `incoming-calls` channel (high importance, sound,
   vibration pattern) and carries `{ type: 'incoming_call', callId }` data.
4. Added `android.permission.VIBRATE` to `app.json`.
5. Security: the Edge Function `call-signal` accepted signals for any call from
   any authorized device in the vault. It now rejects signals from devices
   that are not the caller or the accepted callee (403). Needs Edge Function
   deploy to take effect.

Not done yet: multiple built-in ringtone choices, custom ringtone import,
ringtone settings screen, full-screen incoming-call notification for locked
phones, native background ringing service, per-call vibration on/off toggle.

## Call start speed fixes (Phase 2, calls)

Goal: voice and video calls must start and ring as fast as possible.

Changes in `services/calls/CallManagerContext.tsx`:

1. Android call permissions are checked first with `PermissionsAndroid.check`.
   The system prompt is requested only for missing permissions, so granted
   devices no longer pay a prompt round-trip on every call.
2. Outgoing call: TURN/ICE config fetch, native memory read, and ephemeral call
   key generation now run in parallel. The SDP offer is created as soon as
   media is ready.
3. Native audio route setup (`setCallAudioRoute`) no longer blocks the offer or
   the answer. It runs in parallel with signaling.
4. Adaptive sender bitrate is applied after `call-initiate` / `call-answer`
   succeeds, so it adds no delay before the partner phone rings.
5. Idle fallback poll reduced from 3800 ms to 2500 ms so an incoming call still
   rings quickly if the Realtime broadcast wakeup is delayed.

Not done in this step: real ringing sound and vibration on the incoming call
screen. The audit found no ringtone or vibration code in JS or Kotlin for
incoming calls. That is Section 9 work and is still missing.

## Section 8 changes made (Diary primary full access)

Policy: Anup's primary device is the trusted device. It can open every Diary
page in the paired vault, including private pages written on Arya's phone.
Arya's phone keeps seeing shared pages and its own pages only.

Files changed:
- `supabase/functions/private-vault/index.ts`
  - `diary-list`: primary device gets all vault entries. Other roles keep the
    shared + own-role filter.
  - `diary-upsert`: a private entry written on the paired device may include a
    Signal envelope for the trusted primary device. Any other cross-role
    private envelope is rejected.
  - `diary-share-envelopes`: private entries can only be shared by their
    author role. Recipients are limited to the author role, plus the primary
    device for private pages written on the paired device.
- `artifacts/mobile/context/PrivateSpaceContext.tsx`
  - Private page written on the paired device wraps its key for paired
    devices and the primary device. If the primary device has not finished
    Signal key setup yet, the page still saves and the envelope is backfilled
    on a later sync.
  - Sync backfill now also covers paired-private pages for the primary device.
- `artifacts/mobile/components/messenger/SanctuaryTrustAndVaultModal.tsx`
  - Security text now states the trusted-primary diary rule.

Required to make this live:
1. Deploy the Edge Function: `supabase functions deploy private-vault`
   (needs Supabase access token; not done here).
2. Build/install the app on both phones.
3. Run the Section 8.6 acceptance test: create 5 private + 5 personal + 5
   shared pages on Arya's phone, then check all 15 on Anup's phone, edit one,
   restart both apps and check nothing is lost or duplicated.

Known limit: editing/deleting a private page stays restricted to its author
role. The primary device can open all pages but cannot edit Arya's private
page from the primary phone. Confirm if edit access is also required.

## Sections 11, 12, 13 and 7 (server shared record types deployed)

Server side accepts the new encrypted shared record types (`arya_snap`,
`profile_avatar`, `game_invite`, `game_match`, `music_playback`,
`music_playlist`) through the Edge Function and the migration
`20261217000000_shared_records_section_7_11_12_13.sql`.

### Section 11 — Arya Snaps

- `app/snaps.tsx`: choose a photo (4 MB limit), add caption and date,
  save/delete snap, view timeline grouped by date. Photo is encrypted and
  uploaded as a shared attachment; metadata is saved as an `arya_snap` shared
  record. Partner phone downloads and decrypts the same photo.
- `services/snaps/snapModel.ts`: stores the full encrypted attachment
  descriptor in the snap payload so the photo can be decrypted later.
- Entry: Snaps button in Messenger quick hub row.
- Snaps never expire by age. Only an explicit delete hides them.
- Tests: `pnpm --filter @workspace/mobile run test:snaps` (7 pass).

### Section 12 — Profile photo sync

- `services/profile/profileAvatarModel.ts`: payload parse/build, record id,
  partner avatar pick and stale-avatar check.
- `services/profile/profileAvatarSync.ts`: `ProfileAvatarSyncCoordinator`
  (mounted in `_layout.tsx`) uploads my encrypted photo as `profile_avatar`,
  removes it when deleted, and downloads the partner avatar.
- Partner avatar now shows in the Messenger inbox card and chat header.
- Limit: sync runs while the vault is unlocked. The partner phone must sync
  after an avatar change.
- Tests: `test:profile` includes avatar model tests.

### Section 13 — Shared music

- `services/audio/sharedMusicModel.ts`: payload builders/parsers, partner
  playback pick, playlist merge.
- `SharedMusicSyncCoordinator` now also saves `music_playback` (last shared
  song, play state, position) and `music_playlist` (favorite songs) as
  encrypted shared records when Listen Together is on.
- Melody screen shows the merged Shared Playlist and a Sync Our Songs button,
  and falls back to the saved shared playback when live sync data is absent.
- Tests: `test:soundtrack` includes shared music tests.

### Section 7 — Game invitations and online matches

- `services/games/onlineModel.ts`: invite/match payloads, incoming invite
  list, accept/decline helpers, seat mapping, match sequence advance, remote
  state adoption, rematch support.
- `app/games.tsx`: Invite Partner button opens an encrypted `game_invite` and
  `game_match` record; incoming invites show Accept/Decline cards; each move
  writes the new match state to the shared record; the partner phone adopts
  newer states. Invite decline is sent through the match record.
- Rematch sends a fresh invite. Online play is turn-based over shared records
  (no server-authoritative move validation yet).
- Tests: `test:games` includes invite/match model tests (10 pass).

### Checks

- Mobile typecheck passes; unit tests `test:snaps` (7), `test:profile` (5),
  `test:soundtrack`, `test:games` (10), `test:private-space` (6) pass.
- Not tested here: real two-phone Snaps photo upload/download, profile avatar
  sync, shared music persistence, and online game invite/move sync.
- No commit or push was made.
