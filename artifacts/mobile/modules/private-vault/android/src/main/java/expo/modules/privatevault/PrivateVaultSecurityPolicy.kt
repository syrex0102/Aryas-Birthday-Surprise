package expo.modules.privatevault

import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.UserNotAuthenticatedException
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import java.security.InvalidKeyException
import java.security.KeyStoreException
import java.security.UnrecoverableKeyException
import java.util.UUID
import javax.crypto.AEADBadTagException

internal data class VaultErrorClassification(
  val code: String,
  val userMessage: String,
  val shouldWipeStoredIdentity: Boolean,
)

internal class BiometricUnavailableException(val reason: String) :
  IllegalStateException(PrivateVaultSecurityPolicy.biometricUnavailableMessage(reason))

/**
 * Pure security and lifecycle rules for [PrivateVaultModule], kept Android-runtime-free so they can
 * also be verified directly under JVM unit tests.
 */
internal object PrivateVaultSecurityPolicy {
  val VAULT_BUNDLE_AAD: ByteArray = "arya-private-vault-device-bundle-v2".toByteArray(Charsets.UTF_8)
  val PENDING_BUNDLE_AAD: ByteArray = "arya-private-vault-pending-identity-v2".toByteArray(Charsets.UTF_8)
  val MASTER_KEY_AAD: ByteArray = "arya-private-vault-master-key-v2".toByteArray(Charsets.UTF_8)

  const val WRAPPED_MASTER_KEY = "wrapped_master_key_v2"
  const val WRAPPED_VAULT_BUNDLE = "wrapped_vault_bundle_v2"
  const val WRAPPED_PENDING_IDENTITY = "wrapped_pending_identity_v2"
  const val CONTENT_KEY_BYTES = 32
  const val GCM_IV_LENGTH = 12

  fun shouldResetOrphanedKey(
    hasVaultBundle: Boolean,
    hasPendingIdentity: Boolean,
    hasMasterKey: Boolean = false,
  ): Boolean = !hasVaultBundle && !hasPendingIdentity && !hasMasterKey

  fun associatedDataForStorageKey(storageKey: String): ByteArray =
    when (storageKey) {
      WRAPPED_MASTER_KEY -> MASTER_KEY_AAD.copyOf()
      WRAPPED_PENDING_IDENTITY -> PENDING_BUNDLE_AAD.copyOf()
      WRAPPED_VAULT_BUNDLE -> VAULT_BUNDLE_AAD.copyOf()
      else -> throw IllegalArgumentException("Unsupported vault storage key.")
    }

  fun isValidUuid(value: String): Boolean {
    if (value.isBlank()) return false
    return try {
      UUID.fromString(value.trim()).toString().equals(value.trim(), ignoreCase = true)
    } catch (_: IllegalArgumentException) {
      false
    }
  }

  fun validateIvLength(iv: ByteArray?) {
    if (iv == null || iv.size != GCM_IV_LENGTH) {
      throw IllegalStateException("Generated encryption IV is invalid.")
    }
  }

  fun validateContentKeyLength(key: ByteArray) {
    require(key.size == CONTENT_KEY_BYTES) { "The content key must be 256 bits." }
  }

  fun pairingContext(vaultId: String, deviceId: String): ByteArray =
    "arya-vault-key-envelope-v1:$vaultId:$deviceId".toByteArray(Charsets.UTF_8)

  fun pairingSignaturePayload(vaultId: String, deviceId: String, envelope: String): ByteArray =
    "arya-vault-pairing-approval-v1:$vaultId:$deviceId:$envelope".toByteArray(Charsets.UTF_8)

  fun pairingCompletionPayload(requestId: String, vaultId: String, deviceId: String): ByteArray =
    "arya-vault-pairing-complete-v1:$requestId:$vaultId:$deviceId".toByteArray(Charsets.UTF_8)

  fun deviceSessionRebindPayload(
    vaultId: String,
    deviceId: String,
    authUserId: String,
    nonce: String,
  ): ByteArray =
    "arya-vault-rebind-v1:$vaultId:$deviceId:$authUserId:$nonce".toByteArray(Charsets.UTF_8)

  fun mapBiometricManagerResult(result: Int): Pair<Boolean, String?> =
    when (result) {
      BiometricManager.BIOMETRIC_SUCCESS -> Pair(true, null)
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> Pair(false, "hardware_unavailable")
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> Pair(false, "not_enrolled")
      BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> Pair(false, "hardware_unavailable")
      BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> Pair(false, "strong_biometrics_unavailable")
      BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> Pair(false, "unsupported")
      BiometricManager.BIOMETRIC_STATUS_UNKNOWN -> Pair(false, "unsupported")
      else -> Pair(false, "device_insecure")
    }

  fun biometricUnavailableMessage(reason: String): String =
    when (reason) {
      "not_enrolled" -> "Enroll a strong fingerprint or biometric credential in Android Settings to continue."
      "hardware_unavailable" -> "Strong biometric hardware is currently unavailable on this device."
      "strong_biometrics_unavailable" -> "A device security update is required before fingerprint protection can be used."
      "device_insecure" -> "Enable a secure screen lock and strong fingerprint in Android Settings to continue."
      else -> "Strong biometric authentication is unsupported on this device."
    }

