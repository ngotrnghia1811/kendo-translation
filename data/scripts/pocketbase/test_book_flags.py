#!/usr/bin/env python3
"""VW175: check both collections on a throwaway PocketBase at 127.0.0.1:8093."""

import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile

from test_reader_pins import Server, fixture


fixture.MIGRATION = "1793300023_v2_book_flags_stages.js"
FLAGS = "/api/collections/book_flags/records"
STAGES = "/api/collections/reader_page_stages/records"
KEYS = ("ed0", "ed1", "ed2", "ed3", "placeholder", "image", "human")


def setup(root):
    fixture.copy_migrations(root / "pb_migrations", skip=(fixture.MIGRATION, "1793300025_v2_ts_stages.js"))
    shutil.copytree(Path(fixture.HERE) / "pb_hooks", root / "pb_hooks")
    server = Server(root)

    def command(*args, stdin=None):
        return subprocess.run([fixture.pb_binary(), *args, *server.args()], cwd=root,
                              input=stdin, capture_output=True, text=True, timeout=120)

    if command("migrate", "up").returncode:
        raise RuntimeError("Earlier migrations failed.")
    before = fixture.snapshot_db(root)
    shutil.copy2(Path(fixture.V2_MIGRATIONS) / fixture.MIGRATION, root / "pb_migrations" / fixture.MIGRATION)

    def apply():
        result = command("migrate", "up")
        return result.returncode == 0 and "Applied " + fixture.MIGRATION in result.stdout + result.stderr

    return server, command, before, apply


