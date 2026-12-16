package expo.modules.privatevault

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.AtomicFile
import android.util.Base64
import com.google.crypto.tink.HybridDecrypt
import com.google.crypto.tink.HybridEncrypt
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.TinkJsonProtoKeysetFormat
import com.google.crypto.tink.InsecureSecretKeyAccess
import org.json.JSONArray
import org.json.JSONObject
import org.signal.libsignal.protocol.IdentityKey
import org.signal.libsignal.protocol.IdentityKeyPair
import org.signal.libsignal.protocol.InvalidKeyIdException
import org.signal.libsignal.protocol.NoSessionException
import org.signal.libsignal.protocol.ReusedBaseKeyException
import org.signal.libsignal.protocol.SessionBuilder
import org.signal.libsignal.protocol.SessionCipher
import org.signal.libsignal.protocol.SignalProtocolAddress
import org.signal.libsignal.protocol.UntrustedIdentityException
import org.signal.libsignal.protocol.ecc.ECKeyPair
import org.signal.libsignal.protocol.ecc.ECPublicKey
import org.signal.libsignal.protocol.fingerprint.NumericFingerprintGenerator
import org.signal.libsignal.protocol.groups.state.SenderKeyRecord
import org.signal.libsignal.protocol.kem.KEMKeyPair
import org.signal.libsignal.protocol.kem.KEMKeyType
import org.signal.libsignal.protocol.kem.KEMPublicKey
import org.signal.libsignal.protocol.message.CiphertextMessage
import org.signal.libsignal.protocol.message.PreKeySignalMessage
import org.signal.libsignal.protocol.message.SignalMessage
import org.signal.libsignal.protocol.state.IdentityKeyStore
import org.signal.libsignal.protocol.state.KyberPreKeyRecord
import org.signal.libsignal.protocol.state.PreKeyBundle
import org.signal.libsignal.protocol.state.PreKeyRecord
import org.signal.libsignal.protocol.state.SessionRecord
import org.signal.libsignal.protocol.state.SignalProtocolStore
import org.signal.libsignal.protocol.state.SignedPreKeyRecord
import org.signal.libsignal.protocol.util.KeyHelper
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Arrays
import java.util.UUID

internal object SignalVaultManager {
  private const val STORE_FILE_NAME = "arya_signal_store_v2.enc"
  private const val MEDIA_DIR_NAME = "private-messenger-media"
  private const val MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
private const val ATTACHMENT_CHUNKS_DIR_NAME = "private-attachment-chunks"
private const val CHUNK_PLAIN_BYTES = 4 * 1024 * 1024
private const val CHUNK_STREAM_BUFFER_BYTES = 1024 * 1024
private const val MAX_CHUNKED_ATTACHMENT_BYTES = 5L * 1024 * 1024 * 1024
private const val IMAGE_PRECOMPRESS_MAX_BYTES = 40L * 1024 * 1024
  private const val TARGET_PREKEY_POOL = 50
  private const val FINGERPRINT_ITERATIONS = 5200
  private const val FINGERPRINT_VERSION = 2

  private val signalLock = Any()
  private val secureRandom = SecureRandom()

