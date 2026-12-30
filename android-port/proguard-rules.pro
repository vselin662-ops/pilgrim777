# ProGuard / R8 Full Mode rules for Piligrim (com.piligrim.vpn)
# Obfuscation and shrinking remain ENABLED in release builds.

# Preserve metadata required by R8 full mode for WebView JS bridges and reflection
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,JavascriptInterface
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# AndroidManifest entry points
-keep public class com.piligrim.vpn.MainActivity {
    public <init>();
}
-keep public class com.piligrim.vpn.Sln1VpnService {
    public <init>();
}

# WebView JavascriptInterface bridges (PiligrimNative / PiligrimMessenger)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.piligrim.vpn.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.piligrim.vpn.MainActivity$MessengerBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# JNI native tunnel cores — class names and native method signatures must match C++ symbols
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}
-keep class com.piligrim.vpn.Sln1Core { *; }
-keep class com.piligrim.vpn.Sln2Core { *; }
-keep class com.piligrim.vpn.Sln3Core { *; }

# Keep Android VpnService / WebKit contracts
-keep public class * extends android.net.VpnService
-keepclassmembers class * extends android.webkit.WebChromeClient { *; }
-keepclassmembers class * extends android.webkit.WebViewClient { *; }

# Suppress verbose, debug, info, and warning logs in release builds
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
    public static int w(...);
}
