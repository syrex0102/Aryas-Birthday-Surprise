package expo.modules.privatevault

import android.app.Activity
import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import android.util.Log
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.google.crypto.tink.HybridDecrypt
import com.google.crypto.tink.HybridEncrypt
import com.google.crypto.tink.InsecureSecretKeyAccess
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.PublicKeySign
import com.google.crypto.tink.PublicKeyVerify
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.TinkJsonProtoKeysetFormat
import com.google.crypto.tink.hybrid.HpkeParameters
import com.google.crypto.tink.hybrid.HybridConfig
import com.google.crypto.tink.signature.Ed25519Parameters
import com.google.crypto.tink.signature.SignatureConfig
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import java.security.MessageDigest
import java.util.Arrays
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class PrivateVaultModule : Module() {
  private val sessionLock = Any()
  private val storageLock = Any()
  @Volatile private var sessionContentKey: ByteArray? = null
  @Volatile private var sessionSigningKeyset: KeysetHandle? = null

  override fun definition() = ModuleDefinition {
    Name("PrivateVault")
    Events("onLocked")

    AsyncFunction("getBiometricAvailability") {
      val activity = appContext.currentActivity
        ?: return@AsyncFunction mapOf("available" to false, "reason" to "unsupported")
      biometricAvailability(activity)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("hasProvisionedKey") {
      readVaultState().has(WRAPPED_VAULT_BUNDLE)
    }

    AsyncFunction("hasPendingIdentity") {
      readVaultState().has(WRAPPED_PENDING_IDENTITY)
    }

    AsyncFunction("initializePrimaryVault") {
        vaultId: String,
        contentKeyBase64: String,
        promise: expo.modules.kotlin.Promise,
      ->
      val keyBytes = decodeContentKey(contentKeyBase64)
      var sessionKey: ByteArray? = null
      try {
        val state = readVaultState()
        if (state.has(WRAPPED_VAULT_BUNDLE) || state.has(WRAPPED_PENDING_IDENTITY)) {
          throw IllegalStateException("This device is already registered.")
        }
        val bundle = createBundle(vaultId, "primary", keyBytes)
        sessionKey = keyBytes.copyOf()
        Arrays.fill(keyBytes, 0)
        persistBundle(
          requireFragmentActivity(),
          bundle,
          WRAPPED_VAULT_BUNDLE,
          promise,
          onFailure = {
            lockSession()
            sessionKey?.let { Arrays.fill(it, 0) }
          },
        ) {
          replaceSession(bundle, sessionKey!!.copyOf())
          sessionKey?.let { Arrays.fill(it, 0) }
          sessionKey = null
          appContext.currentActivity?.let { setWindowSecure(it, true) }
          promise.resolve(publicIdentity(bundle))
        }
      } catch (error: Exception) {
        Arrays.fill(keyBytes, 0)
        sessionKey?.let { Arrays.fill(it, 0) }
        promise.reject("VAULT_ENROLL_FAILED", "Primary-device enrollment failed.", error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("createPairingIdentity") { promise: expo.modules.kotlin.Promise ->
      try {
        val state = readVaultState()
        if (state.has(WRAPPED_VAULT_BUNDLE)) {
          throw IllegalStateException("This device is already registered.")
        }
        val existing = if (state.has(PUBLIC_IDENTITY)) state.getString(PUBLIC_IDENTITY) else null
        if (state.has(WRAPPED_PENDING_IDENTITY) && existing != null) {
          promise.resolve(JSONObject(existing).toMap())
          return@AsyncFunction
        }
        val bundle = createBundle("", "pending", null)
        persistBundle(requireFragmentActivity(), bundle, WRAPPED_PENDING_IDENTITY, promise) {
          promise.resolve(publicIdentity(bundle))
        }
      } catch (error: Exception) {
        promise.reject("VAULT_PAIRING_IDENTITY_FAILED", "A secure pairing identity could not be created.", error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getDeviceIdentity") {
      val state = readVaultState()
      if (!state.has(PUBLIC_IDENTITY)) throw IllegalStateException("This device has no registered identity.")
      val serialized = state.getString(PUBLIC_IDENTITY)
      JSONObject(serialized).toMap()
    }

    AsyncFunction("completePairing") {
        vaultId: String,
        deviceId: String,
        envelopeBase64: String,
        signatureBase64: String,
        primarySigningPublicKeyset: String,
        promise: expo.modules.kotlin.Promise,
      ->
      val state = readVaultState()
      val serialized = if (state.has(WRAPPED_PENDING_IDENTITY)) {
        state.getString(WRAPPED_PENDING_IDENTITY)
      } else {
        null
      }
      if (serialized == null) {
        promise.reject("VAULT_PAIRING_IDENTITY_MISSING", "This device has no pending pairing identity.", null)
        return@AsyncFunction
      }
      try {
        val wrapped = decodeWrapped(serialized)
        val wrappingKey = requireWrappingKey()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, wrappingKey, GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrapped.first))
        cipher.updateAAD(PENDING_BUNDLE_AAD)
        authenticate(requireFragmentActivity(), cipher, promise) { authenticatedCipher ->
          var pendingBytes: ByteArray? = null
          var contentKey: ByteArray? = null
          try {
            pendingBytes = authenticatedCipher.doFinal(wrapped.second)
            val pending = JSONObject(String(pendingBytes, Charsets.UTF_8))
            if (pending.optString("role") != "pending") {
              throw IllegalStateException("The saved pairing identity is invalid.")
            }
            if (pending.optString("deviceId") != deviceId) {
              throw IllegalArgumentException("The pairing response targets another device.")
            }
            val signaturePayload = pairingSignaturePayload(vaultId, deviceId, envelopeBase64)
            val verifier = readPublicKeyset(primarySigningPublicKeyset)
              .getPrimitive(RegistryConfiguration.get(), PublicKeyVerify::class.java)
            verifier.verify(Base64.decode(signatureBase64, Base64.NO_WRAP), signaturePayload)

            val hpkePrivateKeyset = readPrivateKeyset(pending.getString("hpkePrivateKeyset"))
            val decryptor = hpkePrivateKeyset.getPrimitive(
              RegistryConfiguration.get(),
              HybridDecrypt::class.java,
            )
            contentKey = decryptor.decrypt(
              Base64.decode(envelopeBase64, Base64.NO_WRAP),
              pairingContext(vaultId, deviceId),
            )
            validateContentKey(contentKey!!)

            val paired = JSONObject(pending.toString())
              .put("vaultId", vaultId)
              .put("role", "paired")
              .put("contentKeyBase64", Base64.encodeToString(contentKey, Base64.NO_WRAP))
            val pairedSessionKey = contentKey!!.copyOf()
            persistBundle(
              requireFragmentActivity(),
              paired,
              WRAPPED_VAULT_BUNDLE,
              promise,
              onFailure = {
                lockSession()
                Arrays.fill(pairedSessionKey, 0)
              },
            ) {
              replaceSession(paired, pairedSessionKey.copyOf())
              updateVaultState { remove(WRAPPED_PENDING_IDENTITY) }
              Arrays.fill(pairedSessionKey, 0)
              appContext.currentActivity?.let { setWindowSecure(it, true) }
              promise.resolve(publicIdentity(paired))
            }
          } catch (error: Exception) {
            if (error is KeyPermanentlyInvalidatedException) {
              rejectInvalidatedIdentity(promise)
              return@authenticate
            }
            promise.reject("VAULT_PAIRING_FAILED", "The encrypted pairing approval could not be verified.", error)
          } finally {
            pendingBytes?.let { Arrays.fill(it, 0) }
            contentKey?.let { Arrays.fill(it, 0) }
          }
        }
      } catch (error: KeyPermanentlyInvalidatedException) {
        rejectInvalidatedIdentity(promise, error)
      } catch (error: Exception) {
        promise.reject("VAULT_PAIRING_FAILED", "The encrypted pairing approval could not be opened.", error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("unlock") { promise: expo.modules.kotlin.Promise ->
      try {
        ensureStrongBiometricsAvailable(requireFragmentActivity())
        val state = readVaultState()
        if (!state.has(WRAPPED_VAULT_BUNDLE)) throw IllegalStateException("This device has not been provisioned.")
        val serialized = state.getString(WRAPPED_VAULT_BUNDLE)
        val wrapped = decodeWrapped(serialized)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
          Cipher.DECRYPT_MODE,
          requireWrappingKey(),
          GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrapped.first),
        )
        cipher.updateAAD(VAULT_BUNDLE_AAD)
        authenticate(requireFragmentActivity(), cipher, promise) { authenticatedCipher ->
          var bundleBytes: ByteArray? = null
          var contentKey: ByteArray? = null
          try {
            bundleBytes = authenticatedCipher.doFinal(wrapped.second)
            val bundle = JSONObject(String(bundleBytes, Charsets.UTF_8))
            contentKey = decodeContentKey(bundle.getString("contentKeyBase64"))
            validateStoredBundle(bundle)
            replaceSession(bundle, contentKey!!.copyOf())
            appContext.currentActivity?.let { setWindowSecure(it, true) }
            promise.resolve(null)
          } catch (error: Exception) {
            lockSession()
            if (error is KeyPermanentlyInvalidatedException) {
              rejectInvalidatedIdentity(promise)
              return@authenticate
            }
            promise.reject("VAULT_UNLOCK_FAILED", "The protected content key could not be opened.", error)
          } finally {
            bundleBytes?.let { Arrays.fill(it, 0) }
            contentKey?.let { Arrays.fill(it, 0) }
          }
        }
      } catch (error: KeyPermanentlyInvalidatedException) {
        rejectInvalidatedIdentity(promise, error)
      } catch (error: Exception) {
        promise.reject("VAULT_UNLOCK_FAILED", "Secure unlock could not be completed.", error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("discardProvisioning") {
      lockSession()
      updateVaultState {
        remove(WRAPPED_VAULT_BUNDLE)
        remove(WRAPPED_PENDING_IDENTITY)
        remove(PUBLIC_IDENTITY)
      }
      loadKeyStore().deleteEntry(KEY_ALIAS)
      appContext.currentActivity?.let { activity ->
        if (!activity.isFinishing && !activity.isDestroyed) setWindowSecure(activity, false)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("lock") {
      lockSession()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setScreenSecure") { enabled: Boolean ->
      val activity = appContext.currentActivity
      if (activity == null || activity.isFinishing || activity.isDestroyed) {
        if (enabled) throw IllegalStateException("Screen privacy cannot be enabled without an active activity.")
      } else {
        setWindowSecure(activity, enabled)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("encryptVaultKeyForDevice") {
        recipientPublicKeyset: String,
        vaultId: String,
        recipientDeviceId: String,
      ->
      val key = requireSessionKey()
      try {
        val encryptor = readPublicKeyset(recipientPublicKeyset)
          .getPrimitive(RegistryConfiguration.get(), HybridEncrypt::class.java)
        val ciphertext = encryptor.encrypt(
          key,
          pairingContext(vaultId, recipientDeviceId),
        )
        Base64.encodeToString(ciphertext, Base64.NO_WRAP)
      } finally {
        Arrays.fill(key, 0)
      }
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("signPairingEnvelope") {
        vaultId: String,
        recipientDeviceId: String,
        envelopeBase64: String,
      ->
      val signer = requireSessionSigningKeyset()
        .getPrimitive(RegistryConfiguration.get(), PublicKeySign::class.java)
      val signature = signer.sign(pairingSignaturePayload(vaultId, recipientDeviceId, envelopeBase64))
      Base64.encodeToString(signature, Base64.NO_WRAP)
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("signPairingConfirmation") {
        requestId: String,
        vaultId: String,
        deviceId: String,
      ->
      val signer = requireSessionSigningKeyset()
        .getPrimitive(RegistryConfiguration.get(), PublicKeySign::class.java)
      val signature = signer.sign(pairingCompletionPayload(requestId, vaultId, deviceId))
      Base64.encodeToString(signature, Base64.NO_WRAP)
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("encryptData") { plaintextBase64: String, associatedData: String ->
      val key = requireSessionKey()
      val plaintext = Base64.decode(plaintextBase64, Base64.NO_WRAP)
      try {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, contentSecretKey(key))
        cipher.updateAAD(associatedData.toByteArray(Charsets.UTF_8))
        Base64.encodeToString(cipher.iv + cipher.doFinal(plaintext), Base64.NO_WRAP)
      } finally {
        Arrays.fill(key, 0)
        Arrays.fill(plaintext, 0)
      }
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("decryptData") { ciphertextBase64: String, associatedData: String ->
      val key = requireSessionKey()
      val payload = Base64.decode(ciphertextBase64, Base64.NO_WRAP)
      try {
        if (payload.size <= GCM_IV_LENGTH) throw IllegalArgumentException("Encrypted content is invalid.")
        val iv = payload.copyOfRange(0, GCM_IV_LENGTH)
        val ciphertext = payload.copyOfRange(GCM_IV_LENGTH, payload.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, contentSecretKey(key), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        cipher.updateAAD(associatedData.toByteArray(Charsets.UTF_8))
        Base64.encodeToString(cipher.doFinal(ciphertext), Base64.NO_WRAP)
      } finally {
        Arrays.fill(key, 0)
        Arrays.fill(payload, 0)
      }
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("decryptText") { ciphertextBase64: String, associatedData: String ->
      val key = requireSessionKey()
      val payload = Base64.decode(ciphertextBase64, Base64.NO_WRAP)
      var plaintext: ByteArray? = null
      try {
        if (payload.size <= GCM_IV_LENGTH) throw IllegalArgumentException("Encrypted content is invalid.")
        val iv = payload.copyOfRange(0, GCM_IV_LENGTH)
        val ciphertext = payload.copyOfRange(GCM_IV_LENGTH, payload.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, contentSecretKey(key), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        cipher.updateAAD(associatedData.toByteArray(Charsets.UTF_8))
        plaintext = cipher.doFinal(ciphertext)
        String(plaintext!!, Charsets.UTF_8)
      } finally {
        Arrays.fill(key, 0)
        Arrays.fill(payload, 0)
        plaintext?.let { Arrays.fill(it, 0) }
      }
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("encryptText") { plaintext: String, associatedData: String ->
      val key = requireSessionKey()
      val plaintextBytes = plaintext.toByteArray(Charsets.UTF_8)
      try {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, contentSecretKey(key))
        cipher.updateAAD(associatedData.toByteArray(Charsets.UTF_8))
        Base64.encodeToString(cipher.iv + cipher.doFinal(plaintextBytes), Base64.NO_WRAP)
      } finally {
        Arrays.fill(key, 0)
        Arrays.fill(plaintextBytes, 0)
      }
    }.runOnQueue(Queues.DEFAULT)

    OnDestroy {
      lockSession()
      sendEvent("onLocked", mapOf("reason" to "destroy"))
    }
  }

  private fun createBundle(vaultId: String, role: String, contentKey: ByteArray?): JSONObject {
    HybridConfig.register()
    SignatureConfig.register()
    val hpkeKeyset = KeysetHandle.generateNew(
      HpkeParameters.builder()
        .setKemId(HpkeParameters.KemId.DHKEM_X25519_HKDF_SHA256)
        .setKdfId(HpkeParameters.KdfId.HKDF_SHA256)
        .setAeadId(HpkeParameters.AeadId.AES_256_GCM)
        .setVariant(HpkeParameters.Variant.NO_PREFIX)
        .build(),
    )
    val signingKeyset = KeysetHandle.generateNew(Ed25519Parameters.create())
    val hpkePrivate = serializePrivateKeyset(hpkeKeyset)
    val signingPrivate = serializePrivateKeyset(signingKeyset)
    val hpkePublic = serializePublicKeyset(hpkeKeyset)
    val signingPublic = serializePublicKeyset(signingKeyset)
    val identity = JSONObject()
      .put("deviceId", UUID.randomUUID().toString())
      .put("vaultId", vaultId)
      .put("role", role)
      .put("hpkePrivateKeyset", hpkePrivate)
      .put("signingPrivateKeyset", signingPrivate)
      .put("hpkePublicKeyset", hpkePublic)
      .put("signingPublicKeyset", signingPublic)
      .put("fingerprint", fingerprint(hpkePublic, signingPublic))
    if (contentKey != null) {
      identity.put("contentKeyBase64", Base64.encodeToString(contentKey, Base64.NO_WRAP))
    }
    return identity
  }

  private fun persistBundle(
    activity: FragmentActivity,
    bundle: JSONObject,
    storageKey: String,
    promise: expo.modules.kotlin.Promise,
    onFailure: () -> Unit = {},
    onSuccess: () -> Unit,
  ) {
    val plaintext = bundle.toString().toByteArray(Charsets.UTF_8)
    val previousState = readVaultState()
    try {
      val cipher = createEncryptionCipher()
      cipher.updateAAD(if (storageKey == WRAPPED_PENDING_IDENTITY) PENDING_BUNDLE_AAD else VAULT_BUNDLE_AAD)
      authenticate(
        activity,
        cipher,
        promise,
        onFailure = {
          Arrays.fill(plaintext, 0)
          onFailure()
        },
      ) { authenticatedCipher ->
        val saveError = try {
          val ciphertext = authenticatedCipher.doFinal(plaintext)
          val serialized = Base64.encodeToString(authenticatedCipher.iv + ciphertext, Base64.NO_WRAP)
          val identityJson = publicIdentityJson(bundle)
          val nextState = JSONObject(previousState.toString())
            .put(storageKey, serialized)
            .put(PUBLIC_IDENTITY, identityJson)
          writeVaultState(nextState)
          null
        } catch (error: Exception) {
          val rollbackError = try {
            writeVaultState(previousState)
            null
          } catch (failure: Exception) {
            failure
          }
          if (rollbackError != null) {
            Log.e(TAG, "Protected identity save failed and rollback also failed.", error)
            promise.reject(
              "VAULT_ENROLL_ROLLBACK_FAILED",
              "The protected identity could not be saved or safely rolled back (${failureSummary(rollbackError)}).",
              rollbackError,
            )
            Arrays.fill(plaintext, 0)
            onFailure()
            return@authenticate
          }
          Log.e(TAG, "Protected device identity persistence failed.", error)
          promise.reject(
            "VAULT_ENROLL_FAILED",
            "The protected device identity could not be saved (${failureSummary(error)}).",
            error,
          )
          error
        }
        Arrays.fill(plaintext, 0)
        if (saveError != null) {
          onFailure()
          return@authenticate
        }
        try {
          onSuccess()
        } catch (error: Exception) {
          onFailure()
          promise.reject(
            "VAULT_SESSION_ACTIVATION_FAILED",
            "The protected identity was saved but the session could not be activated. Restart the app and authenticate again.",
            error,
          )
        }
      }
    } catch (error: Exception) {
      Arrays.fill(plaintext, 0)
      onFailure()
      promise.reject("VAULT_ENROLL_FAILED", "Secure device enrollment could not be started.", error)
    }
  }

  private fun readVaultState(): JSONObject = synchronized(storageLock) {
    val file = vaultStateFile()
    val input = try {
      file.openRead()
    } catch (_: FileNotFoundException) {
      null
    }
    if (input != null) {
      return@synchronized input.use { stream ->
        JSONObject(String(stream.readBytes(), Charsets.UTF_8))
      }
    }

    val prefs = preferences()
    JSONObject().apply {
      VAULT_STATE_KEYS.forEach { key ->
        prefs.getString(key, null)?.let { put(key, it) }
      }
    }
  }

  private fun writeVaultState(state: JSONObject) = synchronized(storageLock) {
    val file = vaultStateFile()
    val output = file.startWrite()
    try {
      output.write(state.toString().toByteArray(Charsets.UTF_8))
      output.fd.sync()
      file.finishWrite(output)
    } catch (error: Exception) {
      try {
        file.failWrite(output)
      } catch (rollbackError: Exception) {
        error.addSuppressed(rollbackError)
      }
      val freeMegabytes = appContext.reactContext?.filesDir?.usableSpace?.div(1024L * 1024L)
      throw IllegalStateException(
        "Android could not save the protected device identity in app storage" +
          (freeMegabytes?.let { " (about $it MB available)." } ?: "."),
        error,
      )
    }

    clearLegacyVaultState()
  }

  private fun vaultStateFile(): AtomicFile {
    val context = appContext.reactContext
      ?: throw IllegalStateException("Application storage is unavailable.")
    return AtomicFile(File(context.noBackupFilesDir, VAULT_STATE_FILE))
  }

  private fun clearLegacyVaultState() {
    try {
      val editor = preferences().edit()
      VAULT_STATE_KEYS.forEach { editor.remove(it) }
      if (!editor.commit()) {
        Log.w(TAG, "Legacy vault preferences could not be removed after migration.")
      }
    } catch (error: Exception) {
      Log.w(TAG, "Legacy vault preferences could not be removed after migration.", error)
    }
  }

  private fun failureSummary(error: Throwable): String {
    var rootCause = error
    while (rootCause.cause != null && rootCause.cause !== rootCause) {
      rootCause = rootCause.cause!!
    }
    val type = rootCause.javaClass.simpleName.ifBlank { "UnknownError" }
    val message = rootCause.message?.takeIf { it.isNotBlank() }?.take(160)
    return if (message == null) type else "$type: $message"
  }

  private fun updateVaultState(update: JSONObject.() -> Unit) {
    synchronized(storageLock) {
      val state = readVaultState()
      state.update()
      writeVaultState(state)
    }
  }

  private fun replaceSession(bundle: JSONObject, contentKey: ByteArray) {
    val signing = readPrivateKeyset(bundle.getString("signingPrivateKeyset"))
    synchronized(sessionLock) {
      sessionContentKey?.let { Arrays.fill(it, 0) }
      sessionContentKey = contentKey
      sessionSigningKeyset = signing
    }
  }

  private fun validateStoredBundle(bundle: JSONObject) {
    if (
      bundle.optString("role") !in setOf("primary", "paired") ||
      bundle.optString("vaultId").isBlank() ||
      bundle.optString("deviceId").isBlank()
    ) {
      throw IllegalStateException("The saved device identity is invalid.")
    }
    readPrivateKeyset(bundle.getString("hpkePrivateKeyset"))
    readPrivateKeyset(bundle.getString("signingPrivateKeyset"))
  }

  private fun publicIdentity(bundle: JSONObject): Map<String, Any> = mapOf(
    "vaultId" to bundle.optString("vaultId"),
    "deviceId" to bundle.getString("deviceId"),
    "role" to bundle.getString("role"),
    "hpkePublicKeyset" to bundle.getString("hpkePublicKeyset"),
    "signingPublicKeyset" to bundle.getString("signingPublicKeyset"),
    "fingerprint" to bundle.getString("fingerprint"),
  )

  private fun publicIdentityJson(bundle: JSONObject): String =
    JSONObject(publicIdentity(bundle)).toString()

  private fun serializePrivateKeyset(handle: KeysetHandle): String =
    TinkJsonProtoKeysetFormat.serializeKeyset(handle, InsecureSecretKeyAccess.get())

  private fun serializePublicKeyset(handle: KeysetHandle): String =
    TinkJsonProtoKeysetFormat.serializeKeysetWithoutSecret(
      handle.getPublicKeysetHandle(),
      RegistryConfiguration.get(),
    )

  private fun readPrivateKeyset(serialized: String): KeysetHandle {
    HybridConfig.register()
    SignatureConfig.register()
    return TinkJsonProtoKeysetFormat.parseKeyset(
      serialized,
      RegistryConfiguration.get(),
      InsecureSecretKeyAccess.get(),
    )
  }

  private fun readPublicKeyset(serialized: String): KeysetHandle {
    HybridConfig.register()
    SignatureConfig.register()
    return TinkJsonProtoKeysetFormat.parseKeysetWithoutSecret(
      serialized,
      RegistryConfiguration.get(),
    )
  }

  private fun fingerprint(hpkePublic: String, signingPublic: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
      .digest("$hpkePublic\n$signingPublic".toByteArray(Charsets.UTF_8))
    return try {
      digest.take(10).joinToString("") { byte -> "%02X".format(byte.toInt() and 0xFF) }
    } finally {
      Arrays.fill(digest, 0)
    }
  }

  private fun pairingContext(vaultId: String, deviceId: String): ByteArray =
    "arya-vault-key-envelope-v1:$vaultId:$deviceId".toByteArray(Charsets.UTF_8)

  private fun pairingSignaturePayload(vaultId: String, deviceId: String, envelope: String): ByteArray =
    "arya-vault-pairing-approval-v1:$vaultId:$deviceId:$envelope".toByteArray(Charsets.UTF_8)

  private fun pairingCompletionPayload(requestId: String, vaultId: String, deviceId: String): ByteArray =
    "arya-vault-pairing-complete-v1:$requestId:$vaultId:$deviceId".toByteArray(Charsets.UTF_8)

  private fun authenticate(
    activity: FragmentActivity,
    cipher: Cipher,
    promise: expo.modules.kotlin.Promise,
    onFailure: () -> Unit = {},
    onSuccess: (Cipher) -> Unit,
  ) {
    val prompt = BiometricPrompt(
      activity,
      ContextCompat.getMainExecutor(activity),
      object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          val authenticatedCipher = result.cryptoObject?.cipher
          if (authenticatedCipher == null) {
            onFailure()
            promise.reject("VAULT_AUTHENTICATION_FAILED", "Biometric key authorization failed.", null)
            return
          }
          onSuccess(authenticatedCipher)
        }

        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          val code = if (
            errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
            errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
            errorCode == BiometricPrompt.ERROR_CANCELED
          ) "USER_CANCELLED" else "VAULT_AUTHENTICATION_FAILED"
          onFailure()
          val message = if (code == "USER_CANCELLED") {
            "Biometric authentication was cancelled."
          } else {
            "Biometric authentication failed: $errString"
          }
          promise.reject(code, message, null)
        }
      },
    )
    val promptInfo = BiometricPrompt.PromptInfo.Builder()
      .setTitle("Confirm it's you")
      .setSubtitle("Authenticate to continue")
      .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
      .setNegativeButtonText("Cancel")
      .build()
    prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
  }

  private fun requireFragmentActivity(): FragmentActivity {
    val activity = appContext.currentActivity
      ?: throw IllegalStateException("The Android activity is unavailable.")
    return activity as? FragmentActivity
      ?: throw IllegalStateException("Biometric authentication requires a FragmentActivity.")
  }

  private fun biometricAvailability(activity: Activity): Map<String, Any> {
    val result = BiometricManager.from(activity)
      .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
    val reason = when (result) {
      BiometricManager.BIOMETRIC_SUCCESS -> return mapOf("available" to true)
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "hardware_unavailable"
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "not_enrolled"
      BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "hardware_unavailable"
      BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> "strong_biometrics_unavailable"
      BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> "unsupported"
      BiometricManager.BIOMETRIC_STATUS_UNKNOWN -> "unsupported"
      else -> "device_insecure"
    }
    return mapOf("available" to false, "reason" to reason)
  }

  private fun ensureStrongBiometricsAvailable(activity: Activity) {
    val availability = biometricAvailability(activity)
    if (availability["available"] != true) {
      throw IllegalStateException("Strong biometric authentication is unavailable: ${availability["reason"]}")
    }
  }

  private fun createEncryptionCipher(): Cipher {
    val keyStore = loadKeyStore()
    var wrappingKey = getOrCreateWrappingKey()
    var cipher = Cipher.getInstance(TRANSFORMATION)
    try {
      cipher.init(Cipher.ENCRYPT_MODE, wrappingKey)
    } catch (_: KeyPermanentlyInvalidatedException) {
      keyStore.deleteEntry(KEY_ALIAS)
      wrappingKey = getOrCreateWrappingKey()
      cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.ENCRYPT_MODE, wrappingKey)
    }
    return cipher
  }

  private fun getOrCreateWrappingKey(): SecretKey {
    val keyStore = loadKeyStore()
    (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }

    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEY_STORE)
    val builder = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(CONTENT_KEY_BITS)
      .setRandomizedEncryptionRequired(true)
      .setUserAuthenticationRequired(true)
      .setInvalidatedByBiometricEnrollment(true)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
    } else {
      builder.setUserAuthenticationValidityDurationSeconds(-1)
    }
    generator.init(builder.build())
    return generator.generateKey()
  }

  private fun requireWrappingKey(): SecretKey =
    loadKeyStore().getKey(KEY_ALIAS, null) as? SecretKey
      ?: throw IllegalStateException("The protected device key is unavailable.")

  private fun loadKeyStore(): KeyStore =
    KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }

  private fun preferences() =
    appContext.reactContext?.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
      ?: throw IllegalStateException("Application storage is unavailable.")

  private fun decodeWrapped(serialized: String): Pair<ByteArray, ByteArray> {
    val wrapped = Base64.decode(serialized, Base64.NO_WRAP)
    if (wrapped.size <= GCM_IV_LENGTH + GCM_TAG_LENGTH_BYTES) {
      throw IllegalStateException("The protected device key is corrupt.")
    }
    return Pair(wrapped.copyOfRange(0, GCM_IV_LENGTH), wrapped.copyOfRange(GCM_IV_LENGTH, wrapped.size))
      .also { Arrays.fill(wrapped, 0) }
  }

  private fun contentSecretKey(key: ByteArray): SecretKey =
    SecretKeySpec(key, KeyProperties.KEY_ALGORITHM_AES)

  private fun decodeContentKey(contentKeyBase64: String): ByteArray =
    Base64.decode(contentKeyBase64, Base64.NO_WRAP).also(::validateContentKey)

  private fun validateContentKey(key: ByteArray) {
    require(key.size == CONTENT_KEY_BYTES) { "The content key must be 256 bits." }
  }

  private fun requireSessionKey(): ByteArray =
    synchronized(sessionLock) {
      sessionContentKey?.copyOf()
        ?: throw IllegalStateException("The private content session is locked.")
    }

  private fun requireSessionSigningKeyset(): KeysetHandle =
    synchronized(sessionLock) {
      sessionSigningKeyset
        ?: throw IllegalStateException("The private content session is locked.")
    }

  private fun lockSession() {
    synchronized(sessionLock) {
      sessionContentKey?.let { Arrays.fill(it, 0) }
      sessionContentKey = null
      sessionSigningKeyset = null
    }
  }

  private fun setWindowSecure(activity: Activity, enabled: Boolean) {
    if (enabled) {
      activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    } else {
      activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  }

  private fun rejectInvalidatedIdentity(
    promise: expo.modules.kotlin.Promise,
    cause: Exception? = null,
  ) {
    try {
      lockSession()
      updateVaultState {
        remove(WRAPPED_VAULT_BUNDLE)
        remove(WRAPPED_PENDING_IDENTITY)
        remove(PUBLIC_IDENTITY)
      }
      loadKeyStore().deleteEntry(KEY_ALIAS)
      promise.reject(
        "BIOMETRIC_ENROLLMENT_CHANGED",
        "Biometric enrollment changed. This device must be set up again.",
        cause,
      )
    } catch (error: Exception) {
      promise.reject(
        "VAULT_RECOVERY_FAILED",
        "The invalidated device identity could not be safely reset.",
        error,
      )
    }
  }

  private fun JSONObject.toMap(): Map<String, Any> =
    keys().asSequence().associateWith { key -> get(key) }

  private companion object {
    const val TAG = "PrivateVault"
    const val ANDROID_KEY_STORE = "AndroidKeyStore"
    const val KEY_ALIAS = "arya.private.vault.device-wrap.v2"
    const val PREFERENCES_NAME = "arya_private_vault"
    const val VAULT_STATE_FILE = "arya_private_vault.json"
    const val WRAPPED_VAULT_BUNDLE = "wrapped_vault_bundle_v2"
    const val WRAPPED_PENDING_IDENTITY = "wrapped_pending_identity_v2"
    const val PUBLIC_IDENTITY = "public_device_identity_v2"
    val VAULT_STATE_KEYS = listOf(
      WRAPPED_VAULT_BUNDLE,
      WRAPPED_PENDING_IDENTITY,
      PUBLIC_IDENTITY,
    )
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val CONTENT_KEY_BITS = 256
    const val CONTENT_KEY_BYTES = 32
    const val GCM_IV_LENGTH = 12
    const val GCM_TAG_LENGTH_BYTES = 16
    const val GCM_TAG_LENGTH_BITS = 128
    val VAULT_BUNDLE_AAD = "arya-private-vault-device-bundle-v2".toByteArray(Charsets.UTF_8)
    val PENDING_BUNDLE_AAD = "arya-private-vault-pending-identity-v2".toByteArray(Charsets.UTF_8)
  }
}
