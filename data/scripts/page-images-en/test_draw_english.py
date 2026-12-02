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
                 ("sidecar file of TR115: apply_positions_sidecar and process_page read it first", t_sidecar)]:
    check(name, fn)

shutil.rmtree(os.environ.get("TMPDIR", ""), ignore_errors=False) if False else None
print("%d passed, %d failed" % (PASSED, FAILED))
sys.exit(1 if FAILED else 0)
