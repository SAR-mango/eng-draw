#!/usr/bin/env python3
"""Build the static app into the repository root for GitHub Pages."""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
MANIFEST = ROOT / ".pages-manifest.json"
LICENSES = ROOT / "src" / "fonts"


def safe_root_path(relative: str) -> Path:
    path = Path(relative)
    if path.is_absolute() or ".." in path.parts:
        raise SystemExit(f"Unsafe Pages output path in {MANIFEST}: {relative}")
    return ROOT / path


def previous_outputs() -> set[str]:
    if not MANIFEST.exists():
        return set()
    try:
        return set(json.loads(MANIFEST.read_text(encoding="utf-8")))
    except (OSError, json.JSONDecodeError) as error:
        raise SystemExit(f"Could not read {MANIFEST}: {error}") from error


def publish() -> None:
    subprocess.run([sys.executable, str(ROOT / "eng-draw"), "build"], cwd=ROOT, check=True)

    files: dict[str, bytes] = {}
    for source in sorted(path for path in DIST.rglob("*") if path.is_file()):
        relative = source.relative_to(DIST).as_posix()
        if source.name.startswith("Satoshi-Variable"):
            continue
        content = source.read_bytes()
        if source.name.startswith("symbols.") and source.suffix == ".svg":
            cleaned_svg = "\n".join(line.rstrip() for line in content.decode("utf-8").splitlines())
            content = cleaned_svg.encode("utf-8") + b"\n"
        if source.suffix == ".css":
            css = content.decode("utf-8")
            css = re.sub(r"@font-face\{font-family:Satoshi;.*?\}", "", css)
            css = css.replace("font-family:Satoshi,system-ui,sans-serif", "font-family:system-ui,sans-serif")
            css = css.replace('"Satoshi", system-ui, sans-serif', "system-ui, sans-serif")
            if "Satoshi" in css:
                raise SystemExit(f"The Pages stylesheet still references Satoshi: {relative}")
            content = css.encode("utf-8")
        files[relative] = content

    for license_file in sorted(LICENSES.glob("*-LICENSE.txt")):
        relative = f"licenses/{license_file.name}"
        files[relative] = license_file.read_bytes()

    previous = previous_outputs()
    current = set(files)
    for obsolete in sorted(previous - current):
        target = safe_root_path(obsolete)
        if target.is_file():
            target.unlink()

    for relative, content in files.items():
        target = safe_root_path(relative)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)

    MANIFEST.write_text(json.dumps(sorted(current), indent=2) + "\n", encoding="utf-8")
    print(f"Prepared {len(current)} GitHub Pages files in the repository root.")
    print("Commit and push these files on main to publish the site.")


if __name__ == "__main__":
    publish()
