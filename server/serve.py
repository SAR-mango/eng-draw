#!/usr/bin/env python3
"""Serve the eng-draw page and store its sharelinks.

Page files come from the web root (the built site in dist/ by default) with
Cache-Control: no-cache, so a reload picks up a new build. Text files are
sent gzip-compressed when the browser accepts that. The /api/ routes save and
open sharelinks through share_store. Without a share store the page still
works, and sharing reports that the share database is not connected.

A reverse proxy may pass the signed-in user name in X-Auth-Request-User.
A sharelink records who saved it. My sharelinks lists only yours, and only
you can rename, save over, or delete yours. With no sign-in, sharelinks saved
without one can be saved over.

Names in SHARE_ADMINS (comma-separated user names; nobody when unset) can see
every sharelink on the All sharelinks page (sharelinks.html) and can delete any.

	python server/serve.py                                    # dist/ on http://127.0.0.1:8080/
	python server/serve.py --share-dir /tmp/eng-draw-shares  # sharelinks saved in a local folder
"""

import argparse
import datetime
import email.utils
import gzip
import io
import json
import os
import re
import threading
import traceback
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from share_store import (
	MAX_DOCUMENT_SIZE,
	StoreError,
	StoreUnavailable,
	clean_design_name,
	may_save_over,
	open_store,
	summary_of,
)

SHARE_KIND = "eng-draw-share"
SHARE_ROUTE = re.compile(r"^/api/shares/([A-Za-z0-9_-]{16})$")
ADMIN_SHARE_ROUTE = re.compile(r"^/api/admin/shares/([A-Za-z0-9_-]{16})$")
USER_RE = re.compile(r"^[^@\s]{1,128}@[^@\s]{1,128}$")
DEFAULT_ADMINS = ""
NOT_SIGNED_IN = "Sign in to manage your sharelinks."
NOT_ADMIN = "Only the owner of the app sees all sharelinks."
MISSING = "This sharelink does not exist."
NOT_CONNECTED = "Sharing is not available because the share database is not connected."
NOT_REACHABLE = "Sharing is not available because the share database is not reachable."
# The types the earlier nginx setup compressed, plus the page and the web manifest.
COMPRESSED_TYPES = {
	"text/html",
	"text/css",
	"text/javascript",
	"image/svg+xml",
	"application/json",
	"application/manifest+json",
}
MIN_COMPRESSED_SIZE = 256


class TooLarge(Exception):
	pass


def reject_constant(name):
	# Python reads NaN and Infinity, which browsers cannot parse back from the stored text.
	raise ValueError(f"{name} is not allowed in JSON")


def accepts_gzip(header):
	for part in (header or "").split(","):
		name, _, params = part.strip().partition(";")
		if name.strip().lower() not in ("gzip", "*"):
			continue
		quality = 1.0
		for param in params.split(";"):
			key, _, value = param.strip().partition("=")
			if key.strip().lower() == "q":
				try:
					quality = float(value)
				except ValueError:
					quality = 0.0
		return quality > 0
	return False


class CompressedFiles:
	"""gzip copies of page files, kept in memory until the file changes."""

	def __init__(self):
		self.lock = threading.Lock()
		self.cache = {}

	def get(self, path, stat):
		key = (path, stat.st_mtime_ns, stat.st_size)
		with self.lock:
			body = self.cache.get(key)
		if body is None:
			with open(path, "rb") as source:
				body = gzip.compress(source.read(), compresslevel=6, mtime=0)
			with self.lock:
				self.cache = {old: data for old, data in self.cache.items() if old[0] != path}
				self.cache[key] = body
		return body


