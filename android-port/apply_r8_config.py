#!/usr/bin/env python3
"""Idempotently enables R8 full mode, shrinkResources true, and cleans duplicate compileOptions."""
import datetime
import pathlib
import re
import shutil
import sys


def patch_build_gradle(text: str) -> str:
    updated = text

    # 1. Remove duplicate compileOptions block if present more than once
    pattern = re.compile(r"\n\s*compileOptions\s*\{[^{}]*\}", flags=re.MULTILINE)
    matches = list(pattern.finditer(updated))
    if len(matches) > 1:
        for m in reversed(matches[1:]):
            updated = updated[: m.start()] + updated[m.end() :]

    # 2. Ensure shrinkResources true inside buildTypes.release when minifyEnabled true is present
    m_rel = re.search(r"(buildTypes\s*\{[\s\S]*?release\s*\{)([\s\S]*?)(\n\s*\})", updated)
    if m_rel and "shrinkResources" not in m_rel.group(2):
        body = m_rel.group(2)
        if "minifyEnabled true" in body:
            body = body.replace(
                "minifyEnabled true",
                "minifyEnabled true\n            shrinkResources true",
                1,
            )
            updated = updated[: m_rel.start(2)] + body + updated[m_rel.end(2) :]

    return updated


def ensure_gradle_properties(props_path: pathlib.Path) -> bool:
    line = "android.enableR8.fullMode=true"
    if props_path.is_file():
        orig = props_path.read_text(encoding="utf-8")
        if re.search(r"^\s*android\.enableR8\.fullMode\s*=\s*true\s*$", orig, flags=re.MULTILINE):
            return False
        if re.search(r"^\s*android\.enableR8\.fullMode\s*=", orig, flags=re.MULTILINE):
            new_text = re.sub(
                r"^\s*android\.enableR8\.fullMode\s*=.*$",
                line,
                orig,
                flags=re.MULTILINE,
            )
        else:
            sep = "" if (not orig or orig.endswith("\n")) else "\n"
            new_text = orig + sep + line + "\n"
        ts = datetime.datetime.utcnow().strftime("%Y%m%d_%H%M%S")
        shutil.copy2(props_path, props_path.with_name(f"{props_path.name}.bak.{ts}"))
        props_path.write_text(new_text, encoding="utf-8")
        return True
    props_path.write_text(line + "\n", encoding="utf-8")
    return True


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: apply_r8_config.py <path/to/piligrim-app-v2> [--dry-run]", file=sys.stderr)
        return 2
    app_root = pathlib.Path(sys.argv[1])
    dry_run = "--dry-run" in sys.argv[2:]
    gradle_file = app_root / "app" / "build.gradle"
    props_file = app_root / "gradle.properties"

    if not gradle_file.is_file():
        print(f"ERROR: not found: {gradle_file}", file=sys.stderr)
        return 1

    orig = gradle_file.read_text(encoding="utf-8")
    updated = patch_build_gradle(orig)

    if dry_run:
        print(updated)
        return 0

    if updated != orig:
        ts = datetime.datetime.utcnow().strftime("%Y%m%d_%H%M%S")
        bak = gradle_file.with_name(f"{gradle_file.name}.bak.{ts}")
        shutil.copy2(gradle_file, bak)
        gradle_file.write_text(updated, encoding="utf-8")
        print(f"OK: Updated {gradle_file} (backup: {bak})")
    else:
        print("INFO: app/build.gradle already has shrinkResources and no duplicate compileOptions.")

    if ensure_gradle_properties(props_file):
        print(f"OK: Set android.enableR8.fullMode=true in {props_file}")
    else:
        print("INFO: gradle.properties already sets android.enableR8.fullMode=true.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