  private class EncryptedJsonSignalStore(
    val vaultId: String,
    val deviceId: String,
    val registrationId: Int,
    private val identityPair: IdentityKeyPair,
    var nextPreKeyId: Int,
    var currentSignedPreKeyId: Int,
    var currentKyberPreKeyId: Int,
    val preKeys: MutableMap<Int, ByteArray>,
    val signedPreKeys: MutableMap<Int, ByteArray>,
    val kyberPreKeys: MutableMap<Int, ByteArray>,
    val usedKyberBaseKeys: MutableSet<String>,
    val sessions: MutableMap<String, ByteArray>,
    val trustedIdentities: MutableMap<String, ByteArray>,
    val senderKeys: MutableMap<String, ByteArray>,
  ) : SignalProtocolStore {

    private fun addrKey(address: SignalProtocolAddress): String = "${address.name.lowercase()}:${address.deviceId}"

    override fun getIdentityKeyPair(): IdentityKeyPair = identityPair

    override fun getLocalRegistrationId(): Int = registrationId

    override fun saveIdentity(address: SignalProtocolAddress, identityKey: IdentityKey): IdentityKeyStore.IdentityChange {
      val key = addrKey(address)
      val serialized = identityKey.serialize()
      val previous = trustedIdentities[key]
      trustedIdentities[key] = serialized
      return if (previous == null || Arrays.equals(previous, serialized)) {
        IdentityKeyStore.IdentityChange.NEW_OR_UNCHANGED
      } else {
        IdentityKeyStore.IdentityChange.REPLACED_EXISTING
      }
    }

    override fun isTrustedIdentity(
      address: SignalProtocolAddress,
      identityKey: IdentityKey,
      direction: IdentityKeyStore.Direction,
    ): Boolean {
      val key = addrKey(address)
      val existing = trustedIdentities[key] ?: return true
      return Arrays.equals(existing, identityKey.serialize())
    }

    override fun getIdentity(address: SignalProtocolAddress): IdentityKey? {
      val raw = trustedIdentities[addrKey(address)] ?: return null
      return IdentityKey(raw)
    }

    override fun loadPreKey(preKeyId: Int): PreKeyRecord {
      val raw = preKeys[preKeyId] ?: throw InvalidKeyIdException("Missing one-time prekey $preKeyId")
      return PreKeyRecord(raw)
    }

    override fun storePreKey(preKeyId: Int, record: PreKeyRecord) {
      preKeys[preKeyId] = record.serialize()
    }

    override fun containsPreKey(preKeyId: Int): Boolean = preKeys.containsKey(preKeyId)

    override fun removePreKey(preKeyId: Int) {
      preKeys.remove(preKeyId)
    }

    override fun loadSignedPreKey(signedPreKeyId: Int): SignedPreKeyRecord {
      val raw = signedPreKeys[signedPreKeyId]
        ?: throw InvalidKeyIdException("Missing signed prekey $signedPreKeyId")
      return SignedPreKeyRecord(raw)
    }

    override fun loadSignedPreKeys(): List<SignedPreKeyRecord> =
      signedPreKeys.values.map { SignedPreKeyRecord(it) }

    override fun storeSignedPreKey(signedPreKeyId: Int, record: SignedPreKeyRecord) {
      signedPreKeys[signedPreKeyId] = record.serialize()
    }

    override fun containsSignedPreKey(signedPreKeyId: Int): Boolean =
      signedPreKeys.containsKey(signedPreKeyId)

    override fun removeSignedPreKey(signedPreKeyId: Int) {
      signedPreKeys.remove(signedPreKeyId)
    }

    override fun loadKyberPreKey(kyberPreKeyId: Int): KyberPreKeyRecord {
      val raw = kyberPreKeys[kyberPreKeyId]
        ?: throw InvalidKeyIdException("Missing Kyber prekey $kyberPreKeyId")
      return KyberPreKeyRecord(raw)
    }

    override fun loadKyberPreKeys(): List<KyberPreKeyRecord> =
      kyberPreKeys.values.map { KyberPreKeyRecord(it) }

    override fun storeKyberPreKey(kyberPreKeyId: Int, record: KyberPreKeyRecord) {
      kyberPreKeys[kyberPreKeyId] = record.serialize()
    }

    override fun containsKyberPreKey(kyberPreKeyId: Int): Boolean =
      kyberPreKeys.containsKey(kyberPreKeyId)

    override fun markKyberPreKeyUsed(kyberPreKeyId: Int, signedPreKeyId: Int, publicKey: ECPublicKey) {
      val token = "$kyberPreKeyId:$signedPreKeyId:${Base64.encodeToString(publicKey.serialize(), Base64.NO_WRAP)}"
      if (!usedKyberBaseKeys.add(token)) {
        throw ReusedBaseKeyException("Kyber base key replay detected.")
      }
      if (usedKyberBaseKeys.size > 512) {
        val trim = usedKyberBaseKeys.take(usedKyberBaseKeys.size - 512)
        usedKyberBaseKeys.removeAll(trim.toSet())
      }
    }

    override fun loadSession(address: SignalProtocolAddress): SessionRecord {
      val raw = sessions[addrKey(address)] ?: return SessionRecord()
      return SessionRecord(raw)
    }

    override fun loadExistingSessions(addresses: List<SignalProtocolAddress>): List<SessionRecord> {
      return addresses.map { addr ->
        val raw = sessions[addrKey(addr)]
          ?: throw NoSessionException(addr, "Missing Signal session for ${addr.name}")
        SessionRecord(raw)
      }
    }

    override fun getSubDeviceSessions(name: String): List<Int> {
      val prefix = "${name.lowercase()}:"
      return sessions.keys
        .filter { it.startsWith(prefix) }
        .mapNotNull { it.removePrefix(prefix).toIntOrNull() }
        .filter { it != 1 }
    }

    override fun storeSession(address: SignalProtocolAddress, record: SessionRecord) {
      sessions[addrKey(address)] = record.serialize()
    }

    override fun containsSession(address: SignalProtocolAddress): Boolean =
      sessions.containsKey(addrKey(address))

    override fun deleteSession(address: SignalProtocolAddress) {
      sessions.remove(addrKey(address))
    }

    override fun deleteAllSessions(name: String) {
      val prefix = "${name.lowercase()}:"
      val matching = sessions.keys.filter { it.startsWith(prefix) }
      matching.forEach { sessions.remove(it) }
    }

    override fun storeSenderKey(
      sender: SignalProtocolAddress,
      distributionId: UUID,
      record: SenderKeyRecord,
    ) {
      senderKeys["${addrKey(sender)}|${distributionId.toString().lowercase()}"] = record.serialize()
    }

    override fun loadSenderKey(
      sender: SignalProtocolAddress,
      distributionId: UUID,
    ): SenderKeyRecord? {
      val raw = senderKeys["${addrKey(sender)}|${distributionId.toString().lowercase()}"] ?: return null
      return SenderKeyRecord(raw)
    }

    fun serializeJson(): String {
      val root = JSONObject()
        .put("version", 2)
        .put("vaultId", vaultId)
        .put("deviceId", deviceId)
        .put("registrationId", registrationId)
        .put("identityKeyPair", Base64.encodeToString(identityPair.serialize(), Base64.NO_WRAP))
        .put("nextPreKeyId", nextPreKeyId)
        .put("currentSignedPreKeyId", currentSignedPreKeyId)
        .put("currentKyberPreKeyId", currentKyberPreKeyId)

      fun mapToJson(map: Map<*, ByteArray>): JSONObject = JSONObject().apply {
        for ((k, v) in map) {
          put(k.toString(), Base64.encodeToString(v, Base64.NO_WRAP))
        }
      }

      root.put("preKeys", mapToJson(preKeys))
      root.put("signedPreKeys", mapToJson(signedPreKeys))
      root.put("kyberPreKeys", mapToJson(kyberPreKeys))
      root.put("sessions", mapToJson(sessions))
      root.put("trustedIdentities", mapToJson(trustedIdentities))
      root.put("senderKeys", mapToJson(senderKeys))
      root.put("usedKyberBaseKeys", JSONArray(usedKyberBaseKeys.toList()))
      return root.toString()
    }

    companion object {
      fun deserializeJson(rawJson: String, expectedVaultId: String, expectedDeviceId: String): EncryptedJsonSignalStore {
        val root = JSONObject(rawJson)
        val storedVault = root.getString("vaultId")
        val storedDevice = root.getString("deviceId")
        if (!storedVault.equals(expectedVaultId, ignoreCase = true) ||
          !storedDevice.equals(expectedDeviceId, ignoreCase = true)
        ) {
          throw IllegalStateException("Signal store does not match active device identity.")
        }

        val identityPair = IdentityKeyPair(
          Base64.decode(root.getString("identityKeyPair"), Base64.NO_WRAP),
        )

        fun jsonToIntMap(name: String): MutableMap<Int, ByteArray> {
          val out = mutableMapOf<Int, ByteArray>()
          val obj = root.optJSONObject(name) ?: return out
          for (key in obj.keys()) {
            val id = key.toIntOrNull() ?: continue
            out[id] = Base64.decode(obj.getString(key), Base64.NO_WRAP)
          }
          return out
        }

        fun jsonToStringMap(name: String): MutableMap<String, ByteArray> {
          val out = mutableMapOf<String, ByteArray>()
          val obj = root.optJSONObject(name) ?: return out
          for (key in obj.keys()) {
            out[key] = Base64.decode(obj.getString(key), Base64.NO_WRAP)
          }
          return out
        }

        val usedSet = mutableSetOf<String>()
        val usedArr = root.optJSONArray("usedKyberBaseKeys")
        if (usedArr != null) {
          for (i in 0 until usedArr.length()) {
            usedSet.add(usedArr.getString(i))
          }
        }

        return EncryptedJsonSignalStore(
          vaultId = storedVault.lowercase(),
          deviceId = storedDevice.lowercase(),
          registrationId = root.getInt("registrationId"),
          identityPair = identityPair,
          nextPreKeyId = root.optInt("nextPreKeyId", 1),
          currentSignedPreKeyId = root.optInt("currentSignedPreKeyId", 1),
          currentKyberPreKeyId = root.optInt("currentKyberPreKeyId", 1),
          preKeys = jsonToIntMap("preKeys"),
          signedPreKeys = jsonToIntMap("signedPreKeys"),
          kyberPreKeys = jsonToIntMap("kyberPreKeys"),
          usedKyberBaseKeys = usedSet,
          sessions = jsonToStringMap("sessions"),
          trustedIdentities = jsonToStringMap("trustedIdentities"),
          senderKeys = jsonToStringMap("senderKeys"),
        )
      }
    }
  }

  private fun storeFile(context: Context): File = File(context.filesDir, STORE_FILE_NAME)

  private fun storeAad(vaultId: String, deviceId: String): ByteArray =
    "arya-signal-store-v2:${vaultId.lowercase()}:${deviceId.lowercase()}".toByteArray(Charsets.UTF_8)

