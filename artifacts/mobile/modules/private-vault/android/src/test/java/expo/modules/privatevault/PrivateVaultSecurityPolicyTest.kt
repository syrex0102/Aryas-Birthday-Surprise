package expo.modules.privatevault

import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.UserNotAuthenticatedException
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.InvalidKeyException
import java.security.KeyStoreException
import java.security.UnrecoverableKeyException
import javax.crypto.AEADBadTagException

class PrivateVaultSecurityPolicyTest {
  @Test
  fun freshEnrollmentResetsOrphanedKeyOnlyWhenNoStoredBundlesExist() {
    assertTrue(PrivateVaultSecurityPolicy.shouldResetOrphanedKey(hasVaultBundle = false, hasPendingIdentity = false))
    assertFalse(PrivateVaultSecurityPolicy.shouldResetOrphanedKey(hasVaultBundle = true, hasPendingIdentity = false))
    assertFalse(PrivateVaultSecurityPolicy.shouldResetOrphanedKey(hasVaultBundle = false, hasPendingIdentity = true))
    assertFalse(PrivateVaultSecurityPolicy.shouldResetOrphanedKey(hasVaultBundle = false, hasPendingIdentity = false, hasMasterKey = true))
    assertFalse(PrivateVaultSecurityPolicy.shouldResetOrphanedKey(hasVaultBundle = true, hasPendingIdentity = true, hasMasterKey = true))
  }

  @Test
  fun associatedDataReturnsDefensiveCopiesForSupportedStorageKeys() {
    val first = PrivateVaultSecurityPolicy.associatedDataForStorageKey(PrivateVaultSecurityPolicy.WRAPPED_VAULT_BUNDLE)
    val second = PrivateVaultSecurityPolicy.associatedDataForStorageKey(PrivateVaultSecurityPolicy.WRAPPED_VAULT_BUNDLE)
    assertArrayEquals(PrivateVaultSecurityPolicy.VAULT_BUNDLE_AAD, first)
    assertNotSame(first, second)
    first[0] = 0
    assertArrayEquals(PrivateVaultSecurityPolicy.VAULT_BUNDLE_AAD, second)

    val pending = PrivateVaultSecurityPolicy.associatedDataForStorageKey(PrivateVaultSecurityPolicy.WRAPPED_PENDING_IDENTITY)
    assertArrayEquals(PrivateVaultSecurityPolicy.PENDING_BUNDLE_AAD, pending)

    val master = PrivateVaultSecurityPolicy.associatedDataForStorageKey(PrivateVaultSecurityPolicy.WRAPPED_MASTER_KEY)
    assertArrayEquals(PrivateVaultSecurityPolicy.MASTER_KEY_AAD, master)
  }

  @Test(expected = IllegalArgumentException::class)
  fun associatedDataRejectsUnknownStorageKey() {
    PrivateVaultSecurityPolicy.associatedDataForStorageKey("unknown_key")
  }

  @Test
  fun classifyErrorDistinguishesPermanentInvalidationFromKeyUserNotAuthenticated() {
    val unauthenticatedWrapped = RuntimeException(
      "Outer",
      KeyStoreException("Key user not authenticated (internal Keystore code: -26, operation.rs:900 KeystoreOperation::updateAAD)"),
    )
    val authClass = PrivateVaultSecurityPolicy.classifyError(unauthenticatedWrapped, "enroll")
    assertEquals("VAULT_KEY_AUTH_FAILED", authClass.code)
    assertFalse(authClass.shouldWipeStoredIdentity)
    assertFalse(authClass.userMessage.contains("operation.rs"))
    assertFalse(authClass.userMessage.contains("KeyStoreException"))

    val directUserNotAuth = PrivateVaultSecurityPolicy.classifyError(UserNotAuthenticatedException(), "unlock")
    assertEquals("VAULT_KEY_AUTH_FAILED", directUserNotAuth.code)
    assertFalse(directUserNotAuth.shouldWipeStoredIdentity)

    val invalidated = PrivateVaultSecurityPolicy.classifyError(KeyPermanentlyInvalidatedException(), "unlock")
    assertEquals("BIOMETRIC_ENROLLMENT_CHANGED", invalidated.code)
    assertTrue(invalidated.shouldWipeStoredIdentity)

    val badTag = PrivateVaultSecurityPolicy.classifyError(AEADBadTagException("bad tag"), "unlock")
    assertEquals("VAULT_CORRUPT_IDENTITY", badTag.code)
    assertFalse(badTag.shouldWipeStoredIdentity)

    val unrecoverable = PrivateVaultSecurityPolicy.classifyError(UnrecoverableKeyException("missing"), "unlock")
    assertEquals("VAULT_KEY_UNAVAILABLE", unrecoverable.code)
    assertFalse(unrecoverable.shouldWipeStoredIdentity)

    val invalidKey = PrivateVaultSecurityPolicy.classifyError(InvalidKeyException("bad"), "enroll")
    assertEquals("VAULT_KEY_UNAVAILABLE", invalidKey.code)
    assertFalse(invalidKey.shouldWipeStoredIdentity)
  }

