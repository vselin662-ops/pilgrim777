package com.piligrim.vpn

/**
 * JNI wrapper for SLN-3 v3 Chameleon native core (libsln3.so).
 * Safely detects whether libsln3.so is bundled in the APK so existing SLN-1/SLN-2 builds never crash.
 */
object Sln3Core {
    private val loaded: Boolean = try {
        System.loadLibrary("sln3")
        true
    } catch (_: UnsatisfiedLinkError) {
        false
    }

    fun isAvailable(): Boolean = loaded

    // modeCode: 1 = Stealth-UDP/QUIC, 2 = Split-Stream Anti-16KB (TCP), 3 = TURN/Bridge Relay
    external fun nativeAllocSocket(modeCode: Int): Int
    external fun nativeConnect(serverIp: String, port: Int, cred: String, modeCode: Int): String
    external fun nativeStartTunnel(tunFd: Int)
    external fun nativeStopTunnel()
}