  private fun loadOrCreateStore(
    context: Context,
    vaultId: String,
    deviceId: String,
    storeKey: ByteArray,
  ): Pair<EncryptedJsonSignalStore, Boolean> {
    val file = storeFile(context)
    if (file.exists()) {
      val encryptedBytes = AtomicFile(file).readFully()
      val plaintextBytes = SignalEnvelopePolicy.decryptAesGcm(
        key = storeKey,
        ivPlusCiphertext = encryptedBytes,
        associatedData = storeAad(vaultId, deviceId),
      )
      return try {
        EncryptedJsonSignalStore.deserializeJson(
          String(plaintextBytes, Charsets.UTF_8),
          vaultId,
          deviceId,
        ) to false
      } finally {
        Arrays.fill(plaintextBytes, 0)
      }
    }

    val identityPair = IdentityKeyPair.generate()
    val registrationId = KeyHelper.generateRegistrationId(false)
    val now = System.currentTimeMillis()
    val spkId = 1
    val spkPair = ECKeyPair.generate()
    val spkSig = identityPair.privateKey.calculateSignature(spkPair.publicKey.serialize())
    val spkRecord = SignedPreKeyRecord(spkId, now, spkPair, spkSig)

    val kpkId = 1
    val kpkPair = KEMKeyPair.generate(KEMKeyType.KYBER_1024)
    val kpkSig = identityPair.privateKey.calculateSignature(kpkPair.publicKey.serialize())
    val kpkRecord = KyberPreKeyRecord(kpkId, now, kpkPair, kpkSig)

    val preKeys = mutableMapOf<Int, ByteArray>()
    var nextId = 1
    repeat(TARGET_PREKEY_POOL) {
      val rec = PreKeyRecord(nextId, ECKeyPair.generate())
      preKeys[nextId] = rec.serialize()
      nextId += 1
    }

    val store = EncryptedJsonSignalStore(
      vaultId = vaultId.lowercase(),
      deviceId = deviceId.lowercase(),
      registrationId = registrationId,
      identityPair = identityPair,
      nextPreKeyId = nextId,
      currentSignedPreKeyId = spkId,
      currentKyberPreKeyId = kpkId,
      preKeys = preKeys,
      signedPreKeys = mutableMapOf(spkId to spkRecord.serialize()),
      kyberPreKeys = mutableMapOf(kpkId to kpkRecord.serialize()),
      usedKyberBaseKeys = mutableSetOf(),
      sessions = mutableMapOf(),
      trustedIdentities = mutableMapOf(),
      senderKeys = mutableMapOf(),
    )
    saveStore(context, store, storeKey)
    return store to true
  }

  private fun saveStore(
    context: Context,
    store: EncryptedJsonSignalStore,
    storeKey: ByteArray,
  ) {
    val jsonBytes = store.serializeJson().toByteArray(Charsets.UTF_8)
    val encrypted = try {
      SignalEnvelopePolicy.encryptAesGcm(
        key = storeKey,
        plaintext = jsonBytes,
        associatedData = storeAad(store.vaultId, store.deviceId),
        secureRandom = secureRandom,
      )
    } finally {
      Arrays.fill(jsonBytes, 0)
    }
    val atomicFile = AtomicFile(storeFile(context))
    val out: FileOutputStream = atomicFile.startWrite()
    try {
      out.write(encrypted.ivPlusCiphertext)
      out.fd.sync()
      atomicFile.finishWrite(out)
    } catch (error: IOException) {
      atomicFile.failWrite(out)
      throw error
    }
  }

  fun ensureIdentityAndPreKeys(
    context: Context,
    vaultId: String,
    deviceId: String,
    storeKey: ByteArray,
    replenishTargetCount: Int = 25,
    forceRotateSignedPreKeys: Boolean = false,
  ): Map<String, Any> = synchronized(signalLock) {
    val (store, created) = loadOrCreateStore(context, vaultId, deviceId, storeKey)
    var changed = created
    val generatedOtpks = mutableListOf<Map<String, Any>>()

    if (created) {
      for ((id, raw) in store.preKeys) {
        val rec = PreKeyRecord(raw)
        generatedOtpks.add(
          mapOf(
            "preKeyId" to id,
            "publicKey" to Base64.encodeToString(rec.keyPair.publicKey.serialize(), Base64.NO_WRAP),
          ),
        )
      }
    } else if (store.preKeys.size < replenishTargetCount) {
      val needed = TARGET_PREKEY_POOL - store.preKeys.size
      repeat(needed.coerceAtLeast(0)) {
        val id = store.nextPreKeyId++
        val rec = PreKeyRecord(id, ECKeyPair.generate())
        store.storePreKey(id, rec)
        generatedOtpks.add(
          mapOf(
            "preKeyId" to id,
            "publicKey" to Base64.encodeToString(rec.keyPair.publicKey.serialize(), Base64.NO_WRAP),
          ),
        )
      }
      changed = true
    }

    val currentSpk = store.loadSignedPreKey(store.currentSignedPreKeyId)
    val now = System.currentTimeMillis()
    val shouldRotateSpk = forceRotateSignedPreKeys || (now - currentSpk.timestamp > 7L * 24 * 60 * 60 * 1000)
    if (shouldRotateSpk) {
      val newSpkId = store.currentSignedPreKeyId + 1
      val spkPair = ECKeyPair.generate()
      val spkSig = store.identityKeyPair.privateKey.calculateSignature(spkPair.publicKey.serialize())
      store.storeSignedPreKey(newSpkId, SignedPreKeyRecord(newSpkId, now, spkPair, spkSig))
      store.currentSignedPreKeyId = newSpkId
      // Keep last 3 signed prekeys so delayed PreKeySignalMessages can still decrypt cleanly
      val oldSpks = store.signedPreKeys.keys.sorted().dropLast(3)
      oldSpks.forEach { store.removeSignedPreKey(it) }

      val newKpkId = store.currentKyberPreKeyId + 1
      val kpkPair = KEMKeyPair.generate(KEMKeyType.KYBER_1024)
      val kpkSig = store.identityKeyPair.privateKey.calculateSignature(kpkPair.publicKey.serialize())
      store.storeKyberPreKey(newKpkId, KyberPreKeyRecord(newKpkId, now, kpkPair, kpkSig))
      store.currentKyberPreKeyId = newKpkId
      val oldKpks = store.kyberPreKeys.keys.sorted().dropLast(3)
      oldKpks.forEach { store.kyberPreKeys.remove(it) }
      changed = true
    }

    if (changed) {
      saveStore(context, store, storeKey)
    }

    val activeSpk = store.loadSignedPreKey(store.currentSignedPreKeyId)
    val activeKpk = store.loadKyberPreKey(store.currentKyberPreKeyId)
    val identityPub = store.identityKeyPair.publicKey

    return@synchronized mapOf(
      "registrationId" to store.registrationId,
      "identityKey" to Base64.encodeToString(identityPub.serialize(), Base64.NO_WRAP),
      "identityFingerprint" to SignalEnvelopePolicy.formatIdentityFingerprint(identityPub.serialize()),
      "signedPreKeyId" to activeSpk.id,
      "signedPreKeyPublic" to Base64.encodeToString(activeSpk.keyPair.publicKey.serialize(), Base64.NO_WRAP),
      "signedPreKeySignature" to Base64.encodeToString(activeSpk.signature, Base64.NO_WRAP),
      "kyberPreKeyId" to activeKpk.id,
      "kyberPreKeyPublic" to Base64.encodeToString(activeKpk.keyPair.publicKey.serialize(), Base64.NO_WRAP),
      "kyberPreKeySignature" to Base64.encodeToString(activeKpk.signature, Base64.NO_WRAP),
      "oneTimePreKeys" to generatedOtpks,
      "localPreKeyCount" to store.preKeys.size,
      "sessionDeviceIds" to store.sessions.keys.map { it.substringBefore(":") }.distinct(),
    )
  }

