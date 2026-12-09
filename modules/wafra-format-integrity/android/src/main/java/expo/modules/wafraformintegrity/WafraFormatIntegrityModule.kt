package expo.modules.wafraformintegrity

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import com.google.android.gms.tasks.Task
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityException
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import com.google.android.play.core.integrity.model.StandardIntegrityErrorCode
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout

private const val CLOUD_PROJECT_NUMBER = 242721112651L
private const val KEYSTORE = "AndroidKeyStore"
private const val KEY_ALIAS = "wafra.format-library.enrollment.v2"
private const val REQUEST_DOMAIN = "wafra-format-library:v2"
private val actions = setOf("register", "contribute", "demote")
private val challengePattern = Regex("[A-Za-z0-9._~-]{16,128}")
private val kidPattern = Regex("[A-Za-z0-9_-]{43}")
// A headless Expo runtime can instantiate its own module. Serialize KeyStore changes across them.
private val keyLock = Any()

class WafraFormatIntegrityModule : Module() {
  private val providerLock = Mutex()
  private var cachedProvider: StandardIntegrityTokenProvider? = null
  private val context: Context get() = checkNotNull(appContext.reactContext).applicationContext

  override fun definition() = ModuleDefinition {
    Name("WafraFormatIntegrity")

    AsyncFunction("keyId") Coroutine { ->
      withContext(Dispatchers.IO) {
        synchronized(keyLock) {
          openKeystore().getCertificate(KEY_ALIAS)?.publicKey?.encoded?.let(::digest)
        }
      }
    }

    AsyncFunction("createKey") Coroutine { challenge: String, previousKid: String? ->
      require(challengePattern.matches(challenge) && (previousKid == null || kidPattern.matches(previousKid)))
      withContext(Dispatchers.IO) {
        synchronized(keyLock) { createAttestedKey(challenge, previousKid, context) }
      }
    }

    AsyncFunction("authorize") Coroutine { action: String, kid: String, body: String ->
      require(action in actions && kidPattern.matches(kid) && body.length in 1..16_384)
      val message = "$REQUEST_DOMAIN\n$action\n$kid\n$body".toByteArray(Charsets.UTF_8)
      val signature = withContext(Dispatchers.IO) {
        synchronized(keyLock) { sign(kid, message) }
      }
      mapOf("kid" to kid, "token" to playToken(digest(message)), "signature" to signature, "body" to body)
    }

    AsyncFunction("eraseKey") Coroutine { ->
      withContext(Dispatchers.IO) {
        synchronized(keyLock) { openKeystore().deleteEntry(KEY_ALIAS) }
      }
      providerLock.withLock { cachedProvider = null }
    }
  }

  private suspend fun provider(expired: StandardIntegrityTokenProvider? = null): StandardIntegrityTokenProvider =
    providerLock.withLock {
      val existing = cachedProvider
      if (existing != null && existing !== expired) return@withLock existing
      cachedProvider = null

      val request = PrepareIntegrityTokenRequest.builder()
        .setCloudProjectNumber(CLOUD_PROJECT_NUMBER)
        .build()
      withTimeout(60_000) {
        IntegrityManagerFactory.createStandard(context).prepareIntegrityToken(request).awaitResult()
      }.also { cachedProvider = it }
    }

  private suspend fun playToken(requestHash: String): String {
    val request = StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build()
    val current = provider()
    return try {
      withTimeout(20_000) { current.request(request).awaitResult().token() }
    } catch (error: StandardIntegrityException) {
      if (error.errorCode != StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID) throw error
      val refreshed = provider(expired = current)
      withTimeout(20_000) { refreshed.request(request).awaitResult().token() }
    }
  }
}

private fun createAttestedKey(challenge: String, previousKid: String?, context: Context): Map<String, Any> {
  val keystore = openKeystore()
  check(keystore.getCertificate(KEY_ALIAS)?.publicKey?.encoded?.let(::digest) == previousKid)
  keystore.deleteEntry(KEY_ALIAS)
  val nonce = challenge.toByteArray(Charsets.UTF_8)
  try {
    if (Build.VERSION.SDK_INT >= 28 && context.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)) {
      try {
        generateKey(nonce, strongBox = true)
      } catch (_: StrongBoxUnavailableException) {
        keystore.deleteEntry(KEY_ALIAS)
        generateKey(nonce, strongBox = false)
      }
    } else {
      generateKey(nonce, strongBox = false)
    }
    requireHardwareKey(keystore.getKey(KEY_ALIAS, null) as PrivateKey)
    val chain = requireNotNull(keystore.getCertificateChain(KEY_ALIAS))
    check(chain.size in 2..8)
    return mapOf("kid" to digest(chain.first().publicKey.encoded), "certificates" to chain.map { encode(it.encoded) })
  } catch (error: Exception) {
    keystore.deleteEntry(KEY_ALIAS)
    throw error
  }
}

private fun generateKey(nonce: ByteArray, strongBox: Boolean) {
  val spec = KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_SIGN)
    .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
    .setDigests(KeyProperties.DIGEST_SHA256)
    .setAttestationChallenge(nonce)
  if (Build.VERSION.SDK_INT >= 28 && strongBox) spec.setIsStrongBoxBacked(true)
  KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KEYSTORE).apply {
    initialize(spec.build())
    generateKeyPair()
  }
}

@Suppress("DEPRECATION")
private fun requireHardwareKey(key: PrivateKey) {
  val info = KeyFactory.getInstance(key.algorithm, KEYSTORE).getKeySpec(key, KeyInfo::class.java)
  val hardwareBacked = if (Build.VERSION.SDK_INT >= 31) {
    info.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
      info.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX
  } else {
    info.isInsideSecureHardware
  }
  check(hardwareBacked)
}

private fun sign(kid: String, message: ByteArray): String {
  val keystore = openKeystore()
  val key = requireNotNull(keystore.getKey(KEY_ALIAS, null) as? PrivateKey)
  val leaf = requireNotNull(keystore.getCertificate(KEY_ALIAS))
  check(digest(leaf.publicKey.encoded) == kid)
  requireHardwareKey(key)
  val signature = Signature.getInstance("SHA256withECDSA").apply {
    initSign(key)
    update(message)
  }.sign()
  return encode(signature)
}

private fun openKeystore(): KeyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }

private fun encode(bytes: ByteArray): String =
  Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

private fun digest(bytes: ByteArray): String = encode(MessageDigest.getInstance("SHA-256").digest(bytes))

private suspend fun <T> Task<T>.awaitResult(): T = suspendCancellableCoroutine { continuation ->
  addOnCompleteListener { task ->
    when {
      task.isCanceled -> continuation.cancel()
      task.isSuccessful -> continuation.resume(task.result)
      else -> continuation.resumeWithException(task.exception ?: IllegalStateException("Play Integrity request failed"))
    }
  }
}