def run(root, check):
    server, command, before, apply = setup(root)
    check("new migration applies", apply())
    after = fixture.snapshot_db(root)
    check("only the two collections are new", set(after) - set(before) == {"reader_page_stages", "book_flags"}
          and all(after.get(name) == old for name, old in before.items()))
    flags, stages = (json.loads(after[name]) for name in ("book_flags", "reader_page_stages"))
    ff, sf = ({f["name"]: f for f in schema[6]} for schema in (flags, stages))
    read_rules = fixture.rules_db(root, "reader_pages")[:2]
    check("read rules match the Reader pages", tuple(flags[1:3]) == tuple(stages[1:3]) == read_rules)
    check("Admin-only flags and superuser-only stages", flags[3:6] == [fixture.ADMIN] * 3 and stages[3:6] == [None] * 3)
    check("flag fields and index", ff["book"]["required"] and ff["book"]["max"] == 200
          and all(ff[k]["type"] == "bool" for k in KEYS) and ff["updated_by"]["type"] == "relation"
          and len(flags[7]) == 1 and "UNIQUE" in flags[7][0])
    check("stage fields and indexes", sf["page_id"]["required"] and sf["run_id"]["required"]
          and sf["stage"]["required"] and sf["stage"]["values"] == list(KEYS[:3])
          and sf["stage"]["maxSelect"] == 1 and all(sf[k]["maxSize"] == 5242880 for k in ("rows", "extras"))
          and len(stages[7]) == 2 and any("UNIQUE" in sql for sql in stages[7]))
    fixture.forget_migration(root)
    check("second application changes no schema", apply() and fixture.snapshot_db(root) == after)

    js, ok, denied = fixture.js, fixture.is_ok, fixture.is_denied
    email, password = "@".join(("super", "example.test")), secrets.token_urlsafe(18)
    if command("superuser", "upsert", email, password).returncode:
        raise RuntimeError("Fixture superuser setup failed.")
    try:
        server.start()
        code, rec = js("POST", "/api/collections/_superusers/auth-with-password", {"identity": email, "password": password})
        if code != 200:
            raise RuntimeError("Fixture superuser sign-in failed.")
        su = rec["token"]
        tokens, users = {}, {}
        for name, role in (("reader", "reader"), ("translator", "translator"), ("admin", "admin"), ("pending", "reader")):
            email, pw = name + "@example.test", secrets.token_urlsafe(18)
            users[name] = fixture.pb_users.add_user(fixture.BASE, su, email, role, pw, name=name)["id"]
            if name == "pending":
                fixture.pb_users.update_user(fixture.BASE, su, email, {"approved": False})
            code, tokens[name] = fixture.sign_in(email, pw)
            if code != 200:
                raise RuntimeError("Fixture sign-in failed.")
        admin = tokens["admin"]
        key = fixture.new_key()
        check("Admin adds a view link", ok(js("POST", "/api/collections/view_links/records",
              {"name": "Fixture Reader link", "key": key, "created_by": users["admin"]}, token=admin)[0]))
        fb = {"book": "fixture-book", "ed0": True, "updated_by": users["admin"]}
        sb = {"page_id": "fixture-book/p001", "stage": "ed0", "run_id": "fixture-run", "rows": [{"key": "a", "text": "Example"}], "extras": []}
        code, f = js("POST", FLAGS, fb, token=admin)
        check("Admin creates flags with relation and dates", ok(code) and f.get("updated_by") == users["admin"] and f.get("created") and f.get("updated"))
        code, s = js("POST", STAGES, sb, token=su)
        check("superuser creates a stage with dates", ok(code) and s.get("stage") == "ed0" and s.get("created") and s.get("updated"))
        fp, sp = FLAGS + "/" + f["id"], STAGES + "/" + s["id"]
        check("unique flag book and page-stage pair", denied(js("POST", FLAGS, fb, token=admin)[0]) and denied(js("POST", STAGES, sb, token=su)[0]))
        check("the same page can have another stage", ok(js("POST", STAGES, {**sb, "stage": "ed1"}, token=su)[0]))
        check("ED_3 is not a stage record", denied(js("POST", STAGES, {**sb, "stage": "ed3"}, token=su)[0]))
        for name, token, k in (("Reader", tokens["reader"], None), ("translator", tokens["translator"], None),
                               ("Admin", admin, None), ("view link", None, key), ("visitor", None, None),
                               ("pending Reader", tokens["pending"], None), ("wrong link", None, fixture.new_key())):
            may_read = name in ("Reader", "translator", "Admin", "view link")
            auth = {"token": token, "key": k}
            listed = [fixture.listing(name=col, **auth) for col in ("book_flags", "reader_page_stages")]
            check(name + " list rule", all((status == 200 and bool(rows)) == may_read for status, rows in listed))
            check(name + " view rule", all((js("GET", path, **auth)[0] == 200) == may_read for path in (fp, sp)))
            check(name + " cannot create, update or delete stages", all(denied(js(method, path, body, **auth)[0])
                  for method, path, body in (("POST", STAGES, {**sb, "page_id": "fixture-book/p002"}), ("PATCH", sp, {"rows": []}), ("DELETE", sp, None))))
            if name != "Admin":
                check(name + " cannot create, update or delete flags", all(denied(js(method, path, body, **auth)[0])
                      for method, path, body in (("POST", FLAGS, {**fb, "book": "other"}), ("PATCH", fp, {"ed1": True}), ("DELETE", fp, None))))
        check("Admin patches flags", ok(js("PATCH", fp, {"ed1": True}, token=admin)[0]))
        code, disposable = js("POST", FLAGS, {**fb, "book": "remove-this"}, token=admin)
        check("Admin deletes flags", ok(code) and ok(js("DELETE", FLAGS + "/" + disposable["id"], token=admin)[0]))
        code, disposable = js("POST", STAGES, {**sb, "stage": "ed2"}, token=su)
        check("superuser patches and deletes stages", ok(js("PATCH", sp, {"extras": [{"kind": "line_caption"}]}, token=su)[0])
              and ok(code) and ok(js("DELETE", STAGES + "/" + disposable["id"], token=su)[0]))
    finally:
        server.stop()

    check("down keeps populated collections", command("migrate", "down", "1", stdin="y\n").returncode == 0
          and fixture.snapshot_db(root) == after and fixture.db_rows(root, "SELECT ed1 FROM book_flags") == [(1,)]
          and len(fixture.db_rows(root, "SELECT stage FROM reader_page_stages")) == 2)
    with tempfile.TemporaryDirectory(dir=root, prefix="empty-") as empty:
        _, remove, old, install = setup(Path(empty))
        check("down removes both empty collections", install() and remove("migrate", "down", "1", stdin="y\n").returncode == 0
              and fixture.snapshot_db(empty) == old)


def main():
    temp = Path(os.environ["TMPDIR"]).resolve()
    if not temp.is_absolute() or temp.is_relative_to("/private/tmp") or temp.parent.name != "VW175":
        raise SystemExit("Set TMPDIR to the VW175 unit tmp folder.")
    output = fixture.Results()
    with tempfile.TemporaryDirectory(dir=temp, prefix="vw175-pb-8093-") as folder:
        try:
            run(Path(folder), output.check)
        except Exception as error:
            output.check("fixture completes", False, type(error).__name__)
    print(f"{output.passed} passed, {output.failed} failed")
    return bool(output.failed)


if __name__ == "__main__":
    raise SystemExit(main())