  fun hasSessionForDevice(
    context: Context,
    vaultId: String,
    deviceId: String,
    storeKey: ByteArray,
    targetDeviceId: String,
  ): Boolean = synchronized(signalLock) {
    val (store, _) = loadOrCreateStore(context, vaultId, deviceId, storeKey)
    val address = SignalProtocolAddress(targetDeviceId.lowercase(), 1)
    if (!store.containsSession(address)) return@synchronized false
    return@synchronized runCatching { store.loadSession(address).hasSenderChain() }.getOrDefault(false)
  }

  fun checkRemoteIdentityStatus(
    context: Context,
    vaultId: String,
    deviceId: String,
    storeKey: ByteArray,
    remoteDeviceId: String,
    remoteIdentityKeyBase64: String,
  ): String = synchronized(signalLock) {
    val (store, _) = loadOrCreateStore(context, vaultId, deviceId, storeKey)
    val address = SignalProtocolAddress(remoteDeviceId.lowercase(), 1)
    val existing = store.getIdentity(address) ?: return@synchronized "new"
    val candidate = IdentityKey(Base64.decode(remoteIdentityKeyBase64, Base64.NO_WRAP))
    return@synchronized if (Arrays.equals(existing.serialize(), candidate.serialize())) {
      "trusted"
    } else {
      "changed"
    }
  }

  fun trustChangedIdentity(
    context: Context,
    vaultId: String,
    deviceId: String,
    storeKey: ByteArray,
    remoteDeviceId: String,
    remoteIdentityKeyBase64: String,
  ): Boolean = synchronized(signalLock) {
    val (store, _) = loadOrCreateStore(context, vaultId, deviceId, storeKey)
    val normalizedTarget = remoteDeviceId.lowercase()
    val address = SignalProtocolAddress(normalizedTarget, 1)
    val remoteIdentityKey = IdentityKey(Base64.decode(remoteIdentityKeyBase64, Base64.NO_WRAP))
    store.saveIdentity(address, remoteIdentityKey)
    store.deleteAllSessions(normalizedTarget)
    saveStore(context, store, storeKey)
    return@synchronized true
  }

  fun parseRecipientTargetsJson(recipientsJson: String): List<Map<String, Any?>> {
    val arr = JSONArray(recipientsJson)
    val result = ArrayList<Map<String, Any?>>(arr.length())
    for (i in 0 until arr.length()) {
      val item = arr.getJSONObject(i)
      val deviceId = item.optString("deviceId", "")
      val bundleObj = item.optJSONObject("bundle")
      val bundleMap: Map<String, Any?>? = if (bundleObj != null) {
        val m = HashMap<String, Any?>()
        m["deviceId"] = bundleObj.optString("deviceId", deviceId)
        m["registrationId"] = bundleObj.optInt("registrationId", 0)
        m["identityKey"] = bundleObj.optString("identityKey", "")
        m["identityFingerprint"] = bundleObj.optString("identityFingerprint", "")
        m["signedPreKeyId"] = bundleObj.optInt("signedPreKeyId", 0)
        m["signedPreKeyPublic"] = bundleObj.optString("signedPreKeyPublic", "")
        m["signedPreKeySignature"] = bundleObj.optString("signedPreKeySignature", "")
        m["kyberPreKeyId"] = bundleObj.optInt("kyberPreKeyId", 0)
        m["kyberPreKeyPublic"] = bundleObj.optString("kyberPreKeyPublic", "")
        m["kyberPreKeySignature"] = bundleObj.optString("kyberPreKeySignature", "")
        if (!bundleObj.isNull("preKeyId")) {
          m["preKeyId"] = bundleObj.optInt("preKeyId")
        }
        if (!bundleObj.isNull("preKeyPublic")) {
          val pub = bundleObj.optString("preKeyPublic", "")
          if (pub.isNotBlank()) m["preKeyPublic"] = pub
        }
        m
      } else {
        null
      }
      result.add(
        mapOf(
          "deviceId" to deviceId,
          "bundle" to bundleMap,
        ),
      )
    }
    return result
  }

  fun encodeEnvelopesJson(envelopes: List<Map<String, Any>>): String {
    val arr = JSONArray()
    for (env in envelopes) {
      val obj = JSONObject()
      obj.put("recipientDeviceId", env["recipientDeviceId"]?.toString() ?: "")
      obj.put("ciphertextType", (env["ciphertextType"] as? Number)?.toInt() ?: 0)
      obj.put("ciphertext", env["ciphertext"]?.toString() ?: "")
      arr.put(obj)
    }
    return arr.toString()
  }

