"""Storage for sharelinks: the saved drawing of each link.

A share is the JSON text the page saved: the drawing, its design name, the
theme its colors were drawn in, and the view. It is stored under a random id.
A rename in My sharelinks changes its design name, and Copy sharelink can save
a changed drawing over it (the link stays the same; the share records when).

A share also keeps who saved it, when a sign-in names them, and a short
summary for the lists of sharelinks: the design name and the number of
components. Only that person renames it or saves over it; that person, or an
owner of the app, can delete it. A share holds all of its data, so deleting it
frees its whole size.

PostgresStore keeps shares in Postgres. DirectoryStore keeps the same data in a
local folder for development and tests.
"""

import json
import os
import re
import secrets
import ssl
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

MAX_DOCUMENT_SIZE = 16 * 1024 * 1024
SHARE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{16}$")
POOL_SIZE = 4
# Longest design name a summary keeps.
SUMMARY_NAME_LENGTH = 300


class StoreError(Exception):
	"""A request the store refuses. The message is shown to the user."""


class StoreUnavailable(Exception):
	"""The store cannot be reached."""


def new_share_id():
	return secrets.token_urlsafe(12)


def utc_now():
	return datetime.now(timezone.utc).isoformat(timespec="seconds")


def count_components(components):
	"""Components of a drawing, counting each group and each component inside it, as Tab management does."""
	count = 0
	pending = [components]
	while pending:
		for component in pending.pop():
			if not isinstance(component, dict):
				continue
			count += 1
			if component.get("type") == "group" and isinstance(component.get("components"), list):
				pending.append(component["components"])
	return count


def summary_of(share):
	"""What the lists of sharelinks show of a share document: {designName, components}."""
	share = share if isinstance(share, dict) else {}
	name = share.get("designName")
	drawing = share.get("drawing")
	components = drawing.get("components") if isinstance(drawing, dict) else None
	return {
		"designName": name[:SUMMARY_NAME_LENGTH] if isinstance(name, str) else "",
		"components": count_components(components) if isinstance(components, list) else 0,
	}


def document_summary(document):
	"""The summary of a stored document text, for shares saved before summaries were stored."""
	try:
		return summary_of(json.loads(document))
	except (ValueError, RecursionError):
		return summary_of(None)


def clean_design_name(name):
	"""A design name as a rename stores it: one line, without spaces at the ends. StoreError when it is not one."""
	if not isinstance(name, str):
		raise StoreError("A design name must be text.")
	name = re.sub(r"\s+", " ", name).strip()
	if len(name) > SUMMARY_NAME_LENGTH:
		raise StoreError(f"A design name can be at most {SUMMARY_NAME_LENGTH} characters.")
	return name


def renamed_document(document, design_name):
	"""The stored document text with a new design name, and its new summary."""
	share = json.loads(document)
	share["designName"] = design_name
	return json.dumps(share, ensure_ascii=False, separators=(",", ":")), summary_of(share)


def may_save_over(saved_by, user):
	"""Whether user may save a new drawing over a share saved_by saved. Only the same person may; on a server
	without a sign-in (user None), that is a share saved without one."""
	return saved_by == user


def read_summary(text, document):
	"""A stored summary, or the one read from the document when none was stored."""
	if text:
		try:
			return json.loads(text)
		except ValueError:
			pass
	return document_summary(document or "")


