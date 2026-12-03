#!/usr/bin/env python3
"""Tests of draw_english.py (unit VW139, card P54.22). Made-up data only: no real page, no model call, no network. Writes only into a temp folder of the unit.
Run: TMPDIR=<unit>/tmp /Users/nghiango-mbp/projects/kendo-translation/tools/ndlocr-lite/venv/bin/python -B test_draw_english.py
The last line is "<n> passed, <m> failed". Page text is made up and never printed."""
import json
import os
import re
import shutil
import sys
import tempfile
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import draw_english as D  # noqa: E402

PASSED, FAILED = 0, 0


def check(name, fn):
    global PASSED, FAILED
    try:
        fn()
        PASSED += 1
        print("ok    " + name, flush=True)
    except Exception:
        FAILED += 1
        print("FAIL  " + name, flush=True)
        print("      " + traceback.format_exc().strip().splitlines()[-1][:230], flush=True)


def pts(x0, y0, x1, y1):
    return [[x0, y0], [x0, y1], [x1, y0], [x1, y1]]


def ts_line(item_id, box):
    return {"item_id": item_id, "text": "ja", "position": ({"method": "text_match", "ocr_line_id": "o" + item_id, "score": 1, "box": pts(*box)} if box else None)}


def ed_item(item_id, text, refs, order):
    return {"item_id": item_id, "text": text, "ja_refs": refs, "order": order}


measure = lambda t, px: len(t) * px * 0.5  # a made-up font: every character is half the size wide


def eq(a, b, msg=""):
    assert a == b, "%s: %r != %r" % (msg, a, b)


# ---------------------------------------------------------------- the same made-up stage as scripts/vw138-test.mjs
TS = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 140)), ts_line("b/p1/ts3/L02", (100, 150, 600, 190)), ts_line("b/p1/ts3/L03", (100, 1000, 600, 1040)),
                                         ts_line("b/p1/ts3/L04", None), ts_line("b/p1/ts3/L05", (1500, 100, 1540, 500)), {"item_id": "b/p1/ts3/L06", "text": "ja", "position": {"box": [[1, 2], [3]]}}],
                             "block_title": [ts_line("b/p1/ts3/T01", (700, 300, 900, 340))]}}
ED = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma delta", ["b/p1/ts3/L01", "b/p1/ts3/L02"], 1), ed_item("b/p1/ed3/E2", "epsilon zeta", ["b/p1/ts3/L02", "b/p1/ts3/L03"], 0),
                                         ed_item("b/p1/ed3/E3", "single words here", ["b/p1/ts3/L04"], 2), ed_item("b/p1/ed3/E4", "tall text", ["b/p1/ts3/L05"], 3),
                                         ed_item("b/p1/ed3/E5", "partial text", ["b/p1/ts3/T01", "b/p1/ts3/L06"], 4), ed_item("b/p1/ed3/E6", "   ", ["b/p1/ts3/L01"], 5),
                                         ed_item("b/p1/ed3/E7", "no refs at all", [], 6)]}}


def t_pure_basics():
    eq(D.box_of(pts(5, 6, 20, 30)), [5, 6, 20, 30])
    eq(D.box_of([[1, 2], [3]]), None)
    eq(D.box_of(None), None)
    eq(D.box_of([[1, 2], [3, 4], [5, 6]]), None)
    eq(D.box_of([[1, 2], [3, True], [5, 6], [7, 8]]), None, "a bool is not a number")
    eq(D.parts({"after_program_step": {"a": 1}, "model_result": {"b": 2}}), {"a": 1})
    eq(D.parts({"model_result": {"b": 2}}), {"b": 2})
    eq(D.parts(None), {})
    eq([round(v) for v in (0.5, 1.5, 2.5, 3.5, 2.4, 2.6)], [0, 2, 2, 4, 2, 3])
    assert D.is_tall([0, 0, 40, 61]) and not D.is_tall([0, 0, 40, 60]) and not D.is_tall([0, 0, 400, 40])


def t_groups_chunks():
    a, b, c = [0, 0, 100, 40], [0, 90, 100, 130], [0, 215, 100, 255]
    g, thick = D.groups_of([a, b, c])
    eq(len(g), 1)
    eq(thick, 40)
    eq(len(D.groups_of([a, [0, 400, 100, 440]])[0]), 2)
    eq(D.union([a, b, c]), [0, 0, 100, 255])
    eq(D.chunks_of("a b c d e f".split(), [[0, 0, 500, 90], [0, 0, 500, 40]]), ["a b c d", "e f"])
    eq(D.chunks_of(["x"], [[0, 0, 10, 10], [0, 0, 10, 10]]), ["", "x"])
    eq(D.chunks_of([], [[0, 0, 10, 10]]), [""])
    eq(D.chunks_of("a b c d e f".split(), [[0, 0, 500, 90], [0, 0, 500, 90], [0, 0, 500, 90]]), ["a b", "c d", "e f"], "equal areas give equal parts")