  fun encryptForDevices(
    context: Context,
    vaultId: String,
    selfDeviceId: String,
    selfHpkePublicKeyset: String,
    storeKey: ByteArray,
    plaintextBase64: String,
    associatedData: String,
    recipients: List<Map<String, Any?>>,
  ): List<Map<String, Any>> = synchronized(signalLock) {
    val (store, _) = loadOrCreateStore(context, vaultId, selfDeviceId, storeKey)
    val plaintext = Base64.decode(plaintextBase64, Base64.NO_WRAP)
    val results = mutableListOf<Map<String, Any>>()
    var storeDirty = false

    try {
      for (entry in recipients) {
        val recipientDeviceId = (entry["deviceId"] as? String)?.trim()?.lowercase()
          ?: throw IllegalArgumentException("Recipient device ID is required.")

        if (recipientDeviceId == selfDeviceId.lowercase()) {
          val keysetHandle = TinkJsonProtoKeysetFormat.parseKeysetWithoutSecret(selfHpkePublicKeyset)
          val hybridEncrypt = keysetHandle.getPrimitive(
            RegistryConfiguration.get(),
            HybridEncrypt::class.java,
          )
          val aad = "${vaultId.lowercase()}:${selfDeviceId.lowercase()}:$associatedData".toByteArray(Charsets.UTF_8)
          val wrapped = hybridEncrypt.encrypt(plaintext, aad)
          results.add(
            mapOf(
              "recipientDeviceId" to recipientDeviceId,
              "ciphertextType" to SignalEnvelopePolicy.SELF_HPKE_CIPHERTEXT_TYPE,
              "ciphertext" to Base64.encodeToString(wrapped, Base64.NO_WRAP),
            ),
          )
          continue
        }

        val address = SignalProtocolAddress(recipientDeviceId, 1)
        val hasExistingSession = store.containsSession(address) &&
          runCatching { store.loadSession(address).hasSenderChain() }.getOrDefault(false)

        val bundleMap = entry["bundle"] as? Map<*, *>
        if (!hasExistingSession || bundleMap != null) {
          if (!hasExistingSession && bundleMap == null) {
            throw IllegalStateException("SIGNAL_PREKEY_REQUIRED:$recipientDeviceId")
          }
          if (!hasExistingSession && bundleMap != null) {
            val registrationId = (bundleMap["registrationId"] as Number).toInt()
            val identityKeyBytes = Base64.decode(bundleMap["identityKey"] as String, Base64.NO_WRAP)
            val identityKey = IdentityKey(identityKeyBytes)
            val spkId = (bundleMap["signedPreKeyId"] as Number).toInt()
            val spkPublic = ECPublicKey(Base64.decode(bundleMap["signedPreKeyPublic"] as String, Base64.NO_WRAP))
            val spkSig = Base64.decode(bundleMap["signedPreKeySignature"] as String, Base64.NO_WRAP)
            val kpkId = (bundleMap["kyberPreKeyId"] as Number).toInt()
            val kpkPublic = KEMPublicKey(Base64.decode(bundleMap["kyberPreKeyPublic"] as String, Base64.NO_WRAP))
            val kpkSig = Base64.decode(bundleMap["kyberPreKeySignature"] as String, Base64.NO_WRAP)

            val rawPreKeyId = (bundleMap["preKeyId"] as? Number)?.toInt()
            val rawPreKeyPublic = bundleMap["preKeyPublic"] as? String
            val otpkId = if (rawPreKeyId != null && !rawPreKeyPublic.isNullOrBlank()) {
              rawPreKeyId
            } else {
              PreKeyBundle.NULL_PRE_KEY_ID
            }
            val otpkPublic = if (otpkId != PreKeyBundle.NULL_PRE_KEY_ID && !rawPreKeyPublic.isNullOrBlank()) {
              ECPublicKey(Base64.decode(rawPreKeyPublic, Base64.NO_WRAP))
            } else {
              null
            }

            val existingIdentity = store.getIdentity(address)
            if (existingIdentity != null && !Arrays.equals(existingIdentity.serialize(), identityKey.serialize())) {
              throw IllegalStateException("SIGNAL_IDENTITY_CHANGED:$recipientDeviceId")
            }

            val preKeyBundle = PreKeyBundle(
              registrationId,
              1,
              otpkId,
              otpkPublic,
              spkId,
              spkPublic,
              spkSig,
              identityKey,
              kpkId,
              kpkPublic,
              kpkSig,
            )
            SessionBuilder(store, address).process(preKeyBundle)
            storeDirty = true
          }
        }

        val cipher = SessionCipher(store, address)
        val encrypted: CiphertextMessage = try {
          cipher.encrypt(plaintext)
        } catch (e: UntrustedIdentityException) {
          throw IllegalStateException("SIGNAL_IDENTITY_CHANGED:$recipientDeviceId", e)
        }
        storeDirty = true

        results.add(
          mapOf(
            "recipientDeviceId" to recipientDeviceId,
            "ciphertextType" to encrypted.type,
            "ciphertext" to Base64.encodeToString(encrypted.serialize(), Base64.NO_WRAP),
          ),
        )
      }

      if (storeDirty) {
        saveStore(context, store, storeKey)
      }
      return@synchronized results
    } finally {
      Arrays.fill(plaintext, 0)
    }
  }

  fun decryptEnvelope(
    context: Context,
    vaultId: String,
    selfDeviceId: String,
    selfHpkePrivateKeyset: String,
    storeKey: ByteArray,
    senderDeviceId: String,
    ciphertextType: Int,
    ciphertextBase64: String,
    associatedData: String,
  ): String = synchronized(signalLock) {
    val normalizedSender = senderDeviceId.trim().lowercase()
    val payload = Base64.decode(ciphertextBase64, Base64.NO_WRAP)

    if (ciphertextType == SignalEnvelopePolicy.SELF_HPKE_CIPHERTEXT_TYPE) {
      if (normalizedSender != selfDeviceId.lowercase()) {
        throw SecurityException("Self-encrypted envelope rejected for remote sender.")
      }
      val keysetHandle = TinkJsonProtoKeysetFormat.parseKeyset(
        selfHpkePrivateKeyset,
        InsecureSecretKeyAccess.get(),
      )
      val hybridDecrypt = keysetHandle.getPrimitive(
        RegistryConfiguration.get(),
        HybridDecrypt::class.java,
      )
      val aad = "${vaultId.lowercase()}:${selfDeviceId.lowercase()}:$associatedData".toByteArray(Charsets.UTF_8)
      val plaintext = hybridDecrypt.decrypt(payload, aad)
      return@synchronized try {
        Base64.encodeToString(plaintext, Base64.NO_WRAP)
      } finally {
        Arrays.fill(plaintext, 0)
      }
    }

    if (ciphertextType != SignalEnvelopePolicy.SIGNAL_WHISPER_TYPE &&
      ciphertextType != SignalEnvelopePolicy.SIGNAL_PREKEY_TYPE
    ) {
      throw IllegalArgumentException("Unsupported Signal ciphertext type: $ciphertextType")
    }

    val (store, _) = loadOrCreateStore(context, vaultId, selfDeviceId, storeKey)
    val address = SignalProtocolAddress(normalizedSender, 1)
    val cipher = SessionCipher(store, address)
    val plaintext = try {
      if (ciphertextType == SignalEnvelopePolicy.SIGNAL_PREKEY_TYPE) {
        cipher.decrypt(PreKeySignalMessage(payload))
      } else {
        cipher.decrypt(SignalMessage(payload))
      }
    } catch (e: UntrustedIdentityException) {
      throw IllegalStateException("SIGNAL_IDENTITY_CHANGED:$normalizedSender", e)
    }
    saveStore(context, store, storeKey)
    return@synchronized try {
      Base64.encodeToString(plaintext, Base64.NO_WRAP)
    } finally {
      Arrays.fill(plaintext, 0)
    }
  }

  fun computeSafetyNumber(
    context: Context,
    vaultId: String,
    selfDeviceId: String,
    storeKey: ByteArray,
    remoteDeviceId: String,
    remoteIdentityKeyBase64: String,
  ): Map<String, Any> = synchronized(signalLock) {
    val (store, _) = loadOrCreateStore(context, vaultId, selfDeviceId, storeKey)
    val localIdentity = store.identityKeyPair.publicKey
    val remoteIdentity = IdentityKey(Base64.decode(remoteIdentityKeyBase64, Base64.NO_WRAP))
    val fingerprint = NumericFingerprintGenerator(FINGERPRINT_ITERATIONS).createFor(
      FINGERPRINT_VERSION,
      selfDeviceId.lowercase().toByteArray(Charsets.UTF_8),
      localIdentity,
      remoteDeviceId.lowercase().toByteArray(Charsets.UTF_8),
      remoteIdentity,
    )
    return@synchronized mapOf(
      "displayNumber" to SignalEnvelopePolicy.formatSafetyNumber60(fingerprint.displayableFingerprint.displayText),
      "scannableFingerprintBase64" to Base64.encodeToString(fingerprint.scannableFingerprint.serialized, Base64.NO_WRAP),
      "localFingerprint" to SignalEnvelopePolicy.formatIdentityFingerprint(localIdentity.serialize()),
      "remoteFingerprint" to SignalEnvelopePolicy.formatIdentityFingerprint(remoteIdentity.serialize()),
      "identityChanged" to (checkRemoteIdentityStatus(
        context,
        vaultId,
        selfDeviceId,
        storeKey,
        remoteDeviceId,
        remoteIdentityKeyBase64,
      ) == "changed"),
    )
  }

