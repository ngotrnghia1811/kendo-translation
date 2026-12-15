#!/usr/bin/env python3
"""VW176: check book status on a throwaway PocketBase at port 8093."""

import json
import os
from pathlib import Path
from secrets import token_urlsafe
import shutil
import subprocess
import tempfile

from test_reader_pins import Server, fixture

fixture.MIGRATION = "1793300024_v2_book_status.js"
COL = "book_status"
RECORDS = f"/api/collections/{COL}/records"


def setup(root):
    fixture.copy_migrations(root / "pb_migrations", skip=(fixture.MIGRATION,))
    shutil.copytree(Path(fixture.HERE) / "pb_hooks", root / "pb_hooks")
    server = Server(root)

    def run(*args, stdin=None):
        return subprocess.run([fixture.pb_binary(), *args, *server.args()], cwd=root,
                              input=stdin, capture_output=True, text=True, timeout=120)

    if run("migrate", "up").returncode:
        raise RuntimeError("Earlier migrations did not apply.")
    before = fixture.snapshot_db(root)
    shutil.copy2(Path(fixture.V2_MIGRATIONS) / fixture.MIGRATION, root / "pb_migrations" / fixture.MIGRATION)
    return server, run, before


def test(root, check):
    server, run, before = setup(root)
    applied = run("migrate", "up")
    check("apply after earlier migrations", applied.returncode == 0 and f"Applied {fixture.MIGRATION}" in applied.stdout + applied.stderr)
    after = fixture.snapshot_db(root)
    check("only book_status is new", set(after) - set(before) == {COL} and all(after.get(k) == v for k, v in before.items()))
    schema = json.loads(after[COL])
    fields = {f["name"]: f for f in schema[6]}
    check("text fields have limits", all(fields[n]["type"] == "text" and fields[n]["max"] > 0 for n in
          ("book", "snapshot_utc", "group", "label", "symbol", "progress", "page_time")))
    check("required fields and unique book index", fields["book"]["required"] and fields["snapshot_utc"]["required"]
          and any("UNIQUE" in sql and "(book)" in sql for sql in schema[7]))
    check("number and date fields", all(fields[n]["type"] == "number" for n in ("pages_done", "pages_total"))
          and all(fields[n]["type"] == "autodate" for n in ("created", "updated")))
    check("JSON fields have explicit limits", all(fields[n]["type"] == "json" and fields[n]["maxSize"] == 1048576 for n in ("last_error", "runs")))
    check("only Admins read and only superusers write", schema[1:6] == [fixture.ADMIN, fixture.ADMIN, None, None, None])
    fixture.forget_migration(root)
    check("second application keeps the schema", run("migrate", "up").returncode == 0 and fixture.snapshot_db(root) == after)

    email, password = "@".join(("fixture", "example.test")), token_urlsafe(18)
    if run("superuser", "upsert", email, password).returncode:
        raise RuntimeError("Test account setup failed.")
    js, ok, denied = fixture.js, fixture.is_ok, fixture.is_denied
    try:
        server.start()
        code, auth = js("POST", "/api/collections/_superusers/auth-with-password", {"identity": email, "password": password})
        if not ok(code):
            raise RuntimeError("Test sign-in failed.")
        su = auth["token"]
        tokens = {}
        for role in ("reader", "translator", "admin"):
            address, pw = "@".join((role, "example.test")), token_urlsafe(18)
            user = fixture.pb_users.add_user(fixture.BASE, su, address, role, pw, name=role)
            code, tokens[role] = fixture.sign_in(address, pw)
            if not ok(code):
                raise RuntimeError("Test sign-in failed.")
            if role == "admin":
                admin = user["id"]
        key = fixture.new_key()
        check("valid view link exists", ok(js("POST", "/api/collections/view_links/records",
              {"name": "Fixture link", "key": key, "created_by": admin}, token=tokens["admin"])[0]))
        body = {"book": "example-book", "snapshot_utc": "2026-12-14T03:15:00.000Z", "group": "Completed",
                "pages_done": -1, "runs": [], "last_error": None}
        code, record = js("POST", RECORDS, body, token=su)
        check("superuser creates a record", ok(code) and record.get("created") and record.get("updated"))
        url = RECORDS + "/" + record["id"]
        check("duplicate book is refused", denied(js("POST", RECORDS, body, token=su)[0]))
        for who, token, link in [(r, t, None) for r, t in tokens.items()] + [("visitor", None, None), ("view link", None, key)]:
            auth = {"token": token, "key": link}
            code, rows = fixture.listing(name=COL, **auth)
            check(f"{who}: list rule", (ok(code) and bool(rows)) == (who == "admin"))
            check(f"{who}: view rule", ok(js("GET", url, **auth)[0]) == (who == "admin"))
            check(f"{who}: no write access", all(denied(js(method, dest, data, **auth)[0]) for method, dest, data in
                  (("POST", RECORDS, {**body, "book": "another"}), ("PATCH", url, {"pages_done": 1}), ("DELETE", url, None))))
        check("superuser updates the record", ok(js("PATCH", url, {"pages_done": 1}, token=su)[0]))
        code, extra = js("POST", RECORDS, {**body, "book": "disposable"}, token=su)
        check("superuser deletes a record", ok(code) and ok(js("DELETE", RECORDS + "/" + extra["id"], token=su)[0]))
    finally:
        server.stop()
    check("down keeps a populated collection", run("migrate", "down", "1", stdin="y\n").returncode == 0
          and fixture.snapshot_db(root) == after and fixture.db_rows(root, "SELECT pages_done FROM book_status") == [(1,)])
    with tempfile.TemporaryDirectory(dir=root, prefix="empty-") as folder:
        empty = Path(folder)
        _, command, original = setup(empty)
        check("down removes the empty collection", command("migrate", "up").returncode == 0
              and command("migrate", "down", "1", stdin="y\n").returncode == 0 and fixture.snapshot_db(empty) == original)


if __name__ == "__main__":
    temp = Path(os.environ["TMPDIR"]).resolve()
    if temp.name != "tmp" or temp.parent.name != "VW176" or temp.is_relative_to("/private/tmp"):
        raise SystemExit("Set TMPDIR to the VW176 unit tmp folder.")
    results = fixture.Results()
    with tempfile.TemporaryDirectory(dir=temp, prefix="vw176-pb-8093-") as folder:
        try:
            test(Path(folder), results.check)
        except Exception as error:
            results.check("fixture completes", False, type(error).__name__)
    print(f"{results.passed} passed, {results.failed} failed")
    raise SystemExit(bool(results.failed))