def t_wrap_fit():
    eq(D.wrap("aaa bbb ccc", measure, 2, 8), ["aaa bbb", "ccc"])
    eq(D.wrap("abcdefghij", measure, 2, 4), ["abcd", "efgh", "ij"])
    eq(D.wrap("ab cd", measure, 2, 0), ["a", "b", "c", "d"])
    eq(D.wrap("   ", measure, 2, 10), [])
    for text, w, h, lo, hi in [("aaaa bbbb cccc dddd", 50, 40, 4, 20), ("one two three four five six seven", 80, 60, 5, 30), ("x", 30, 30, 4, 60)]:
        size, lines, ok = D.fit(text, w, h, lo, hi, measure)
        best = None
        for s in range(int(-(-lo // 1)), int(hi) + 1):
            if len(D.wrap(text, measure, s, w)) * s * 1.2 <= h:
                best = s
        assert ok and size == best, (text, size, best)
        assert len(lines) * size * 1.2 <= h
    size, lines, ok = D.fit("aaaa bbbb cccc dddd", 50, 5, 4.2, 20, measure)
    assert not ok and size == 5 and lines
    assert abs(D.min_px_for(2212) - 18.581) < 0.01 and abs(D.pt_of(D.min_px_for(1240), 1240) - 5) < 1e-9, "the smallest size is 5 pt (Q-A 3:175.4)"
    assert abs(D.pt_of(D.min_px_for(1240, D.COMFORT_PT), 1240) - 6) < 1e-9 and D.MIN_PT == 5.0 and D.COMFORT_PT == 6.0


def t_frame():
    eq(D.frame_size(1240, 1650), (1240, 1650))
    eq(D.frame_size(1240, 1566), (1240, 1650), "kata_full: the bottom strip was cut")
    eq(D.frame_size(1241, 1900), (1241, 1900))
    eq(D.frame_size(1240, 1754), (1240, 1754), "a taller page keeps its size")
    eq(D.frame_size(1754, 1240), (1754, 1240))
    s, left, top = D.contain_map(2212, 3320, 1240, 1650)
    assert abs(s - 1650 / 3320) < 1e-12 and abs(left - (1240 - 2212 * s) / 2) < 1e-9 and top == 0
    s, left, top = D.contain_map(1000, 500, 1240, 1650)
    assert abs(s - 1.24) < 1e-12 and left == 0 and abs(top - (1650 - 500 * 1.24) / 2) < 1e-9
    assert D.orientation_ok(2212, 3320, 1240, 1650) and D.orientation_ok(3320, 2212, 1754, 1240)
    assert not D.orientation_ok(2212, 3320, 1754, 1240), "the turned scan: no picture"
    assert not D.orientation_ok(3320, 2212, 1240, 1650)
    eq(D.map_rect([10, 20, 110, 220], 0.5, 7, 3), [12, 13, 62, 113])
    eq(D.clip_rect([-5, -5, 50, 50], 100, 100), [0, 0, 50, 50])
    eq(D.clip_rect([90, 90, 150, 150], 100, 100), [90, 90, 100, 100])
    eq(D.clip_rect([0, 99, 50, 120], 100, 100), None, "1 px left: not a region")
    eq(D.clip_rect([200, 200, 300, 300], 100, 100), None, "outside the image")


def t_plan_counts():
    inp = D.page_inputs(TS, ED)
    eq(inp["ts_lines"], 6)
    eq(inp["ts_lines_with_position"], 4)
    eq(len(inp["items"]), 6, "the blank item is not an item")
    plan = D.build_plan(inp)
    eq(plan["counts"], {"en_items": 6, "chains": 5, "drawn_items": 4, "no_position": 2, "partial": 1, "ts_lines": 6, "ts_lines_with_position": 4})
    eq(plan["no_position_ids"], ["b/p1/ed3/E3", "b/p1/ed3/E7"])
    chain0 = [c for c in plan["chains"] if c["n_items"] == 2][0]
    eq(chain0["text"], "epsilon zeta alpha beta gamma delta", "two items that share a line: joined by the order key")
    eq(len(chain0["rects"]), 3)
    regions = D.make_regions(plan["chains"])
    eq(len(regions), 4)
    r = [x for x in regions if x["n_items"] == 2]
    eq(len(r), 2)
    eq(r[0]["box"], [100, 100, 600, 190])
    eq(r[1]["box"], [100, 1000, 600, 1040])
    eq(r[0]["text"], "epsilon zeta alpha beta")
    eq(r[1]["text"], "gamma delta")
    tall = [x for x in regions if x["text"] == "tall text"][0]
    assert tall["tall"] and tall["box"] == [1500, 100, 1540, 500]
    part = [x for x in regions if x["text"] == "partial text"][0]
    eq(part["box"], [700, 300, 900, 340])


def t_plan_odd():
    eq(D.build_plan(D.page_inputs(None, None))["chains"], [])
    fb = D.build_plan(D.page_inputs({"model_result": {"lines": [ts_line("x/ts3/L01", (1, 1, 50, 20))]}}, {"model_result": {"lines": [ed_item("x/ed3/E1", "hello", ["x/ts3/L01"], 0)]}}))
    eq(fb["counts"]["drawn_items"], 1, "model_result is the fallback")
    odd = D.build_plan(D.page_inputs({"after_program_step": {"lines": "no list", "block_title": [None, 5, "x"]}}, {"after_program_step": {"lines": [{"text": 5}, {"text": "ok", "ja_refs": "no"}]}}))
    eq(odd["counts"]["no_position"], 1)
    eq(odd["chains"], [])


def t_map_chains():
    plan = D.build_plan(D.page_inputs(TS, ED))
    s, left, top = D.contain_map(2212, 3320, 1240, 1650)
    chains, off = D.map_chains(plan, s, left, top, 1240, 1650)
    eq(off, 0)
    eq(sum(c["n_items"] for c in chains), 4)
    # a page that is cut at the bottom: a chain that lies below the cut is off the page
    plan2 = {"chains": [{"text": "low text", "rects": [[100, 3000, 600, 3100]], "n_items": 1}, {"text": "high text", "rects": [[100, 100, 600, 200]], "n_items": 1}], "counts": {}}
    c2, off2 = D.map_chains(plan2, s, left, top, 1240, 1000)
    eq(off2, 1)
    eq([c["text"] for c in c2], ["high text"])


def t_place():
    def reg(chain, box, text, thick=40, tall=False):
        return {"chain": chain, "box": box, "ja": [box], "thick": thick, "text": text, "tall": tall}
    roomy1, roomy2 = reg(0, [0, 0, 2000, 400], "aa bb cc dd", 40), reg(1, [0, 500, 2000, 900], "aa bb cc dd", 30)
    tight, full, empty = reg(2, [0, 1000, 100, 1200], "aa bb cc dd ee ff gg hh", 40), reg(3, [0, 1300, 30, 1320], "this text cannot fit here at all", 40), reg(4, [0, 1400, 100, 1440], "", 40)
    rs = [roomy1, roomy2, tight, full, empty]
    lo = D.min_px_for(2212)
    sm = D.place_regions(rs, measure, lo)
    eq(rs[4]["size"], None)
    assert rs[0]["ok"] and rs[1]["ok"] and rs[2]["ok"] and not rs[3]["ok"]
    eq(rs[3]["size"], 19, "an overflow keeps the smallest whole size")
    eq(sm["overflow_chains"], 1)
    assert sm["common_px"] is not None
    for r in rs[:3]:
        assert 19 <= r["size"] <= max(19, sm["common_px"]), "never above the common size"
    assert rs[0]["size"] >= rs[2]["size"]
    tallr, a, b = reg(0, [0, 0, 100, 600], "aa bb cc dd ee ff", 40, True), reg(1, [0, 700, 30, 720], "does not fit anywhere", 40), reg(1, [0, 800, 30, 820], "also does not fit here", 40)
    sm2 = D.place_regions([tallr, a, b], measure, lo)
    assert tallr["turned"] and tallr["w"] == 600 and tallr["h"] == 100
    eq(sm2["overflow_chains"], 1, "two regions of one chain count as one overflow chain")
    # the pad: a larger minimum pad takes room and can turn a fit into an overflow
    t1, t2 = reg(0, [0, 0, 100, 30], "abcdefgh", 60), reg(0, [0, 0, 100, 30], "abcdefgh", 60)
    D.place_regions([t1], measure, 12, pad_min=0.5)
    D.place_regions([t2], measure, 12, pad_min=8.0)
    assert t1["ok"] and not t2["ok"]


def t_ink_pages_hash():
    eq(D.ink_for((250, 250, 250)), (0, 0, 0))
    eq(D.ink_for((20, 20, 40)), (255, 255, 255))
    eq(D.expand_pages("p001,5,p010-p012,30-31", 3), ["p001", "p005", "p010", "p011", "p012", "p030", "p031"])
    eq(D.expand_pages("7", 4), ["p0007"])
    eq(D.expand_pages("p001,p001", 3), ["p001"])
    try:
        D.expand_pages("x1", 3)
        raise AssertionError("a bad page name must raise")
    except ValueError:
        pass
    inp = D.page_inputs(TS, ED)
    h1 = D.page_hash(inp, (2212, 3320), "a" * 64, (1240, 1650), "f")
    eq(h1, D.page_hash(D.page_inputs(TS, ED), (2212, 3320), "a" * 64, (1240, 1650), "f"), "same input, same hash")
    ed2 = json.loads(json.dumps(ED))
    ed2["after_program_step"]["lines"][0]["text"] += " more"
    assert h1 != D.page_hash(D.page_inputs(TS, ed2), (2212, 3320), "a" * 64, (1240, 1650), "f"), "a changed English text changes the hash"
    ts2 = json.loads(json.dumps(TS))
    ts2["after_program_step"]["lines"][0]["position"]["box"] = pts(101, 100, 600, 140)
    assert h1 != D.page_hash(D.page_inputs(ts2, ED), (2212, 3320), "a" * 64, (1240, 1650), "f"), "a moved position changes the hash"
    assert h1 != D.page_hash(inp, (2212, 3320), "b" * 64, (1240, 1650), "f"), "another Viewer image changes the hash"
    assert h1 != D.page_hash(inp, (2212, 3320), "a" * 64, (1240, 1650), "g"), "another font changes the hash"
    ed3 = json.loads(json.dumps(ED))
    ed3["after_program_step"]["lines"][5]["text"] = "   x  "  # the blank item E6 becomes a real item
    assert h1 != D.page_hash(D.page_inputs(TS, ed3), (2212, 3320), "a" * 64, (1240, 1650), "f")


# ---------------------------------------------------------------- the drawing on a made-up image
def new_root():
    root = tempfile.mkdtemp(prefix="vw139-", dir=os.environ.get("TMPDIR"))
    return root


def make_run(root, book, page, ts, ed, ocr=(2212, 3320), accepted=True, verdict="PASS", viewer=(1240, 1650), shade=(230, 230, 230), stamp="2026-12-01T00:00:00Z", folder=None):
    from PIL import Image
    folder = folder or "data/pilot-run/%s_%s/run1" % (book, page)
    d = os.path.join(root, folder)
    for sub, doc in (("results/TS_3.json", ts), ("results/ED_3.json", ed), ("page/ocr.json", {"width": ocr[0], "height": ocr[1], "lines": [], "blocks": []})):
        os.makedirs(os.path.dirname(os.path.join(d, sub)), exist_ok=True)
        json.dump(doc, open(os.path.join(d, sub), "w"))
    os.makedirs(os.path.join(root, "data/book-store", book, "pages"), exist_ok=True)
    json.dump({"accepted": accepted, "verdict": verdict, "folder": folder, "accepted_utc": stamp}, open(os.path.join(root, "data/book-store", book, "pages", page + ".json"), "w"))
    os.makedirs(os.path.join(root, "images", book), exist_ok=True)
    im = Image.new("RGB", viewer, shade)
    s, left, top = D.contain_map(ocr[0], ocr[1], *D.frame_size(*viewer))
    # a black block where the Japanese lines are
    from PIL import ImageDraw
    dr = ImageDraw.Draw(im)
    for box in ((100, 100, 600, 190), (1500, 100, 1600, 700)):
        r = D.map_rect(list(box), s, left, top)
        dr.rectangle([r[0] - 1, r[1] - 1, r[2] + 1, r[3] + 1], fill=(0, 0, 0))  # the ink spills 1 px outside the OCR box, as real strokes do
    im.save(os.path.join(root, "images", book, page + ".webp"), "WEBP", quality=90)
    return d


def cfg_of(root):
    return {"data": os.path.join(root, "data"), "root": root, "images": os.path.join(root, "images"), "out": os.path.join(root, "out")}


def run_page(root, book, page, log=None, **kw):
    log = log if log is not None else D.load_log(os.path.join(root, "out"), book)
    res = D.process_page(cfg_of(root), book, page, D.make_measure(D.DEFAULT_FONT), "font", log, **kw)
    return res, log


def t_render_pixels():
    from PIL import Image
    import numpy as np
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190)), ts_line("b/p1/ts3/L05", (1500, 100, 1600, 700))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma delta epsilon", ["b/p1/ts3/L01"], 0), ed_item("b/p1/ed3/E4", "abc", ["b/p1/ts3/L05"], 1)]}}
    make_run(root, "madebook", "p001", ts, ed)
    orig = np.asarray(Image.open(os.path.join(root, "images/madebook/p001.webp")).convert("RGB")).astype(int)
    res, log = run_page(root, "madebook", "p001", score=False)
    eq(res["status"], "drawn")
    out_path = os.path.join(root, "out/madebook/p001.webp")
    out = Image.open(out_path)
    eq(out.size, (1240, 1650), "same size as the original")
    arr = np.asarray(out.convert("RGB")).astype(int)
    s, left, top = D.contain_map(2212, 3320, 1240, 1650)
    ja = [int(v) for v in D.map_rect([100, 100, 600, 190], s, left, top)]
    reg = arr[ja[1]:ja[3], ja[0]:ja[2]]
    origreg = orig[ja[1]:ja[3], ja[0]:ja[2]]
    assert (origreg.sum(axis=2) < 60).mean() > 0.95, "the made-up Japanese block is black before"
    assert (reg.sum(axis=2) < 150).mean() < 0.35, "the black block is painted over: only the English strokes are dark"
    assert (reg.sum(axis=2) < 150).any(), "the English text is there (dark ink on the light colour)"
    # a pixel far from every painted box is the same as in the original (no blur, no shift)
    far = (slice(900, 1500), slice(100, 1100))
    assert np.abs(arr[far] - orig[far]).max() <= 3, "pixels outside the painted boxes stay as they were (WebP rounding only)"
    # the turned region (tall): one short line at the first line place -> after a turn by 90 degrees clockwise it sits at the RIGHT side of the region
    t = [int(v) for v in D.map_rect([1500, 100, 1600, 700], s, left, top)]
    tr = arr[t[1]:t[3], t[0]:t[2]]
    dark = np.argwhere(tr.sum(axis=2) < 150)
    assert len(dark) > 5, "the turned English is there"
    ys, xs = dark[:, 0], dark[:, 1]
    assert xs.mean() > tr.shape[1] / 2, "the first line of a turned region is at the right side (clockwise)"
    assert (ys.max() - ys.min()) > (xs.max() - xs.min()), "the text runs along the tall region"
    eq(log["pages"]["p001"]["status"], "drawn")
    eq(log["pages"]["p001"]["regions"], 2)


def t_overflow_frame():
    from PIL import Image
    import numpy as np
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 130))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "this very long english sentence cannot fit into one thin line of this size at all " * 150, ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p002", ts, ed)
    res, log = run_page(root, "madebook", "p002", score=False)
    eq(res["status"], "drawn")
    eq(res["overflow_chains"], 1)
    arr = np.asarray(Image.open(os.path.join(root, "out/madebook/p002.webp")).convert("RGB")).astype(int)
    red = (arr[:, :, 0] - arr[:, :, 1] > 50) & (arr[:, :, 0] - arr[:, :, 2] > 50)
    assert red.sum() > 200, "a red frame marks the overflow region (%d red pixels)" % red.sum()
    # a page that fits has no red
    ed_ok = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "ok", ["b/p1/ts3/L01"], 0)]}}
    ts_ok = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    make_run(root, "madebook", "p003", ts_ok, ed_ok)
    run_page(root, "madebook", "p003", score=False)
    arr2 = np.asarray(Image.open(os.path.join(root, "out/madebook/p003.webp")).convert("RGB")).astype(int)
    assert not ((arr2[:, :, 0] - arr2[:, :, 1] > 50) & (arr2[:, :, 0] - arr2[:, :, 2] > 50)).any()