class Handler(SimpleHTTPRequestHandler):
	protocol_version = "HTTP/1.1"
	extensions_map = {
		**SimpleHTTPRequestHandler.extensions_map,
		".html": "text/html; charset=utf-8",
		".css": "text/css; charset=utf-8",
		".js": "text/javascript; charset=utf-8",
		".mjs": "text/javascript; charset=utf-8",
		".svg": "image/svg+xml",
		".json": "application/json",
		".webmanifest": "application/manifest+json",
		".woff2": "font/woff2",
		".ttf": "font/ttf",
		".ico": "image/x-icon",
		".png": "image/png",
	}
	store = None
	compressed = CompressedFiles()

	def is_api(self):
		return urlsplit(self.path).path.startswith("/api/")

	def end_headers(self):
		if not self.is_api():
			self.send_header("Cache-Control", "no-cache")
		self.send_header("X-Content-Type-Options", "nosniff")
		super().end_headers()

	def list_directory(self, path):
		self.send_error(HTTPStatus.NOT_FOUND)
		return None

	def do_GET(self):
		if self.is_api():
			self.handle_api("GET")
		else:
			super().do_GET()

	def do_HEAD(self):
		if self.is_api():
			self.send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"error": "Use GET for this address."})
		else:
			super().do_HEAD()

	def do_POST(self):
		self.handle_api("POST")

	def do_DELETE(self):
		self.handle_api("DELETE")

	def do_PATCH(self):
		self.handle_api("PATCH")

	def do_PUT(self):
		self.handle_api("PUT")

	def signed_in(self, header):
		"""The one value of a sign-in header, or None."""
		values = self.headers.get_all(header) or []
		value = values[0].strip() if len(values) == 1 else ""
		return value if USER_RE.match(value) else None

	def user(self):
		"""The signed-in user name: the owner of the sharelinks they save."""
		user = self.signed_in("X-Auth-Request-User")
		return user.lower() if user else None

	def is_admin(self):
		"""Whether the signed-in user owns the app and so manages every sharelink."""
		names = os.environ.get("SHARE_ADMINS", DEFAULT_ADMINS).split(",")
		admins = {name.strip().lower() for name in names if name.strip()}
		user = self.user()
		return user is not None and user in admins

	def not_modified(self, stat):
		"""The If-Modified-Since rule of SimpleHTTPRequestHandler."""
		if "If-Modified-Since" not in self.headers or "If-None-Match" in self.headers:
			return False
		try:
			since = email.utils.parsedate_to_datetime(self.headers["If-Modified-Since"])
		except (TypeError, IndexError, OverflowError, ValueError):
			return False
		if since.tzinfo is None:
			since = since.replace(tzinfo=datetime.timezone.utc)
		modified = datetime.datetime.fromtimestamp(stat.st_mtime, datetime.timezone.utc).replace(microsecond=0)
		return modified <= since

	def send_head(self):
		path = self.translate_path(self.path)
		if os.path.isdir(path):
			parts = urlsplit(self.path)
			if not parts.path.endswith("/"):
				self.send_response(HTTPStatus.MOVED_PERMANENTLY)
				self.send_header("Location", parts._replace(path=parts.path + "/").geturl())
				self.send_header("Content-Length", "0")
				self.end_headers()
				return None
			path = os.path.join(path, "index.html")
		if not os.path.isfile(path):
			self.send_error(HTTPStatus.NOT_FOUND, "File not found")
			return None
		content_type = self.guess_type(path)
		stat = os.stat(path)
		compress = content_type.split(";")[0] in COMPRESSED_TYPES and stat.st_size >= MIN_COMPRESSED_SIZE
		if self.not_modified(stat):
			self.send_response(HTTPStatus.NOT_MODIFIED)
			if compress:
				self.send_header("Vary", "Accept-Encoding")
			self.end_headers()
			return None
		if compress and accepts_gzip(self.headers.get("Accept-Encoding")):
			body = self.compressed.get(path, stat)
			self.send_response(HTTPStatus.OK)
			self.send_header("Content-Type", content_type)
			self.send_header("Content-Encoding", "gzip")
			self.send_header("Content-Length", str(len(body)))
			self.send_header("Last-Modified", self.date_time_string(stat.st_mtime))
			self.send_header("Vary", "Accept-Encoding")
			self.end_headers()
			return io.BytesIO(body)
		source = open(path, "rb")
		try:
			self.send_response(HTTPStatus.OK)
			self.send_header("Content-Type", content_type)
			self.send_header("Content-Length", str(stat.st_size))
			self.send_header("Last-Modified", self.date_time_string(stat.st_mtime))
			if compress:
				self.send_header("Vary", "Accept-Encoding")
			self.end_headers()
			return source
		except BaseException:
			source.close()
			raise

	def send_json(self, status, payload):
		self.send_body(status, json.dumps(payload).encode(), "application/json")

	def send_body(self, status, body, content_type, cache="no-store"):
		self.send_response(status)
		self.send_header("Content-Type", content_type)
		self.send_header("Content-Length", str(len(body)))
		self.send_header("Cache-Control", cache)
		if status >= 400:
			# The request body may be unread, so it cannot be followed by another request.
			self.send_header("Connection", "close")
			self.close_connection = True
		self.end_headers()
		if self.command != "HEAD":
			self.wfile.write(body)

	def read_body(self, limit):
		length = self.headers.get("Content-Length")
		if length is None or not length.isdigit():
			raise StoreError("The request needs a Content-Length header.")
		if int(length) > limit:
			raise TooLarge()
		return self.rfile.read(int(length))

	def require_store(self):
		if self.store is None:
			raise StoreUnavailable(NOT_CONNECTED)
		return self.store

	def handle_api(self, method):
		path = urlsplit(self.path).path
		try:
			self.route(method, path)
		except TooLarge:
			self.send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "The drawing is too large to share."})
		except StoreError as error:
			self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
		except StoreUnavailable as error:
			self.log_error("share store: %s", error)
			message = NOT_CONNECTED if self.store is None else NOT_REACHABLE
			self.send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": message})
		except Exception:  # noqa: BLE001 - report the failure without its details
			traceback.print_exc()
			self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "The server could not finish this request."})

	def route(self, method, path):
		for route, verb, action in (
			("/api/status", "GET", self.api_status),
			("/api/shares", "POST", self.api_create_share),
			("/api/shares", "GET", self.api_list_shares),
			("/api/admin/shares", "GET", self.api_list_all_shares),
		):
			if path == route and method == verb:
				action()
				return
		for pattern, verb, action in (
			(SHARE_ROUTE, "GET", self.api_get_share),
			(SHARE_ROUTE, "DELETE", self.api_delete_share),
			(SHARE_ROUTE, "PATCH", self.api_rename_share),
			(SHARE_ROUTE, "PUT", self.api_update_share),
			(ADMIN_SHARE_ROUTE, "DELETE", self.api_delete_any_share),
		):
			match = pattern.match(path)
			if match and method == verb:
				action(match.group(1))
				return
		self.send_json(HTTPStatus.NOT_FOUND, {"error": "There is nothing at this address."})

	def api_status(self):
		# The email is for showing who is signed in; the user name owns the sharelinks.
		signed_in = {"user": self.user(), "email": self.signed_in("X-Auth-Request-Email"), "admin": self.is_admin()}
		if self.store is None:
			self.send_json(HTTPStatus.OK, {"sharing": False, "message": NOT_CONNECTED, **signed_in})
		elif not self.store.check():
			self.send_json(HTTPStatus.OK, {"sharing": False, "message": NOT_REACHABLE, **signed_in})
		else:
			self.send_json(HTTPStatus.OK, {"sharing": True, "message": "", **signed_in})

	def read_share_document(self):
		"""The share document in the request body: (its text, as stored, and its parsed form). StoreError if not one."""
		body = self.read_body(MAX_DOCUMENT_SIZE)
		try:
			document = body.decode("utf-8")
			share = json.loads(document, parse_constant=reject_constant)
		except (ValueError, UnicodeDecodeError) as error:
			raise StoreError("The shared drawing is not valid JSON.") from error
		if not isinstance(share, dict) or share.get("kind") != SHARE_KIND or share.get("version") != 1:
			raise StoreError("This is not an eng-draw drawing.")
		drawing = share.get("drawing")
		components = drawing.get("components") if isinstance(drawing, dict) else None
		if not isinstance(components, list):
			raise StoreError("The sharelink has no drawing.")
		if not components:
			raise StoreError("The drawing is empty.")
		return document, share

	def api_create_share(self):
		document, share = self.read_share_document()
		store = self.require_store()
		share_id, created = store.create_share(document, owner=self.user(), summary=summary_of(share))
		self.send_json(HTTPStatus.CREATED, {"id": share_id, "created": created})

	def api_update_share(self, share_id):
		"""A changed drawing saved over one of your sharelinks; the link then opens the new drawing."""
		document, share = self.read_share_document()
		result, created, updated = self.require_store().update_share(share_id, self.user(), document, summary_of(share))
		if result == "missing":
			self.send_json(HTTPStatus.NOT_FOUND, {"error": MISSING})
		elif result == "not-yours":
			self.send_json(HTTPStatus.FORBIDDEN, {"error": "Only the person who saved a sharelink can save over it."})
		else:
			self.send_json(HTTPStatus.OK, {"id": share_id, "created": created, "updated": updated})

	def api_list_shares(self):
		user = self.user()
		if user is None:
			self.send_json(HTTPStatus.FORBIDDEN, {"error": NOT_SIGNED_IN})
			return
		self.send_json(HTTPStatus.OK, {"user": user, "shares": self.require_store().list_shares(user)})

	def api_delete_share(self, share_id):
		user = self.user()
		if user is None:
			self.send_json(HTTPStatus.FORBIDDEN, {"error": NOT_SIGNED_IN})
			return
		result = self.require_store().delete_share(share_id, user)
		if result == "missing":
			self.send_json(HTTPStatus.NOT_FOUND, {"error": MISSING})
		elif result == "not-yours":
			self.send_json(HTTPStatus.FORBIDDEN, {"error": "Only the person who saved a sharelink can delete it."})
		else:
			self.send_json(HTTPStatus.OK, {"deleted": True})

	def api_rename_share(self, share_id):
		"""A new design name for one of your sharelinks: {designName}. Opening the link then shows that name."""
		user = self.user()
		if user is None:
			self.send_json(HTTPStatus.FORBIDDEN, {"error": NOT_SIGNED_IN})
			return
		try:
			request = json.loads(self.read_body(8192))
		except (ValueError, UnicodeDecodeError) as error:
			raise StoreError("The request body is not valid JSON.") from error
		if not isinstance(request, dict) or "designName" not in request:
			raise StoreError("The request needs a designName.")
		name = clean_design_name(request["designName"])
		result, summary = self.require_store().rename_share(share_id, user, name)
		if result == "missing":
			self.send_json(HTTPStatus.NOT_FOUND, {"error": MISSING})
		elif result == "not-yours":
			self.send_json(HTTPStatus.FORBIDDEN, {"error": "Only the person who saved a sharelink can rename it."})
		else:
			self.send_json(HTTPStatus.OK, {"renamed": True, "summary": summary})

	def api_list_all_shares(self):
		if not self.is_admin():
			self.send_json(HTTPStatus.FORBIDDEN, {"error": NOT_ADMIN})
			return
		shares = self.require_store().list_all_shares()
		self.send_json(HTTPStatus.OK, {"shares": shares, "bytes": sum(share["bytes"] for share in shares)})

	def api_delete_any_share(self, share_id):
		if not self.is_admin():
			self.send_json(HTTPStatus.FORBIDDEN, {"error": NOT_ADMIN})
			return
		if self.require_store().delete_share(share_id, self.user(), any_owner=True) == "missing":
			self.send_json(HTTPStatus.NOT_FOUND, {"error": MISSING})
		else:
			self.send_json(HTTPStatus.OK, {"deleted": True})

	def api_get_share(self, share_id):
		found = self.require_store().read_share(share_id)
		if found is None:
			self.send_json(HTTPStatus.NOT_FOUND, {"error": MISSING})
			return
		document, created, updated, owner = found
		# yours: the reader may save a changed drawing over it. The stored text is already JSON, so it goes in as it is.
		head = {"id": share_id, "created": created, "updated": updated, "yours": may_save_over(owner, self.user())}
		body = json.dumps(head)[:-1] + f', "share": {document}}}'
		self.send_body(HTTPStatus.OK, body.encode("utf-8"), "application/json", cache="no-cache")


