#!/usr/bin/env python3
"""Test the VW152 migration on throwaway PocketBase data at 127.0.0.1:8093."""

import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import urllib.request

import test_dictionary as fixture


fixture.PORT = 8093
fixture.BASE = "http://127.0.0.1:8093"
fixture.MIGRATION = "1793300020_v2_reader_pins.js"
PINS = "/api/collections/reader_pins/records"
SETTINGS = "/api/collections/user_settings/records"
OWN = fixture.READ_OK + " && user = @request.auth.id"
CREATE = fixture.READ_OK + " && @request.body.user = @request.auth.id"
urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))


class Server(fixture.Server):
    def args(self):
        return super().args() + ["--hooksDir=" + str(Path(self.data).parent / "pb_hooks")]


def run(root, check):
    fixture.copy_migrations(root / "pb_migrations", skip=(fixture.MIGRATION,))
    shutil.copytree(Path(fixture.HERE) / "pb_hooks", root / "pb_hooks")
    server = Server(root)
    password = secrets.token_urlsafe(18)
    email = "super@example.test"

    def command(*args, stdin=None):
        return subprocess.run([fixture.pb_binary(), *args, *server.args()], cwd=root, input=stdin, capture_output=True, text=True, timeout=120)

    def apply():
        result = command("migrate", "up")
        return result.returncode == 0 and "Applied " + fixture.MIGRATION in result.stdout + result.stderr

    if command("superuser", "upsert", email, password).returncode:
        raise RuntimeError("Fixture superuser setup failed.")
    before_result = command("migrate", "up")
    before = fixture.snapshot_db(root)
    check("earlier migrations create the existing settings collection", before_result.returncode == 0 and "user_settings" in before and "reader_pins" not in before)
    shutil.copy2(Path(fixture.V2_MIGRATIONS) / fixture.MIGRATION, root / "pb_migrations" / fixture.MIGRATION)
    check("new migration applies to the existing fixture", apply())
    after = fixture.snapshot_db(root)
    check("only reader_pins and user_settings change", set(after) - set(before) == {"reader_pins"} and {name for name in before if before[name] != after.get(name)} == {"user_settings"})
    old = json.loads(before["user_settings"])
    new = json.loads(after["user_settings"])
    check("settings rules, indexes and older fields stay the same", old[:6] == new[:6] and old[7] == new[7] and old[6] == [f for f in new[6] if f["name"] != "book_sort"])

    js = fixture.js
    denied = fixture.is_denied
    ok = fixture.is_ok
    try:
        server.start()
        status, response = js("POST", "/api/collections/_superusers/auth-with-password", {"identity": email, "password": password})
        if status != 200:
            raise RuntimeError("Fixture superuser sign-in failed.")
        su = response["token"]
        users, tokens = {}, {}
        for name, role in [("readerone", "reader"), ("readertwo", "reader"), ("pending", "reader"), ("trans", "translator"), ("admin", "admin")]:
            address = name + "@example.test"
            pw = secrets.token_urlsafe(18)
            user = fixture.pb_users.add_user(fixture.BASE, su, address, role, pw, name=name)
            if name == "pending":
                fixture.pb_users.update_user(fixture.BASE, su, address, {"approved": False})
            status, tokens[name] = fixture.sign_in(address, pw)
            if status != 200:
                raise RuntimeError("Fixture account sign-in failed.")
            users[name] = user["id"]
        a, b = tokens["readerone"], tokens["readertwo"]
        u, v = users["readerone"], users["readertwo"]
        code, col = js("GET", "/api/collections/reader_pins", token=su)
        check("installed pins enforce all five rules", code == 200 and [col.get(k) for k in ("listRule", "viewRule", "createRule", "updateRule", "deleteRule")] == [OWN, OWN, CREATE, None, OWN])
        item = {"user": u, "item_id": "paper-map"}
        code, pin = js("POST", PINS, item, token=a)
        check("approved reader creates a pin with both dates", ok(code) and pin.get("user") == u and bool(pin.get("created")) and bool(pin.get("updated")))
        p = PINS + "/" + pin["id"]
        check("the same book cannot be pinned twice by the same account", denied(js("POST", PINS, item, token=a)[0]))
        code, other_pin = js("POST", PINS, {**item, "user": v}, token=b)
        check("another account can pin the same book", ok(code) and other_pin.get("user") == v)
        code, data = js("GET", PINS, token=a)
        check("the list contains only the current account pin", code == 200 and [row["id"] for row in data.get("items", [])] == [pin["id"]])
        check("only the owner can view a pin", js("GET", p, token=a)[0] == 200 and denied(js("GET", p, token=b)[0]))
        check("another account cannot create or delete an owner pin", denied(js("POST", PINS, {**item, "item_id": "other"}, token=b)[0]) and denied(js("DELETE", p, token=b)[0]))
        check("a pin does not support updates", denied(js("PATCH", p, {"item_id": "another"}, token=a)[0]))
        check("an invalid book ID cannot be saved", denied(js("POST", PINS, {**item, "item_id": "../paper-map"}, token=a)[0]))
        for name, token, key in [("signed-out person", None, None), ("link visitor", None, fixture.new_key()), ("pending reader", tokens["pending"], None)]:
            status, data = js("GET", PINS, token=token, key=key)
            check(name + " lists no pins and cannot create a pin", (denied(status) or (status == 200 and not data.get("items"))) and denied(js("POST", PINS, {"user": users["pending"], "item_id": "paper-clock"}, token=token, key=key)[0]))
        for name in ("trans", "admin"):
            token = tokens[name]
            code, row = js("POST", PINS, {"user": users[name], "item_id": "paper-map"}, token=token)
            check(name + " can create and delete their own pin", ok(code) and ok(js("DELETE", PINS + "/" + row["id"], token=token)[0]))
        check("owner can delete their own pin", ok(js("DELETE", p, token=a)[0]) and denied(js("GET", p, token=a)[0]))
        code, saved = js("POST", SETTINGS, {"user": u, "theme": "dark", "panes": {"pane": True}}, token=a)
        check("existing settings accept an empty sort", ok(code) and saved.get("book_sort") == "")
        s = SETTINGS + "/" + saved["id"]
        code, saved = js("PATCH", s, {"book_sort": "translated"}, token=a)
        check("sort save keeps the theme and panes", ok(code) and saved.get("book_sort") == "translated" and saved.get("theme") == "dark" and saved.get("panes") == {"pane": True})
        check("invalid sort and another account cannot change settings", denied(js("PATCH", s, {"book_sort": "bad"}, token=a)[0]) and denied(js("PATCH", s, {"book_sort": "title"}, token=b)[0]))
    finally:
        server.stop()

    fixture.forget_migration(root)
    second = apply()
    check("the migration can run twice without a schema change", second and fixture.snapshot_db(root) == after)
    down = command("migrate", "down", "1", stdin="y\n")
    check("down keeps saved pins and sorts", down.returncode == 0 and fixture.snapshot_db(root) == after and fixture.db_rows(root, "SELECT item_id FROM reader_pins") == [("paper-map",)] and fixture.db_rows(root, "SELECT book_sort FROM user_settings") == [("translated",)])
    check("migration can reapply after a down that keeps data", apply())
    with tempfile.TemporaryDirectory(dir=root, prefix="empty-") as empty:
        fixture.copy_migrations(Path(empty) / "pb_migrations")
        shutil.copytree(root / "pb_hooks", Path(empty) / "pb_hooks")
        empty_server = Server(empty)
        setup = subprocess.run([fixture.pb_binary(), "migrate", "up", *empty_server.args()], cwd=empty, capture_output=True, text=True, timeout=120)
        remove = subprocess.run([fixture.pb_binary(), "migrate", "down", "1", *empty_server.args()], cwd=empty, input="y\n", capture_output=True, text=True, timeout=120)
        check("down removes empty pins and the unused sort field", setup.returncode == 0 and "Applied " + fixture.MIGRATION in setup.stdout + setup.stderr and remove.returncode == 0 and fixture.snapshot_db(empty) == before)


def main():
    temp = os.environ.get("TMPDIR")
    if not temp or not Path(temp).is_absolute() or Path(temp).resolve().is_relative_to("/private/tmp"):
        raise SystemExit("Set TMPDIR to the unit folder.")
    output = fixture.Results()
    with tempfile.TemporaryDirectory(dir=temp, prefix="vw152-pb-8093-") as folder:
        try:
            run(Path(folder), output.check)
        except Exception as error:
            output.check("fixture completes", False, type(error).__name__)
    print(f"{output.passed} passed, {output.failed} failed")
    return bool(output.failed)


if __name__ == "__main__":
    raise SystemExit(main())
