package com.piligrim.vpn

import android.app.*
import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.ParcelFileDescriptor
import org.json.JSONArray

class Sln1VpnService : VpnService() {
    companion object { @Volatile var status = "Idle" }
    private var tun: ParcelFileDescriptor? = null
    @Volatile private var busy = false
    @Volatile private var cancelled = false

    private fun stopCores() {
        Sln2Core.nativeStopTunnel()
        Sln1Core.nativeStopTunnel()
    }

    private fun cleanup(st: String?) {
        stopCores()
        try { tun?.close() } catch (_: Throwable) {}
        tun = null
        if (st != null) status = st
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun dial(routeMode: String): Pair<Int, String> {
        if (routeMode != "backup") {
            val f2 = Sln2Core.nativeAllocSocket()
            if (cancelled) return 0 to ""
            if (f2 >= 0 && protect(f2)) {
                val ip = Sln2Core.nativeConnect(
                    "37.18.102.64",
                    8443,
                    "LWaDa25pURILQizMCNAsSDusEgkX2L307N3zgVnKxX0="
                )
                if (cancelled) return 0 to ""
                if (ip.startsWith("10.")) return 2 to ip
            }
            Sln2Core.nativeStopTunnel()
        }

        status = "Connecting SLN-1..."
        val f1 = Sln1Core.nativeAllocSocket()
        if (cancelled) return 0 to ""
        if (f1 < 0 || !protect(f1)) return -1 to "ERR_PROTECT fd=$f1"
        val ip = Sln1Core.nativeConnect(
            "37.18.102.64",
            443,
            "kWOIHje8/MOj8JkUFQiqCFDuVWDo+G4wK6Daqsx/0gE="
        )
        if (cancelled) return 0 to ""
        return if (ip.startsWith("10.")) 1 to ip else -1 to "FAIL: $ip (fd=$f1)"
    }

    override fun onStartCommand(i: Intent?, f: Int, id: Int): Int {
        if (i?.action == "STOP") {
            cancelled = true
            busy = false
            cleanup("Stopped")
            return START_NOT_STICKY
        }
        if (busy) return START_STICKY
        cancelled = false
        busy = true
        status = "Connecting..."

        val prefs = getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)
        val routeMode = prefs.getString(MainActivity.KEY_ROUTE_MODE, "auto") ?: "auto"
        val bypassRaw = prefs.getString(
            MainActivity.KEY_BYPASS_PACKAGES,
            """["ru.sberbankmobile","ru.rostel.gosuslugi"]"""
        ) ?: "[]"
        val killSwitch = prefs.getBoolean(MainActivity.KEY_KILL_SWITCH, true)

        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel("vpn", "VPN", NotificationManager.IMPORTANCE_LOW)
        )
        val nf = Notification.Builder(this, "vpn")
            .setContentTitle("Piligrim VPN")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .build()
        startForeground(1, nf)

        Thread {
            try {
                try { tun?.close() } catch (_: Throwable) {}
                tun = null
                val (pr, res) = dial(routeMode)
                if (cancelled) return@Thread
                if (pr <= 0) {
                    cleanup(res)
                    return@Thread
                }

                val builder = Builder()
                    .setSession("Piligrim")
                    .addAddress(res, 24)
                    .addRoute("0.0.0.0", 0)
                    .addDnsServer("1.1.1.1")
                    .addDnsServer("8.8.8.8")
                    .setMtu(1280)

                if (!killSwitch) {
                    builder.allowBypass()
                }

                try {
                    val arr = JSONArray(bypassRaw)
                    for (idx in 0 until arr.length()) {
                        val pkg = arr.optString(idx, "").trim()
                        if (pkg.isNotEmpty()) {
                            try {
                                builder.addDisallowedApplication(pkg)
                            } catch (_: Throwable) {
                                // App not installed on device — skip safely
                            }
                        }
                    }
                } catch (_: Throwable) {
                    // Ignore malformed package filter
                }

                val pfd = builder.establish()
                if (pfd != null) {
                    tun = pfd
                    if (pr == 2) {
                        Sln2Core.nativeStartTunnel(pfd.fd)
                    } else {
                        Sln1Core.nativeStartTunnel(pfd.fd)
                    }
                    status = "CONNECTED ($res) · SLN-$pr"
                } else {
                    cleanup("ERR_TUN_NULL")
                }
            } catch (e: Throwable) {
                if (!cancelled) cleanup("ERR: ${e.message ?: e.javaClass.simpleName}")
            } finally {
                busy = false
            }
        }.start()

        return START_STICKY
    }

    override fun onRevoke() {
        cancelled = true
        busy = false
        cleanup("Stopped")
        super.onRevoke()
    }

    override fun onDestroy() {
        cancelled = true
        busy = false
        stopCores()
        try { tun?.close() } catch (_: Throwable) {}
        tun = null
        super.onDestroy()
    }
}