  fun verifySafetyNumberQr(
    context: Context,
    vaultId: String,
    selfDeviceId: String,
    storeKey: ByteArray,
    remoteDeviceId: String,
    remoteIdentityKeyBase64: String,
    scannedScannableBase64: String,
  ): Boolean = synchronized(signalLock) {
    val (store, _) = loadOrCreateStore(context, vaultId, selfDeviceId, storeKey)
    val localIdentity = store.identityKeyPair.publicKey
    val remoteIdentity = IdentityKey(Base64.decode(remoteIdentityKeyBase64, Base64.NO_WRAP))
    val fingerprint = NumericFingerprintGenerator(FINGERPRINT_ITERATIONS).createFor(
      FINGERPRINT_VERSION,
      selfDeviceId.lowercase().toByteArray(Charsets.UTF_8),
      localIdentity,
      remoteDeviceId.lowercase().toByteArray(Charsets.UTF_8),
      remoteIdentity,
    )
    val scannedBytes = Base64.decode(scannedScannableBase64, Base64.NO_WRAP)
    return@synchronized fingerprint.scannableFingerprint.compareTo(scannedBytes)
  }

  fun encryptAttachmentFile(
    context: Context,
    vaultId: String,
    attachmentId: String,
    sourceUri: String,
    isImage: Boolean,
  ): Map<String, Any> {
    val rawBytes = readUriBytes(context, sourceUri)
    val preparedBytes = if (isImage && rawBytes.size > 1_800_000) {
      compressImageWithinBudget(rawBytes, maxDimension = 1600, targetMaxBytes = 2_400_000)
    } else {
      rawBytes
    }
    if (preparedBytes.isEmpty()) {
      throw IllegalArgumentException("Selected attachment is empty.")
    }
    if (preparedBytes.size > MAX_ATTACHMENT_BYTES) {
      throw IllegalArgumentException("Encrypted attachments cannot exceed 5 MB.")
    }

    val attachmentKey = ByteArray(SignalEnvelopePolicy.STORE_KEY_BYTES)
    secureRandom.nextBytes(attachmentKey)
    val aad = "arya-chat-attachment-v1:${vaultId.lowercase()}:${attachmentId.lowercase()}".toByteArray(Charsets.UTF_8)
    return try {
      val encrypted = SignalEnvelopePolicy.encryptAesGcm(
        key = attachmentKey,
        plaintext = preparedBytes,
        associatedData = aad,
        secureRandom = secureRandom,
      )
      val plaintextSha256 = SignalEnvelopePolicy.sha256Hex(preparedBytes)
      mapOf(
        "attachmentId" to attachmentId.lowercase(),
        "attachmentKeyBase64" to Base64.encodeToString(attachmentKey, Base64.NO_WRAP),
        "ciphertextBase64" to Base64.encodeToString(encrypted.ivPlusCiphertext, Base64.NO_WRAP),
        "ciphertextSha256" to encrypted.ciphertextSha256Hex,
        "plaintextSha256" to plaintextSha256,
        "sizeBytes" to preparedBytes.size,
      )
    } finally {
      Arrays.fill(attachmentKey, 0)
      Arrays.fill(preparedBytes, 0)
    }
  }

  fun decryptAttachmentToPrivateFile(
    context: Context,
    vaultId: String,
    attachmentId: String,
    attachmentKeyBase64: String,
    ciphertextBase64: String,
    expectedCiphertextSha256: String,
    expectedPlaintextSha256: String?,
    fileExtension: String,
  ): String {
    val key = Base64.decode(attachmentKeyBase64, Base64.NO_WRAP)
    val ciphertext = Base64.decode(ciphertextBase64, Base64.NO_WRAP)
    var plaintext: ByteArray? = null
    return try {
      val actualCipherSha = SignalEnvelopePolicy.sha256Hex(ciphertext)
      if (!actualCipherSha.equals(expectedCiphertextSha256.trim(), ignoreCase = true)) {
        throw SecurityException("Encrypted attachment checksum verification failed.")
      }
      val aad = "arya-chat-attachment-v1:${vaultId.lowercase()}:${attachmentId.lowercase()}".toByteArray(Charsets.UTF_8)
      plaintext = SignalEnvelopePolicy.decryptAesGcm(
        key = key,
        ivPlusCiphertext = ciphertext,
        associatedData = aad,
      )
      if (!expectedPlaintextSha256.isNullOrBlank()) {
        val actualPlainSha = SignalEnvelopePolicy.sha256Hex(plaintext)
        if (!actualPlainSha.equals(expectedPlaintextSha256.trim(), ignoreCase = true)) {
          throw SecurityException("Attachment plaintext checksum verification failed.")
        }
      }
      val mediaDir = File(context.filesDir, MEDIA_DIR_NAME).apply { mkdirs() }
      val nomedia = File(mediaDir, ".nomedia")
      if (!nomedia.exists()) runCatching { nomedia.createNewFile() }

      val safeExt = fileExtension.filter { it.isLetterOrDigit() }.lowercase().ifBlank { "bin" }
      val safeId = attachmentId.lowercase().filter { it.isLetterOrDigit() || it == '-' }.ifBlank { "att" }
      val outFile = File(mediaDir, "$safeId.$safeExt")
      val atomic = AtomicFile(outFile)
      val out = atomic.startWrite()
      try {
        out.write(plaintext)
        out.fd.sync()
        atomic.finishWrite(out)
      } catch (error: IOException) {
        atomic.failWrite(out)
        throw error
      }
      Uri.fromFile(outFile).toString()
    } finally {
      Arrays.fill(key, 0)
      plaintext?.let { Arrays.fill(it, 0) }
    }
  }

  private fun attachmentEncFile(context: Context, attachmentId: String): File {
    val dir = File(context.filesDir, ATTACHMENT_CHUNKS_DIR_NAME).apply { mkdirs() }
    val safeId = attachmentId.lowercase().filter { it.isLetterOrDigit() || it == '-' }.ifBlank { "att" }
    return File(dir, "$safeId.enc")
  }

  private fun attachmentChunkFile(context: Context, attachmentId: String, chunkIndex: Int): File {
    val dir = File(context.filesDir, "$ATTACHMENT_CHUNKS_DIR_NAME/dl").apply { mkdirs() }
    val safeId = attachmentId.lowercase().filter { it.isLetterOrDigit() || it == '-' }.ifBlank { "att" }
    return File(dir, String.format("%s.%06d.enc", safeId, chunkIndex))
  }