  fun mapBiometricPromptError(errorCode: Int): Pair<String, String> =
    when (errorCode) {
      BiometricPrompt.ERROR_USER_CANCELED,
      BiometricPrompt.ERROR_NEGATIVE_BUTTON,
      BiometricPrompt.ERROR_CANCELED,
      -> Pair("USER_CANCELLED", "Biometric authentication was cancelled.")

      BiometricPrompt.ERROR_TIMEOUT ->
        Pair("BIOMETRIC_TIMEOUT", "Fingerprint verification timed out. Please try again.")

      BiometricPrompt.ERROR_LOCKOUT ->
        Pair("BIOMETRIC_LOCKOUT", "Too many failed biometric attempts. Wait a moment and try again.")

      BiometricPrompt.ERROR_LOCKOUT_PERMANENT ->
        Pair(
          "BIOMETRIC_LOCKOUT_PERMANENT",
          "Biometric unlock is locked. Unlock your phone with your screen lock, then try again.",
        )

      BiometricPrompt.ERROR_NO_BIOMETRICS ->
        Pair("BIOMETRIC_NOT_ENROLLED", biometricUnavailableMessage("not_enrolled"))

      BiometricPrompt.ERROR_HW_UNAVAILABLE,
      BiometricPrompt.ERROR_HW_NOT_PRESENT,
      -> Pair("BIOMETRIC_UNAVAILABLE", biometricUnavailableMessage("hardware_unavailable"))

      BiometricPrompt.ERROR_SECURITY_UPDATE_REQUIRED ->
        Pair("BIOMETRIC_SECURITY_UPDATE_REQUIRED", biometricUnavailableMessage("strong_biometrics_unavailable"))

      else -> Pair("VAULT_AUTHENTICATION_FAILED", "Biometric verification failed. Please try again.")
    }

  fun hasKeystoreUserNotAuthenticated(error: Throwable): Boolean {
    var current: Throwable? = error
    val visited = HashSet<Throwable>()
    while (current != null && visited.add(current)) {
      if (current is UserNotAuthenticatedException) return true
      val message = current.message?.lowercase() ?: ""
      if (
        message.contains("key user not authenticated") ||
        message.contains("key_user_not_authenticated") ||
        message.contains("keystoreoperation::updateaad") ||
        (current is KeyStoreException && message.contains("-26"))
      ) {
        return true
      }
      current = current.cause
    }
    return false
  }

  inline fun <reified T : Throwable> hasCause(error: Throwable): Boolean {
    var current: Throwable? = error
    val visited = HashSet<Throwable>()
    while (current != null && visited.add(current)) {
      if (current is T) return true
      current = current.cause
    }
    return false
  }

  fun classifyError(error: Throwable, operation: String): VaultErrorClassification {
    if (error is BiometricUnavailableException) {
      return VaultErrorClassification(
        code = "BIOMETRIC_UNAVAILABLE",
        userMessage = error.message ?: biometricUnavailableMessage(error.reason),
        shouldWipeStoredIdentity = false,
      )
    }
    if (hasCause<KeyPermanentlyInvalidatedException>(error)) {
      return VaultErrorClassification(
        code = "BIOMETRIC_ENROLLMENT_CHANGED",
        userMessage = "Biometric enrollment changed. This device must be set up again.",
        shouldWipeStoredIdentity = true,
      )
    }
    if (hasKeystoreUserNotAuthenticated(error)) {
      return VaultErrorClassification(
        code = "VAULT_KEY_AUTH_FAILED",
        userMessage = "Android Keystore did not authorize the fingerprint-protected key. Please confirm your fingerprint again.",
        shouldWipeStoredIdentity = false,
      )
    }
    if (hasCause<UnrecoverableKeyException>(error) || hasCause<InvalidKeyException>(error)) {
      return VaultErrorClassification(
        code = "VAULT_KEY_UNAVAILABLE",
        userMessage = "The hardware security key for this device could not be accessed. Please restart the app and try again.",
        shouldWipeStoredIdentity = false,
      )
    }
    if (hasCause<AEADBadTagException>(error)) {
      return VaultErrorClassification(
        code = "VAULT_CORRUPT_IDENTITY",
        userMessage = "The protected device identity could not be verified.",
        shouldWipeStoredIdentity = false,
      )
    }
    return when (operation) {
      "unlock" -> VaultErrorClassification(
        code = "VAULT_UNLOCK_FAILED",
        userMessage = "The protected content key could not be unlocked. Please try again.",
        shouldWipeStoredIdentity = false,
      )
      "pairing" -> VaultErrorClassification(
        code = "VAULT_PAIRING_FAILED",
        userMessage = "The encrypted pairing approval could not be verified.",
        shouldWipeStoredIdentity = false,
      )
      else -> VaultErrorClassification(
        code = "VAULT_ENROLL_FAILED",
        userMessage = "The protected device identity could not be saved. Please try again.",
        shouldWipeStoredIdentity = false,
      )
    }
  }
}
