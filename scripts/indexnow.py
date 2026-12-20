#!/usr/bin/env python3
"""Submit SheetSpeed URLs to IndexNow.

With no URLs on the command line, submit every URL in sitemap.xml plus
llms.txt. URLs passed on the command line are submitted as given.

Transport errors exit 0 so a Pages deploy is not blocked. Pass --dry-run to
print the payload without contacting the API.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

HOST = "sheetspeed.agi-jarvis.com"
KEY = "311595d5572bb4813d5ad8ef0678e0b2"
ENDPOINT = "https://api.indexnow.org/indexnow"
ROOT = Path(__file__).resolve().parents[1]
LLMS_URL = f"https://{HOST}/llms.txt"


def sitemap_path():
    """Return the sitemap this deploy publishes.

    The Pages workflow rsyncs the checkout sitemap.xml into _site without
    rewriting it, and the edge worker reads that same file from the repo.
    The checkout copy is always present when this script runs, including a
    dry run before _site exists. Use _site only if the checkout file is gone.
    """
    repo = ROOT / "sitemap.xml"
    if repo.is_file():
        return repo
    return ROOT / "_site" / "sitemap.xml"


def sitemap_urls():
    urls = []
    for node in ET.parse(sitemap_path()).getroot():
        loc = (node.findtext("{*}loc") or "").strip()
        if loc and loc not in urls:
            urls.append(loc)
    if LLMS_URL not in urls:
        urls.append(LLMS_URL)
    return urls


def payload(urls):
    return {
        "host": HOST,
        "key": KEY,
        "keyLocation": f"https://{HOST}/{KEY}.txt",
        "urlList": urls,
    }


def main(argv):
    args = list(argv)
    dry_run = "--dry-run" in args
    urls = [arg for arg in args if arg.startswith("http")]
    body = payload(urls or sitemap_urls())
    encoded = json.dumps(body).encode()
    if dry_run:
        sys.stdout.write(encoded.decode() + "\n")
        return 0
    request = urllib.request.Request(
        ENDPOINT,
        data=encoded,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            print(f"IndexNow {response.status} for {len(body['urlList'])} URL(s).")
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:500]
        print(f"IndexNow HTTP {error.code}: {detail}")
    except Exception as error:  # noqa: BLE001 — a ping must not fail the deploy
        print(f"IndexNow skipped: {error}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