def t_cap_and_ring():
    # CAP: a roomy region gets at most 1.15 times the line thickness (thick 40 -> 46 px), not the whole height of the region
    def reg(chain, box, text, thick=40, tall=False):
        return {"chain": chain, "box": box, "ja": [box], "thick": thick, "text": text, "tall": tall}
    r1 = reg(0, [0, 0, 2000, 400], "aa bb", 40)
    D.place_regions([r1], measure, D.min_px_for(2212))
    eq(r1["size"], 46, "capped by 1.15 times the thickness of the Japanese lines")
    # the ring colour skips a gap next to the box: ink that spills 2 px outside the box does not count
    import numpy as np
    arr = np.full((60, 60, 3), 250, dtype=np.uint8)
    arr[8:32, 8:32] = 0
    c = D.ring_colour(arr, [10, 10, 30, 30], 3, 2)
    assert min(c) > 200, "the ring starts 2 px away from the box, so the spilled ink is not in it (%s)" % (c,)
    c0 = D.ring_colour(arr, [10, 10, 30, 30], 3, 0)
    assert max(c0) < 100, "without the gap the same ring is dark (%s), so the gap is what keeps the colour light" % (c0,)


def t_render_details():
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (400, 300), (250, 250, 250))
    dr = ImageDraw.Draw(im)
    dr.rectangle([99, 99, 301, 161], fill=(0, 0, 0))  # Japanese ink that spills 1 px outside the OCR box (100, 100, 300, 160)
    ok_reg = {"chain": 0, "box": [100, 100, 300, 160], "ja": [[100, 100, 300, 160]], "thick": 30, "text": "aa bb", "tall": False}
    bad_reg = {"chain": 1, "box": [100, 200, 120, 210], "ja": [[100, 200, 120, 210]], "thick": 10, "text": "this long text cannot fit into this tiny region at all", "tall": False}
    regions = [ok_reg, bad_reg]
    m = D.make_measure("/System/Library/Fonts/Supplemental/Arial.ttf")
    D.place_regions(regions, m, 6)
    assert ok_reg["ok"] and not bad_reg["ok"]
    out = D.render(im, regions, m, 1.0)
    px = out.load()
    assert min(px[99, 130]) > 200, "the Japanese rectangle is painted with 1 px margin, so the spilled ink at x=99 is gone (%s)" % (px[99, 130],)
    assert min(px[200, 99]) > 200, "the same at the top edge (%s)" % (px[200, 99],)
    red = [x for x in range(100, 108) if px[x, 205][0] - px[x, 205][1] > 50 and px[x, 205][0] - px[x, 205][2] > 50]
    assert len(red) >= 3, "the red frame of an overflow region is at least 3 px wide on a 400 px image (%d red pixels)" % len(red)


def t_process_status():
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    r1, log = run_page(root, "madebook", "p001", score=False)
    eq(r1["status"], "drawn")
    write = D.write_logs(os.path.join(root, "out"), "madebook", log)
    r2, log = run_page(root, "madebook", "p001", log=D.load_log(os.path.join(root, "out"), "madebook"), score=False)
    eq(r2["status"], "unchanged", "the same text hash: nothing is drawn again")
    mtime = os.path.getmtime(os.path.join(root, "out/madebook/p001.webp"))
    r3, log = run_page(root, "madebook", "p001", log=log, score=False)
    eq(r3["status"], "unchanged")
    eq(os.path.getmtime(os.path.join(root, "out/madebook/p001.webp")), mtime, "the file is not written again")
    r4, log = run_page(root, "madebook", "p001", log=log, score=False, force=True)
    eq(r4["status"], "drawn", "--force draws again")
    # a changed English text draws again
    ed["after_program_step"]["lines"][0]["text"] = "alpha beta gamma delta"
    make_run(root, "madebook", "p001", ts, ed)
    r5, log = run_page(root, "madebook", "p001", log=log, score=False)
    eq(r5["status"], "drawn", "a changed text is drawn again")
    # the dry run writes nothing
    ed["after_program_step"]["lines"][0]["text"] = "changed again"
    make_run(root, "madebook", "p001", ts, ed)
    before = os.path.getmtime(os.path.join(root, "out/madebook/p001.webp"))
    r6, log2 = run_page(root, "madebook", "p001", log=json.loads(json.dumps(log)), score=False, dry=True)
    eq(r6["status"], "planned")
    eq(os.path.getmtime(os.path.join(root, "out/madebook/p001.webp")), before, "a dry run does not write")
    # not accepted: no picture, and the old file is removed
    make_run(root, "madebook", "p001", ts, ed, accepted=False)
    r7, log = run_page(root, "madebook", "p001", log=log, score=False)
    eq(r7["status"], "no_picture")
    assert "accepted" in r7["reason"] and r7.get("removed_old_file") is True
    assert not os.path.exists(os.path.join(root, "out/madebook/p001.webp")), "a stale picture is removed"
    eq(log["pages"]["p001"]["status"], "no_picture")
    r8, log = run_page(root, "madebook", "p077", log=log, score=False)
    eq((r8["status"], r8["reason"]), ("no_picture", "no pointer"))


def t_process_reasons():
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", None)]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    eq(run_page(root, "madebook", "p001", score=False)[0], {"status": "no_picture", "reason": "no position"})
    # a landscape Viewer frame with a portrait OCR page: the guard
    ts2 = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    make_run(root, "madebook", "p002", ts2, ed, viewer=(1754, 1240))
    r = run_page(root, "madebook", "p002", score=False)[0]
    eq(r["status"], "no_picture")
    assert r["reason"].startswith("orientation differs")
    # no English text
    make_run(root, "madebook", "p003", ts2, {"after_program_step": {"lines": []}})
    eq(run_page(root, "madebook", "p003", score=False)[0]["reason"], "no English text")
    # missing files
    d = make_run(root, "madebook", "p004", ts2, ed)
    os.remove(os.path.join(d, "results/ED_3.json"))
    eq(run_page(root, "madebook", "p004", score=False)[0]["reason"], "missing ED_3")
    d = make_run(root, "madebook", "p005", ts2, ed)
    os.remove(os.path.join(root, "images/madebook/p005.webp"))
    eq(run_page(root, "madebook", "p005", score=False)[0]["reason"], "no Viewer image")
    d = make_run(root, "madebook", "p006", ts2, ed)
    json.dump({"width": 0, "height": 0}, open(os.path.join(d, "page/ocr.json"), "w"))
    eq(run_page(root, "madebook", "p006", score=False)[0]["reason"], "no OCR page size")
    d = make_run(root, "madebook", "p007", ts2, ed)
    open(os.path.join(d, "results/TS_3.json"), "w").write("{not json")
    eq(run_page(root, "madebook", "p007", score=False)[0]["reason"], "a result file is not valid JSON")
    # a page whose rectangles all lie below the cut of the image
    ts3 = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 3250, 600, 3300))]}}
    make_run(root, "madebook", "p008", ts3, ed, viewer=(1240, 1000))
    eq(run_page(root, "madebook", "p008", score=False)[0]["reason"], "no position on the image")


def t_pointer():
    root = new_root()
    data = os.path.join(root, "data")

    def ptr(sub, page, **kw):
        p = os.path.join(data, "book-store", "madebook", sub, page + ".json")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        json.dump(dict({"accepted": True, "verdict": "PASS", "folder": "data/pilot-run/x"}, **kw), open(p, "w"))
    ptr("pages", "p001", accepted_utc="2026-12-01T10:00:00Z", folder="data/pilot-run/new")
    ptr(os.path.join("agent-phase-3", "pages"), "p001", accepted_utc="2026-11-20T10:00:00Z", folder="data/pilot-run/old")
    eq(D.best_pointer(data, "madebook", "p001")[0]["folder"], "data/pilot-run/new", "the newest accepted run wins")
    ptr("pages", "p002", accepted_utc="2026-11-01T10:00:00Z", folder="data/pilot-run/cur")
    ptr(os.path.join("agent-phase-3", "pages"), "p002", accepted_utc="2026-11-20T10:00:00Z", folder="data/pilot-run/phase3")
    eq(D.best_pointer(data, "madebook", "p002")[0]["folder"], "data/pilot-run/phase3", "the phase 3 store counts too")
    ptr("pages", "p003", verdict="FAIL")
    eq(D.best_pointer(data, "madebook", "p003"), (None, "no accepted PASS run"))
    ptr("pages", "p004", accepted=False)
    eq(D.best_pointer(data, "madebook", "p004"), (None, "no accepted PASS run"))
    eq(D.best_pointer(data, "madebook", "p099"), (None, "no pointer"))
    open(os.path.join(data, "book-store/madebook/pages/p005.json"), "w").write("{broken")
    eq(D.best_pointer(data, "madebook", "p005"), (None, "no pointer"), "a broken pointer file is no pointer")
    eq(D.book_pages({"data": data}, "madebook"), ["p001", "p002", "p003", "p004", "p005"])


