# Android private access

The app remains an Expo/React Native application. Private routes retain their existing paths but redirect to Home until the native biometric session is unlocked; private content is never loaded before authentication. Seven quick taps on **Arya** in the Home hero opens the hidden access flow; normal launches do not show a biometric prompt. When the app backgrounds, decrypted React state and image cache are cleared immediately. The native session can resume without another prompt for up to 30 minutes; after that, or after process termination, the next hidden access attempt requires fingerprint authentication. An unlocked session also locks after 30 minutes without touch input.

On Android, the native Expo module uses `BiometricPrompt` with `BIOMETRIC_STRONG` and an Android Keystore AES-GCM key requiring biometric authentication. The encrypted device bundle contains the content key and the device's Tink HPKE and Ed25519 keysets. The private keysets are wrapped by the biometric-protected Keystore key. A lock event clears the in-memory key and React private-content state; `FLAG_SECURE` is enabled while private access or setup is active.

## Prepare the encrypted content

Run `pnpm vault:prepare` from `artifacts/mobile`. The script reads the local source content and image assets, encrypts the manifest and photos as AES-256-GCM build assets, and writes `modules/private-vault/generatedAssets.ts`. It does not download gallery images and reuses an authenticated encrypted image when its private source file is unavailable. If encrypted assets exist but the local content key or vault ID is missing, restore the backup rather than generating a replacement.

The content key, vault ID, and `primary-bootstrap.svg` are stored under `%USERPROFILE%\.arya-birthday-vault\`, outside the repository. Keep the directory private and make an offline backup before building. The bootstrap QR contains the initial content key: scan it only on Device A, then delete or securely store the QR. Offline operation cannot enforce global single-use; anyone who obtains a copy can provision another device as a primary.

The existing source text and some original gallery images remain tracked as plaintext in Git history. `.easignore` excludes those source files from APK uploads, but this does not protect repository readers or erase prior commits. Removing them safely requires a separate source/history cleanup that preserves local originals and was not performed here.

## Configure pairing and encrypted favorites sync

Create a Supabase project, enable anonymous sign-in, and apply the migrations in timestamp order:

1. `../../supabase/migrations/20260525000000_private_vault_sync.sql`
2. `../../supabase/migrations/20260526000000_private_vault_device_pairing.sql`
3. `../../supabase/migrations/20260601000000_enforce_two_device_limit.sql`
4. `../../supabase/migrations/20260602000000_enforce_five_device_limit.sql`

Deploy `../../supabase/functions/private-vault`. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from `.env.example` for local builds; configure the same public values in the EAS build environment. The Edge Function uses Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY`; never put that key in the app.

Device A scans the bootstrap QR and enrolls a strong biometric. While unlocked, tap **Arya** seven times to create a five-minute pairing invitation. Device B taps **Arya**, scans that invitation, and enrolls its own strong biometric. Compare the displayed primary fingerprints out of band; Device A must explicitly approve Device B's displayed fingerprint. The invitation token is hashed server-side, expires, and is consumed atomically on its first pairing request. The content key is sent to Device B only in an HPKE-encrypted envelope signed by Device A; Device B verifies the signature and opens the envelope after its own biometric prompt.

Device A can share temporary single-use invitation QR images from the hidden pairing panel (up to 4 paired devices plus the primary device, for 5 active devices total). Each invitation expires after five minutes and still requires Device A's approval. Send only invitation QRs to other devices; the bootstrap QR contains the vault key and must not be shared. Device A can revoke any paired device from the same hidden pairing panel. Revocation frees a device slot and blocks future pairing requests and server sync access. It cannot erase content already downloaded, revoke an offline device's local key, or prevent that phone from decrypting the static content bundled with an earlier APK.

## What is and is not shared

The APK contains encrypted copies of the gallery and private text. Pairing grants the second device a copy of the content key; it does not transfer media files or provide remote content synchronization. Both phones must install a build containing the same encrypted content package. Only favorites and bookmarks are synchronized remotely, as authenticated ciphertext. Local unlocking and decryption continue offline; initial pairing and remote favorites sync require the Supabase service and a network connection.

Saved likes and bookmarks are encrypted with the vault content key. Existing plaintext likes and bookmarks are migrated only after a successful local unlock; the originals are removed only after both encrypted stores have been written successfully. If migration fails, the app keeps the original values and reports a load error rather than exposing or overwriting them. Local sync metadata is encrypted on save, and its existing SecureStore record is migrated on the first successful sync.

The gallery image loader decrypts only images requested by visible gallery components, writes temporary plaintext image files to the app cache for rendering, and attempts to remove that cache on lock. Android app-private storage and cache clearing are defense-in-depth, not guaranteed secure erasure; rooted devices, forensic access, or a copy made while unlocked can retain data. React also holds decrypted text in memory while the vault is unlocked.

If biometric enrollment changes, Android invalidates the Keystore key. The app removes the now-unusable local identity and requires setup again. Device A needs its saved bootstrap QR to recover; a paired device needs a fresh invitation from Device A. If the bootstrap is lost and the primary device cannot unlock, there is no recovery path. No PIN, cloud key escrow, biometric transfer, or automatic fallback is provided.

## Build

The repository's `preview` EAS profile produces an Android APK:

```sh
pnpm dlx eas-cli build --platform android --profile preview
```

Run it from `artifacts/mobile`. The profile uses the `preview` EAS environment and internal distribution. Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in that EAS environment to enable remote pairing and encrypted sync; without them, local biometric access still works but pairing/sync stays disabled.

Real-device verification is required for biometric enrollment, pairing, screen privacy, offline unlock, and revocation behavior. A successful TypeScript/config check or cloud-function deployment does not substitute for those device tests.
