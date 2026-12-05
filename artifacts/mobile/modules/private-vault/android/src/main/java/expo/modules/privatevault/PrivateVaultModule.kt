package expo.modules.privatevault

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.UserNotAuthenticatedException
import android.util.AtomicFile
import android.util.Base64
import android.util.Log
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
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
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.security.InvalidKeyException
import java.security.KeyStore
import java.security.KeyStoreException
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.UnrecoverableKeyException
import java.util.Arrays
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class PrivateVaultModule : Module() {
  private val sessionLock = Any()
  private val storageLock = Any()
  private val mainHandler = Handler(Looper.getMainLooper())
  private var biometricAuthInFlight = false
  @Volatile private var sessionContentKey: ByteArray? = null
  @Volatile private var sessionRole: String? = null
  @Volatile private var sessionSigningKeyset: KeysetHandle? = null
  @Volatile private var pendingMasterKey: ByteArray? = null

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

    AsyncFunction("hasActivePairingSession") {
      synchronized(sessionLock) {
        pendingMasterKey != null && readVaultState().has(WRAPPED_PENDING_IDENTITY)
      }
    }

    AsyncFunction("getPrimaryVerifier") {
      computePrimaryVerifier()
    }

    AsyncFunction("initializePrimaryVault") {
        vaultId: String,
        contentKeyBase64: String,
        promise: expo.modules.kotlin.Promise,
      ->
      var keyBytes: ByteArray? = null
      var sessionKey: ByteArray? = null
      try {
        val activity = requireFragmentActivity()
        ensureStrongBiometricsAvailable(activity)
        requireValidUuid(vaultId, "vault ID")
        keyBytes = decodeContentKey(contentKeyBase64)
        val state = readVaultState()
        if (state.has(WRAPPED_VAULT_BUNDLE) || state.has(WRAPPED_PENDING_IDENTITY)) {
          promise.reject("VAULT_ALREADY_PROVISIONED", "This device is already registered.", null)
          return@AsyncFunction
        }
        val bundle = createBundle(vaultId.trim(), "primary", keyBytes)
        sessionKey = keyBytes.copyOf()
        Arrays.fill(keyBytes, 0)
        keyBytes = null
        persistBundle(
          activity = activity,
          bundle = bundle,
          storageKey = WRAPPED_VAULT_BUNDLE,
          promise = promise,
          removeKeys = setOf(WRAPPED_MASTER_KEY),
          promptSubtitle = "Confirm fingerprint to register this device",
          onFailure = {
            lockSession()
            sessionKey?.let { Arrays.fill(it, 0) }
            sessionKey = null
            bundle.remove("contentKeyBase64")
          },
        ) {
          replaceSession(bundle, sessionKey!!.copyOf())
          sessionKey?.let { Arrays.fill(it, 0) }
          sessionKey = null
          bundle.remove("contentKeyBase64")
          appContext.currentActivity?.let {
            if (!it.isFinishing && !it.isDestroyed) setWindowSecure(it, false)
          }
          promise.resolve(publicIdentity(bundle))
        }
      } catch (error: Exception) {
        keyBytes?.let { Arrays.fill(it, 0) }
        sessionKey?.let { Arrays.fill(it, 0) }
        Log.e(TAG, "Primary-device enrollment failed before biometric prompt.", error)
        val classification = PrivateVaultSecurityPolicy.classifyError(error, "enroll")
        promise.reject(classification.code, classification.userMessage, error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("createPairingIdentity") { promise: expo.modules.kotlin.Promise ->
      var masterKey: ByteArray? = null
      var plaintext: ByteArray? = null
      try {
        val activity = requireFragmentActivity()
        ensureStrongBiometricsAvailable(activity)
        val previousState = readVaultState()
        if (previousState.has(WRAPPED_VAULT_BUNDLE)) {
          promise.reject("VAULT_ALREADY_PROVISIONED", "This device is already registered.", null)
          return@AsyncFunction
        }
        val existingPublic = if (previousState.has(PUBLIC_IDENTITY)) previousState.getString(PUBLIC_IDENTITY) else null
        val existingPending = if (previousState.has(WRAPPED_PENDING_IDENTITY)) previousState.getString(WRAPPED_PENDING_IDENTITY) else null
        val existingMaster = if (previousState.has(WRAPPED_MASTER_KEY)) previousState.getString(WRAPPED_MASTER_KEY) else null
        if (existingPending != null && existingPublic != null) {
          val pendingMap = runCatching { JSONObject(existingPublic).toMap() }.getOrNull()
          val wrappingHealthy = if (existingMaster != null) {
            isPendingWrappingKeyHealthy(existingMaster)
          } else {
            isPendingWrappingKeyHealthy(existingPending)
          }
          if (pendingMap != null && wrappingHealthy) {
            promise.resolve(pendingMap)
            return@AsyncFunction
          }
          Log.w(TAG, "Clearing stale or invalidated pending pairing identity before creating a fresh one.")
          clearPendingMasterKey()
          updateVaultState {
            remove(WRAPPED_MASTER_KEY)
            remove(WRAPPED_PENDING_IDENTITY)
            remove(PUBLIC_IDENTITY)
          }
          runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
        }
        val refreshedState = readVaultState()
        val isFreshEnrollment = PrivateVaultSecurityPolicy.shouldResetOrphanedKey(
          hasVaultBundle = refreshedState.has(WRAPPED_VAULT_BUNDLE),
          hasPendingIdentity = refreshedState.has(WRAPPED_PENDING_IDENTITY),
          hasMasterKey = refreshedState.has(WRAPPED_MASTER_KEY),
        )
        if (isFreshEnrollment) {
          runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
            .onFailure { Log.w(TAG, "Existing orphaned wrapping key could not be cleared before pairing.", it) }
        }
        val bundle = createBundle("", "pending", null)
        val generatedMasterKey = ByteArray(CONTENT_KEY_BYTES).also { SecureRandom().nextBytes(it) }
        masterKey = generatedMasterKey
        val pendingBytes = bundle.toString().toByteArray(Charsets.UTF_8)
        plaintext = pendingBytes
        val cipher = createEncryptionCipher(allowResetOnInvalid = isFreshEnrollment)
        authenticate(
          activity = activity,
          cipher = cipher,
          promise = promise,
          promptSubtitle = "Confirm fingerprint to pair & protect this device",
          onFailure = {
            clearPendingMasterKey()
            Arrays.fill(generatedMasterKey, 0)
            Arrays.fill(pendingBytes, 0)
          },
        ) { authenticatedCipher ->
          try {
            authenticatedCipher.updateAAD(PrivateVaultSecurityPolicy.associatedDataForStorageKey(WRAPPED_MASTER_KEY))
            val masterCiphertext = authenticatedCipher.doFinal(generatedMasterKey)
            val masterIv = authenticatedCipher.iv
            PrivateVaultSecurityPolicy.validateIvLength(masterIv)
            val wrappedMasterSerialized = Base64.encodeToString(masterIv + masterCiphertext, Base64.NO_WRAP)
            val wrappedPendingSerialized = encryptWithMasterKey(
              generatedMasterKey,
              WRAPPED_PENDING_IDENTITY,
              pendingBytes,
            )
            val identityJson = publicIdentityJson(bundle)
            val nextState = JSONObject(refreshedState.toString())
              .put(WRAPPED_MASTER_KEY, wrappedMasterSerialized)
              .put(WRAPPED_PENDING_IDENTITY, wrappedPendingSerialized)
              .put(PUBLIC_IDENTITY, identityJson)
            try {
              writeVaultState(nextState)
            } catch (writeError: Exception) {
              runCatching { writeVaultState(refreshedState) }
              throw writeError
            }
            setPendingMasterKey(generatedMasterKey)
            promise.resolve(publicIdentity(bundle))
          } catch (error: Exception) {
            clearPendingMasterKey()
            Log.e(TAG, "Pending pairing identity could not be protected.", error)
            val classification = PrivateVaultSecurityPolicy.classifyError(error, "enroll")
            if (classification.shouldWipeStoredIdentity) {
              rejectInvalidatedIdentity(promise, error)
            } else {
              if (isFreshEnrollment) {
                runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
              }
              promise.reject(classification.code, classification.userMessage, error)
            }
          } finally {
            Arrays.fill(generatedMasterKey, 0)
            Arrays.fill(pendingBytes, 0)
          }
        }
      } catch (error: Exception) {
        masterKey?.let { Arrays.fill(it, 0) }
        plaintext?.let { Arrays.fill(it, 0) }
        clearPendingMasterKey()
        Log.e(TAG, "Pending pairing identity creation failed.", error)
        val classification = PrivateVaultSecurityPolicy.classifyError(error, "enroll")
        if (classification.shouldWipeStoredIdentity) {
          rejectInvalidatedIdentity(promise, error)
        } else {
          promise.reject(classification.code, classification.userMessage, error)
        }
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
      try {
        val activity = requireFragmentActivity()
        ensureStrongBiometricsAvailable(activity)
        val state = readVaultState()
        if (state.has(WRAPPED_VAULT_BUNDLE)) {
          promise.reject("VAULT_ALREADY_PROVISIONED", "This device is already registered.", null)
          return@AsyncFunction
        }
        val serialized = if (state.has(WRAPPED_PENDING_IDENTITY)) {
          state.getString(WRAPPED_PENDING_IDENTITY)
        } else {
          null
        }
        if (serialized == null) {
          promise.reject("VAULT_PAIRING_IDENTITY_MISSING", "This device has no pending pairing identity.", null)
          return@AsyncFunction
        }
        requireValidUuid(vaultId, "vault ID")
        requireValidUuid(deviceId, "device ID")
        require(envelopeBase64.isNotBlank() && signatureBase64.isNotBlank() && primarySigningPublicKeyset.isNotBlank()) {
          "The pairing approval payload is incomplete."
        }

        val normalizedVaultId = vaultId.trim()
        val normalizedDeviceId = deviceId.trim()

        if (state.has(WRAPPED_MASTER_KEY)) {
          val activeMasterKey = synchronized(sessionLock) { pendingMasterKey?.copyOf() }
          if (activeMasterKey != null) {
            try {
              finalizePairingWithMasterKey(
                state = state,
                serializedPending = serialized,
                masterKey = activeMasterKey,
                normalizedVaultId = normalizedVaultId,
                normalizedDeviceId = normalizedDeviceId,
                envelopeBase64 = envelopeBase64,
                signatureBase64 = signatureBase64,
                primarySigningPublicKeyset = primarySigningPublicKeyset,
                promise = promise,
              )
            } finally {
              Arrays.fill(activeMasterKey, 0)
            }
            return@AsyncFunction
          }

          val wrappedMaster = decodeWrapped(state.getString(WRAPPED_MASTER_KEY))
          val wrappingKey = requireWrappingKey()
          val cipher = Cipher.getInstance(TRANSFORMATION)
          cipher.init(Cipher.DECRYPT_MODE, wrappingKey, GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrappedMaster.first))
          authenticate(
            activity = activity,
            cipher = cipher,
            promise = promise,
            promptSubtitle = "Confirm fingerprint to finish pairing this device",
          ) { authenticatedCipher ->
            var unlockedMasterKey: ByteArray? = null
            try {
              authenticatedCipher.updateAAD(PrivateVaultSecurityPolicy.associatedDataForStorageKey(WRAPPED_MASTER_KEY))
              unlockedMasterKey = authenticatedCipher.doFinal(wrappedMaster.second)
              validateContentKey(unlockedMasterKey!!)
              finalizePairingWithMasterKey(
                state = state,
                serializedPending = serialized,
                masterKey = unlockedMasterKey!!,
                normalizedVaultId = normalizedVaultId,
                normalizedDeviceId = normalizedDeviceId,
                envelopeBase64 = envelopeBase64,
                signatureBase64 = signatureBase64,
                primarySigningPublicKeyset = primarySigningPublicKeyset,
                promise = promise,
              )
            } catch (error: Exception) {
              Log.e(TAG, "Pairing approval completion failed after single biometric unlock.", error)
              val classification = PrivateVaultSecurityPolicy.classifyError(error, "pairing")
              if (classification.shouldWipeStoredIdentity) {
                rejectInvalidatedIdentity(promise, error)
              } else {
                promise.reject(classification.code, classification.userMessage, error)
              }
            } finally {
              unlockedMasterKey?.let { Arrays.fill(it, 0) }
            }
          }
          return@AsyncFunction
        }

        val wrapped = decodeWrapped(serialized)
        val wrappingKey = requireWrappingKey()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        // AAD must be bound on the authenticated Cipher after BiometricPrompt succeeds, never before.
        cipher.init(Cipher.DECRYPT_MODE, wrappingKey, GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrapped.first))
        authenticate(
          activity = activity,
          cipher = cipher,
          promise = promise,
          promptSubtitle = "Confirm fingerprint to unlock your pairing key",
        ) { authenticatedCipher ->
          var pendingBytes: ByteArray? = null
          var contentKey: ByteArray? = null
          try {
            authenticatedCipher.updateAAD(
              PrivateVaultSecurityPolicy.associatedDataForStorageKey(WRAPPED_PENDING_IDENTITY),
            )
            pendingBytes = authenticatedCipher.doFinal(wrapped.second)
            val pending = JSONObject(String(pendingBytes, Charsets.UTF_8))
            if (pending.optString("role") != "pending") {
              throw IllegalStateException("The saved pairing identity is invalid.")
            }
            if (!pending.optString("deviceId").equals(normalizedDeviceId, ignoreCase = true)) {
              throw IllegalArgumentException("The pairing response targets another device.")
            }
            val canonicalDeviceId = pending.getString("deviceId")
            val signaturePayload = pairingSignaturePayload(normalizedVaultId, canonicalDeviceId, envelopeBase64)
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
              pairingContext(normalizedVaultId, canonicalDeviceId),
            )
            validateContentKey(contentKey!!)

            val paired = JSONObject(pending.toString())
              .put("vaultId", normalizedVaultId)
              .put("role", "paired")
              .put("contentKeyBase64", Base64.encodeToString(contentKey, Base64.NO_WRAP))
            val pairedSessionKey = contentKey!!.copyOf()
            // Wait until Prompt #1's BiometricFragment and BiometricViewModel fully settle before launching Prompt #2.
            runAfterBiometricPromptIdle(
              activity = activity,
              onUnavailable = {
                lockSession()
                Arrays.fill(pairedSessionKey, 0)
                paired.remove("contentKeyBase64")
                promise.reject(
                  "VAULT_PAIRING_INTERRUPTED",
                  "Fingerprint confirmation was interrupted before saving this paired device. Please tap Finish pairing again.",
                  null,
                )
              },
            ) {
              persistBundle(
                activity = activity,
                bundle = paired,
                storageKey = WRAPPED_VAULT_BUNDLE,
                promise = promise,
                removeKeys = setOf(WRAPPED_PENDING_IDENTITY),
                promptSubtitle = "Confirm fingerprint to save your paired device",
                onFailure = {
                  lockSession()
                  Arrays.fill(pairedSessionKey, 0)
                  paired.remove("contentKeyBase64")
                },
              ) {
                replaceSession(paired, pairedSessionKey.copyOf())
                Arrays.fill(pairedSessionKey, 0)
                paired.remove("contentKeyBase64")
                appContext.currentActivity?.let {
                  if (!it.isFinishing && !it.isDestroyed) setWindowSecure(it, false)
                }
                promise.resolve(publicIdentity(paired))
              }
            }
          } catch (error: Exception) {
            Log.e(TAG, "Pairing approval verification failed after biometric unlock.", error)
            val classification = PrivateVaultSecurityPolicy.classifyError(error, "pairing")
            if (classification.shouldWipeStoredIdentity) {
              rejectInvalidatedIdentity(promise, error)
            } else {
              promise.reject(classification.code, classification.userMessage, error)
            }
          } finally {
            pendingBytes?.let { Arrays.fill(it, 0) }
            contentKey?.let { Arrays.fill(it, 0) }
          }
        }
      } catch (error: Exception) {
        Log.e(TAG, "Pairing approval could not be started.", error)
        val classification = PrivateVaultSecurityPolicy.classifyError(error, "pairing")
        if (classification.shouldWipeStoredIdentity) {
          rejectInvalidatedIdentity(promise, error)
        } else {
          promise.reject(classification.code, classification.userMessage, error)
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("unlock") { promise: expo.modules.kotlin.Promise ->
      try {
        val activity = requireFragmentActivity()
        ensureStrongBiometricsAvailable(activity)
        val state = readVaultState()
        if (!state.has(WRAPPED_VAULT_BUNDLE)) {
          promise.reject("VAULT_NOT_PROVISIONED", "This device has not been provisioned.", null)
          return@AsyncFunction
        }
        val serialized = state.getString(WRAPPED_VAULT_BUNDLE)
        if (state.has(WRAPPED_MASTER_KEY)) {
          val wrappedMaster = decodeWrapped(state.getString(WRAPPED_MASTER_KEY))
          val cipher = Cipher.getInstance(TRANSFORMATION)
          cipher.init(
            Cipher.DECRYPT_MODE,
            requireWrappingKey(),
            GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrappedMaster.first),
          )
          authenticate(
            activity = activity,
            cipher = cipher,
            promise = promise,
            promptSubtitle = "Confirm fingerprint to unlock private content",
          ) { authenticatedCipher ->
            var masterKey: ByteArray? = null
            var bundleBytes: ByteArray? = null
            var contentKey: ByteArray? = null
            try {
              authenticatedCipher.updateAAD(
                PrivateVaultSecurityPolicy.associatedDataForStorageKey(WRAPPED_MASTER_KEY),
              )
              masterKey = authenticatedCipher.doFinal(wrappedMaster.second)
              validateContentKey(masterKey!!)
              bundleBytes = decryptWithMasterKey(masterKey!!, WRAPPED_VAULT_BUNDLE, serialized)
              val bundle = JSONObject(String(bundleBytes, Charsets.UTF_8))
              contentKey = decodeContentKey(bundle.getString("contentKeyBase64"))
              validateStoredBundle(bundle)
              replaceSession(bundle, contentKey!!.copyOf())
              clearPendingMasterKey()
              appContext.currentActivity?.let {
                if (!it.isFinishing && !it.isDestroyed) setWindowSecure(it, false)
              }
              promise.resolve(null)
            } catch (error: Exception) {
              lockSession()
              Log.e(TAG, "Protected content unlock failed after biometric verification.", error)
              val classification = PrivateVaultSecurityPolicy.classifyError(error, "unlock")
              if (classification.shouldWipeStoredIdentity) {
                rejectInvalidatedIdentity(promise, error)
              } else {
                promise.reject(classification.code, classification.userMessage, error)
              }
            } finally {
              masterKey?.let { Arrays.fill(it, 0) }
              bundleBytes?.let { Arrays.fill(it, 0) }
              contentKey?.let { Arrays.fill(it, 0) }
            }
          }
          return@AsyncFunction
        }

        val wrapped = decodeWrapped(serialized)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
          Cipher.DECRYPT_MODE,
          requireWrappingKey(),
          GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrapped.first),
        )
        authenticate(
          activity = activity,
          cipher = cipher,
          promise = promise,
          promptSubtitle = "Confirm fingerprint to unlock private content",
        ) { authenticatedCipher ->
          var bundleBytes: ByteArray? = null
          var contentKey: ByteArray? = null
          try {
            authenticatedCipher.updateAAD(
              PrivateVaultSecurityPolicy.associatedDataForStorageKey(WRAPPED_VAULT_BUNDLE),
            )
            bundleBytes = authenticatedCipher.doFinal(wrapped.second)
            val bundle = JSONObject(String(bundleBytes, Charsets.UTF_8))
            contentKey = decodeContentKey(bundle.getString("contentKeyBase64"))
            validateStoredBundle(bundle)
            replaceSession(bundle, contentKey!!.copyOf())
            appContext.currentActivity?.let {
              if (!it.isFinishing && !it.isDestroyed) setWindowSecure(it, false)
            }
            promise.resolve(null)
          } catch (error: Exception) {
            lockSession()
            Log.e(TAG, "Protected content unlock failed after biometric verification.", error)
            val classification = PrivateVaultSecurityPolicy.classifyError(error, "unlock")
            if (classification.shouldWipeStoredIdentity) {
              rejectInvalidatedIdentity(promise, error)
            } else {
              promise.reject(classification.code, classification.userMessage, error)
            }
          } finally {
            bundleBytes?.let { Arrays.fill(it, 0) }
            contentKey?.let { Arrays.fill(it, 0) }
          }
        }
      } catch (error: Exception) {
        Log.e(TAG, "Protected content unlock could not be started.", error)
        val classification = PrivateVaultSecurityPolicy.classifyError(error, "unlock")
        if (classification.shouldWipeStoredIdentity) {
          rejectInvalidatedIdentity(promise, error)
        } else {
          promise.reject(classification.code, classification.userMessage, error)
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("discardPendingIdentity") {
      clearPendingMasterKey()
      synchronized(storageLock) {
        val state = readVaultState()
        val hasVaultBundle = state.has(WRAPPED_VAULT_BUNDLE)
        state.remove(WRAPPED_PENDING_IDENTITY)
        if (!hasVaultBundle) {
          state.remove(WRAPPED_MASTER_KEY)
          state.remove(PUBLIC_IDENTITY)
          runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
            .onFailure { Log.w(TAG, "Pending wrapping key could not be deleted.", it) }
        }
        writeVaultState(state)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("discardProvisioning") {
      lockSession()
      updateVaultState {
        remove(WRAPPED_MASTER_KEY)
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

    AsyncFunction("setScreenSecure") { _: Boolean ->
      val activity = appContext.currentActivity
      if (activity != null && !activity.isFinishing && !activity.isDestroyed) {
        setWindowSecure(activity, false)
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
      biometricAuthInFlight = false
      mainHandler.removeCallbacksAndMessages(null)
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
    removeKeys: Set<String> = emptySet(),
    promptSubtitle: String = "Authenticate to continue",
    onFailure: () -> Unit = {},
    onSuccess: () -> Unit,
  ) {
    val plaintext = bundle.toString().toByteArray(Charsets.UTF_8)
    var isFreshEnrollment = false
    try {
      ensureStrongBiometricsAvailable(activity)
      val previousState = readVaultState()
      isFreshEnrollment = PrivateVaultSecurityPolicy.shouldResetOrphanedKey(
        hasVaultBundle = previousState.has(WRAPPED_VAULT_BUNDLE),
        hasPendingIdentity = previousState.has(WRAPPED_PENDING_IDENTITY),
        hasMasterKey = previousState.has(WRAPPED_MASTER_KEY),
      )
      if (isFreshEnrollment) {
        // Fresh device setup must not inherit a stale/orphaned Keystore entry from an interrupted attempt.
        runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
          .onFailure { Log.w(TAG, "Existing orphaned wrapping key could not be cleared before enrollment.", it) }
      }
      val cipher = createEncryptionCipher(allowResetOnInvalid = isFreshEnrollment)
      authenticate(
        activity = activity,
        cipher = cipher,
        promise = promise,
        promptSubtitle = promptSubtitle,
        onFailure = {
          Arrays.fill(plaintext, 0)
          onFailure()
        },
      ) { authenticatedCipher ->
        val saveError = try {
          authenticatedCipher.updateAAD(PrivateVaultSecurityPolicy.associatedDataForStorageKey(storageKey))
          val ciphertext = authenticatedCipher.doFinal(plaintext)
          val iv = authenticatedCipher.iv
          PrivateVaultSecurityPolicy.validateIvLength(iv)
          val serialized = Base64.encodeToString(iv + ciphertext, Base64.NO_WRAP)
          val identityJson = publicIdentityJson(bundle)
          val nextState = JSONObject(previousState.toString())
          removeKeys.forEach { nextState.remove(it) }
          nextState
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
              "The protected identity could not be saved or safely restored. Restart the app and try again.",
              rollbackError,
            )
            Arrays.fill(plaintext, 0)
            onFailure()
            return@authenticate
          }
          Log.e(TAG, "Protected device identity persistence failed.", error)
          val classification = PrivateVaultSecurityPolicy.classifyError(error, "enroll")
          if (classification.shouldWipeStoredIdentity) {
            rejectInvalidatedIdentity(promise, error)
          } else {
            if (isFreshEnrollment) {
              runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
                .onFailure { Log.w(TAG, "Unpersisted wrapping key could not be cleaned up after enrollment failure.", it) }
            }
            promise.reject(classification.code, classification.userMessage, error)
          }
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
          Log.e(TAG, "Protected identity saved, but in-memory session activation failed.", error)
          promise.reject(
            "VAULT_SESSION_ACTIVATION_FAILED",
            "The protected identity was saved, but the session could not be activated. Close the screen and tap Arya seven times to authenticate.",
            error,
          )
        }
      }
    } catch (error: Exception) {
      Arrays.fill(plaintext, 0)
      onFailure()
      Log.e(TAG, "Secure device enrollment could not be started.", error)
      val classification = PrivateVaultSecurityPolicy.classifyError(error, "enroll")
      if (classification.shouldWipeStoredIdentity) {
        rejectInvalidatedIdentity(promise, error)
      } else {
        if (isFreshEnrollment) {
          runCatching { loadKeyStore().deleteEntry(KEY_ALIAS) }
        }
        promise.reject(classification.code, classification.userMessage, error)
      }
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
        val raw = String(stream.readBytes(), Charsets.UTF_8)
        if (raw.isBlank()) {
          JSONObject()
        } else {
          try {
            JSONObject(raw)
          } catch (error: JSONException) {
            Log.e(TAG, "Stored private-vault state JSON is corrupt.", error)
            throw IllegalStateException("The stored protected device state could not be read.", error)
          }
        }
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

  private fun updateVaultState(update: JSONObject.() -> Unit) {
    synchronized(storageLock) {
      val state = readVaultState()
      state.update()
      writeVaultState(state)
    }
  }

  private fun finalizePairingWithMasterKey(
    state: JSONObject,
    serializedPending: String,
    masterKey: ByteArray,
    normalizedVaultId: String,
    normalizedDeviceId: String,
    envelopeBase64: String,
    signatureBase64: String,
    primarySigningPublicKeyset: String,
    promise: expo.modules.kotlin.Promise,
  ) {
    var pendingBytes: ByteArray? = null
    var contentKey: ByteArray? = null
    var pairedPlaintext: ByteArray? = null
    try {
      pendingBytes = decryptWithMasterKey(masterKey, WRAPPED_PENDING_IDENTITY, serializedPending)
      val pending = JSONObject(String(pendingBytes, Charsets.UTF_8))
      if (pending.optString("role") != "pending") {
        throw IllegalStateException("The saved pairing identity is invalid.")
      }
      if (!pending.optString("deviceId").equals(normalizedDeviceId, ignoreCase = true)) {
        throw IllegalArgumentException("The pairing response targets another device.")
      }
      val canonicalDeviceId = pending.getString("deviceId")
      val signaturePayload = pairingSignaturePayload(normalizedVaultId, canonicalDeviceId, envelopeBase64)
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
        pairingContext(normalizedVaultId, canonicalDeviceId),
      )
      validateContentKey(contentKey!!)

      val paired = JSONObject(pending.toString())
        .put("vaultId", normalizedVaultId)
        .put("role", "paired")
        .put("contentKeyBase64", Base64.encodeToString(contentKey, Base64.NO_WRAP))
      pairedPlaintext = paired.toString().toByteArray(Charsets.UTF_8)
      val wrappedVaultSerialized = encryptWithMasterKey(
        masterKey,
        WRAPPED_VAULT_BUNDLE,
        pairedPlaintext!!,
      )
      val identityJson = publicIdentityJson(paired)
      val nextState = JSONObject(state.toString())
        .apply { remove(WRAPPED_PENDING_IDENTITY) }
        .put(WRAPPED_VAULT_BUNDLE, wrappedVaultSerialized)
        .put(PUBLIC_IDENTITY, identityJson)
      try {
        writeVaultState(nextState)
      } catch (writeError: Exception) {
        runCatching { writeVaultState(state) }
        throw writeError
      }
      replaceSession(paired, contentKey!!.copyOf())
      clearPendingMasterKey()
      paired.remove("contentKeyBase64")
      appContext.currentActivity?.let {
        if (!it.isFinishing && !it.isDestroyed) setWindowSecure(it, false)
      }
      promise.resolve(publicIdentity(paired))
    } catch (error: Exception) {
      Log.e(TAG, "Pairing approval verification failed.", error)
      val classification = PrivateVaultSecurityPolicy.classifyError(error, "pairing")
      if (classification.shouldWipeStoredIdentity) {
        rejectInvalidatedIdentity(promise, error)
      } else {
        promise.reject(classification.code, classification.userMessage, error)
      }
    } finally {
      pendingBytes?.let { Arrays.fill(it, 0) }
      contentKey?.let { Arrays.fill(it, 0) }
      pairedPlaintext?.let { Arrays.fill(it, 0) }
    }
  }

  private fun encryptWithMasterKey(
    masterKey: ByteArray,
    storageKey: String,
    plaintext: ByteArray,
  ): String {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, contentSecretKey(masterKey))
    cipher.updateAAD(PrivateVaultSecurityPolicy.associatedDataForStorageKey(storageKey))
    val ciphertext = cipher.doFinal(plaintext)
    val iv = cipher.iv
    PrivateVaultSecurityPolicy.validateIvLength(iv)
    return Base64.encodeToString(iv + ciphertext, Base64.NO_WRAP)
  }

  private fun decryptWithMasterKey(
    masterKey: ByteArray,
    storageKey: String,
    serialized: String,
  ): ByteArray {
    val wrapped = decodeWrapped(serialized)
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(
      Cipher.DECRYPT_MODE,
      contentSecretKey(masterKey),
      GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrapped.first),
    )
    cipher.updateAAD(PrivateVaultSecurityPolicy.associatedDataForStorageKey(storageKey))
    return cipher.doFinal(wrapped.second)
  }

  private fun setPendingMasterKey(masterKey: ByteArray) {
    val copy = masterKey.copyOf()
    synchronized(sessionLock) {
      pendingMasterKey?.let { Arrays.fill(it, 0) }
      pendingMasterKey = copy
    }
  }

  private fun clearPendingMasterKey() {
    synchronized(sessionLock) {
      pendingMasterKey?.let { Arrays.fill(it, 0) }
      pendingMasterKey = null
    }
  }

  private fun replaceSession(bundle: JSONObject, contentKey: ByteArray) {
    val signing = readPrivateKeyset(bundle.getString("signingPrivateKeyset"))
    synchronized(sessionLock) {
      sessionContentKey?.let { Arrays.fill(it, 0) }
      sessionContentKey = contentKey
      sessionRole = bundle.optString("role")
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
    PrivateVaultSecurityPolicy.pairingContext(vaultId, deviceId)

  private fun pairingSignaturePayload(vaultId: String, deviceId: String, envelope: String): ByteArray =
    PrivateVaultSecurityPolicy.pairingSignaturePayload(vaultId, deviceId, envelope)

  private fun pairingCompletionPayload(requestId: String, vaultId: String, deviceId: String): ByteArray =
    PrivateVaultSecurityPolicy.pairingCompletionPayload(requestId, vaultId, deviceId)

  private fun runAfterBiometricPromptIdle(
    activity: FragmentActivity,
    attempt: Int = 0,
    onUnavailable: () -> Unit,
    action: () -> Unit,
  ) {
    val delayMs = if (attempt == 0) 80L else 25L
    mainHandler.postDelayed({
      if (activity.isFinishing || activity.isDestroyed) {
        onUnavailable()
        return@postDelayed
      }
      val fragmentManager = activity.supportFragmentManager
      val biometricFragmentActive =
        fragmentManager.findFragmentByTag(BIOMETRIC_FRAGMENT_TAG) != null ||
        fragmentManager.findFragmentByTag(FINGERPRINT_DIALOG_TAG) != null
      val isResumed = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
      if (!biometricAuthInFlight && isResumed && !biometricFragmentActive) {
        action()
      } else if (attempt >= MAX_PROMPT_IDLE_WAIT_ATTEMPTS) {
        Log.w(TAG, "Biometric fragment did not settle before follow-up prompt (active=$biometricFragmentActive, resumed=$isResumed).")
        onUnavailable()
      } else {
        runAfterBiometricPromptIdle(activity, attempt + 1, onUnavailable, action)
      }
    }, delayMs)
  }

  private fun authenticate(
    activity: FragmentActivity,
    cipher: Cipher,
    promise: expo.modules.kotlin.Promise,
    promptSubtitle: String = "Authenticate to continue",
    onFailure: () -> Unit = {},
    onSuccess: (Cipher) -> Unit,
  ) {
    if (biometricAuthInFlight) {
      onFailure()
      promise.reject("VAULT_AUTH_IN_PROGRESS", "Biometric confirmation is already in progress.", null)
      return
    }
    if (activity.isFinishing || activity.isDestroyed) {
      onFailure()
      promise.reject("VAULT_ACTIVITY_UNAVAILABLE", "Biometric confirmation requires an active screen.", null)
      return
    }
    val settled = AtomicBoolean(false)
    biometricAuthInFlight = true
    val prompt = BiometricPrompt(
      activity,
      ContextCompat.getMainExecutor(activity),
      object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          if (!settled.compareAndSet(false, true)) return
          biometricAuthInFlight = false
          val authenticatedCipher = result.cryptoObject?.cipher
          if (authenticatedCipher == null || authenticatedCipher !== cipher) {
            onFailure()
            promise.reject(
              "VAULT_AUTHENTICATION_FAILED",
              "Biometric key authorization could not be verified for this operation.",
              null,
            )
            return
          }
          onSuccess(authenticatedCipher)
        }

        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          if (!settled.compareAndSet(false, true)) return
          biometricAuthInFlight = false
          onFailure()
          val (code, message) = PrivateVaultSecurityPolicy.mapBiometricPromptError(errorCode)
          Log.w(TAG, "Biometric prompt ended with errorCode=$errorCode: $errString")
          promise.reject(code, message, null)
        }
      },
    )
    val promptInfo = BiometricPrompt.PromptInfo.Builder()
      .setTitle("Confirm it's you")
      .setSubtitle(promptSubtitle)
      .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
      .setNegativeButtonText("Cancel")
      .build()
    try {
      prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
    } catch (error: Exception) {
      if (settled.compareAndSet(false, true)) {
        biometricAuthInFlight = false
        onFailure()
        Log.e(TAG, "BiometricPrompt.authenticate threw synchronously.", error)
        promise.reject(
          "VAULT_AUTHENTICATION_FAILED",
          "Biometric verification could not be started. Please try again.",
          error,
        )
      }
    }
  }

  private fun requireFragmentActivity(): FragmentActivity {
    val activity = appContext.currentActivity
      ?: throw IllegalStateException("The Android activity is unavailable.")
    val fragmentActivity = activity as? FragmentActivity
      ?: throw IllegalStateException("Biometric authentication requires a FragmentActivity.")
    if (fragmentActivity.isFinishing || fragmentActivity.isDestroyed) {
      throw IllegalStateException("The Android activity is unavailable.")
    }
    return fragmentActivity
  }

  private fun biometricAvailability(activity: Activity): Map<String, Any> {
    val result = BiometricManager.from(activity)
      .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
    val (available, reason) = PrivateVaultSecurityPolicy.mapBiometricManagerResult(result)
    return if (available) {
      mapOf("available" to true)
    } else {
      mapOf("available" to false, "reason" to (reason ?: "unsupported"))
    }
  }

  private fun ensureStrongBiometricsAvailable(activity: Activity) {
    val result = BiometricManager.from(activity)
      .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
    val (available, reason) = PrivateVaultSecurityPolicy.mapBiometricManagerResult(result)
    if (!available) {
      throw BiometricUnavailableException(reason ?: "unsupported")
    }
  }

  private fun isPendingWrappingKeyHealthy(serializedPending: String): Boolean {
    return try {
      val key = loadKeyStore().getKey(KEY_ALIAS, null) as? SecretKey ?: return false
      val wrapped = decodeWrapped(serializedPending)
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_LENGTH_BITS, wrapped.first))
      true
    } catch (error: Exception) {
      Log.w(TAG, "Existing pending wrapping key health check failed.", error)
      false
    }
  }

  private fun createEncryptionCipher(allowResetOnInvalid: Boolean): Cipher {
    val keyStore = loadKeyStore()
    var wrappingKey = getOrCreateWrappingKey()
    var cipher = Cipher.getInstance(TRANSFORMATION)
    try {
      cipher.init(Cipher.ENCRYPT_MODE, wrappingKey)
    } catch (error: Exception) {
      val recoverable =
        error is KeyPermanentlyInvalidatedException ||
        (allowResetOnInvalid && (error is InvalidKeyException || error is KeyStoreException || error is UnrecoverableKeyException))
      if (!recoverable || !allowResetOnInvalid) {
        throw error
      }
      Log.w(TAG, "Recreating wrapping key during fresh enrollment after key initialization failure.", error)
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
      ?: throw UnrecoverableKeyException("The protected device key is unavailable.")

  private fun requireValidUuid(value: String, label: String) {
    if (!PrivateVaultSecurityPolicy.isValidUuid(value)) {
      throw IllegalArgumentException("The $label is invalid.")
    }
  }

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
    PrivateVaultSecurityPolicy.validateContentKeyLength(key)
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

  private fun computePrimaryVerifier(): String? =
    synchronized(sessionLock) {
      if (sessionRole != "primary") return@synchronized null
      val key = sessionContentKey ?: return@synchronized null
      val material = "arya-vault-primary-verifier-v1:${Base64.encodeToString(key, Base64.NO_WRAP)}"
      val digest = MessageDigest.getInstance("SHA-256").digest(material.toByteArray(Charsets.UTF_8))
      digest.joinToString(separator = "") { byte ->
        (byte.toInt() and 0xff).toString(16).padStart(2, '0')
      }
    }

  private fun lockSession() {
    synchronized(sessionLock) {
      sessionContentKey?.let { Arrays.fill(it, 0) }
      sessionContentKey = null
      sessionRole = null
      sessionSigningKeyset = null
      pendingMasterKey?.let { Arrays.fill(it, 0) }
      pendingMasterKey = null
    }
  }

  private fun setWindowSecure(activity: Activity, @Suppress("UNUSED_PARAMETER") enabled: Boolean) {
    activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
  }

  private fun rejectInvalidatedIdentity(
    promise: expo.modules.kotlin.Promise,
    cause: Exception? = null,
  ) {
    try {
      lockSession()
      updateVaultState {
        remove(WRAPPED_MASTER_KEY)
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
    const val WRAPPED_MASTER_KEY = PrivateVaultSecurityPolicy.WRAPPED_MASTER_KEY
    const val WRAPPED_VAULT_BUNDLE = PrivateVaultSecurityPolicy.WRAPPED_VAULT_BUNDLE
    const val WRAPPED_PENDING_IDENTITY = PrivateVaultSecurityPolicy.WRAPPED_PENDING_IDENTITY
    const val PUBLIC_IDENTITY = "public_device_identity_v2"
    val VAULT_STATE_KEYS = listOf(
      WRAPPED_MASTER_KEY,
      WRAPPED_VAULT_BUNDLE,
      WRAPPED_PENDING_IDENTITY,
      PUBLIC_IDENTITY,
    )
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val CONTENT_KEY_BITS = 256
    const val CONTENT_KEY_BYTES = PrivateVaultSecurityPolicy.CONTENT_KEY_BYTES
    const val GCM_IV_LENGTH = PrivateVaultSecurityPolicy.GCM_IV_LENGTH
    const val GCM_TAG_LENGTH_BYTES = 16
    const val GCM_TAG_LENGTH_BITS = 128
    const val BIOMETRIC_FRAGMENT_TAG = "androidx.biometric.BiometricFragment"
    const val FINGERPRINT_DIALOG_TAG = "androidx.biometric.FingerprintDialogFragment"
    const val MAX_PROMPT_IDLE_WAIT_ATTEMPTS = 80
  }
}