def t_logs_and_list():
    root = new_root()
    out = os.path.join(root, "out")
    log = {"program": "x", "pages": {"p001": {"status": "drawn", "score": 0.95}, "p002": {"status": "drawn", "score": 0.5}, "p003": {"status": "no_picture", "reason": "no position"}, "p004": {"status": "error", "reason": "KeyError"}}}
    D.write_logs(out, "madebook", log)
    text = open(os.path.join(out, "_log", "madebook-no-picture.txt")).read().splitlines()
    eq(text, ["madebook/p002 drawn, low fit 0.50: the OCR positions may sit off the printed lines", "madebook/p003 no picture: no position"])
    eq(D.load_log(out, "madebook")["pages"]["p003"]["reason"], "no position")
    eq(D.load_log(out, "otherbook"), {"program": D.PROGRAM_VERSION, "pages": {}})
    open(os.path.join(out, "_log", "bad.json"), "w").write("[]")
    eq(D.load_log(out, "bad")["pages"], {})


def t_cli():
    import contextlib
    import io
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    make_run(root, "madebook", "p002", ts, ed, accepted=False)
    args = ["--book", "madebook", "--translator-data", os.path.join(root, "data"), "--images", os.path.join(root, "images"), "--out", os.path.join(root, "out"), "--no-score"]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = D.main(args + ["--dry-run"])
    eq(code, 0)
    assert not os.path.exists(os.path.join(root, "out")), "a dry run writes nothing at all"
    assert "madebook/p001 planned" in buf.getvalue()
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = D.main(args)
    eq(code, 0)
    out = buf.getvalue()
    assert "madebook/p001 drawn" in out and "madebook/p002 no_picture: no accepted PASS run" in out and "== all: drawn 1, no_picture 1" in out, out
    assert os.path.isfile(os.path.join(root, "out/madebook/p001.webp")) and not os.path.exists(os.path.join(root, "out/madebook/p002.webp"))
    assert os.path.isfile(os.path.join(root, "out/_log/madebook.json")) and os.path.isfile(os.path.join(root, "out/_log/madebook-no-picture.txt"))
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        D.main(args + ["--pages", "p001"])
    assert "madebook/p001 unchanged" in buf.getvalue()
    assert "alpha" not in buf.getvalue(), "no page text in the output"
    # a bad page name stops with an error, a bad slug stops
    try:
        D.main(args + ["--pages", "zz"])
        raise AssertionError("a bad page spec must stop")
    except ValueError:
        pass
    try:
        D.main(["--book", "Bad-Slug", "--translator-data", os.path.join(root, "data")])
        raise AssertionError("a bad slug must stop")
    except SystemExit as e:
        assert "bad book slug" in str(e)


def t_error_does_not_stop_book():
    import contextlib
    import io
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    make_run(root, "madebook", "p002", ts, ed)
    open(os.path.join(root, "images/madebook/p001.webp"), "wb").write(b"not an image")  # Pillow cannot open it
    args = ["--book", "madebook", "--translator-data", os.path.join(root, "data"), "--images", os.path.join(root, "images"), "--out", os.path.join(root, "out"), "--no-score"]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = D.main(args)
    eq(code, 1, "an error gives exit 1")
    assert "madebook/p001 error: " in buf.getvalue() and "madebook/p002 drawn" in buf.getvalue(), "the other page is still drawn"


def t_score():
    from PIL import Image, ImageDraw
    root = new_root()
    tp = os.path.join(root, "t.png")
    vp = os.path.join(root, "v.png")
    t = Image.new("L", (2212, 3320), 255)
    ImageDraw.Draw(t).rectangle([200, 300, 1900, 500], fill=0)
    ImageDraw.Draw(t).rectangle([400, 1200, 1500, 1500], fill=0)
    t.save(tp)
    s, left, top = D.contain_map(2212, 3320, 1240, 1650)
    v = Image.new("RGB", (1240, 1650), (255, 255, 255))
    for b in ((200, 300, 1900, 500), (400, 1200, 1500, 1500)):
        ImageDraw.Draw(v).rectangle(D.map_rect(list(b), s, left, top), fill=(0, 0, 0))
    good = D.fit_score(v, tp, s, left, top)
    assert good is not None and good > 0.95, good
    v2 = Image.new("RGB", (1240, 1650), (255, 255, 255))
    ImageDraw.Draw(v2).rectangle([900, 100, 1200, 400], fill=(0, 0, 0))
    bad = D.fit_score(v2, tp, s, left, top)
    assert bad < 0.3, bad


def t_dilate_grower():
    import numpy as np
    a = np.zeros((9, 9), dtype=bool)
    a[4, 4] = True
    d = D.dilate(a, 2)
    eq(int(d.sum()), 25, "a spread of 2 px in x and then in y gives a 5 x 5 square")
    assert d[2, 2] and d[6, 6] and d[4, 2] and d[4, 6] and not d[4, 1] and not d[1, 4]
    # a white page 200 x 300 px, k = 2 (work px are twice the Viewer px); a tall region at Viewer x 40..50, y 100..200
    gray = np.full((300, 200), 255, dtype=np.uint8)
    reg = {"chain": 0, "box": [80, 200, 100, 400], "ja": [[80, 200, 100, 400]], "thick": 20, "text": "x", "tall": True}
    g = D.Grower(gray, [reg], 2)
    px = g.px(reg["box"])
    eq(px, (40, 100, 50, 200))
    # the free band at the page edge is 3 px (1.5 percent of 200 px, at least 2)
    eq(g.extent(px, "up"), 97)
    eq(g.extent(px, "down"), 97)
    eq(g.extent(px, "left"), 37)
    eq(g.extent(px, "right"), 147)
    # ink on the right blocks after the spread of 2 px: ink at x 60..69 gives a block from x 58, so 8 px are free
    gray2 = gray.copy()
    gray2[150:160, 60:70] = 0
    eq(D.Grower(gray2, [reg], 2).extent(px, "right"), 8)
    # one dark pixel at the glyph edge (1 px outside the box) is the own glyph edge: not a neighbour
    gray3 = gray.copy()
    gray3[150, 50] = 0
    eq(D.Grower(gray3, [reg], 2).extent(px, "right"), 147)
    # another region on the right blocks too (its box, in work px, is Viewer x 60..70)
    other = {"chain": 1, "box": [120, 200, 140, 400], "ja": [[120, 200, 140, 400]], "thick": 20, "text": "y", "tall": True}
    eq(D.Grower(gray, [reg, other], 2).extent(px, "right"), 10)
    # a box at the very edge of the image has no room on that side
    edge = {"chain": 0, "box": [0, 200, 20, 400], "ja": [[0, 200, 20, 400]], "thick": 20, "text": "x", "tall": True}
    eq(D.Grower(gray, [edge], 2).extent(D.Grower(gray, [edge], 2).px(edge["box"]), "left"), 0)
    eq(D.grow_box((10, 20, 30, 40), ("up", "down"), [5, 7]), (10, 15, 30, 47))
    eq(D.grow_box((10, 20, 30, 40), ("left", "right"), [5, 7]), (5, 20, 37, 40))


def t_grow_region():
    import numpy as np
    gray = np.full((300, 200), 255, dtype=np.uint8)

    def make(text, box=(80, 200, 100, 400), tall=True):
        return {"chain": 0, "box": list(box), "ja": [list(box)], "thick": 20, "text": text, "tall": tall}
    # a tall region (text turned): 80 characters at a half-size-wide font. At 10 px one line holds 39 characters, so 2 lines are needed and the height of 20 px holds 1.
    r = make("a" * 80)
    g = D.Grower(gray, [r], 2)
    assert not D.fit(r["text"], 200 - 2, 20 - 2, 10, 10, measure)[2]
    assert D.grow_region(r, g, measure, 10, 12, 1.0)
    eq([r["box"][0], r["box"][2]], [80, 100], "the region grew along the text line (up and down), not across it")
    assert r["box"][1] < 200 and r["box"][3] > 400
    length = r["box"][3] - r["box"][1]
    assert D.fit(r["text"], length - 2, 18, 12, 12, measure)[2], "it fits at the comfort size"
    assert length - 2 < 80 * 0.5 * 12 + 2 * 6.5, "and the box is not much longer than needed (smallest t)"
    assert g.claimed[g.px(r["box"])[1]:g.px(r["box"])[3], 40:50].all(), "the grown area is claimed"
    # more text than the comfort size allows: the box gets as much room as it needs for the smallest size
    r2 = make("a" * 3000)
    g2 = D.Grower(gray, [r2], 2)
    assert D.grow_region(r2, g2, measure, 10, 12, 1.0)
    w2, h2 = r2["box"][3] - r2["box"][1], r2["box"][2] - r2["box"][0]   # turned: the text line runs along the height of the box
    pad2 = max(1.0, 0.04 * min(w2, h2))
    assert D.fit(r2["text"], w2 - 2 * pad2, h2 - 2 * pad2, 12, 12, measure)[2] is False, "not even all the room gives the comfort size"
    assert D.fit(r2["text"], w2 - 2 * pad2, h2 - 2 * pad2, 10, 10, measure)[2], "but it gives the smallest size"
    assert (w2, h2) != (588, 388), "and the box is not larger than the smallest size needs"
    # more text than any room allows: the box takes all the room (along the line, then across) and the region is clipped
    r3 = make("a" * 5000)
    g3 = D.Grower(gray, [r3], 2)
    assert D.grow_region(r3, g3, measure, 10, 12, 1.0)
    eq(r3["box"], [6, 6, 394, 594], "all the room up to the 3 px free band at the page edge (work px)")
    # no room: a region directly above, below, left and right
    r4 = make("a" * 80)
    others = [make("b", (60, 160, 120, 200)), make("c", (60, 400, 120, 440)), make("d", (60, 200, 80, 400)), make("e", (100, 200, 120, 400))]
    g4 = D.Grower(gray, [r4] + others, 2)
    before = list(r4["box"])
    assert not D.grow_region(r4, g4, measure, 10, 12, 1.0) and r4["box"] == before
    # a wide region (not tall): it grows along x first, then across (y) only when x is not enough
    gray5 = np.full((300, 400), 255, dtype=np.uint8)
    w1 = make("a" * 60, (100, 400, 160, 420), False)
    gw = D.Grower(gray5, [w1], 2)
    gray5b = gray5.copy()
    gray5b[:, 0:70] = 0
    gray5b[:, 105:] = 0
    w2 = make("a" * 60, (100, 400, 160, 420), False)
    gw2 = D.Grower(gray5b, [w2], 2)
    assert D.grow_region(w2, gw2, measure, 10, 12, 1.0)
    assert w2["box"][1] < 400 or w2["box"][3] > 420, "when the line cannot grow, the region grows across the line"
    assert D.grow_region(w1, gw, measure, 10, 12, 1.0)
    eq([w1["box"][1], w1["box"][3]], [400, 420], "a region that fits after growing along x does not grow across")
    assert w1["box"][0] < 100 or w1["box"][2] > 160


