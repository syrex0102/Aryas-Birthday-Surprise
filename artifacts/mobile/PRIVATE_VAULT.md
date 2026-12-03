# Android private vault

The private vault requires Android strong biometrics. Photos, letters, and shayari are encrypted into build assets; the content key is wrapped by the Android Keystore and unlocked only after biometric authentication. Favorites and bookmarks can sync as ciphertext through Supabase and remain available offline.

## Prepare content and pair devices

From `artifacts/mobile`, run `pnpm vault:prepare` before building. It downloads the gallery images, writes encrypted assets, and updates `modules/private-vault/generatedAssets.ts`. The content key and pairing QR are saved outside the repository in `%USERPROFILE%\.arya-birthday-vault\`. Keep both private; share the QR only with the intended partner. Do not commit or upload the key or QR.

Each device must install a build containing the generated encrypted assets. On first access, scan the pairing QR and enroll a strong biometric. If the device's biometric enrollment changes, pair it again. Private images are decrypted lazily into the app's cache and the cache is cleared when the vault locks; flash storage does not guarantee secure erasure.

## Enable favorites and bookmarks sync

1. Create a Supabase project and apply `../../supabase/migrations/20260525000000_private_vault_sync.sql`.
2. Enable password sign-ups and disable email confirmation. The app creates a private account from the paired vault key; no email address is used for communication.
3. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from `.env.example` for local builds. For EAS, configure the same variables in the build environment before building.

Without these values, the vault remains available offline and sync reports that it is not configured. Supabase stores only encrypted favorite/bookmark registers. Revoking a device cannot erase data already copied to it or revoke access while it is offline.
