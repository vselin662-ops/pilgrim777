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
        stopCores()
        val prefs = getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)
        val srv = prefs.getString(MainActivity.KEY_SERVER_IP, "")?.trim().orEmpty()
        val cred = prefs.getString(MainActivity.KEY_PSK_SLN2, "")?.trim().orEmpty()
        if (srv.isEmpty() || cred.isEmpty()) return -1 to "NO_KEY"

        if (routeMode == "backup") {
            val sln1Pub = prefs.getString(MainActivity.KEY_PSK_SLN1_PUB, "")?.trim().orEmpty()
            val sln1Port = prefs.getInt(MainActivity.KEY_SLN1_PORT, 0)
            if (sln1Pub.isNotEmpty() && sln1Port > 0) {
                status = "Connecting SLN-1..."
                val f1 = try { Sln1Core.nativeAllocSocket() } catch (_: Throwable) { -1 }
                if (cancelled) return 0 to ""
                if (f1 < 0 || !protect(f1)) return -1 to "ERR_PROTECT fd=$f1"
                val ip1 = Sln1Core.nativeConnect(srv, sln1Port, sln1Pub)
                if (cancelled) return 0 to ""
                if (ip1.startsWith("10.")) return 1 to ip1
                stopCores()
            }
        }

        status = "Connecting SLN-2..."
        val f2 = try { Sln2Core.nativeAllocSocket() } catch (_: Throwable) { -1 }
        if (cancelled) return 0 to ""
        if (f2 < 0 || !protect(f2)) {
            stopCores()
            return -1 to "ERR_PROTECT fd=$f2"
        }

        val res = Sln2Core.nativeConnect(srv, 443, cred).trim()
        if (cancelled) return 0 to ""
        if (res == "OK") return 2 to "10.89.0.2"
        if (res.startsWith("10.")) return 2 to res.substringBefore('/').trim()

        stopCores()
        return -1 to "FAIL: $res"
    }

    private fun buildTun(
        vip: String,
        includeIpv6Sinkhole: Boolean,
        killSwitch: Boolean,
        bypassRaw: String
    ): ParcelFileDescriptor? {
        val builder = Builder()
            .setSession("Piligrim")
            .addAddress(vip, 24)
            .addRoute("0.0.0.0", 0)
            .addDnsServer("1.1.1.1")
            .addDnsServer("8.8.8.8")
            .setMtu(1140)

        if (includeIpv6Sinkhole) {
            builder.addAddress("fd00::2", 128)
            builder.addRoute("::", 0)
        }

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

        return builder.establish()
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
            var cleanIp = ""
            try {
                try { tun?.close() } catch (_: Throwable) {}
                tun = null
                val (pr, res) = dial(routeMode)
                if (cancelled) return@Thread
                if (pr <= 0) {
                    cleanup(res)
                    return@Thread
                }

                cleanIp = res.trim().substringBefore('/')
                var pfd = try {
                    buildTun(cleanIp, includeIpv6Sinkhole = true, killSwitch, bypassRaw)
                } catch (_: Throwable) {
                    null
                }
                if (pfd == null) {
                    pfd = buildTun(cleanIp, includeIpv6Sinkhole = false, killSwitch, bypassRaw)
                }

                if (pfd != null) {
                    tun = pfd
                    if (pr == 2) {
                        Sln2Core.nativeStartTunnel(pfd.fd)
                    } else {
                        Sln1Core.nativeStartTunnel(pfd.fd)
                    }
                    status = "CONNECTED ($cleanIp) · SLN-$pr"
                } else {
                    cleanup("ERR_TUN_NULL")
                }
            } catch (e: Throwable) {
                if (!cancelled) {
                    val msg = e.message ?: e.javaClass.simpleName
                    cleanup("ERR: $msg${if (cleanIp.isNotEmpty()) " ($cleanIp)" else ""}")
                }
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
