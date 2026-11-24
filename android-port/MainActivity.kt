package com.piligrim.vpn

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.VpnService
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.InputStream

class MainActivity : Activity() {
    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val START_URL = "https://$ASSET_HOST/index.html"
        const val PREFS_NAME = "piligrim_prefs"
        const val KEY_ROUTE_MODE = "route_mode"
        const val KEY_BYPASS_PACKAGES = "bypass_packages"
        const val KEY_KILL_SWITCH = "kill_switch"
    }

    private lateinit var webView: WebView
    private val handler = Handler(Looper.getMainLooper())
    private var lastStatus = ""
    private var pageReady = false

    private val pollRunnable = object : Runnable {
        override fun run() {
            val st = Sln1VpnService.status
            if (pageReady && st != lastStatus) {
                lastStatus = st
                pushStatus(st)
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
            else -> "application/octet-stream" to null
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#05070B"))
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            addJavascriptInterface(Bridge(), "PiligrimNative")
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
                        mapOf("Access-Control-Allow-Origin" to "*"),
                        stream
                    )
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

    private fun startVpn() {
        val prep = VpnService.prepare(this)
        if (prep != null) {
            startActivityForResult(prep, 1)
        } else {
            startForegroundService(Intent(this, Sln1VpnService::class.java))
        }
    }

    private fun stopVpn() {
        startService(Intent(this, Sln1VpnService::class.java).setAction("STOP"))
    }

    override fun onActivityResult(q: Int, c: Int, d: Intent?) {
        super.onActivityResult(q, c, d)
        if (q == 1 && c == RESULT_OK) {
            startForegroundService(Intent(this, Sln1VpnService::class.java))
        }
    }

    override fun onDestroy() {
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
            val normalized = if (mode == "backup") "backup" else "auto"
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_ROUTE_MODE, normalized)
                .apply()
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
    }
}