  /**
   * Streams a large attachment through AES-256-GCM in fixed-size chunks so files
   * up to several GB never reside fully in memory. Each chunk is independently
   * encrypted with a random 96-bit IV (prepended) and an AAD suffixed with the
   * chunk index; concatenated chunk blobs form the stored ciphertext.
   */
  fun encryptAttachmentFileChunked(
    context: Context,
    vaultId: String,
    attachmentId: String,
    sourceUri: String,
    isImage: Boolean,
  ): Map<String, Any> {
    val preparedBytes: ByteArray? = if (isImage) {
      val size = queryUriSizeBytes(context, sourceUri)
      if (size != null && size <= IMAGE_PRECOMPRESS_MAX_BYTES) {
        val raw = readUriBytes(context, sourceUri)
        if (raw.isNotEmpty() && raw.size > 1_800_000) {
          compressImageWithinBudget(raw, maxDimension = 1600, targetMaxBytes = 2_400_000)
        } else raw
      } else null
    } else null

    val attachmentKey = ByteArray(SignalEnvelopePolicy.STORE_KEY_BYTES)
    secureRandom.nextBytes(attachmentKey)
    val plainDigest = MessageDigest.getInstance("SHA-256")
    val cipherDigest = MessageDigest.getInstance("SHA-256")
    var plainTotal = 0L
    var chunkCount = 0
    val outFile = attachmentEncFile(context, attachmentId)
    return try {
      FileOutputStream(outFile).use { out ->
        if (preparedBytes != null) {
          chunkCount = 1
          plainDigest.update(preparedBytes)
          plainTotal = preparedBytes.size.toLong()
          val aad = "arya-chat-attachment-v1:${vaultId.lowercase()}:${attachmentId.lowercase()}:c0".toByteArray(Charsets.UTF_8)
          val encrypted = SignalEnvelopePolicy.encryptAesGcm(attachmentKey, preparedBytes, aad, secureRandom)
          cipherDigest.update(encrypted.ivPlusCiphertext)
          out.write(encrypted.ivPlusCiphertext)
          Arrays.fill(preparedBytes, 0)
        } else {
          openUriStream(context, sourceUri).use { input ->
            val buffered = input.buffered(CHUNK_STREAM_BUFFER_BYTES)
            val chunk = ByteArray(CHUNK_PLAIN_BYTES)
            while (true) {
              val read = buffered.read(chunk)
              if (read <= 0) break
              val slice = if (read == chunk.size) chunk else chunk.copyOf(read)
              plainDigest.update(slice)
              plainTotal += read
              val aad = "arya-chat-attachment-v1:${vaultId.lowercase()}:${attachmentId.lowercase()}:c$chunkCount".toByteArray(Charsets.UTF_8)
              val encrypted = SignalEnvelopePolicy.encryptAesGcm(attachmentKey, slice, aad, secureRandom)
              cipherDigest.update(encrypted.ivPlusCiphertext)
              out.write(encrypted.ivPlusCiphertext)
              if (slice !== chunk) Arrays.fill(slice, 0)
              chunkCount++
            }
          }
        }
      }
      if (plainTotal <= 0L) throw IllegalArgumentException("Selected attachment is empty.")
      if (plainTotal > MAX_CHUNKED_ATTACHMENT_BYTES) {
        outFile.delete()
        throw IllegalArgumentException("Encrypted attachments cannot exceed 2 GB.")
      }
      mapOf(
        "attachmentId" to attachmentId.lowercase(),
        "attachmentKeyBase64" to Base64.encodeToString(attachmentKey, Base64.NO_WRAP),
        "ciphertextSha256" to cipherDigest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) },
        "plaintextSha256" to plainDigest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) },
        "sizeBytes" to plainTotal,
        "chunked" to true,
        "chunkCount" to chunkCount,
        "chunkPlainBytes" to CHUNK_PLAIN_BYTES,
        "encFilePath" to outFile.absolutePath,
      )
    } finally {
      Arrays.fill(attachmentKey, 0)
    }
  }

  fun exportAttachmentChunkBase64(
    context: Context,
    attachmentId: String,
    chunkIndex: Int,
    chunkPlainBytes: Int,
    chunkCount: Int,
  ): Map<String, Any> {
    require(chunkPlainBytes > 0 && chunkCount > 0 && chunkIndex in 0 until chunkCount && chunkCount <= 4096) {
      "Chunked attachment layout is invalid."
    }
    val encFile = attachmentEncFile(context, attachmentId)
    if (!encFile.exists()) throw IllegalArgumentException("Encrypted attachment file is missing.")
    // Chunk ciphertext size = 12-byte IV + plaintext + 16-byte GCM tag; only the
    // final chunk may be smaller. All preceding chunks are exactly chunkPlainBytes+28.
    val fixedCipher = chunkPlainBytes + 28
    val offset = chunkIndex.toLong() * fixedCipher
    val size = if (chunkIndex == chunkCount - 1) {
      encFile.length() - offset
    } else fixedCipher.toLong()
    require(size > 28 && offset + size <= encFile.length()) {
      "Encrypted attachment chunk bounds are invalid."
    }
    val bytes = ByteArray(size.toInt())
    FileInputStream(encFile).use { input ->
      input.channel.position(offset)
      var read = 0
      while (read < bytes.size) {
        val n = input.read(bytes, read, bytes.size - read)
        if (n < 0) break
        read += n
      }
      require(read == bytes.size) { "Encrypted attachment chunk read failed." }
    }
    return mapOf(
      "ciphertextBase64" to Base64.encodeToString(bytes, Base64.NO_WRAP),
      "chunkSha256" to SignalEnvelopePolicy.sha256Hex(bytes),
      "sizeBytes" to bytes.size,
    )
  }

  fun writeAttachmentChunkFile(
    context: Context,
    attachmentId: String,
    chunkIndex: Int,
    ciphertextBase64: String,
  ): String {
    val bytes = Base64.decode(ciphertextBase64, Base64.NO_WRAP)
    val file = attachmentChunkFile(context, attachmentId, chunkIndex)
    FileOutputStream(file).use { it.write(bytes) }
    return file.absolutePath
  }

  fun decryptAttachmentChunkedToPrivateFile(
    context: Context,
    vaultId: String,
    attachmentId: String,
    attachmentKeyBase64: String,
    chunkPlainBytes: Int,
    chunkCount: Int,
    expectedCiphertextSha256: String,
    expectedPlaintextSha256: String?,
    fileExtension: String,
  ): String {
    require(chunkPlainBytes > 0 && chunkCount > 0 && chunkCount <= 4096) {
      "Chunked attachment layout is invalid."
    }
    val key = Base64.decode(attachmentKeyBase64, Base64.NO_WRAP)
    val cipherDigest = MessageDigest.getInstance("SHA-256")
    val plainDigest = MessageDigest.getInstance("SHA-256")
    var outFile: File? = null
    return try {
      // First pass: verify the assembled ciphertext checksum.
      for (i in 0 until chunkCount) {
        val chunkFile = attachmentChunkFile(context, attachmentId, i)
        if (!chunkFile.exists()) throw SecurityException("Encrypted attachment chunk $i is missing.")
        FileInputStream(chunkFile).use { input ->
          val buf = ByteArray(1024 * 1024)
          while (true) {
            val read = input.read(buf)
            if (read <= 0) break
            cipherDigest.update(buf, 0, read)
          }
        }
      }
      val actualCipherSha = cipherDigest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
      if (!actualCipherSha.equals(expectedCiphertextSha256.trim(), ignoreCase = true)) {
        throw SecurityException("Encrypted attachment checksum verification failed.")
      }

      val mediaDir = File(context.filesDir, MEDIA_DIR_NAME).apply { mkdirs() }
      val nomedia = File(mediaDir, ".nomedia")
      if (!nomedia.exists()) runCatching { nomedia.createNewFile() }
      val safeExt = fileExtension.filter { it.isLetterOrDigit() }.lowercase().ifBlank { "bin" }
      val safeId = attachmentId.lowercase().filter { it.isLetterOrDigit() || it == '-' }.ifBlank { "att" }
      val target = File(mediaDir, "$safeId.$safeExt")
      val atomic = AtomicFile(target)
      val fileOut = atomic.startWrite()
      try {
        for (i in 0 until chunkCount) {
          val chunkFile = attachmentChunkFile(context, attachmentId, i)
          val chunkBytes = FileInputStream(chunkFile).use { it.readBytes() }
          val aad = "arya-chat-attachment-v1:${vaultId.lowercase()}:${attachmentId.lowercase()}:c$i".toByteArray(Charsets.UTF_8)
          val plain = SignalEnvelopePolicy.decryptAesGcm(key, chunkBytes, aad)
          plainDigest.update(plain)
          fileOut.write(plain)
          Arrays.fill(chunkBytes, 0)
          Arrays.fill(plain, 0)
        }
        fileOut.fd.sync()
        atomic.finishWrite(fileOut)
        outFile = target
      } catch (error: IOException) {
        atomic.failWrite(fileOut)
        throw error
      }
      if (!expectedPlaintextSha256.isNullOrBlank()) {
        val actualPlainSha = plainDigest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
        if (!actualPlainSha.equals(expectedPlaintextSha256.trim(), ignoreCase = true)) {
          target.delete()
          throw SecurityException("Attachment plaintext checksum verification failed.")
        }
      }
      Uri.fromFile(outFile!!).toString()
    } finally {
      Arrays.fill(key, 0)
      val dlDir = File(context.filesDir, "$ATTACHMENT_CHUNKS_DIR_NAME/dl")
      dlDir.listFiles()
        ?.filter { it.name.startsWith("${attachmentId.lowercase().filter { c -> c.isLetterOrDigit() || c == '-' }.ifBlank { "att" }}.") }
        ?.forEach { it.delete() }
    }
  }

  fun clearChunkedAttachment(context: Context, attachmentId: String) {
    val safeId = attachmentId.lowercase().filter { it.isLetterOrDigit() || it == '-' }.ifBlank { "att" }
    attachmentEncFile(context, attachmentId).delete()
    File(context.filesDir, "$ATTACHMENT_CHUNKS_DIR_NAME/dl").listFiles()
      ?.filter { it.name.startsWith("$safeId.") }
      ?.forEach { it.delete() }
  }

  private fun openUriStream(context: Context, rawUri: String): java.io.InputStream {
    val trimmed = rawUri.trim()
    val uri = Uri.parse(trimmed)
    val scheme = uri.scheme?.lowercase()
    return if (scheme == "content" || scheme == "file") {
      context.contentResolver.openInputStream(uri)
        ?: if (scheme == "file" && !uri.path.isNullOrBlank()) FileInputStream(File(uri.path!!)) else null
        ?: throw IllegalArgumentException("Could not read selected file.")
    } else {
      FileInputStream(File(trimmed))
    }
  }

  private fun queryUriSizeBytes(context: Context, rawUri: String): Long? {
    return runCatching {
      val uri = Uri.parse(rawUri.trim())
      when (uri.scheme?.lowercase()) {
        "file" -> uri.path?.let { File(it).length() }?.takeIf { it > 0 }
        "content" -> context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length.takeIf { l -> l > 0 } }
        else -> File(rawUri.trim()).length().takeIf { it > 0 }
      }
    }.getOrNull()
  }

  fun wipePrivateMessengerMedia(context: Context) {
    val mediaDir = File(context.filesDir, MEDIA_DIR_NAME)
    if (mediaDir.exists()) {
      mediaDir.deleteRecursively()
    }
  }

  fun deleteDeviceSessions(
    context: Context,
    vaultId: String,
    selfDeviceId: String,
    storeKey: ByteArray,
    targetDeviceId: String,
  ): Boolean = synchronized(signalLock) {
    val normalizedTarget = targetDeviceId.trim().lowercase()
    if (normalizedTarget.isBlank()) return@synchronized false
    val (store, _) = loadOrCreateStore(context, vaultId, selfDeviceId, storeKey)
    val hadSession = store.sessions.keys.any { it.startsWith("${normalizedTarget}:") }
    val hadIdentity = store.trustedIdentities.keys.any { it.startsWith("${normalizedTarget}:") }
    store.deleteAllSessions(normalizedTarget)
    store.trustedIdentities.keys.removeAll { it.startsWith("${normalizedTarget}:") }
    if (hadSession || hadIdentity) {
      saveStore(context, store, storeKey)
    }
    return@synchronized hadSession || hadIdentity
  }

  fun wipeAllSignalState(context: Context) {
    synchronized(signalLock) {
      storeFile(context).delete()
      wipePrivateMessengerMedia(context)
    }
  }

  private fun readUriBytes(context: Context, rawUri: String): ByteArray {
    val trimmed = rawUri.trim()
    val uri = Uri.parse(trimmed)
    val scheme = uri.scheme?.lowercase()
    val stream = if (scheme == "content" || scheme == "file") {
      context.contentResolver.openInputStream(uri)
        ?: if (scheme == "file" && !uri.path.isNullOrBlank()) FileInputStream(File(uri.path!!)) else null
    } else {
      FileInputStream(File(trimmed))
    }
    return stream?.use { it.readBytes() }
      ?: throw IllegalArgumentException("Could not read selected file.")
  }

  private fun compressImageWithinBudget(
    rawBytes: ByteArray,
    maxDimension: Int,
    targetMaxBytes: Int,
  ): ByteArray {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
    var sampleSize = 1
    while (bounds.outWidth / sampleSize > maxDimension * 2 || bounds.outHeight / sampleSize > maxDimension * 2) {
      sampleSize *= 2
    }
    val decoded = BitmapFactory.decodeByteArray(
      rawBytes,
      0,
      rawBytes.size,
      BitmapFactory.Options().apply { inSampleSize = sampleSize },
    ) ?: return rawBytes

    val orientation = runCatching {
      ExifInterface(ByteArrayInputStream(rawBytes)).getAttributeInt(
        ExifInterface.TAG_ORIENTATION,
        ExifInterface.ORIENTATION_NORMAL,
      )
    }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
    }
    val maxSide = maxOf(decoded.width, decoded.height).coerceAtLeast(1)
    if (maxSide > maxDimension) {
      val scale = maxDimension.toFloat() / maxSide.toFloat()
      matrix.postScale(scale, scale)
    }
    val normalized = if (!matrix.isIdentity) {
      Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true).also {
        if (it != decoded) decoded.recycle()
      }
    } else {
      decoded
    }

    try {
      for (quality in listOf(85, 75, 65, 50)) {
        val out = ByteArrayOutputStream()
        normalized.compress(Bitmap.CompressFormat.JPEG, quality, out)
        val compressed = out.toByteArray()
        if (compressed.size <= targetMaxBytes || quality == 50) {
          return compressed
        }
      }
      return rawBytes
    } finally {
      normalized.recycle()
    }
  }
}