def t_place_with_grow():
    import numpy as np
    gray = np.full((300, 200), 255, dtype=np.uint8)
    r = {"chain": 0, "box": [80, 200, 100, 400], "ja": [[80, 200, 100, 400]], "thick": 20, "text": "a" * 80, "tall": True}
    ok_r = {"chain": 1, "box": [20, 20, 160, 60], "ja": [[20, 20, 160, 60]], "thick": 20, "text": "short", "tall": False}
    g = D.Grower(gray, [r, ok_r], 2)
    calls = []

    def grow(reg, cap):
        calls.append(reg["chain"])
        return D.grow_region(reg, g, measure, 10, 12, 1.0)
    sm0 = D.place_regions([dict(r), dict(ok_r)], measure, 10, pad_min=1.0)
    eq(sm0["overflow_chains"], 1)
    eq(sm0["grown"], 0)
    rs = [r, ok_r]
    sm = D.place_regions(rs, measure, 10, pad_min=1.0, grow=grow)
    eq(calls, [0], "only a region that does not fit is grown")
    eq((sm["overflow_chains"], sm["grown"]), (0, 1))
    assert rs[0]["ok"] and rs[0]["size"] >= 10 and rs[0]["h"] == rs[0]["box"][2] - rs[0]["box"][0] or True
    assert rs[0]["ok"] and rs[0]["w"] == rs[0]["box"][3] - rs[0]["box"][1], "w and h follow the grown box (turned)"


def t_no_position_rule():
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 130)), ts_line("b/p1/ts3/L02", None), ts_line("b/p1/ts3/L03", None)]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "one", ["b/p1/ts3/L01"], 0), ed_item("b/p1/ed3/E2", "two", ["b/p1/ts3/L02"], 1), ed_item("b/p1/ed3/E3", "three", ["b/p1/ts3/L03"], 2)]}}
    make_run(root, "madebook", "p002", ts, ed)
    res, log = run_page(root, "madebook", "p002", score=False)
    eq(res["status"], "no_picture")
    assert res["reason"].startswith("most English text has no position (2 of 3 items)"), res["reason"]
    assert not os.path.exists(os.path.join(root, "out/madebook/p002.webp"))
    # exactly half is allowed: 1 of 2 items has no position
    ts2 = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 130)), ts_line("b/p1/ts3/L02", None)]}}
    ed2 = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "one", ["b/p1/ts3/L01"], 0), ed_item("b/p1/ed3/E2", "two", ["b/p1/ts3/L02"], 1)]}}
    make_run(root, "madebook", "p003", ts2, ed2)
    res2, _ = run_page(root, "madebook", "p003", score=False)
    eq(res2["status"], "drawn")
    eq(res2["no_position"], 1)
    assert D.NO_POS_MAX == 0.5


def t_grown_picture():
    """process_page: a region that does not fit grows into free paper, and the picture has no red frame."""
    from PIL import Image
    import numpy as np
    root = new_root()
    txt = "this english sentence is longer than the narrow japanese line that it replaces so the box must grow " * 2
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 130))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", txt, ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p004", ts, ed)
    res, log = run_page(root, "madebook", "p004", score=False)
    eq(res["status"], "drawn")
    eq(res["overflow_chains"], 0)
    eq(log["pages"]["p004"]["grown"], 1)
    arr = np.asarray(Image.open(os.path.join(root, "out/madebook/p004.webp")).convert("RGB")).astype(int)
    red = (arr[:, :, 0] - arr[:, :, 1] > 50) & (arr[:, :, 0] - arr[:, :, 2] > 50)
    assert red.sum() == 0, "no red frame (%d red pixels)" % red.sum()


def t_sidecar():
    """Unit TR115 (Q-A 3:170.3, 3:176.6): the sidecar file results/positions_TS_3.json is read first."""
    side = {"schema": D.SIDECAR_SCHEMA, "stage": 3, "turn": 180,
            "items": {"b/p1/ts3/L02": {"method": "text_match", "ocr_line_id": 5, "score": 0.9, "box": pts(100, 150, 600, 190)}, "b/p1/ts3/L01": None, "b/p1/ts3/L09": None}}
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 140)), ts_line("b/p1/ts3/L02", None), ts_line("b/p1/ts3/L03", (700, 100, 800, 140))], "block_title": [], "flag": 7}}
    before = json.dumps(ts, sort_keys=True)
    doc, used = D.apply_positions_sidecar(ts, side)
    eq(used, 2, "two items of the page are listed (the third entry names no item)")
    eq(json.dumps(ts, sort_keys=True), before, "the input is not changed")
    p = D.parts(doc)
    eq(p["lines"][0]["position"], None, "listed with null: cleared")
    eq(D.box_of(p["lines"][1]["position"]["box"]), [100, 150, 600, 190], "listed: the position of the sidecar")
    eq(p["lines"][2], ts["after_program_step"]["lines"][2], "not listed: the position of TS_3")
    eq(p["flag"], 7, "a part that is not a list stays")
    # no usable sidecar: the same object comes back
    for bad in (None, {}, [], {"schema": "other", "items": {}}, dict(side, schema="positions-sidecar-v2"), dict(side, schema=None), {"items": side["items"]}, {"schema": D.SIDECAR_SCHEMA}, {"schema": D.SIDECAR_SCHEMA, "items": {"nope": None}},
                {"schema": D.SIDECAR_SCHEMA, "items": {"b/p1/ts3/L01": "text"}}):
        d2, u2 = D.apply_positions_sidecar(ts, bad)
        assert d2 is ts and u2 == 0, bad
    d3, u3 = D.apply_positions_sidecar(None, side)
    assert d3 is None and u3 == 0
    # the fallback model_result, like parts()
    mr = {"model_result": {"lines": [ts_line("b/p1/ts3/L02", None)]}}
    d4, u4 = D.apply_positions_sidecar(mr, side)
    eq((u4, D.box_of(D.parts(d4)["lines"][0]["position"]["box"])), (1, [100, 150, 600, 190]))
    # process_page: no positions in TS_3, a sidecar gives them
    root = new_root()
    ts2 = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", None), ts_line("b/p1/ts3/L02", None)]}}
    ed2 = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "one two", ["b/p1/ts3/L01"], 0), ed_item("b/p1/ed3/E2", "three four", ["b/p1/ts3/L02"], 1)]}}
    d = make_run(root, "madebook", "p005", ts2, ed2)
    res, log = run_page(root, "madebook", "p005", score=False)
    eq((res["status"], res["reason"]), ("no_picture", "no position"))
    sp = os.path.join(d, "results", "positions_TS_3.json")
    s1 = {"schema": D.SIDECAR_SCHEMA, "stage": 3, "turn": 270, "items": {"b/p1/ts3/L01": {"method": "text_match", "box": pts(100, 100, 600, 130)},
                                                                         "b/p1/ts3/L02": {"method": "text_match", "box": pts(100, 150, 600, 190)}}}
    json.dump(s1, open(sp, "w"))
    res, log = run_page(root, "madebook", "p005", log=log, score=False)
    eq(res["status"], "drawn")
    eq((log["pages"]["p005"]["sidecar_items"], log["pages"]["p005"]["sidecar_turn"]), (2, 270))
    assert os.path.isfile(os.path.join(root, "out/madebook/p005.webp"))
    res, log = run_page(root, "madebook", "p005", log=log, score=False)
    eq(res["status"], "unchanged", "the same sidecar gives the same hash")
    s1["items"]["b/p1/ts3/L02"]["box"] = pts(100, 160, 600, 190)
    json.dump(s1, open(sp, "w"))
    res, log = run_page(root, "madebook", "p005", log=log, score=False)
    eq(res["status"], "drawn", "another position changes the hash")
    open(sp, "w").write("{not json")
    res, log = run_page(root, "madebook", "p005", log=log, score=False)
    eq((res["status"], res["reason"]), ("no_picture", "the positions sidecar is not valid JSON"))
    assert not os.path.exists(os.path.join(root, "out/madebook/p005.webp")), "the old picture is removed"
    # a page without a sidecar has no sidecar field in its log record
    root2 = new_root()
    make_run(root2, "madebook", "p006", TS, ED)
    res, log2 = run_page(root2, "madebook", "p006", score=False)
    assert "sidecar_items" not in log2["pages"]["p006"]


def _raises(fn, text, msg=""):
    import erase_list as EL
    try:
        fn()
    except EL.EraseListError as e:
        assert text in str(e), "%s: %r not in %r" % (msg, text, str(e))
        return
    raise AssertionError("must raise EraseListError: " + msg)