def report_store(store):
	problem = store.probe()
	if problem is None:
		print("The share store answers.", flush=True)
	else:
		print(f"The share store does not answer: {problem}", flush=True)


def main():
	parser = argparse.ArgumentParser(description="Serve eng-draw and store its sharelinks.")
	parser.add_argument("--host", default="127.0.0.1")
	parser.add_argument("--port", type=int, default=8080)
	parser.add_argument(
		"--root",
		default=str(Path(__file__).resolve().parent.parent / "dist"),
		help="folder that holds the built site (index.html and the files it loads)",
	)
	parser.add_argument("--share-dir", help="save sharelinks in this folder instead of the Postgres database")
	args = parser.parse_args()
	if not (Path(args.root) / "index.html").is_file():
		parser.error(f"{args.root} has no index.html. Build the site first.")
	store = open_store(args.share_dir)
	Handler.store = store
	server = ThreadingHTTPServer((args.host, args.port), partial(Handler, directory=args.root))
	where = store.describe() if store else "not connected"
	host, port = server.server_address[:2]
	print(f"Serving {args.root} on http://{host}:{port}/ (sharelinks: {where})", flush=True)
	if store is not None:
		# A database that does not answer delays only this line, not the page.
		threading.Thread(target=report_store, args=(store,), daemon=True).start()
	server.serve_forever()


if __name__ == "__main__":
	main()
