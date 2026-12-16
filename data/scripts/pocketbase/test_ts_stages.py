#!/usr/bin/env python3
"""VW182: check the TS flags and stages on throwaway PocketBase at 127.0.0.1:8093."""

import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile

from test_reader_pins import Server, fixture


fixture.MIGRATION = "1793300025_v2_ts_stages.js"
FLAGS = "/api/collections/book_flags/records"
STAGES = "/api/collections/reader_page_stages/records"
TS = ("ts0", "ts1", "ts2")
STAGE = {"page_id": "fixture-book/p001", "stage": "ed0", "run_id": "fixture-run",
         "rows": [{"key": "a", "text": "Example"}], "extras": []}


def run(root, check):
    fixture.copy_migrations(root / "pb_migrations", skip=(fixture.MIGRATION,))
    shutil.copytree(Path(fixture.HERE) / "pb_hooks", root / "pb_hooks")
    server = Server(root)

    def command(*args, stdin=None):
        return subprocess.run([fixture.pb_binary(), *args, *server.args()], cwd=root,
                              input=stdin, capture_output=True, text=True, timeout=120)

    version = command("--version")
    check("PocketBase 0.39.10", version.returncode == 0 and version.stdout.strip().endswith("0.39.10"))
    check("older migrations apply", command("migrate", "up").returncode == 0)
    before = fixture.snapshot_db(root)
    address, password = "@".join(("super", "example.test")), secrets.token_urlsafe(18)
    if command("superuser", "upsert", address, password).returncode:
        raise RuntimeError("Fixture superuser setup failed.")
    js, ok, denied = fixture.js, fixture.is_ok, fixture.is_denied

    def sign_in_super():
        code, record = js("POST", "/api/collections/_superusers/auth-with-password",
                          {"identity": address, "password": password})
        if code != 200:
            raise RuntimeError("Fixture superuser sign-in failed.")
        return record["token"]

    try:
        server.start()
        su = sign_in_super()
        code, ed = js("POST", STAGES, STAGE, token=su)
        check("seed ED stage before migration", ok(code))
        code, flags = js("POST", FLAGS, {"book": "fixture-book", "ed0": True}, token=su)
        check("seed old flags before migration", ok(code))
    finally:
        server.stop()
    ep, fp = f"{STAGES}/{ed['id']}", f"{FLAGS}/{flags['id']}"
    before_ed = fixture.db_rows(root, "SELECT * FROM reader_page_stages")
    source = Path(fixture.V2_MIGRATIONS) / fixture.MIGRATION
    check("new migration file exists", source.is_file())
    if not source.is_file():
        return
    shutil.copy2(source, root / "pb_migrations" / fixture.MIGRATION)

    def up():
        result = command("migrate", "up")
        return result.returncode == 0 and "Applied " + fixture.MIGRATION in result.stdout + result.stderr

    check("new migration applies", up())
    after = fixture.snapshot_db(root)
    check("migration does not change ED record", before_ed == fixture.db_rows(root, "SELECT * FROM reader_page_stages"))
    check("all other collections stay unchanged", set(before) == set(after) and all(
        before[name] == after[name] for name in before if name not in {"book_flags", "reader_page_stages"}))
    old_flags, old_stages = (json.loads(before[name]) for name in ("book_flags", "reader_page_stages"))
    new_flags, new_stages = (json.loads(after[name]) for name in ("book_flags", "reader_page_stages"))
    check("rules and indexes stay unchanged", all(a[:6] == b[:6] and a[7:] == b[7:]
          for a, b in ((old_flags, new_flags), (old_stages, new_stages))))
    check("only three bool fields added to flags", [f for f in new_flags[6] if f["name"] not in TS] == old_flags[6]
          and [f["name"] for f in new_flags[6] if f["name"] in TS and f["type"] == "bool"] == list(TS))
    for field in old_stages[6]:
        if field["name"] == "stage":
            field["values"] += list(TS)
    check("only three select values added to stages", new_stages[6] == old_stages[6])
    fixture.forget_migration(root)
    check("second application changes no schema or ED records", up() and fixture.snapshot_db(root) == after
          and fixture.db_rows(root, "SELECT * FROM reader_page_stages") == before_ed)

    try:
        server.start()
        su = sign_in_super()
        code, old = js("GET", fp, token=su)
        check("old flag record has three false TS flags and keeps ED_0", ok(code) and all(old.get(k) is False for k in TS)
              and old.get("ed0") is True)
        check("old ED_0 record remains readable and unchanged", js("GET", ep, token=su) == (200, ed))
        ts_records = []
        for stage in ("ed1", "ed2", *TS):
            code, record = js("POST", STAGES, {**STAGE, "stage": stage}, token=su)
            check("stage accepts " + stage, ok(code) and record.get("stage") == stage)
            if stage in TS and ok(code):
                ts_records.append(record["id"])
        check("stage refuses unknown value", denied(js("POST", STAGES, {**STAGE, "stage": "ts3"}, token=su)[0]))
        check("stage refuses duplicate page and stage", denied(js("POST", STAGES, {**STAGE, "stage": "ts0"}, token=su)[0]))

        tokens, users = {}, {}
        for name in ("reader", "translator", "admin"):
            mail, pw = "@".join((name, "example.test")), secrets.token_urlsafe(18)
            users[name] = fixture.pb_users.add_user(fixture.BASE, su, mail, name, pw, name=name)["id"]
            code, tokens[name] = fixture.sign_in(mail, pw)
            if code != 200:
                raise RuntimeError("Fixture user sign-in failed.")
        key = fixture.new_key()
        check("Admin can add a view link", ok(js("POST", "/api/collections/view_links/records", {
              "name": "Fixture Reader link", "key": key, "created_by": users["admin"]}, token=tokens["admin"])[0]))
        for name, token, link in [(name, token, None) for name, token in tokens.items()] + [("visitor", None, None), ("view link", None, key)]:
            auth = {"token": token, "key": link}
            check(name + " list access", all((status == 200 and bool(rows)) == (name != "visitor")
                  for status, rows in (fixture.listing(name=col, **auth) for col in ("book_flags", "reader_page_stages"))))
            check(name + " cannot write a stage", all(denied(js(method, path, body, **auth)[0]) for method, path, body in (
                  ("POST", STAGES, {**STAGE, "page_id": "fixture-book/p002"}), ("PATCH", ep, {"rows": []}), ("DELETE", ep, None))))
            if name != "admin":
                check(name + " cannot write flags", all(denied(js(method, path, body, **auth)[0]) for method, path, body in (
                      ("POST", FLAGS, {"book": "other", "ts0": True}), ("PATCH", fp, {"ts0": True}), ("DELETE", fp, None))))
        check("Admin may create, patch and delete flags", all(ok(code) for code in (
              js("POST", FLAGS, {"book": "other", "ts1": True}, token=tokens["admin"])[0],
              js("PATCH", fp, {"ts1": True}, token=tokens["admin"])[0])))
        code, other = js("POST", FLAGS, {"book": "default-flags"}, token=tokens["admin"])
        check("new flags default false, Admin can delete the record", ok(code) and all(other.get(k) is False for k in TS)
              and ok(js("DELETE", f"{FLAGS}/{other['id']}", token=tokens["admin"])[0]))
        check("Admin clears active flag before stage guard check", ok(js("PATCH", fp, {"ts1": False}, token=tokens["admin"])[0]))
        status, records = fixture.listing(name="book_flags", token=su)
        for record in records:
            if record.get("book") == "other":
                js("DELETE", f"{FLAGS}/{record['id']}", token=su)
    finally:
        server.stop()

    def down():
        return command("migrate", "down", "1", stdin="y\n").returncode == 0

    check("down keeps schema and records when a TS stage exists", down() and fixture.snapshot_db(root) == after
          and fixture.db_rows(root, "SELECT COUNT(*) FROM reader_page_stages WHERE stage IN ('ts0','ts1','ts2')") == [(3,)])
    check("reapply after guarded down is safe", up() and fixture.snapshot_db(root) == after)
    try:
        server.start()
        su = sign_in_super()
        check("superuser can patch and delete TS stages", bool(ts_records) and ok(js(
              "PATCH", f"{STAGES}/{ts_records[0]}", {"rows": [{"key": "a", "text": "題", "part": "block_title"}]}, token=su)[0])
              and all(ok(js("DELETE", f"{STAGES}/{record_id}", token=su)[0]) for record_id in ts_records))
        check("Admin sets a TS flag with no TS stages", ok(js("PATCH", fp, {"ts2": True}, token=tokens["admin"])[0]))
    finally:
        server.stop()
    check("down keeps schema when only a TS flag is active", down() and fixture.snapshot_db(root) == after
          and fixture.db_rows(root, "SELECT ts2 FROM book_flags WHERE book='fixture-book'") == [(1,)])
    check("reapply after flag guard is safe", up() and fixture.snapshot_db(root) == after)
    try:
        server.start()
        check("Admin clears final TS flag", ok(js("PATCH", fp, {"ts2": False}, token=tokens["admin"])[0]))
    finally:
        server.stop()
    check("down removes only TS additions when no TS record or flag remains", down() and fixture.snapshot_db(root) == before
          and fixture.db_rows(root, "SELECT * FROM reader_page_stages WHERE stage='ed0'") == before_ed)


def main():
    temp = Path(os.environ["TMPDIR"]).resolve()
    if temp != Path(os.environ["VW182_UNIT"]).resolve() / "tmp" or temp.parent.name != "VW182":
        raise SystemExit("Set TMPDIR to the VW182 unit tmp folder.")
    output = fixture.Results()
    with tempfile.TemporaryDirectory(dir=temp, prefix="vw182-pb-8093-") as folder:
        try:
            run(Path(folder), output.check)
        except Exception as error:
            output.check("fixture completes", False, type(error).__name__)
    print(f"{output.passed} passed, {output.failed} failed")
    return bool(output.failed)


if __name__ == "__main__":
    raise SystemExit(main())
