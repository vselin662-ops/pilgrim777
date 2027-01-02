package com.piligrim.vpn

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class MainActivity : Activity() {
    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val START_URL = "https://$ASSET_HOST/index.html"
        private const val RELAY_BASE_URL = "https://selin777ru.duckdns.org"
        private const val REQ_VPN_PREP = 1
        private const val REQ_MEDIA_PERMS = 102
        private const val REQ_FILE_CHOOSER = 103

        const val PREFS_NAME = "piligrim_prefs"
        const val KEY_SERVER_IP = "server_ip"
        const val KEY_PSK_SLN1 = "psk_sln1"
        const val KEY_PSK_SLN2 = "psk_sln2"
        const val KEY_PSK_SLN3 = "psk_sln3"
        const val KEY_SLN3_BRIDGE = "sln3_bridge"
        const val KEY_PSK_SLN1_PUB = "psk_sln1_pub"
        const val KEY_SLN1_PORT = "sln1_port"
        const val KEY_ROUTE_MODE = "route_mode"
        const val KEY_BYPASS_PACKAGES = "bypass_packages"
        const val KEY_KILL_SWITCH = "kill_switch"
        const val KEY_MESSENGER_ID = "messenger_crypto_id"
        const val KEY_MESSENGER_TOKEN = "messenger_device_token"
        const val KEY_GATE_ENABLED = "tg_gate_enabled"
        const val KEY_GATE_REQUIRED = "tg_gate_required"
        const val KEY_IS_FOUNDER = "is_founder"
        const val KEY_FOUNDER_RANK = "founder_rank"
        const val KEY_FOUNDER_LIMIT = "founder_limit"
        const val KEY_CHANNEL_VERIFIED = "channel_verified"
        const val KEY_CHANNEL_URL = "tg_channel_url"
        const val KEY_BOT_USERNAME = "tg_bot_username"
    }

    private lateinit var webView: WebView
    private val handler = Handler(Looper.getMainLooper())
    private var lastStatus = ""
    private var pageReady = false
    private var pendingPermissionRequest: PermissionRequest? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    @Volatile
    private var messengerPolling = false
    private var messengerPollThread: Thread? = null
    private var lastAutoReprovisionMs = 0L

    private val pollRunnable = object : Runnable {
        override fun run() {
            val st = Sln1VpnService.status
            if (pageReady && st != lastStatus) {
                lastStatus = st
                pushStatus(st)
                if (st.startsWith("FAIL:") &&
                    (st.contains("ERR_HELLO_VERIFY") || st.contains("ERR_HANDSHAKE_TIMEOUT")) &&
                    !st.contains("ERR_TCP_TIMEOUT")
                ) {
                    val nowMs = System.currentTimeMillis()
                    if (nowMs - lastAutoReprovisionMs > 5 * 60 * 1000L) {
                        lastAutoReprovisionMs = nowMs
                        provisionFreeVpnKey { ok ->
                            if (ok && hasSavedVpnKey() && Sln1VpnService.status.startsWith("FAIL:")) {
                                launchVpnService()
                            }
                        }
                    }
                }
            }
            handler.postDelayed(this, 350)
        }
    }

    private fun openAssetStream(rawPath: String): Pair<String, InputStream>? {
        val clean = rawPath.trimStart('/')
        if (clean.contains("..")) return null
        val target = if (clean.isEmpty()) "index.html" else clean
        return try {
            target to assets.open("www/$target")
        } catch (_: Throwable) {
            if (!target.contains('.')) {
                try {
                    "index.html" to assets.open("www/index.html")
                } catch (_: Throwable) {
                    null
                }
            } else {
                null
            }
        }
    }

    private fun mimeForPath(path: String): Pair<String, String?> {
        return when {
            path.endsWith(".html") -> "text/html" to "UTF-8"
            path.endsWith(".js") || path.endsWith(".mjs") -> "application/javascript" to "UTF-8"
            path.endsWith(".css") -> "text/css" to "UTF-8"
            path.endsWith(".json") -> "application/json" to "UTF-8"
            path.endsWith(".svg") -> "image/svg+xml" to "UTF-8"
            path.endsWith(".webp") -> "image/webp" to null
            path.endsWith(".png") -> "image/png" to null
            path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg" to null
            path.endsWith(".woff2") -> "font/woff2" to null
            path.endsWith(".wasm") -> "application/wasm" to null
            path.endsWith(".mp3") -> "audio/mpeg" to null
            path.endsWith(".ogg") -> "audio/ogg" to null
            path.endsWith(".wav") -> "audio/wav" to null
            else -> "application/octet-stream" to null
        }
    }

    private fun resolveOrCreateMessengerId(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_MESSENGER_ID, null)?.trim()
        if (!saved.isNullOrEmpty() && saved != "PLN-ERR0") {
            return saved
        }
        val legacyPrefs = getSharedPreferences("PiligrimPrefs", Context.MODE_PRIVATE)
        val legacy = legacyPrefs.getString("device_id", null)?.trim()
        if (!legacy.isNullOrEmpty() && legacy != "PLN-ERR0" && legacy.startsWith("PLN-")) {
            prefs.edit().putString(KEY_MESSENGER_ID, legacy).apply()
            return legacy
        }
        val generated = try {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest(UUID.randomUUID().toString().toByteArray(Charsets.UTF_8))
            val hex = StringBuilder("PLN-")
            for (i in 0 until 4) {
                hex.append(String.format("%02X", digest[i]))
            }
            hex.toString()
        } catch (_: Throwable) {
            "PLN-" + UUID.randomUUID().toString().replace("-", "").take(8).uppercase()
        }
        prefs.edit().putString(KEY_MESSENGER_ID, generated).apply()
        return generated
    }

    private fun getOrCreateKeystoreKey(alias: String): SecretKey? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return null
        return try {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            val existing = ks.getKey(alias, null) as? SecretKey
            if (existing != null) return existing
            val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            val spec = KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
            gen.init(spec)
            gen.generateKey()
        } catch (_: Throwable) {
            null
        }
    }

    private fun sealTokenWithKeystore(plain: String): String? {
        val key = getOrCreateKeystoreKey("piligrim_device_token_key") ?: return null
        return try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val iv = cipher.iv
            val ct = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
            val ivB64 = Base64.encodeToString(iv, Base64.NO_WRAP)
            val ctB64 = Base64.encodeToString(ct, Base64.NO_WRAP)
            "gcm:$ivB64:$ctB64"
        } catch (_: Throwable) {
            null
        }
    }

    private fun unsealTokenWithKeystore(sealed: String): String? {
        if (!sealed.startsWith("gcm:")) return null
        val parts = sealed.split(':', limit = 3)
        if (parts.size != 3) return null
        val key = getOrCreateKeystoreKey("piligrim_device_token_key") ?: return null
        return try {
            val iv = Base64.decode(parts[1], Base64.NO_WRAP)
            val ct = Base64.decode(parts[2], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            String(cipher.doFinal(ct), Charsets.UTF_8)
        } catch (_: Throwable) {
            null
        }
    }

    private fun resolveOrCreateDeviceToken(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val encKey = KEY_MESSENGER_TOKEN + "_enc"
        val sealedSaved = prefs.getString(encKey, null)?.trim().orEmpty()
        if (sealedSaved.isNotEmpty()) {
            val plain = unsealTokenWithKeystore(sealedSaved)?.trim().orEmpty()
            if (plain.length == 64 && plain.all { it in '0'..'9' || it in 'a'..'f' }) {
                return plain
            }
        }
        val legacySaved = prefs.getString(KEY_MESSENGER_TOKEN, null)?.trim().orEmpty()
        if (legacySaved.length == 64 && legacySaved.all { it in '0'..'9' || it in 'a'..'f' }) {
            sealTokenWithKeystore(legacySaved)?.let { sealed ->
                prefs.edit().putString(encKey, sealed).remove(KEY_MESSENGER_TOKEN).apply()
            }
            return legacySaved
        }
        val bytes = ByteArray(32)
        SecureRandom().nextBytes(bytes)
        val token = buildString(64) {
            for (b in bytes) {
                append(String.format("%02x", b))
            }
        }
        val sealed = sealTokenWithKeystore(token)
        if (sealed != null) {
            prefs.edit().putString(encKey, sealed).remove(KEY_MESSENGER_TOKEN).apply()
        } else {
            prefs.edit().putString(KEY_MESSENGER_TOKEN, token).apply()
        }
        return token
    }

    private fun hasAndroidMediaPermissions(resources: Array<String>): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        val needAudio = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        val needVideo = resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        val audioOk = !needAudio ||
            checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val videoOk = !needVideo ||
            checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        return audioOk && videoOk
    }

    private fun requestAndroidMediaPermissions(resources: Array<String>) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        val missing = mutableListOf<String>()
        if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
            checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
        ) {
            missing.add(Manifest.permission.RECORD_AUDIO)
        }
        if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
            checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
        ) {
            missing.add(Manifest.permission.CAMERA)
        }
        if (missing.isNotEmpty()) {
            requestPermissions(missing.toTypedArray(), REQ_MEDIA_PERMS)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!hasSavedVpnKey()) {
            provisionFreeVpnKey { }
        }
        val myCryptoId = resolveOrCreateMessengerId()
        val myDeviceToken = resolveOrCreateDeviceToken()

        val isDebuggable = (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
        WebView.setWebContentsDebuggingEnabled(isDebuggable)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#080A0F"))
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowFileAccessFromFileURLs = false
            settings.allowUniversalAccessFromFileURLs = false
            settings.mediaPlaybackRequiresUserGesture = false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }
            addJavascriptInterface(Bridge(), "PiligrimNative")
            addJavascriptInterface(MessengerBridge(myCryptoId, myDeviceToken), "PiligrimMessenger")

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    if (request == null) return
                    runOnUiThread {
                        val originHost = request.origin?.host
                        if (originHost != null && originHost != ASSET_HOST) {
                            request.deny()
                            return@runOnUiThread
                        }
                        val resources = request.resources ?: emptyArray()
                        if (hasAndroidMediaPermissions(resources)) {
                            try {
                                request.grant(resources)
                            } catch (_: Throwable) {
                                request.deny()
                            }
                        } else {
                            pendingPermissionRequest?.deny()
                            pendingPermissionRequest = request
                            requestAndroidMediaPermissions(resources)
                        }
                    }
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                    if (pendingPermissionRequest == request) {
                        pendingPermissionRequest = null
                    }
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    callback: ValueCallback<Array<Uri>>?,
                    params: FileChooserParams?
                ): Boolean {
                    filePathCallback?.onReceiveValue(null)
                    filePathCallback = callback
                    return try {
                        val intent = params?.createIntent()
                            ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "image/*"
                            }
                        startActivityForResult(intent, REQ_FILE_CHOOSER)
                        true
                    } catch (_: Throwable) {
                        try {
                            val fallback = Intent(Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "image/*"
                            }
                            startActivityForResult(
                                Intent.createChooser(fallback, "Выберите файл"),
                                REQ_FILE_CHOOSER
                            )
                            true
                        } catch (_: Throwable) {
                            filePathCallback?.onReceiveValue(null)
                            filePathCallback = null
                            false
                        }
                    }
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.host != ASSET_HOST) return null
                    val assetPath = uri.encodedPath ?: "/index.html"
                    val opened = openAssetStream(assetPath) ?: return WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        404,
                        "Not Found",
                        emptyMap(),
                        "".byteInputStream()
                    )
                    val (resolvedPath, stream) = opened
                    val (mime, encoding) = mimeForPath(resolvedPath)
                    return WebResourceResponse(
                        mime,
                        encoding,
                        200,
                        "OK",
                        mapOf(
                            "Access-Control-Allow-Origin" to "https://$ASSET_HOST",
                            "X-Content-Type-Options" to "nosniff"
                        ),
                        stream
                    )
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return true
                    val scheme = uri.scheme?.lowercase().orEmpty()
                    if (uri.host == ASSET_HOST && scheme == "https") {
                        return false
                    }
                    if (scheme == "https" || scheme == "http" || scheme == "mailto" || scheme == "tel") {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Throwable) {
                            // No browser available
                        }
                    }
                    return true
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    pageReady = true
                    lastStatus = Sln1VpnService.status
                    pushStatus(lastStatus)
                }
            }
        }
        setContentView(webView)
        webView.loadUrl(START_URL)
        handler.post(pollRunnable)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_MEDIA_PERMS) {
            val req = pendingPermissionRequest
            pendingPermissionRequest = null
            if (req != null) {
                val res = req.resources ?: emptyArray()
                if (hasAndroidMediaPermissions(res)) {
                    try {
                        req.grant(res)
                    } catch (_: Throwable) {
                        req.deny()
                    }
                } else {
                    req.deny()
                }
            }
        }
    }

    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    private fun pushStatus(st: String) {
        val quoted = JSONObject.quote(st)
        webView.evaluateJavascript("window.syncVpnStatus && window.syncVpnStatus($quoted);", null)
    }

    private fun pushMessengerMessage(fromId: String, text: String) {
        val qFrom = JSONObject.quote(fromId)
        val qText = JSONObject.quote(text)
        runOnUiThread {
            if (::webView.isInitialized && pageReady) {
                webView.evaluateJavascript("window.onMessage && window.onMessage($qFrom, $qText);", null)
            }
        }
    }

    private fun isSln3HexCred(cred: String): Boolean {
        val colon = cred.indexOf(':')
        if (colon <= 0) return false
        val idPart = cred.substring(0, colon).trim()
        val hexPart = cred.substring(colon + 1).trim()
        return idPart.toIntOrNull()?.let { it > 0 } == true &&
            hexPart.length == 64 &&
            hexPart.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }
    }

    private fun parseHostOnly(rawHost: String, defaultHost: String = "37.18.102.64"): String {
        val clean = rawHost.trim().trim('[', ']')
        if (clean.isEmpty()) return defaultHost
        val idx = clean.lastIndexOf(':')
        return if (idx > 0 && clean.substring(idx + 1).all { it.isDigit() }) {
            clean.substring(0, idx).trim().ifEmpty { defaultHost }
        } else {
            clean
        }
    }

    private fun saveVpnInviteCode(code: String): Boolean {
        val raw = code.trim()
        val parts = raw.split('|', limit = 2)
        val rawEndpoint = if (parts.size == 2) parts[0].trim() else ""
        val hasExplicitPort = rawEndpoint.contains(':')
        val ip = if (rawEndpoint.isNotEmpty()) parseHostOnly(rawEndpoint) else "37.18.102.64"
        val cred = if (parts.size == 2) parts[1].trim() else raw
        if (ip.isEmpty() || !cred.contains(':')) return false
        val editor = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SERVER_IP, ip)
        if (isSln3HexCred(cred)) {
            editor.putString(KEY_PSK_SLN3, cred)
            // Keep SLN-2 credential in sync only when no explicit SLN-3 port override was pasted
            if (!hasExplicitPort) {
                editor.putString(KEY_PSK_SLN2, cred)
            }
        } else {
            editor.putString(KEY_PSK_SLN1, cred)
            editor.putString(KEY_PSK_SLN2, cred)
        }
        editor.apply()
        return true
    }

    @Volatile
    private var isProvisioningVpn = false

    private fun persistChannelGateJson(json: JSONObject) {
        val editor = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
        if (json.has("gateEnabled")) editor.putBoolean(KEY_GATE_ENABLED, json.optBoolean("gateEnabled", false))
        if (json.has("gateRequired")) editor.putBoolean(KEY_GATE_REQUIRED, json.optBoolean("gateRequired", false))
        if (json.has("isFounder")) editor.putBoolean(KEY_IS_FOUNDER, json.optBoolean("isFounder", false))
        if (json.has("founderRank")) editor.putInt(KEY_FOUNDER_RANK, json.optInt("founderRank", 0))
        if (json.has("founderLimit")) editor.putInt(KEY_FOUNDER_LIMIT, json.optInt("founderLimit", 50))
        if (json.has("verified") || json.has("channelVerified")) {
            val verified = json.optBoolean("verified", json.optBoolean("channelVerified", false))
            editor.putBoolean(KEY_CHANNEL_VERIFIED, verified)
        }
        if (json.has("channelUrl")) editor.putString(KEY_CHANNEL_URL, json.optString("channelUrl", "").trim())
        if (json.has("botUsername")) editor.putString(KEY_BOT_USERNAME, json.optString("botUsername", "").trim())
        editor.apply()
    }

    private fun readChannelGateJson(): JSONObject {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val isFounder = prefs.getBoolean(KEY_IS_FOUNDER, false)
        val verified = prefs.getBoolean(KEY_CHANNEL_VERIFIED, false)
        val gateEnabled = prefs.getBoolean(KEY_GATE_ENABLED, false)
        val gateRequired = prefs.getBoolean(KEY_GATE_REQUIRED, false) && gateEnabled && !isFounder && !verified
        return JSONObject().apply {
            put("gateEnabled", gateEnabled)
            put("gateRequired", gateRequired)
            put("isFounder", isFounder)
            put("founderRank", prefs.getInt(KEY_FOUNDER_RANK, 0))
            put("founderLimit", prefs.getInt(KEY_FOUNDER_LIMIT, 50))
            put("verified", verified)
            put("channelUrl", prefs.getString(KEY_CHANNEL_URL, "").orEmpty())
            put("botUsername", prefs.getString(KEY_BOT_USERNAME, "").orEmpty())
        }
    }

    private fun pushChannelGateInfo() {
        val payload = JSONObject.quote(readChannelGateJson().toString())
        runOnUiThread {
            if (::webView.isInitialized && pageReady) {
                webView.evaluateJavascript("window.onChannelGateUpdate && window.onChannelGateUpdate($payload);", null)
            }
        }
    }

    private fun fetchChannelGateStatus(onComplete: (JSONObject?) -> Unit) {
        Thread {
            var result: JSONObject? = null
            var conn: HttpURLConnection? = null
            try {
                val uid = resolveOrCreateMessengerId()
                val token = resolveOrCreateDeviceToken()
                val encodedUid = URLEncoder.encode(uid, "UTF-8")
                val url = URL("$RELAY_BASE_URL/vpn/channel-status?uid=$encodedUid")
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 10000
                    instanceFollowRedirects = false
                    setRequestProperty("Authorization", "Bearer $token")
                }
                if (conn.responseCode in 200..299) {
                    val raw = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    val json = JSONObject(raw)
                    if (json.optBoolean("ok", false)) {
                        persistChannelGateJson(json)
                        result = readChannelGateJson()
                    }
                }
            } catch (_: Throwable) {
                result = null
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Throwable) {
                }
            }
            pushChannelGateInfo()
            handler.post { onComplete(result) }
        }.start()
    }

    private fun provisionFreeVpnKey(onComplete: (Boolean) -> Unit) {
        if (isProvisioningVpn) return
        isProvisioningVpn = true
        Thread {
            var ok = false
            var conn: HttpURLConnection? = null
            try {
                val uid = resolveOrCreateMessengerId()
                val token = resolveOrCreateDeviceToken()
                val url = URL("$RELAY_BASE_URL/vpn/free-provision")
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10000
                    readTimeout = 12000
                    doOutput = true
                    instanceFollowRedirects = false
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $token")
                }
                val body = JSONObject().put("uid", uid).toString().toByteArray(Charsets.UTF_8)
                conn.outputStream.use { it.write(body) }
                if (conn.responseCode in 200..299) {
                    val raw = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    val json = JSONObject(raw)
                    val invite = json.optString("inviteCode", "").trim()
                    if (json.optBoolean("ok", false)) {
                        persistChannelGateJson(json)
                        if (invite.contains('|') && invite.contains(':')) {
                            ok = saveVpnInviteCode(invite)
                        }
                    }
                }
            } catch (_: Throwable) {
                ok = false
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Throwable) {
                }
                isProvisioningVpn = false
            }
            pushChannelGateInfo()
            handler.post { onComplete(ok) }
        }.start()
    }

    private fun hasSavedVpnKey(): Boolean {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val srv = prefs.getString(KEY_SERVER_IP, "")?.trim().orEmpty()
        val cred2 = prefs.getString(KEY_PSK_SLN2, "")?.trim().orEmpty()
        val cred3 = prefs.getString(KEY_PSK_SLN3, "")?.trim().orEmpty()
        return (srv.isNotEmpty() && cred2.contains(':')) || cred3.contains(':')
    }

    private fun launchVpnService() {
        val prep = VpnService.prepare(this)
        if (prep != null) {
            startActivityForResult(prep, REQ_VPN_PREP)
        } else {
            startForegroundService(Intent(this, Sln1VpnService::class.java))
        }
    }

    private fun isGateBlockedLocally(): Boolean {
        val info = readChannelGateJson()
        return info.optBoolean("gateRequired", false)
    }

    private fun startVpn() {
        if (!hasSavedVpnKey() || Sln1VpnService.status == "NO_KEY") {
            pushStatus("CONNECTING")
            provisionFreeVpnKey { ok ->
                if (!ok || !hasSavedVpnKey()) {
                    pushStatus("ERROR")
                } else if (isGateBlockedLocally()) {
                    pushStatus("GATE_REQUIRED")
                } else {
                    launchVpnService()
                }
            }
            return
        }
        if (isGateBlockedLocally()) {
            pushStatus("CONNECTING")
            fetchChannelGateStatus { info ->
                if (info != null && !info.optBoolean("gateRequired", false)) {
                    launchVpnService()
                } else {
                    pushStatus("GATE_REQUIRED")
                }
            }
            return
        }
        launchVpnService()
    }

    private fun stopVpn() {
        startService(Intent(this, Sln1VpnService::class.java).setAction("STOP"))
    }

    override fun onActivityResult(q: Int, c: Int, d: Intent?) {
        super.onActivityResult(q, c, d)
        if (q == REQ_VPN_PREP && c == RESULT_OK) {
            startForegroundService(Intent(this, Sln1VpnService::class.java))
            return
        }
        if (q == REQ_FILE_CHOOSER) {
            val cb = filePathCallback
            filePathCallback = null
            if (cb != null) {
                val results = WebChromeClient.FileChooserParams.parseResult(c, d)
                    ?: if (c == RESULT_OK && d?.data != null) arrayOf(d.data!!) else null
                cb.onReceiveValue(results)
            }
        }
    }

    override fun onDestroy() {
        messengerPolling = false
        messengerPollThread?.interrupt()
        pendingPermissionRequest?.deny()
        pendingPermissionRequest = null
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        handler.removeCallbacks(pollRunnable)
        super.onDestroy()
    }

    inner class Bridge {
        @JavascriptInterface
        fun toggleVpn() {
            runOnUiThread {
                webView.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                val s = Sln1VpnService.status.trim().uppercase()
                val active = s.startsWith("CONNECTED") || s.startsWith("CONNECTING")
                if (active) stopVpn() else startVpn()
            }
        }

        @JavascriptInterface
        fun haptic() {
            runOnUiThread {
                webView.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
            }
        }

        @JavascriptInterface
        fun getStatus(): String = Sln1VpnService.status

        @JavascriptInterface
        fun setRouteMode(mode: String) {
            val normalized = when (mode) {
                "sln3_udp", "sln3_split", "sln3_turn", "backup" -> mode
                else -> "auto"
            }
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_ROUTE_MODE, normalized)
                .apply()
        }

        @JavascriptInterface
        fun setSln3Config(cred: String, bridgeEndpoint: String) {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val editor = prefs.edit()
            val cleanCred = cred.trim()
            if (cleanCred.isNotEmpty()) {
                editor.putString(KEY_PSK_SLN3, cleanCred)
                if (prefs.getString(KEY_SERVER_IP, "").isNullOrBlank()) {
                    val hostPart = if (cleanCred.contains('|')) {
                        cleanCred.substringBefore('|').substringBefore(':').trim().ifEmpty { "37.18.102.64" }
                    } else {
                        "37.18.102.64"
                    }
                    editor.putString(KEY_SERVER_IP, hostPart)
                }
            }
            editor.putString(KEY_SLN3_BRIDGE, bridgeEndpoint.trim())
            editor.apply()
        }

        @JavascriptInterface
        fun isSln3Ready(): Boolean {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val hasCred = prefs.getString(KEY_PSK_SLN3, "")?.trim().orEmpty().contains(':')
            return Sln3Core.isAvailable() && hasCred
        }

        @JavascriptInterface
        fun setBypassPackages(packagesJson: String) {
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_BYPASS_PACKAGES, packagesJson)
                .apply()
        }

        @JavascriptInterface
        fun setKillSwitch(enabled: Boolean) {
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_KILL_SWITCH, enabled)
                .apply()
        }

        @JavascriptInterface
        fun activateInvite(code: String): Boolean = saveVpnInviteCode(code)

        @JavascriptInterface
        fun hasVpnKey(): Boolean = hasSavedVpnKey()

        @JavascriptInterface
        fun promptVpnKey() {
            if (!hasSavedVpnKey()) {
                provisionFreeVpnKey { }
            } else {
                fetchChannelGateStatus { }
            }
        }

        @JavascriptInterface
        fun getChannelGateInfo(): String = readChannelGateJson().toString()

        @JavascriptInterface
        fun refreshChannelGate() {
            if (!hasSavedVpnKey()) {
                provisionFreeVpnKey { }
            } else {
                fetchChannelGateStatus { }
            }
        }

        @JavascriptInterface
        fun openExternalUrl(rawUrl: String): Boolean {
            val cleaned = rawUrl.trim()
            if (!cleaned.startsWith("https://")) return false
            return try {
                val uri = Uri.parse(cleaned)
                val host = uri.host?.lowercase().orEmpty()
                if (host != "t.me" && host != "telegram.me") return false
                val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(intent)
                true
            } catch (_: Throwable) {
                false
            }
        }
    }

    inner class MessengerBridge(
        private val myCryptoId: String,
        private val myDeviceToken: String
    ) {
        @JavascriptInterface
        fun getMyId(): String = myCryptoId

        @JavascriptInterface
        fun getDeviceToken(): String = myDeviceToken

        @JavascriptInterface
        fun send(toId: String, text: String) {
            sendMessage(toId, text)
        }

        @JavascriptInterface
        fun sendMessage(toId: String, text: String) {
            Thread {
                var conn: HttpURLConnection? = null
                try {
                    conn = (URL("$RELAY_BASE_URL/send").openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 4000
                        readTimeout = 4000
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                        setRequestProperty("Authorization", "Bearer $myDeviceToken")
                    }
                    val body = JSONObject().apply {
                        put("from", myCryptoId)
                        put("to", toId)
                        put("kind", "msg")
                        put("blob", text)
                    }.toString()
                    conn.outputStream.use { os ->
                        os.write(body.toByteArray(Charsets.UTF_8))
                        os.flush()
                    }
                    conn.responseCode
                } catch (_: Throwable) {
                    // Network errors handled gracefully
                } finally {
                    conn?.disconnect()
                }
            }.start()
        }

        @JavascriptInterface
        fun startPolling() {
            if (messengerPolling) return
            messengerPolling = true
            messengerPollThread = Thread {
                val encodedUid = URLEncoder.encode(myCryptoId, "UTF-8")
                while (messengerPolling) {
                    var conn: HttpURLConnection? = null
                    try {
                        conn = (URL("$RELAY_BASE_URL/poll?uid=$encodedUid").openConnection() as HttpURLConnection).apply {
                            requestMethod = "GET"
                            connectTimeout = 4000
                            readTimeout = 4000
                            setRequestProperty("Authorization", "Bearer $myDeviceToken")
                        }
                        if (conn.responseCode == 200) {
                            val raw = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                            val root = JSONObject(raw)
                            val items = root.optJSONArray("items")
                            if (items != null) {
                                for (i in 0 until items.length()) {
                                    val obj = items.optJSONObject(i) ?: continue
                                    val fromId = obj.optString("from", "")
                                    val blob = obj.optString("blob", "")
                                    if (fromId.isNotEmpty() && blob.isNotEmpty()) {
                                        pushMessengerMessage(fromId, blob)
                                    }
                                }
                            }
                        }
                    } catch (_: Throwable) {
                        // Retry on next tick
                    } finally {
                        conn?.disconnect()
                    }
                    try {
                        Thread.sleep(2800)
                    } catch (_: InterruptedException) {
                        break
                    }
                }
            }.apply { start() }
        }

        @JavascriptInterface
        fun stopPolling() {
            messengerPolling = false
            messengerPollThread?.interrupt()
            messengerPollThread = null
        }
    }
}