class DirectoryStore:
	"""Shares under root/shares, one JSON file each."""

	def __init__(self, root):
		self.root = Path(root)
		self.shares = self.root / "shares"
		self.shares.mkdir(parents=True, exist_ok=True)
		self.lock = threading.Lock()

	def describe(self):
		return f"folder {self.root}"

	def probe(self):
		"""None when the store answers, else the reason it does not."""
		return None

	def check(self):
		return self.probe() is None

	def _write(self, path, data):
		temporary = path.with_name(f"{path.name}.{secrets.token_hex(4)}.tmp")
		temporary.write_bytes(data)
		os.replace(temporary, path)

	def create_share(self, document, owner=None, summary=None):
		"""Stores the document text with who saved it (None without a sign-in). Returns (id, creation time)."""
		with self.lock:
			while True:
				share_id = new_share_id()
				path = self.shares / f"{share_id}.json"
				if not path.exists():
					break
			created = utc_now()
			record = {"created": created, "document": document, "owner": owner, "summary": summary}
			self._write(path, json.dumps(record).encode())
		return share_id, created

	def read_share(self, share_id):
		"""(document text, creation time, time it was last saved over or None, who saved it) or None."""
		if not SHARE_ID_RE.match(share_id or ""):
			return None
		try:
			record = json.loads((self.shares / f"{share_id}.json").read_text())
		except FileNotFoundError:
			return None
		return record["document"], record["created"], record.get("updated"), record.get("owner")

	def update_share(self, share_id, owner, document, summary):
		"""Saves a new document over a share: ('updated', creation time, update time), ('missing', None, None), or
		('not-yours', None, None)."""
		if not SHARE_ID_RE.match(share_id or ""):
			return "missing", None, None
		path = self.shares / f"{share_id}.json"
		with self.lock:
			try:
				record = json.loads(path.read_text())
			except FileNotFoundError:
				return "missing", None, None
			if not may_save_over(record.get("owner"), owner):
				return "not-yours", None, None
			record["document"], record["summary"], record["updated"] = document, summary, utc_now()
			self._write(path, json.dumps(record).encode())
		return "updated", record["created"], record["updated"]

	def _records(self):
		"""(id, file time, record) of every share. Call with the lock held."""
		for path in self.shares.glob("*.json"):
			try:
				yield path.stem, path.stat().st_mtime_ns, json.loads(path.read_text())
			except (FileNotFoundError, ValueError):
				continue

	@staticmethod
	def _newest_first(found):
		# Last saved first. Shares saved in the same second are ordered by file time.
		return sorted(
			found, key=lambda item: (item[2].get("updated") or item[2]["created"], item[1], item[0]), reverse=True
		)

	def list_shares(self, owner):
		"""The shares owner saved, last saved first: [{id, created, updated, summary}]."""
		with self.lock:
			found = [item for item in self._records() if item[2].get("owner") == owner]
		return [
			{
				"id": share_id,
				"created": record["created"],
				"updated": record.get("updated"),
				"summary": record.get("summary") or document_summary(record["document"]),
			}
			for share_id, _, record in self._newest_first(found)
		]

	def list_all_shares(self):
		"""Every share, last saved first, for the owners of the app: [{id, created, updated, owner, summary, bytes}]."""
		with self.lock:
			found = list(self._records())
		return [
			{
				"id": share_id,
				"created": record["created"],
				"updated": record.get("updated"),
				"owner": record.get("owner"),
				"summary": record.get("summary") or document_summary(record["document"]),
				"bytes": len(record["document"].encode("utf-8")),
			}
			for share_id, _, record in self._newest_first(found)
		]

	def rename_share(self, share_id, owner, design_name):
		"""('renamed', summary), ('missing', None), or ('not-yours', None). Only the person who saved it renames it."""
		if not SHARE_ID_RE.match(share_id or ""):
			return "missing", None
		path = self.shares / f"{share_id}.json"
		with self.lock:
			try:
				record = json.loads(path.read_text())
			except FileNotFoundError:
				return "missing", None
			if owner is None or record.get("owner") != owner:
				return "not-yours", None
			record["document"], record["summary"] = renamed_document(record["document"], design_name)
			self._write(path, json.dumps(record).encode())
		return "renamed", record["summary"]

	def delete_share(self, share_id, owner, any_owner=False):
		"""'deleted', 'missing', or 'not-yours'. any_owner lets an owner of the app delete any share."""
		if not SHARE_ID_RE.match(share_id or ""):
			return "missing"
		path = self.shares / f"{share_id}.json"
		with self.lock:
			try:
				record = json.loads(path.read_text())
			except FileNotFoundError:
				return "missing"
			if not any_owner and (owner is None or record.get("owner") != owner):
				return "not-yours"
			path.unlink()
		return "deleted"


# Sharelinks table.
SCHEMA = (
	"""create table if not exists eng_draw_shares (
		id text primary key,
		document text not null,
		created_at timestamptz not null default now()
	)""",
	# Who saved a share, as the sign-in names them, and the summary for the lists of sharelinks.
	"alter table eng_draw_shares add column if not exists created_by text",
	"alter table eng_draw_shares add column if not exists summary text",
	# When Copy sharelink last saved a changed drawing over the share; null until then.
	"alter table eng_draw_shares add column if not exists updated_at timestamptz",
	"create index if not exists eng_draw_shares_created_by on eng_draw_shares (created_by, created_at desc)",
)


