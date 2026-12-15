package expo.modules.privatevault

import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Arrays
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

internal data class EncryptedPayloadResult(
  val ivPlusCiphertext: ByteArray,
  val ciphertextSha256Hex: String,
)

internal object SignalEnvelopePolicy {
  const val SELF_HPKE_CIPHERTEXT_TYPE = 10
  const val SIGNAL_WHISPER_TYPE = 2
  const val SIGNAL_PREKEY_TYPE = 3
  const val STORE_KEY_BYTES = 32
  private const val GCM_IV_BYTES = 12
  private const val GCM_TAG_BITS = 128

  fun isValidCiphertextType(ciphertextType: Int, isSelf: Boolean): Boolean =
    if (isSelf) {
      ciphertextType == SELF_HPKE_CIPHERTEXT_TYPE ||
        ciphertextType == SIGNAL_WHISPER_TYPE ||
        ciphertextType == SIGNAL_PREKEY_TYPE
    } else {
      ciphertextType == SIGNAL_WHISPER_TYPE || ciphertextType == SIGNAL_PREKEY_TYPE
    }

  /**
   * Derives a device-local 256-bit key for sealing the local Signal Protocol store when
   * upgrading an existing biometric-locked device bundle that does not yet contain an
   * explicit signalStoreKeyBase64 field. Never uses the shared vault contentKey.
   */
  fun deriveDeviceLocalStoreKey(
    hpkePrivateKeyset: String,
    signingPrivateKeyset: String,
    vaultId: String,
    deviceId: String,
  ): ByteArray {
    require(hpkePrivateKeyset.isNotBlank() && signingPrivateKeyset.isNotBlank()) {
      "Device private keys are required to derive the Signal store key."
    }
    require(vaultId.isNotBlank() && deviceId.isNotBlank()) {
      "Vault and device identifiers are required."
    }
    val ikmMaterial = "$hpkePrivateKeyset\n$signingPrivateKeyset".toByteArray(Charsets.UTF_8)
    val ikm = MessageDigest.getInstance("SHA-256").digest(ikmMaterial)
    Arrays.fill(ikmMaterial, 0)
    return try {
      val salt = "$vaultId:$deviceId".toByteArray(Charsets.UTF_8)
      val info = "arya-signal-store-key-v2".toByteArray(Charsets.UTF_8)
      hkdfSha256(ikm = ikm, salt = salt, info = info, length = STORE_KEY_BYTES)
    } finally {
      Arrays.fill(ikm, 0)
    }
  }

  fun hkdfSha256(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int): ByteArray {
    val prkMac = Mac.getInstance("HmacSHA256")
    prkMac.init(SecretKeySpec(if (salt.isEmpty()) ByteArray(32) else salt, "HmacSHA256"))
    val prk = prkMac.doFinal(ikm)
    try {
      val okm = ByteArray(length)
      var previous = ByteArray(0)
      var offset = 0
      var counter = 1
      while (offset < length) {
        val expandMac = Mac.getInstance("HmacSHA256")
        expandMac.init(SecretKeySpec(prk, "HmacSHA256"))
        expandMac.update(previous)
        expandMac.update(info)
        expandMac.update(counter.toByte())
        previous = expandMac.doFinal()
        val take = minOf(previous.size, length - offset)
        System.arraycopy(previous, 0, okm, offset, take)
        offset += take
        counter += 1
      }
      Arrays.fill(previous, 0)
      return okm
    } finally {
      Arrays.fill(prk, 0)
    }
  }

  fun encryptAesGcm(
    key: ByteArray,
    plaintext: ByteArray,
    associatedData: ByteArray,
    secureRandom: SecureRandom = SecureRandom(),
  ): EncryptedPayloadResult {
    require(key.size == STORE_KEY_BYTES) { "Invalid AES-256 key length." }
    val iv = ByteArray(GCM_IV_BYTES)
    secureRandom.nextBytes(iv)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(GCM_TAG_BITS, iv))
    cipher.updateAAD(associatedData)
    val ciphertext = cipher.doFinal(plaintext)
    val combined = ByteArray(iv.size + ciphertext.size)
    System.arraycopy(iv, 0, combined, 0, iv.size)
    System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
    return EncryptedPayloadResult(
      ivPlusCiphertext = combined,
      ciphertextSha256Hex = sha256Hex(combined),
    )
  }

  fun decryptAesGcm(
    key: ByteArray,
    ivPlusCiphertext: ByteArray,
    associatedData: ByteArray,
  ): ByteArray {
    require(key.size == STORE_KEY_BYTES) { "Invalid AES-256 key length." }
    if (ivPlusCiphertext.size <= GCM_IV_BYTES + 16) {
      throw GeneralSecurityException("Encrypted payload is truncated or malformed.")
    }
    val iv = ivPlusCiphertext.copyOfRange(0, GCM_IV_BYTES)
    val ciphertext = ivPlusCiphertext.copyOfRange(GCM_IV_BYTES, ivPlusCiphertext.size)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(GCM_TAG_BITS, iv))
    cipher.updateAAD(associatedData)
    return cipher.doFinal(ciphertext)
  }

  fun sha256Hex(bytes: ByteArray): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
    return digest.joinToString(separator = "") { b ->
      (b.toInt() and 0xff).toString(16).padStart(2, '0')
    }
  }

  fun formatSafetyNumber60(digitsOnly: String): String {
    val clean = digitsOnly.filter { it.isDigit() }
    if (clean.length != 60) return clean.chunked(5).joinToString(" ")
    return clean.chunked(5).joinToString(" ")
  }

  fun formatIdentityFingerprint(identityKeySerialized: ByteArray): String =
    sha256Hex(identityKeySerialized).uppercase()

  /** NIST SP 800-132 PBKDF2-HMAC-SHA256 backup key derivation (256-bit key). */
  fun deriveBackupKeyPbkdf2(
    passphrase: String,
    salt: String,
    iterations: Int = 120_000,
  ): ByteArray {
    require(passphrase.isNotEmpty() && salt.isNotEmpty()) { "Passphrase and salt are required." }
    val safeIterations = iterations.coerceIn(10_000, 600_000)
    val chars = passphrase.toCharArray()
    val spec = PBEKeySpec(chars, salt.toByteArray(Charsets.UTF_8), safeIterations, STORE_KEY_BYTES * 8)
    return try {
      SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    } finally {
      spec.clearPassword()
      Arrays.fill(chars, '\u0000')
    }
  }
}
