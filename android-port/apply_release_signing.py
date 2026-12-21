#!/usr/bin/env python3
"""Idempotently injects release signingConfigs into app/build.gradle.

Reads credentials strictly from env vars (CI) or /root/.piligrim-keys/keystore.properties.
Never embeds secrets in build.gradle and never falls back to debug signing for release.
"""
import datetime
import pathlib
import re
import shutil
import sys

MARKER_START = "// >>> PILIGRIM_RELEASE_SIGNING_START"
MARKER_END = "// <<< PILIGRIM_RELEASE_SIGNING_END"

LOAD_BLOCK = f"""{MARKER_START}
def piligrimKeystoreProps = new Properties()
def piligrimKeystorePropsPath = System.getenv('PILIGRIM_KEYSTORE_PROPS') ?: '/root/.piligrim-keys/keystore.properties'
def piligrimKeystorePropsFile = file(piligrimKeystorePropsPath)
if (piligrimKeystorePropsFile.exists()) {{
    piligrimKeystorePropsFile.withInputStream {{ piligrimKeystoreProps.load(it) }}
}}
def piligrimStoreFile = System.getenv('PILIGRIM_KEYSTORE_PATH') ?: piligrimKeystoreProps.getProperty('storeFile')
def piligrimStorePass = System.getenv('PILIGRIM_KEYSTORE_PASSWORD') ?: piligrimKeystoreProps.getProperty('storePassword')
def piligrimKeyAlias  = System.getenv('PILIGRIM_KEY_ALIAS') ?: piligrimKeystoreProps.getProperty('keyAlias')
def piligrimKeyPass   = System.getenv('PILIGRIM_KEY_PASSWORD') ?: piligrimKeystoreProps.getProperty('keyPassword')
def piligrimHasReleaseKey = piligrimStoreFile && piligrimStorePass && piligrimKeyAlias && piligrimKeyPass && file(piligrimStoreFile).exists()
{MARKER_END}
"""

SIGNING_CONFIG_BLOCK = """    signingConfigs {
        release {
            if (piligrimHasReleaseKey) {
                storeFile file(piligrimStoreFile)
                storePassword piligrimStorePass
                keyAlias piligrimKeyAlias
                keyPassword piligrimKeyPass
                enableV1Signing true
                enableV2Signing true
                enableV3Signing true
            }
        }
    }
"""


def patch_build_gradle(text: str) -> str:
    if MARKER_START in text:
        return text

    if "signingConfigs" in text:
        raise RuntimeError("signingConfigs block already exists — manual review required.")

    m_android = re.search(r"^android\s*\{", text, flags=re.MULTILINE)
    if not m_android:
        raise RuntimeError("Could not locate 'android {' block in app/build.gradle")

    # Insert keystore loader immediately before 'android {'
    text = text[: m_android.start()] + LOAD_BLOCK + "\n" + text[m_android.start() :]

    # Insert signingConfigs right before 'buildTypes {'
    m_bt = re.search(r"^\s*buildTypes\s*\{", text, flags=re.MULTILINE)
    if not m_bt:
        raise RuntimeError("Could not locate 'buildTypes {' block in app/build.gradle")
    text = text[: m_bt.start()] + SIGNING_CONFIG_BLOCK + "\n" + text[m_bt.start() :]

    # Inject signingConfig inside 'release { ... }' strictly when release key is configured
    m_rel = re.search(r"(buildTypes\s*\{[\s\S]*?release\s*\{)", text)
    if not m_rel:
        raise RuntimeError("Could not locate 'buildTypes.release {' block in app/build.gradle")
    inject = (
        "\n            if (piligrimHasReleaseKey) {\n"
        "                signingConfig signingConfigs.release\n"
        "            }"
    )
    text = text[: m_rel.end()] + inject + text[m_rel.end() :]

    # Fail fast if assembleRelease/bundleRelease is invoked without a release keystore
    guard = (
        "\ngradle.taskGraph.whenReady { graph ->\n"
        "    if ((graph.hasTask(':app:assembleRelease') || graph.hasTask(':app:bundleRelease')) && !piligrimHasReleaseKey) {\n"
        "        throw new GradleException('Release signing key missing! Run android-port/setup_release_keystore.sh or set PILIGRIM_KEYSTORE_* env vars.')\n"
        "    }\n"
        "}\n"
    )
    return text.rstrip() + "\n" + guard


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: apply_release_signing.py <path/to/app/build.gradle> [--dry-run]", file=sys.stderr)
        return 2
    target = pathlib.Path(sys.argv[1])
    dry_run = "--dry-run" in sys.argv[2:]
    if not target.is_file():
        print(f"ERROR: file not found: {target}", file=sys.stderr)
        return 1

    orig = target.read_text(encoding="utf-8")
    updated = patch_build_gradle(orig)
    if updated == orig:
        print("INFO: release signing block already present (idempotent skip).")
        return 0

    if dry_run:
        print(updated)
        return 0

    ts = datetime.datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    backup = target.with_name(f"{target.name}.bak.{ts}")
    shutil.copy2(target, backup)
    target.write_text(updated, encoding="utf-8")
    print(f"OK: Patched {target} (backup: {backup})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
