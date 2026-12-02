#!/usr/bin/env python3
"""Serve the local eng-draw build without any backend services."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent / "dist")
    args = parser.parse_args()
    if not (args.root / "index.html").is_file():
        parser.error(f"{args.root} has no index.html. Run ./eng-draw build first.")
    handler = partial(SimpleHTTPRequestHandler, directory=str(args.root))
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        print(f"Serving eng-draw on http://{args.host}:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
