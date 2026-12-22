# -*- coding: utf-8 -*-
"""Install this repo's empty-reply-guard.js into opencode's global plugins folder, or verify the installed copy.

  python install.py            copy (a differing existing file is kept as empty-reply-guard.js.bak-<timestamp>)
  python install.py --check    exit 0 when the installed file is byte-identical to the repo copy

Plugins are read when an opencode process starts: already running windows keep the old state until they are
restarted by their user. This script never stops any process.
"""
import argparse, hashlib, os, shutil, sys, time

sys.stdout.reconfigure(encoding="utf-8")
REPO = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(REPO, "empty-reply-guard.js")
TARGET_DIR = os.environ.get("OPENCODE_PLUGINS_DIR") or os.path.join(os.path.expanduser("~"), ".config", "opencode", "plugins")
TARGET = os.path.join(TARGET_DIR, "empty-reply-guard.js")


def digest(path):
    with open(path, "rb") as handle:
        return hashlib.sha256(handle.read()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="only compare the installed copy with the repo copy")
    args = parser.parse_args()
    source_hash = digest(SOURCE)
    print("repo     ", SOURCE, source_hash)
    if args.check:
        if os.path.exists(TARGET) and digest(TARGET) == source_hash:
            print("installed", TARGET, "IDENTICAL")
            return 0
        print("installed", TARGET, "DIFFERENT OR MISSING" if os.path.exists(TARGET) else "NOT INSTALLED")
        return 1
    os.makedirs(TARGET_DIR, exist_ok=True)
    if os.path.exists(TARGET) and digest(TARGET) != source_hash:
        backup = TARGET + ".bak-" + time.strftime("%Y%m%d-%H%M%S")
        shutil.copy2(TARGET, backup)
        print("backup   ", backup)
    shutil.copy2(SOURCE, TARGET)
    print("installed", TARGET, digest(TARGET))
    print("done; restart opencode windows to load the new version")
    return 0


if __name__ == "__main__":
    sys.exit(main())