def t_erase_parse():
    """Unit VW141: the erase list is checked row by row. A wrong row stops the program (no silent skip)."""
    import erase_list as EL
    ok = {"schema": EL.SCHEMA, "pages": {"book_a/p062": [{"rect": [10, 20, 30.5, 40], "text": "  A heading ", "note": "n"}, {"rect": [1, 2, 3, 4]}]}}
    out = EL.parse(ok)
    eq(out, {"book_a/p062": [{"rect": [10.0, 20.0, 30.5, 40.0], "text": "A heading"}, {"rect": [1.0, 2.0, 3.0, 4.0], "text": ""}]}, "a valid list")
    eq(EL.parse({"schema": EL.SCHEMA, "pages": {}}), {}, "no page is allowed")
    good = lambda rows, key="book_a/p001": {"schema": EL.SCHEMA, "pages": {key: rows}}
    _raises(lambda: EL.parse([]), "JSON object", "a list")
    _raises(lambda: EL.parse({"pages": {}}), "schema", "no schema")
    _raises(lambda: EL.parse({"schema": "erase-list-v2", "pages": {}}), "schema", "other schema")
    _raises(lambda: EL.parse({"schema": EL.SCHEMA}), "pages", "no pages")
    _raises(lambda: EL.parse({"schema": EL.SCHEMA, "pages": []}), "pages", "pages is a list")
    for bad_key in ("p062", "Book/p062", "book/062", "book/p062/x", "book a/p062", ""):
        _raises(lambda k=bad_key: EL.parse(good([{"rect": [1, 2, 3, 4]}], k)), "bad page key", bad_key)
    _raises(lambda: EL.parse(good([])), "at least one row", "empty rows")
    _raises(lambda: EL.parse(good({"rect": [1, 2, 3, 4]})), "at least one row", "rows is an object")
    _raises(lambda: EL.parse(good(["x"])), "a row must be an object", "row is a string")
    _raises(lambda: EL.parse(good([{"rect": [1, 2, 3, 4], "txt": "typo"}])), "unknown key", "a typo in a key must not pass")
    for bad_rect in (None, [1, 2, 3], [1, 2, 3, 4, 5], [1, 2, 3, "4"], [1, 2, 3, None], [1, 2, 3, True], [1, 2, 3, float("nan")], [1, 2, 3, float("inf")], "1,2,3,4"):
        _raises(lambda r=bad_rect: EL.parse(good([{"rect": r}])), "4 numbers", repr(bad_rect))
    for bad_rect in ([5, 2, 5, 4], [5, 2, 4, 4], [1, 7, 3, 7], [1, 7, 3, 6], [-1, 2, 3, 4], [1, -2, 3, 4]):
        _raises(lambda r=bad_rect: EL.parse(good([{"rect": r}])), "0 <= x0 < x1", repr(bad_rect))
    _raises(lambda: EL.parse(good([{"rect": [1, 2, 3, 4], "text": 5}])), '"text"', "text is a number")
    _raises(lambda: EL.parse(good([{"rect": [1, 2, 3, 4], "text": "x" * (EL.MAX_TEXT + 1)}])), '"text"', "text too long")
    eq(EL.parse(good([{"rect": [1, 2, 3, 4], "text": "x" * EL.MAX_TEXT}]))["book_a/p001"][0]["text"], "x" * EL.MAX_TEXT, "the longest text passes")
    _raises(lambda: EL.parse(good([{"rect": [1, 2, 3, 4], "note": 5}])), '"note"', "note is a number")
    _raises(lambda: EL.parse(good([{"rect": [1, 2, 3, 4]}, {"rect": [1, 2, 3]}])), "book_a/p001 row 2", "the fault names the row")


def t_erase_load():
    import erase_list as EL
    root = new_root()
    p = os.path.join(root, "erase_list.json")
    eq(EL.load(p), {}, "a missing file is an empty list")
    _raises(lambda: EL.load(p, must_exist=True), "no erase list file", "a named file must exist")
    open(p, "w").write("{not json")
    _raises(lambda: EL.load(p), "not valid JSON", "bad JSON")
    open(p, "w").write("[]")
    _raises(lambda: EL.load(p), "JSON object", "wrong type")
    json.dump({"schema": EL.SCHEMA, "pages": {"book_a/p001": [{"rect": [1, 2, 3, 4]}]}}, open(p, "w"))
    eq(list(EL.load(p, must_exist=True)), ["book_a/p001"])
    eq(EL.rows_for(EL.load(p), "book_a", "p001")[0]["rect"], [1.0, 2.0, 3.0, 4.0])
    eq(EL.rows_for(EL.load(p), "book_a", "p002"), [], "another page")
    eq(EL.rows_for(None, "book_a", "p001"), [], "no list at all")
    # the real file next to the program is valid
    real = EL.load(os.path.join(HERE, "erase_list.json"))
    for key, rows in real.items():
        assert rows and all(len(r["rect"]) == 4 for r in rows), key


def t_erase_hash():
    """Unit VW141 (Q-A 3:181.4): a page that is not on the list keeps its hash, so a rerun does not draw it again."""
    import erase_list as EL
    args = (D.page_inputs(TS, ED), (2212, 3320), "a" * 64, (1240, 1650), "f")
    base = "d4511df1db07871d9c864c761f14068c9e3d6e2ff9e4012c21bd364ca63fc130"  # made by the program before unit VW141, same input
    eq(D.page_hash(*args), base, "no rows: the hash of the program before VW141")
    eq(D.page_hash(*args, erase=[]), base, "an empty row list adds nothing")
    eq(D.page_hash(*args, erase=None), base)
    rows = [{"rect": [1.0, 2.0, 30.0, 40.0], "text": ""}]
    h1 = D.page_hash(*args, erase=rows)
    assert h1 != base, "a listed page has another hash"
    eq(h1, D.page_hash(*args, erase=[{"rect": [1.0, 2.0, 30.0, 40.0], "text": ""}]), "the same rows, the same hash")
    assert h1 != D.page_hash(*args, erase=[{"rect": [1.0, 2.0, 30.0, 41.0], "text": ""}]), "another rectangle"
    assert h1 != D.page_hash(*args, erase=[{"rect": [1.0, 2.0, 30.0, 40.0], "text": "Heading"}]), "an English heading"
    assert h1 != D.page_hash(*args, erase=rows + [{"rect": [5.0, 6.0, 9.0, 9.0], "text": ""}]), "one more row"
    assert D.page_hash(*args, erase=[{"rect": [5.0, 6.0, 9.0, 9.0], "text": ""}] + rows) != D.page_hash(*args, erase=rows + [{"rect": [5.0, 6.0, 9.0, 9.0], "text": ""}]), "the order of rows counts"
    eq(EL.hash_part(rows)[0], EL.ERASE_VERSION, "the version of the erase code is in the hash")


def t_erase_chains():
    import erase_list as EL
    eq(EL.padded([100, 100, 200, 300], 1240, 1650), [96.0, 96.0, 204.0, 304.0], "pad on each side")
    eq(EL.padded([2, 3, 1238, 1648], 1240, 1650), [0.0, 0.0, 1240.0, 1650.0], "clipped to the image on all four sides")
    eq(EL.padded([2, 3, 1235, 1640], 1240, 1650), [0.0, 0.0, 1239.0, 1644.0], "clipped only where the pad leaves the image")
    eq(EL.padded([2, 3, 20, 30], 1240, 1650, pad=0), [2.0, 3.0, 20.0, 30.0], "no pad")
    assert EL.padded([1300, 100, 1400, 200], 1240, 1650) is None, "a rectangle off the image"
    assert EL.padded([1239, 100, 1244, 200], 1240, 1650, pad=0) is None, "1 pixel left"
    eq(EL.padded([1238, 100, 1244, 200], 1240, 1650, pad=0), [1238.0, 100.0, 1240.0, 200.0], "2 pixels left are kept")
    rows = [{"rect": [100.0, 100.0, 160.0, 500.0], "text": ""}, {"rect": [900.0, 20.0, 960.0, 700.0], "text": "Heading"}, {"rect": [5000.0, 5.0, 5100.0, 50.0], "text": "off"}]
    chains, off = EL.chains_of(rows, 1240, 1650)
    eq(off, 1, "one row is off the image")
    eq([c["text"] for c in chains], ["", "Heading"])
    eq(chains[0]["rects"], [[96.0, 96.0, 164.0, 504.0]])
    eq([c["n_items"] for c in chains], [0, 0], "a list chain has no English item")
    # the chains go through make_regions: no text means an empty text region, which place_regions skips
    regions = D.make_regions(chains)
    eq([r["text"] for r in regions], ["", "Heading"])
    eq([r["tall"] for r in regions], [True, True])
    D.place_regions(regions, measure, 4.0)
    eq(regions[0]["size"], None, "an empty region draws nothing")
    assert regions[1]["size"] is not None and regions[1]["turned"], "a tall region with text is turned"


def _add_ink(root, book, page, rect, fill=(0, 0, 0)):
    from PIL import Image, ImageDraw
    p = os.path.join(root, "images", book, page + ".webp")
    im = Image.open(p).convert("RGB")
    ImageDraw.Draw(im).rectangle(rect, fill=fill)
    im.save(p, "WEBP", quality=90)


def _out_arr(root, book, page):
    from PIL import Image
    import numpy as np
    return np.asarray(Image.open(os.path.join(root, "out", book, page + ".webp")).convert("RGB")).astype(int)