  @Test
  fun uuidAndPayloadValidationAndBiometricMappingsAreConsistent() {
    assertTrue(PrivateVaultSecurityPolicy.isValidUuid("11111111-2222-4333-8444-555555555555"))
    assertFalse(PrivateVaultSecurityPolicy.isValidUuid("not-a-uuid"))
    assertFalse(PrivateVaultSecurityPolicy.isValidUuid(""))

    PrivateVaultSecurityPolicy.validateIvLength(ByteArray(12))
    PrivateVaultSecurityPolicy.validateContentKeyLength(ByteArray(32))

    assertEquals(Pair(true, null), PrivateVaultSecurityPolicy.mapBiometricManagerResult(BiometricManager.BIOMETRIC_SUCCESS))
    assertEquals(Pair(false, "not_enrolled"), PrivateVaultSecurityPolicy.mapBiometricManagerResult(BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED))
    assertEquals("USER_CANCELLED", PrivateVaultSecurityPolicy.mapBiometricPromptError(BiometricPrompt.ERROR_USER_CANCELED).first)
    assertEquals("BIOMETRIC_LOCKOUT", PrivateVaultSecurityPolicy.mapBiometricPromptError(BiometricPrompt.ERROR_LOCKOUT).first)
    assertEquals("BIOMETRIC_LOCKOUT_PERMANENT", PrivateVaultSecurityPolicy.mapBiometricPromptError(BiometricPrompt.ERROR_LOCKOUT_PERMANENT).first)

    assertEquals(
      "arya-vault-key-envelope-v1:v1:d1",
      String(PrivateVaultSecurityPolicy.pairingContext("v1", "d1"), Charsets.UTF_8),
    )
    assertEquals(
      "arya-vault-pairing-approval-v1:v1:d1:env",
      String(PrivateVaultSecurityPolicy.pairingSignaturePayload("v1", "d1", "env"), Charsets.UTF_8),
    )
    assertEquals(
      "arya-vault-pairing-complete-v1:r1:v1:d1",
      String(PrivateVaultSecurityPolicy.pairingCompletionPayload("r1", "v1", "d1"), Charsets.UTF_8),
    )
    assertEquals(
      "arya-vault-rebind-v1:v1:d1:u1:n1",
      String(PrivateVaultSecurityPolicy.deviceSessionRebindPayload("v1", "d1", "u1", "n1"), Charsets.UTF_8),
    )
    val fp = SignalEnvelopePolicy.formatIdentityFingerprint(ByteArray(33) { 5 })
    assertEquals(64, fp.length)
    assertTrue(fp.matches(Regex("^[0-9A-F]{64}$")))
  }

  @Test
  fun signalEnvelopePolicyValidatesTypesRoundTripsAesGcmAndDerivesPerDeviceKeys() {
    assertTrue(SignalEnvelopePolicy.isValidCiphertextType(SignalEnvelopePolicy.SIGNAL_WHISPER_TYPE, isSelf = false))
    assertTrue(SignalEnvelopePolicy.isValidCiphertextType(SignalEnvelopePolicy.SIGNAL_PREKEY_TYPE, isSelf = false))
    assertFalse(SignalEnvelopePolicy.isValidCiphertextType(SignalEnvelopePolicy.SELF_HPKE_CIPHERTEXT_TYPE, isSelf = false))
    assertTrue(SignalEnvelopePolicy.isValidCiphertextType(SignalEnvelopePolicy.SELF_HPKE_CIPHERTEXT_TYPE, isSelf = true))

    val keyA = SignalEnvelopePolicy.deriveDeviceLocalStoreKey("hpke-priv-a", "sign-priv-a", "vault-1", "dev-1")
    val keyB = SignalEnvelopePolicy.deriveDeviceLocalStoreKey("hpke-priv-b", "sign-priv-b", "vault-1", "dev-2")
    assertEquals(32, keyA.size)
    assertFalse(keyA.contentEquals(keyB))

    val aad = "arya-chat-attachment-v1:vault-1:att-1".toByteArray(Charsets.UTF_8)
    val plaintext = "Secret romantic note".toByteArray(Charsets.UTF_8)
    val encrypted = SignalEnvelopePolicy.encryptAesGcm(keyA, plaintext, aad)
    assertEquals(64, encrypted.ciphertextSha256Hex.length)
    val decrypted = SignalEnvelopePolicy.decryptAesGcm(keyA, encrypted.ivPlusCiphertext, aad)
    assertArrayEquals(plaintext, decrypted)

    val formatted = SignalEnvelopePolicy.formatSafetyNumber60("123456789012345678901234567890123456789012345678901234567890")
    assertEquals("12345 67890 12345 67890 12345 67890 12345 67890 12345 67890 12345 67890", formatted)
  }
}