class PostgresStore:
	"""Postgres. PG_HOST may list more than one host, separated by commas."""

	def __init__(self, hosts, port, user, password, database, sslmode="prefer"):
		if sslmode not in ("disable", "prefer", "require", "verify-full"):
			raise ValueError("PG_SSLMODE must be disable, prefer, require, or verify-full.")
		self.hosts = hosts
		self.port = port
		self.user = user
		self.password = password
		self.database = database
		self.sslmode = sslmode
		self.lock = threading.Lock()
		self.schema_lock = threading.Lock()
		self.idle = []
		self.schema_ready = False

	def describe(self):
		return f"database {self.database} on {', '.join(self.hosts)} port {self.port}"

	def _connect(self, host):
		import pg8000.exceptions
		import pg8000.native

		settings = {
			"user": self.user,
			"password": self.password,
			"host": host,
			"port": self.port,
			"database": self.database,
			# Also the wait for an unreachable host before the next host in PG_HOST is tried.
			"timeout": 10,
			"application_name": "eng-draw",
		}
		if self.sslmode == "disable":
			return pg8000.native.Connection(**settings)
		context = ssl.create_default_context()
		if self.sslmode != "verify-full":
			context.check_hostname = False
			context.verify_mode = ssl.CERT_NONE
		try:
			return pg8000.native.Connection(ssl_context=context, **settings)
		except pg8000.exceptions.InterfaceError as error:
			# 'prefer' falls back to a plain connection when the server has no TLS.
			if self.sslmode != "prefer" or "SSL" not in str(error):
				raise
			return pg8000.native.Connection(**settings)

	def _open(self):
		failure = None
		for host in self.hosts:
			try:
				connection = self._connect(host)
			except Exception as error:  # noqa: BLE001 - the next host may answer
				failure = error
				continue
			# A standby server answers reads but refuses writes.
			if connection.run("select pg_is_in_recovery()")[0][0]:
				connection.close()
				failure = StoreUnavailable(f"{host} is a read-only standby.")
				continue
			return connection
		raise StoreUnavailable(f"Cannot connect to the {self.describe()}: {failure}") from failure

	@contextmanager
	def _connection(self):
		connection = None
		with self.lock:
			while self.idle and connection is None:
				candidate = self.idle.pop()
				try:
					candidate.run("select 1")
					connection = candidate
				except Exception:  # noqa: BLE001 - a closed connection is replaced
					try:
						candidate.close()
					except Exception:  # noqa: BLE001
						pass
		if connection is None:
			connection = self._open()
		try:
			if not self.schema_ready:
				# Two sessions that create the same table at once can fail, so one thread does it.
				with self.schema_lock:
					if not self.schema_ready:
						for statement in SCHEMA:
							connection.run(statement)
						self.schema_ready = True
			yield connection
		except BaseException:
			try:
				connection.close()
			except Exception:  # noqa: BLE001
				pass
			raise
		with self.lock:
			if len(self.idle) < POOL_SIZE:
				self.idle.append(connection)
				return
		connection.close()

	def probe(self):
		try:
			with self._connection() as connection:
				connection.run("select 1")
			return None
		except Exception as error:  # noqa: BLE001 - reported as not reachable
			return str(error)

	def check(self):
		return self.probe() is None

	def create_share(self, document, owner=None, summary=None):
		text = json.dumps(summary) if summary is not None else None
		with self._connection() as db:
			while True:
				share_id = new_share_id()
				rows = db.run(
					"insert into eng_draw_shares (id, document, created_by, summary) "
					"values (:id, :document, :owner, :summary) on conflict (id) do nothing returning created_at",
					id=share_id,
					document=document,
					owner=owner,
					summary=text,
				)
				if rows:
					return share_id, utc_text(rows[0][0])

	def read_share(self, share_id):
		"""(document text, creation time, time it was last saved over or None, who saved it) or None."""
		if not SHARE_ID_RE.match(share_id or ""):
			return None
		with self._connection() as db:
			rows = db.run(
				"select document, created_at, updated_at, created_by from eng_draw_shares where id = :id", id=share_id
			)
		if not rows:
			return None
		document, created, updated, owner = rows[0]
		return document, utc_text(created), optional_utc_text(updated), owner

	def list_shares(self, owner):
		"""The shares owner saved, last saved first: [{id, created, updated, summary}]."""
		with self._connection() as db:
			# The document is read only for a share without a stored summary.
			rows = db.run(
				"select id, created_at, updated_at, summary, case when summary is null then document end "
				"from eng_draw_shares where created_by = :owner order by coalesce(updated_at, created_at) desc, id",
				owner=owner,
			)
		return [
			{
				"id": share_id,
				"created": utc_text(created),
				"updated": optional_utc_text(updated),
				"summary": read_summary(summary, document),
			}
			for share_id, created, updated, summary, document in rows
		]

	def list_all_shares(self):
		"""Every share, last saved first, for the owners of the app: [{id, created, updated, owner, summary, bytes}]."""
		with self._connection() as db:
			rows = db.run(
				"select id, created_at, updated_at, created_by, summary, octet_length(document), "
				"case when summary is null then document end from eng_draw_shares "
				"order by coalesce(updated_at, created_at) desc, id"
			)
		return [
			{
				"id": share_id,
				"created": utc_text(created),
				"updated": optional_utc_text(updated),
				"owner": owner,
				"summary": read_summary(summary, document),
				"bytes": size,
			}
			for share_id, created, updated, owner, summary, size, document in rows
		]

	@contextmanager
	def _transaction(self):
		with self._connection() as db:
			db.run("start transaction")
			try:
				yield db
				db.run("commit")
			except BaseException:
				db.run("rollback")
				raise

	def rename_share(self, share_id, owner, design_name):
		"""('renamed', summary), ('missing', None), or ('not-yours', None). Only the person who saved it renames it."""
		if not SHARE_ID_RE.match(share_id or ""):
			return "missing", None
		with self._transaction() as db:
			# The row stays locked until the new text is written, so two renames do not mix.
			rows = db.run("select created_by, document from eng_draw_shares where id = :id for update", id=share_id)
			if not rows:
				return "missing", None
			if owner is None or rows[0][0] != owner:
				return "not-yours", None
			document, summary = renamed_document(rows[0][1], design_name)
			db.run(
				"update eng_draw_shares set document = :document, summary = :summary where id = :id",
				id=share_id,
				document=document,
				summary=json.dumps(summary),
			)
		return "renamed", summary

	def update_share(self, share_id, owner, document, summary):
		"""Saves a new document over a share: ('updated', creation time, update time), ('missing', None, None), or
		('not-yours', None, None)."""
		if not SHARE_ID_RE.match(share_id or ""):
			return "missing", None, None
		with self._transaction() as db:
			rows = db.run("select created_by from eng_draw_shares where id = :id for update", id=share_id)
			if not rows:
				return "missing", None, None
			if not may_save_over(rows[0][0], owner):
				return "not-yours", None, None
			rows = db.run(
				"update eng_draw_shares set document = :document, summary = :summary, updated_at = now() "
				"where id = :id returning created_at, updated_at",
				id=share_id,
				document=document,
				summary=json.dumps(summary),
			)
		return "updated", utc_text(rows[0][0]), utc_text(rows[0][1])

	def delete_share(self, share_id, owner, any_owner=False):
		"""'deleted', 'missing', or 'not-yours'. any_owner lets an owner of the app delete any share."""
		if not SHARE_ID_RE.match(share_id or ""):
			return "missing"
		with self._connection() as db:
			if any_owner:
				deleted = db.run("delete from eng_draw_shares where id = :id returning id", id=share_id)
			elif owner is None:
				deleted = []
			else:
				deleted = db.run(
					"delete from eng_draw_shares where id = :id and created_by = :owner returning id",
					id=share_id,
					owner=owner,
				)
			if deleted:
				return "deleted"
			exists = db.run("select 1 from eng_draw_shares where id = :id", id=share_id)
		return "not-yours" if exists else "missing"


def utc_text(moment):
	return moment.astimezone(timezone.utc).isoformat(timespec="seconds")


def optional_utc_text(moment):
	return utc_text(moment) if moment is not None else None


def open_store(share_dir=None, environ=None):
	"""The configured store, or None when sharing is not set up."""
	environ = os.environ if environ is None else environ
	if share_dir:
		return DirectoryStore(share_dir)
	names = ("PG_HOST", "PG_USER", "PG_PASSWORD", "PG_DATABASE")
	if not all(environ.get(name) for name in names):
		return None
	hosts = [host.strip() for host in environ["PG_HOST"].split(",") if host.strip()]
	return PostgresStore(
		hosts=hosts,
		port=int(environ.get("PG_PORT") or 5432),
		user=environ["PG_USER"],
		password=environ["PG_PASSWORD"],
		database=environ["PG_DATABASE"],
		sslmode=environ.get("PG_SSLMODE") or "prefer",
	)