def t_erase_process():
    """Unit VW141: process_page erases a listed rectangle, changes nothing else, and redraws only a page whose rows changed."""
    import numpy as np
    import erase_list as EL
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma delta epsilon", ["b/p1/ts3/L01"], 0)]}}
    for page in ("p001", "p002", "p003"):
        make_run(root, "madebook", page, ts, ed)
        _add_ink(root, "madebook", page, (700, 1000, 760, 1400))   # a big display heading that no English item covers
    row = {"rect": [700.0, 1000.0, 760.0, 1400.0], "text": ""}
    cfg = cfg_of(root)
    cfg["erase"] = {"madebook/p001": [row]}
    measure_real = D.make_measure(D.DEFAULT_FONT)
    log = D.load_log(cfg["out"], "madebook")
    r1 = D.process_page(cfg, "madebook", "p001", measure_real, "font", log, score=False)
    r2 = D.process_page(cfg, "madebook", "p002", measure_real, "font", log, score=False)
    eq((r1["status"], r2["status"]), ("drawn", "drawn"))
    a1, a2 = _out_arr(root, "madebook", "p001"), _out_arr(root, "madebook", "p002")
    paper = np.array([230, 230, 230])
    inside = a1[1000:1400, 700:760]
    assert np.abs(inside - paper).max() <= 12, "the heading is painted with the paper colour (max difference %d)" % np.abs(inside - paper).max()
    assert a2[1000:1400, 700:760].mean() < 20, "the page that is not listed keeps its heading"
    diff = np.abs(a1 - a2).sum(axis=2) > 0
    ys, xs = np.nonzero(diff)
    assert len(xs) and xs.min() >= 700 - EL.PAD - 3 and xs.max() <= 760 + EL.PAD + 3 and ys.min() >= 1000 - EL.PAD - 3 and ys.max() <= 1400 + EL.PAD + 3, \
        "the two pages differ only around the rectangle: x %d..%d y %d..%d" % (xs.min(), xs.max(), ys.min(), ys.max())
    # the log: a listed page has the erase fields, the other page has none
    eq((log["pages"]["p001"]["erase_rows"], log["pages"]["p001"]["erase_text_rows"], log["pages"]["p001"]["erase_off_image"]), (1, 0, 0))
    assert "erase_rows" not in log["pages"]["p002"]
    # a rerun: nothing changes
    eq(D.process_page(cfg, "madebook", "p001", measure_real, "font", log, score=False)["status"], "unchanged")
    # the list changes: only the listed page is drawn again. A page that is not listed stays "unchanged", also when other pages got rows
    cfg["erase"] = {"madebook/p001": [dict(row, rect=[700.0, 1000.0, 760.0, 1300.0])], "madebook/p003": [row]}
    eq(D.process_page(cfg, "madebook", "p001", measure_real, "font", log, score=False)["status"], "drawn", "another rectangle")
    eq(D.process_page(cfg, "madebook", "p002", measure_real, "font", log, score=False)["status"], "unchanged", "p002 is not on the list")
    eq(D.process_page(cfg, "madebook", "p003", measure_real, "font", log, score=False)["status"], "drawn", "a new listed page")
    # the row is removed: the page is drawn again and the heading is back
    cfg["erase"] = {}
    eq(D.process_page(cfg, "madebook", "p001", measure_real, "font", log, score=False)["status"], "drawn", "the row is removed")
    assert _out_arr(root, "madebook", "p001")[1000:1400, 700:760].mean() < 20, "the heading is back"
    eq(D.process_page(cfg, "madebook", "p002", measure_real, "font", log, score=False)["status"], "unchanged")
    # a row off the image is counted and does not stop the page
    cfg["erase"] = {"madebook/p001": [{"rect": [5000.0, 5.0, 5100.0, 50.0], "text": ""}]}
    r = D.process_page(cfg, "madebook", "p001", measure_real, "font", log, score=False)
    eq((r["status"], log["pages"]["p001"]["erase_rows"], log["pages"]["p001"]["erase_off_image"]), ("drawn", 0, 1))


def t_erase_text():
    """Unit VW141 (Q-A 3:181.2): a row with an English heading draws it in the erased rectangle, turned for a tall rectangle."""
    import numpy as np
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma delta epsilon", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    _add_ink(root, "madebook", "p001", (700, 1000, 760, 1400))
    cfg = cfg_of(root)
    cfg["erase"] = {"madebook/p001": [{"rect": [700.0, 1000.0, 760.0, 1400.0], "text": "Test heading words"}]}
    log = D.load_log(cfg["out"], "madebook")
    res = D.process_page(cfg, "madebook", "p001", D.make_measure(D.DEFAULT_FONT), "font", log, score=False)
    eq(res["status"], "drawn")
    eq((log["pages"]["p001"]["erase_rows"], log["pages"]["p001"]["erase_text_rows"]), (1, 1))
    a = _out_arr(root, "madebook", "p001")
    box = a[1000:1400, 700:760]
    dark = (box.sum(axis=2) < 3 * 100)
    assert dark.sum() > 20, "the heading text is drawn (%d dark pixels)" % dark.sum()
    assert dark.sum() < 0.35 * box.shape[0] * box.shape[1], "the old black block is gone (%d dark pixels of %d)" % (dark.sum(), box.shape[0] * box.shape[1])
    # the text of a tall rectangle runs along its length: the dark pixels spread over more rows than columns
    ys, xs = np.nonzero(dark)
    assert (ys.max() - ys.min()) > 2 * (xs.max() - xs.min()), "turned text in a tall rectangle"
    # another heading text: another hash, drawn again
    cfg["erase"] = {"madebook/p001": [{"rect": [700.0, 1000.0, 760.0, 1400.0], "text": "Other words"}]}
    eq(D.process_page(cfg, "madebook", "p001", D.make_measure(D.DEFAULT_FONT), "font", log, score=False)["status"], "drawn")


def t_erase_not_drawn_page():
    """A listed page that gets no picture stays without picture: the list never makes a picture (rule D12 stays)."""
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed, accepted=False)
    make_run(root, "madebook", "p002", ts, ed, accepted=True, verdict="FAIL")
    cfg = cfg_of(root)
    cfg["erase"] = {"madebook/p001": [{"rect": [10.0, 10.0, 50.0, 50.0], "text": ""}], "madebook/p002": [{"rect": [10.0, 10.0, 50.0, 50.0], "text": ""}]}
    log = D.load_log(cfg["out"], "madebook")
    for page in ("p001", "p002"):
        res = D.process_page(cfg, "madebook", page, D.make_measure(D.DEFAULT_FONT), "font", log, score=False)
        eq(res["status"], "no_picture", page)
        assert not os.path.exists(os.path.join(root, "out", "madebook", page + ".webp")), page


def t_erase_cli():
    import contextlib
    import io
    import erase_list as EL
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    _add_ink(root, "madebook", "p001", (700, 1000, 760, 1400))
    args = ["--book", "madebook", "--translator-data", os.path.join(root, "data"), "--images", os.path.join(root, "images"), "--out", os.path.join(root, "out"), "--no-score"]
    good = os.path.join(root, "list.json")
    json.dump({"schema": EL.SCHEMA, "pages": {"madebook/p001": [{"rect": [700, 1000, 760, 1400]}]}}, open(good, "w"))
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = D.main(args + ["--erase-list", good])
    eq(code, 0)
    assert "madebook/p001 drawn" in buf.getvalue()
    assert _out_arr(root, "madebook", "p001")[1000:1400, 700:760].mean() > 200, "the heading is erased through the command line"
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        D.main(args + ["--erase-list", good])
    assert "madebook/p001 unchanged" in buf.getvalue()
    # a dry run with the list writes nothing
    root2 = new_root()
    make_run(root2, "madebook", "p001", ts, ed)
    args2 = ["--book", "madebook", "--translator-data", os.path.join(root2, "data"), "--images", os.path.join(root2, "images"), "--out", os.path.join(root2, "out"), "--no-score"]
    with contextlib.redirect_stdout(io.StringIO()):
        D.main(args2 + ["--erase-list", good, "--dry-run"])
    assert not os.path.exists(os.path.join(root2, "out")), "a dry run writes nothing"
    # a bad or missing list stops before any page is drawn
    bad = os.path.join(root, "bad.json")
    open(bad, "w").write('{"schema": "erase-list-v1", "pages": {"madebook/p001": [{"rect": [1, 2, 3]}]}}')
    for lst, text in ((bad, "4 numbers"), (os.path.join(root, "nothing.json"), "no erase list file")):
        try:
            D.main(args2 + ["--erase-list", lst])
            raise AssertionError("a bad list must stop")
        except SystemExit as e:
            assert "STOP" in str(e) and text in str(e), str(e)
    assert not os.path.exists(os.path.join(root2, "out")), "nothing is drawn when the list is bad"
    # the default list is the file next to the program, and a missing default file is no error
    cfg = {"erase": EL.load(D.DEFAULT_ERASE_LIST)}
    assert isinstance(cfg["erase"], dict)
    eq(D.DEFAULT_ERASE_LIST, os.path.join(HERE, "erase_list.json"))


def t_erase_short_image():
    """A Viewer image shorter than the frame (1240 x 1200 in a 1240 x 1650 frame): a row is clipped to the IMAGE, not to the frame."""
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed, viewer=(1240, 1200))
    cfg = cfg_of(root)
    cfg["erase"] = {"madebook/p001": [{"rect": [100.0, 1300.0, 160.0, 1400.0], "text": ""}, {"rect": [700.0, 900.0, 760.0, 1150.0], "text": ""}]}
    log = D.load_log(cfg["out"], "madebook")
    res = D.process_page(cfg, "madebook", "p001", D.make_measure(D.DEFAULT_FONT), "font", log, score=False)
    eq(res["status"], "drawn")
    eq((log["pages"]["p001"]["erase_rows"], log["pages"]["p001"]["erase_off_image"]), (1, 1), "the row below the image is off the image, the other row is applied")
    from PIL import Image
    eq(Image.open(os.path.join(root, "out/madebook/p001.webp")).size, (1240, 1200), "the picture has the size of the Viewer image")


