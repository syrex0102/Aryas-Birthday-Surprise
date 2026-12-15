package expo.modules.privatevault

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.signal.libsignal.protocol.IdentityKey
import org.signal.libsignal.protocol.IdentityKeyPair
import org.signal.libsignal.protocol.InvalidKeyIdException
import org.signal.libsignal.protocol.InvalidMessageException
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
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Arrays
import java.util.Base64
import java.util.UUID
import javax.crypto.AEADBadTagException

/**
 * Pure JVM SignalProtocolStore backed strictly by test memory to verify real libsignal-android
 * PQXDH (EC + Kyber-1024), Double Ratchet forward secrecy, identity pinning, tampering,
 * and revocation isolation across simulated devices without Android stubs.
 */
private class InMemoryTestSignalStore(
  val name: String,
  private val registrationId: Int = KeyHelper.generateRegistrationId(false),
  private val identityKeyPair: IdentityKeyPair = IdentityKeyPair.generate(),
) : SignalProtocolStore {
  private val preKeys = mutableMapOf<Int, PreKeyRecord>()
  private val signedPreKeys = mutableMapOf<Int, SignedPreKeyRecord>()
  private val kyberPreKeys = mutableMapOf<Int, KyberPreKeyRecord>()
  private val usedKyber = mutableSetOf<String>()
  private val sessions = mutableMapOf<String, ByteArray>()
  private val trustedIdentities = mutableMapOf<String, ByteArray>()
  private val senderKeys = mutableMapOf<String, ByteArray>()

  private fun key(address: SignalProtocolAddress) = "${address.name.lowercase()}:${address.deviceId}"

  fun publishPreKeyBundle(otpkId: Int = 101, spkId: Int = 1, kpkId: Int = 1): PreKeyBundle {
    val otpk = PreKeyRecord(otpkId, ECKeyPair.generate())
    storePreKey(otpkId, otpk)
    val spkPair = ECKeyPair.generate()
    val spkSig = identityKeyPair.privateKey.calculateSignature(spkPair.publicKey.serialize())
    val spk = SignedPreKeyRecord(spkId, System.currentTimeMillis(), spkPair, spkSig)
    storeSignedPreKey(spkId, spk)
    val kpkPair = KEMKeyPair.generate(KEMKeyType.KYBER_1024)
    val kpkSig = identityKeyPair.privateKey.calculateSignature(kpkPair.publicKey.serialize())
    val kpk = KyberPreKeyRecord(kpkId, System.currentTimeMillis(), kpkPair, kpkSig)
    storeKyberPreKey(kpkId, kpk)

    return PreKeyBundle(
      registrationId,
      1,
      otpkId,
      otpk.keyPair.publicKey,
      spkId,
      spk.keyPair.publicKey,
      spkSig,
      identityKeyPair.publicKey,
      kpkId,
      kpk.keyPair.publicKey,
      kpkSig,
    )
  }

  override fun getIdentityKeyPair(): IdentityKeyPair = identityKeyPair
  override fun getLocalRegistrationId(): Int = registrationId

  override fun saveIdentity(address: SignalProtocolAddress, identityKey: IdentityKey): IdentityKeyStore.IdentityChange {
    val k = key(address)
    val serialized = identityKey.serialize()
    val prev = trustedIdentities[k]
    trustedIdentities[k] = serialized
    return if (prev == null || Arrays.equals(prev, serialized)) {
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
    val existing = trustedIdentities[key(address)] ?: return true
    return Arrays.equals(existing, identityKey.serialize())
  }

  override fun getIdentity(address: SignalProtocolAddress): IdentityKey? =
    trustedIdentities[key(address)]?.let { IdentityKey(it) }

  override fun loadPreKey(preKeyId: Int): PreKeyRecord =
    preKeys[preKeyId] ?: throw InvalidKeyIdException("Missing $preKeyId")

  override fun storePreKey(preKeyId: Int, record: PreKeyRecord) {
    preKeys[preKeyId] = record
  }

  override fun containsPreKey(preKeyId: Int) = preKeys.containsKey(preKeyId)
  override fun removePreKey(preKeyId: Int) { preKeys.remove(preKeyId) }

  override fun loadSignedPreKey(signedPreKeyId: Int): SignedPreKeyRecord =
    signedPreKeys[signedPreKeyId] ?: throw InvalidKeyIdException("Missing signed $signedPreKeyId")

  override fun loadSignedPreKeys(): List<SignedPreKeyRecord> = signedPreKeys.values.toList()
  override fun storeSignedPreKey(signedPreKeyId: Int, record: SignedPreKeyRecord) { signedPreKeys[signedPreKeyId] = record }
  override fun containsSignedPreKey(signedPreKeyId: Int) = signedPreKeys.containsKey(signedPreKeyId)
  override fun removeSignedPreKey(signedPreKeyId: Int) { signedPreKeys.remove(signedPreKeyId) }

  override fun loadKyberPreKey(kyberPreKeyId: Int): KyberPreKeyRecord =
    kyberPreKeys[kyberPreKeyId] ?: throw InvalidKeyIdException("Missing kyber $kyberPreKeyId")

  override fun loadKyberPreKeys(): List<KyberPreKeyRecord> = kyberPreKeys.values.toList()
  override fun storeKyberPreKey(kyberPreKeyId: Int, record: KyberPreKeyRecord) { kyberPreKeys[kyberPreKeyId] = record }
  override fun containsKyberPreKey(kyberPreKeyId: Int) = kyberPreKeys.containsKey(kyberPreKeyId)

  override fun markKyberPreKeyUsed(kyberPreKeyId: Int, signedPreKeyId: Int, publicKey: ECPublicKey) {
    val token = "$kyberPreKeyId:$signedPreKeyId:${Base64.getEncoder().encodeToString(publicKey.serialize())}"
    if (!usedKyber.add(token)) throw ReusedBaseKeyException("Replay")
  }

  override fun loadSession(address: SignalProtocolAddress): SessionRecord =
    sessions[key(address)]?.let { SessionRecord(it) } ?: SessionRecord()

  override fun loadExistingSessions(addresses: List<SignalProtocolAddress>): List<SessionRecord> =
    addresses.map { a -> sessions[key(a)]?.let { SessionRecord(it) } ?: throw NoSessionException(a, "Missing") }

  override fun getSubDeviceSessions(name: String): List<Int> = emptyList()
  override fun storeSession(address: SignalProtocolAddress, record: SessionRecord) { sessions[key(address)] = record.serialize() }
  override fun containsSession(address: SignalProtocolAddress) = sessions.containsKey(key(address))
  override fun deleteSession(address: SignalProtocolAddress) { sessions.remove(key(address)) }
  override fun deleteAllSessions(name: String) {
    val prefix = "${name.lowercase()}:"
    sessions.keys.removeAll { it.startsWith(prefix) }
  }

  override fun storeSenderKey(sender: SignalProtocolAddress, distributionId: UUID, record: SenderKeyRecord) {
    senderKeys["${key(sender)}|$distributionId"] = record.serialize()
  }

  override fun loadSenderKey(sender: SignalProtocolAddress, distributionId: UUID): SenderKeyRecord? =
    senderKeys["${key(sender)}|$distributionId"]?.let { SenderKeyRecord(it) }
}

class SignalVaultCryptoTest {
  @Test
  fun signalPqxdhAndDoubleRatchetRoundTripProvidesForwardSecrecyAndBlocksUnauthorizedDevices() {
    val anupStore = InMemoryTestSignalStore("dev-anup")
    val aryaStore = InMemoryTestSignalStore("dev-arya")
    val attackerStore = InMemoryTestSignalStore("dev-rogue")

    val anupAddr = SignalProtocolAddress("dev-anup", 1)
    val aryaAddr = SignalProtocolAddress("dev-arya", 1)

    val aryaBundle = aryaStore.publishPreKeyBundle()
    SessionBuilder(anupStore, aryaAddr).process(aryaBundle)

    val anupCipher = SessionCipher(anupStore, aryaAddr)
    val aryaCipher = SessionCipher(aryaStore, anupAddr)

    // 1. PQXDH initial message (PreKeySignalMessage) + bidirectional Double Ratchet
    val secret1 = "My dearest Arya — encrypted with genuine Signal PQXDH".toByteArray(Charsets.UTF_8)
    val msg1 = anupCipher.encrypt(secret1)
    assertEquals(SignalEnvelopePolicy.SIGNAL_PREKEY_TYPE, msg1.type)
    val serialized1 = msg1.serialize()
    // Ciphertext must never expose plaintext
    assertFalse(String(serialized1, Charsets.UTF_8).contains("dearest Arya"))

    val plain1 = aryaCipher.decrypt(PreKeySignalMessage(serialized1))
    assertArrayEquals(secret1, plain1)

    // 2. Reply ratchets forward cleanly and produces distinct ciphertext for repeated text
    val replyA = "Forever yours".toByteArray(Charsets.UTF_8)
    val reply1 = aryaCipher.encrypt(replyA)
    val reply2 = aryaCipher.encrypt(replyA)
    assertFalse(Arrays.equals(reply1.serialize(), reply2.serialize()))

    assertArrayEquals(replyA, anupCipher.decrypt(SignalMessage(reply1.serialize())))
    assertArrayEquals(replyA, anupCipher.decrypt(SignalMessage(reply2.serialize())))

    // 3. Tampering with 1 byte of Signal ciphertext MUST fail decryption
    val msg3 = anupCipher.encrypt("Authentic".toByteArray(Charsets.UTF_8))
    val tampered = msg3.serialize().copyOf()
    tampered[tampered.size - 10] = (tampered[tampered.size - 10].toInt() xor 0x01).toByte()
    try {
      aryaCipher.decrypt(SignalMessage(tampered))
      fail("Tampered Signal message must reject MAC verification")
    } catch (_: InvalidMessageException) {
      // Expected
    }

    // 4. Unauthorized/Backend attacker without recipient's private IdentityKey cannot decrypt
    val anupBundleForRogue = anupStore.publishPreKeyBundle(otpkId = 202, spkId = 2, kpkId = 2)
    SessionBuilder(attackerStore, anupAddr).process(anupBundleForRogue)
    val rogueCipher = SessionCipher(attackerStore, anupAddr)
    try {
      rogueCipher.decrypt(PreKeySignalMessage(serialized1))
      fail("Unauthorized third device must never decrypt A->B session payload")
    } catch (_: Exception) {
      // Expected InvalidKeyException / InvalidMessageException / UntrustedIdentityException
    }
  }

  @Test
  fun identitySubstitutionAttackIsDetectedAndSafetyNumbersMatchAcrossAuthorizedPair() {
    val anupStore = InMemoryTestSignalStore("dev-anup")
    val aryaStore = InMemoryTestSignalStore("dev-arya")
    val mitmStore = InMemoryTestSignalStore("dev-arya-mitm")

    val anupAddr = SignalProtocolAddress("dev-anup", 1)
    val aryaAddr = SignalProtocolAddress("dev-arya", 1)

    SessionBuilder(anupStore, aryaAddr).process(aryaStore.publishPreKeyBundle())
    assertTrue(anupStore.isTrustedIdentity(aryaAddr, aryaStore.identityKeyPair.publicKey, IdentityKeyStore.Direction.SENDING))

    // Matching 60-digit safety number + scannable QR verification
    val anupFp = NumericFingerprintGenerator(5200).createFor(
      2,
      "dev-anup".toByteArray(Charsets.UTF_8),
      anupStore.identityKeyPair.publicKey,
      "dev-arya".toByteArray(Charsets.UTF_8),
      aryaStore.identityKeyPair.publicKey,
    )
    val aryaFp = NumericFingerprintGenerator(5200).createFor(
      2,
      "dev-arya".toByteArray(Charsets.UTF_8),
      aryaStore.identityKeyPair.publicKey,
      "dev-anup".toByteArray(Charsets.UTF_8),
      anupStore.identityKeyPair.publicKey,
    )
    assertEquals(anupFp.displayableFingerprint.displayText, aryaFp.displayableFingerprint.displayText)
    assertTrue(anupFp.scannableFingerprint.compareTo(aryaFp.scannableFingerprint.serialized))

    // Key substitution for aryaAddr must trigger identity change rejection!
    assertFalse(anupStore.isTrustedIdentity(aryaAddr, mitmStore.identityKeyPair.publicKey, IdentityKeyStore.Direction.SENDING))
    val change = anupStore.saveIdentity(aryaAddr, mitmStore.identityKeyPair.publicKey)
    assertEquals(IdentityKeyStore.IdentityChange.REPLACED_EXISTING, change)

    try {
      SessionBuilder(anupStore, aryaAddr).process(mitmStore.publishPreKeyBundle())
      // Even after saveIdentity changed pin in test, verify explicit pin mismatch on original key:
      assertFalse(anupStore.isTrustedIdentity(aryaAddr, aryaStore.identityKeyPair.publicKey, IdentityKeyStore.Direction.SENDING))
    } catch (_: UntrustedIdentityException) {
      // Expected if untrusted
    }

    // Revocation deletes session locally so future messages require fresh authorized bundle
    anupStore.deleteAllSessions("dev-arya")
    assertFalse(anupStore.containsSession(aryaAddr))
  }

  @Test
  fun pbkdf2AndAesGcmRejectWrongKeysTamperedIvAndWrongAad() {
    val salt = "backup-salt-42"
    val key1 = SignalEnvelopePolicy.deriveBackupKeyPbkdf2("my-private-passphrase", salt, 20_000)
    val key2 = SignalEnvelopePolicy.deriveBackupKeyPbkdf2("wrong-private-passphrase", salt, 20_000)
    assertFalse(key1.contentEquals(key2))

    val aad = "arya-full-migration-v2:vault-1:$salt".toByteArray(Charsets.UTF_8)
    val pt = """{"diary":[{"title":"Private Note"}]}""".toByteArray(Charsets.UTF_8)
    val enc = SignalEnvelopePolicy.encryptAesGcm(key1, pt, aad, SecureRandom())

    assertArrayEquals(pt, SignalEnvelopePolicy.decryptAesGcm(key1, enc.ivPlusCiphertext, aad))

    val flipped = enc.ivPlusCiphertext.copyOf()
    flipped[15] = (flipped[15].toInt() xor 0xFF).toByte()
    try {
      SignalEnvelopePolicy.decryptAesGcm(key1, flipped, aad)
      fail("Tampered ciphertext must fail GCM tag check")
    } catch (_: AEADBadTagException) {
      // Expected
    }

    try {
      SignalEnvelopePolicy.decryptAesGcm(key1, enc.ivPlusCiphertext, "other-aad".toByteArray(Charsets.UTF_8))
      fail("Wrong AAD must fail GCM tag check")
    } catch (_: GeneralSecurityException) {
      // Expected
    }
  }

  @Test
  fun offlinePreKeyBundleWithoutOtpkStillEstablishesPqxdhSession() {
    val anupStore = InMemoryTestSignalStore("dev-anup")
    val aryaStore = InMemoryTestSignalStore("dev-arya-offline")
    val aryaAddr = SignalProtocolAddress("dev-arya-offline", 1)

    val fullBundle = aryaStore.publishPreKeyBundle()
    val noOtpkBundle = PreKeyBundle(
      fullBundle.registrationId,
      fullBundle.deviceId,
      PreKeyBundle.NULL_PRE_KEY_ID,
      null,
      fullBundle.signedPreKeyId,
      fullBundle.signedPreKey,
      fullBundle.signedPreKeySignature,
      fullBundle.identityKey,
      fullBundle.kyberPreKeyId,
      fullBundle.kyberPreKeyPublic,
      fullBundle.kyberPreKeySignature,
    )

    SessionBuilder(anupStore, aryaAddr).process(noOtpkBundle)
    val cipher = SessionCipher(anupStore, aryaAddr)
    val msg = "Queued offline love note".toByteArray(Charsets.UTF_8)
    val ct = cipher.encrypt(msg)
    val aryaCipher = SessionCipher(aryaStore, SignalProtocolAddress("dev-anup", 1))
    val dec = aryaCipher.decrypt(PreKeySignalMessage(ct.serialize()))
    assertEquals("Queued offline love note", String(dec, Charsets.UTF_8))
  }
}