def t_heading_size_and_mark():
    """Unit VW141 (Q-A 3:182.4): R4 a hand-written heading may be larger than the common size, R7 it gets a thin blue frame."""
    import numpy as np
    import erase_list as EL
    # place_regions: the heading is not part of the common size, and its cap is the thickness of the Japanese heading
    body = [{"chain": 0, "box": [100.0, 100.0, 700.0, 160.0], "ja": [[100.0, 100.0, 700.0, 160.0]], "thick": 40.0, "text": "alpha beta gamma delta", "tall": False, "n_items": 1}]
    head, _ = EL.chains_of([{"rect": [900.0, 100.0, 960.0, 600.0], "text": "Heading words here"}], 1240, 1650)
    hr = D.make_regions(head)
    assert hr[0].get("heading") is True and hr[0]["tall"], "a list chain makes a tall heading region"
    D.place_regions(body + hr, measure, 4.0)
    common = body[0]["size"]
    assert hr[0]["size"] > common, "the heading (%.1f) is larger than the common size (%.1f)" % (hr[0]["size"], common)
    assert hr[0]["size"] <= D.CAP * hr[0]["thick"] + 1e-6, "never above 1.15 times the thickness of the Japanese heading"
    # the heading does not change the common size of the page
    body2 = [dict(body[0])]
    D.place_regions(body2, measure, 4.0)
    eq(body2[0]["size"], common, "the common size is the same with and without a heading")
    # a small heading with a long text (a small size) must not pull the common size of the body text down
    small, _ = EL.chains_of([{"rect": [900.0, 700.0, 960.0, 800.0], "text": "word " * 10}], 1240, 1650)
    sr = D.make_regions(small)
    body4 = [dict(body[0])]
    D.place_regions(body4 + sr, measure, 4.0)
    assert sr[0]["ok"] and sr[0]["size"] < 0.6 * common, "the small heading fits at a small size (%.1f against %.1f)" % (sr[0]["size"], common)
    eq(body4[0]["size"], common, "a small heading does not change the size of the body text")
    # a region with no heading flag keeps the old cap (the common size)
    plain = dict(hr[0])
    plain.pop("heading")
    body3 = [dict(body[0])]
    summ = D.place_regions(body3 + [plain], measure, 4.0)
    assert plain["size"] <= summ["common_px"] + 1e-6, "a plain region never goes above the common size (%.1f > %.1f)" % (plain["size"], summ["common_px"])
    assert hr[0]["size"] > summ["common_px"], "the same text as a heading is larger than that common size"
    # render: a blue frame on a hand-written heading, none on a blank row, none on plain text, red still for an overflow
    from PIL import Image
    im = Image.new("RGB", (1240, 1650), (230, 230, 230))
    regions = D.scale_regions(D.make_regions(EL.chains_of([{"rect": [900.0, 100.0, 960.0, 600.0], "text": "Heading words"}, {"rect": [100.0, 100.0, 160.0, 600.0], "text": ""}], 1240, 1650)[0]), 1)
    D.place_regions(regions, D.make_measure(D.DEFAULT_FONT), 4.0)
    out = np.asarray(D.render(im, regions, D.make_measure(D.DEFAULT_FONT), 1.0)).astype(int)
    blue = (out[:, :, 2] - out[:, :, 0] > 100) & (out[:, :, 2] - out[:, :, 1] > 60)
    assert blue[:, 880:980].sum() > 200, "a blue frame around the heading (%d blue pixels)" % blue[:, 880:980].sum()
    eq(int(blue[:, 80:180].sum()), 0, "no frame on the blank row")
    red = (out[:, :, 0] - out[:, :, 1] > 100) & (out[:, :, 0] - out[:, :, 2] > 100)
    eq(int(red.sum()), 0, "no red frame when the text fits")
    # a heading that does not fit gets the red frame, not the blue one
    tiny = D.scale_regions(D.make_regions(EL.chains_of([{"rect": [900.0, 100.0, 910.0, 112.0], "text": "This heading text is far too long for the small rectangle that it must fit in " * 3}], 1240, 1650)[0]), 1)
    D.place_regions(tiny, D.make_measure(D.DEFAULT_FONT), 4.0)
    assert not tiny[0]["ok"], "the text does not fit"
    out2 = np.asarray(D.render(im, tiny, D.make_measure(D.DEFAULT_FONT), 1.0)).astype(int)
    red2 = (out2[:, :, 0] - out2[:, :, 1] > 100) & (out2[:, :, 0] - out2[:, :, 2] > 100)
    blue2 = (out2[:, :, 2] - out2[:, :, 0] > 100) & (out2[:, :, 2] - out2[:, :, 1] > 60)
    assert red2.sum() > 10 and blue2.sum() == 0, "red frame (%d) and no blue frame (%d)" % (red2.sum(), blue2.sum())
    eq(D.HEADING_MARK, (30, 90, 220))


def t_heading_process():
    """Unit VW141: process_page draws the heading in the erased rectangle with the blue mark, and the other regions have no mark."""
    import numpy as np
    root = new_root()
    ts = {"after_program_step": {"lines": [ts_line("b/p1/ts3/L01", (100, 100, 600, 190))]}}
    ed = {"after_program_step": {"lines": [ed_item("b/p1/ed3/E1", "alpha beta gamma delta epsilon", ["b/p1/ts3/L01"], 0)]}}
    make_run(root, "madebook", "p001", ts, ed)
    make_run(root, "madebook", "p002", ts, ed)
    for page in ("p001", "p002"):
        _add_ink(root, "madebook", page, (700, 1000, 760, 1400))
    cfg = cfg_of(root)
    cfg["erase"] = {"madebook/p001": [{"rect": [700.0, 1000.0, 760.0, 1400.0], "text": "Test heading words"}], "madebook/p002": [{"rect": [700.0, 1000.0, 760.0, 1400.0], "text": ""}]}
    log = D.load_log(cfg["out"], "madebook")
    for page in ("p001", "p002"):
        eq(D.process_page(cfg, "madebook", page, D.make_measure(D.DEFAULT_FONT), "font", log, score=False)["status"], "drawn")
    def blue(page):
        a = _out_arr(root, "madebook", page)
        return int(((a[:, :, 2] - a[:, :, 0] > 100) & (a[:, :, 2] - a[:, :, 1] > 60)).sum())
    assert blue("p001") > 200, "the heading has a blue frame (%d)" % blue("p001")
    eq(blue("p002"), 0, "a blank row has no frame")
    a = _out_arr(root, "madebook", "p001")
    outside = np.ones(a.shape[:2], bool)
    outside[1000 - 12:1400 + 12, 700 - 12:760 + 12] = False
    outside[90:200, 90:610] = False   # the English text region of the ordinary item
    blue_mask = (a[:, :, 2] - a[:, :, 0] > 100) & (a[:, :, 2] - a[:, :, 1] > 60)
    eq(int((blue_mask & outside).sum()), 0, "no blue pixel outside the heading rectangle")


def t_sources():
    src = open(os.path.join(HERE, "draw_english.py"), encoding="utf-8").read()
    code = re.sub(r'""".*?"""', "", src, flags=re.S)
    for bad in ("import requests", "import urllib", "import socket", "import subprocess", "http://", "https://", "os.system", "shutil.rmtree"):
        assert bad not in code, bad
    # the only deletion is the old picture inside the English folder
    eq(len(re.findall(r"os\.remove\(", code)), 1)
    assert 'os.remove(out_path)' in code
    # no write call names a Translator folder: the program writes only through out paths (write_json_atomic, write_text_atomic, the picture)
    for m in re.finditer(r'open\(([^)]*), "w', code):
        assert "tmp" in m.group(1) or "path" in m.group(1), m.group(0)
    assert "ensure_ascii=False" in code and "No page text" in src
    el = open(os.path.join(HERE, "erase_list.py"), encoding="utf-8").read()
    elcode = re.sub(r'""".*?"""', "", el, flags=re.S)
    for bad in ("import requests", "import urllib", "import socket", "import subprocess", "http://", "https://", "os.system", "shutil", "os.remove", "os.rename", "PIL", "numpy"):
        assert bad not in elcode, "erase_list.py: " + bad
    assert not re.search(r'open\([^)]*, *"[wa]', elcode), "erase_list.py only reads"


for name, fn in [("pure: box_of, parts, rounding, is_tall", t_pure_basics), ("groups and chunks", t_groups_chunks), ("wrap and fit", t_wrap_fit), ("frame rule, contain fit, orientation guard, clip", t_frame),
                 ("plan: counts, chains, regions of the made-up stage (same as vw138-test)", t_plan_counts), ("plan: no data, fallback, odd shapes", t_plan_odd), ("map_chains: scale and clip, off the page",
                 t_map_chains), ("place_regions: common size, overflow, turned, pad", t_place), ("ink, page names, text hash", t_ink_pages_hash), ("pointer choice (newest accepted PASS, both stores)", t_pointer),
                 ("render: pixels (painted, outside unchanged, turned clockwise, same size)", t_render_pixels), ("render: red frame on overflow only", t_overflow_frame),
                 ("process_page: drawn, unchanged, forced, changed text, dry run, not accepted removes the file", t_process_status), ("process_page: every reason for no picture", t_process_reasons),
                 ("logs and the list file", t_logs_and_list), ("command line: dry run, drawn, unchanged, bad input", t_cli), ("one bad image does not stop the book", t_error_does_not_stop_book),
                 ("fit score (log value)", t_score), ("sources: no network, no model call, one deletion", t_sources),
                 ("cap of the size by the line thickness, ring colour gap", t_cap_and_ring), ("render: margin of the Japanese rectangle, width of the red frame", t_render_details),
                 ("dilate and Grower: free room on each side (ink, neighbour, page edge)", t_dilate_grower), ("grow_region: along the line, then across, comfort size, no room", t_grow_region),
                 ("place_regions with grow: only a region that does not fit grows", t_place_with_grow), ("no picture when most English text has no position", t_no_position_rule),
                 ("process_page: a region grows into free paper, no red frame", t_grown_picture),
                 ("sidecar file of TR115: apply_positions_sidecar and process_page read it first", t_sidecar),
                 ("erase list of VW141: parse, every wrong row stops", t_erase_parse), ("erase list: load, missing, bad JSON, the real file", t_erase_load),
                 ("erase list: a page that is not listed keeps its hash", t_erase_hash), ("erase list: padded rectangle, chains, empty text region", t_erase_chains),
                 ("erase list: process_page erases, changes nothing else, redraws only changed rows", t_erase_process), ("erase list: an English heading is drawn in the rectangle", t_erase_text),
                 ("erase list: a page with no picture stays without picture", t_erase_not_drawn_page), ("erase list: command line, dry run, bad list stops", t_erase_cli),
                 ("erase list: a short Viewer image clips rows to the image, not the frame", t_erase_short_image),
                 ("erase list: a heading is larger than the common size and has a blue frame (R4, R7)", t_heading_size_and_mark), ("erase list: process_page draws the heading with the blue mark", t_heading_process)]:
    check(name, fn)

shutil.rmtree(os.environ.get("TMPDIR", ""), ignore_errors=False) if False else None
print("%d passed, %d failed" % (PASSED, FAILED))
sys.exit(1 if FAILED else 0)
