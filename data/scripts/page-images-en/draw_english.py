#!/usr/bin/env python3
"""Unit VW139 (plan P54, card P54.22): draw the English text of a translated page onto its Viewer page image, once, and store the picture.

Owner design: Q-A 3:173.2 "Stored English picture" (a program draws English onto each translated page image once; the database stores the original and the
English picture), Q-A 3:174.2 (draw on the Viewer WebP: same size, same name, folder <V2>/data/page-images-en/<book>/pNNN.webp), 3:174.3 (by command, per book;
a text-hash log, so a rerun draws only changed pages; the newest accepted PASS run), 3:174.4 (a page with no position or a failed guard gets no file, and a list file),
3:170.5 (frame rule: contain fit, frame height 1650 for a 1240 px wide image shorter than 1650; one guard: opposite orientation gives no picture),
3:168.3 (no position: Japanese stays; overflow: smallest size with a red frame; vertical text: English turned 90 degrees clockwise).
Algorithm: the checked prototype /Users/nghiango-mbp/projects/kendo-translation/tools/aki-main/box-position-proto/render.py (Q-A 3:166.5) and its TypeScript port
app/lib/page-overlay.ts (unit VW138). Words: a "text region" is the rectangle of the page that holds the Japanese lines of one English item
(in this project a "box" is a grid cell). A "chain" is a set of English items that share a Japanese line: one flow of English.

This program makes no model call and never writes into the Translator folders. It reads the book store pointers, the run folder
(results/TS_3.json, results/ED_3.json, page/ocr.json), and the Viewer page image. It writes only into the English folder (default <V2>/data/page-images-en).
Needs Pillow and numpy: run it with /Users/nghiango-mbp/projects/kendo-translation/tools/ndlocr-lite/venv/bin/python -B draw_english.py --book <slug>.
Output files of a book <slug>: <out>/<slug>/pNNN.webp, <out>/_log/<slug>.json (one record per page with the text hash), <out>/_log/<slug>-no-picture.txt (the list).
No page text is printed.
Unit VW141 (Q-A 3:181.1 to 3:181.4): the hand list erase_list.json (module erase_list.py) names rectangles of Japanese ink that no English item covers, for example a big
display heading. The program paints each rectangle with the paper colour, and writes the English heading of the row there when the row has one. Only listed pages change.
"""
import argparse
import hashlib
import json
import math
import os
import statistics
import sys
import time

PROGRAM_VERSION = "vw139-2"
HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import erase_list as EL  # noqa: E402  (unit VW141: the hand list of Japanese ink to erase)
DEFAULT_ERASE_LIST = os.path.join(HERE, "erase_list.json")
DEFAULT_FONT = "/System/Library/Fonts/Supplemental/Arial.ttf"
KINDS = ("lines", "block_title", "line_caption", "block_pillar", "block_folio", "block_figure")
MIN_PT = 5.0          # the smallest English size (points on an A4 page 210 mm wide). Q-A 3:175.4: 5 pt, was 6 pt
COMFORT_PT = 6.0      # a region that does not fit grows into free space until it fits at this size (or at MIN_PT when the free space is not enough)
INK_LEVEL = 170       # a Viewer pixel darker than this is ink: a grown region never covers it
GROW_MARGIN = 0.015   # share of the page width kept free at the page edge when a region grows
NO_POS_MAX = 0.5      # a page whose English items have no position for more than this share gets no picture (the Japanese would stay almost everywhere)
CAP = 1.15            # the largest English size, as a multiple of the thickness of the Japanese lines
GAP = 2.5             # rectangles whose gap is below GAP times the line thickness form one text region
TALL_RATIO = 1.5      # a text region taller than this times its width holds vertical Japanese
LINE_HEIGHT = 1.2
WEBP_QUALITY = 70
HEADING_MARK = (30, 90, 220)   # unit VW141 (Q-A 3:182.4, R7): a thin blue frame around a hand-written heading (the red frame stays for an overflow)
LOW_FIT = 0.85        # FIT-CHECK threshold: a page below it is listed as "low fit" (it is still drawn)
STAGE = 3             # the stage that readers see: ED_3 with the positions of TS_3
SUPERSAMPLE = 2       # the text is laid out and drawn on an image that is this many times larger, then scaled down (smooth small text, half-pixel sizes)


# ------------------------------------------------------------------ small helpers (pure)

def _obj(v):
    return v if isinstance(v, dict) else None


def _arr(v):
    return v if isinstance(v, list) else []


def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def parts(doc):
    """The same pick as lib/page.ts pickParts: after_program_step, else model_result, else nothing."""
    d = _obj(doc) or {}
    return _obj(d.get("after_program_step")) or _obj(d.get("model_result")) or {}


def box_of(points):
    """The rectangle of 4 corner points, or None when the points are not at least 4 pairs of numbers."""
    p = _arr(points)
    if len(p) < 4:
        return None
    xs, ys = [], []
    for q in p:
        a = _arr(q)
        x = _num(a[0]) if len(a) > 0 else None
        y = _num(a[1]) if len(a) > 1 else None
        if x is None or y is None:
            return None
        xs.append(x)
        ys.append(y)
    return [min(xs), min(ys), max(xs), max(ys)]


def touch(a, b, pad):
    return not (a[2] + pad < b[0] or b[2] + pad < a[0] or a[3] + pad < b[1] or b[3] + pad < a[1])


def union(rs):
    return [min(r[0] for r in rs), min(r[1] for r in rs), max(r[2] for r in rs), max(r[3] for r in rs)]


def is_tall(r):
    return (r[3] - r[1]) > TALL_RATIO * (r[2] - r[0])


def groups_of(rs):
    """Join rectangles that touch (gap below GAP times the line thickness) into groups. Return (groups, thick)."""
    thick = float(statistics.median([min(r[2] - r[0], r[3] - r[1]) for r in rs]))
    pad = GAP * thick
    gs = [[r] for r in rs]
    merged = True
    while merged:
        merged = False
        for i in range(len(gs)):
            for j in range(i + 1, len(gs)):
                if any(touch(a, b, pad) for a in gs[i] for b in gs[j]):
                    gs[i] += gs.pop(j)
                    merged = True
                    break
            if merged:
                break
    return gs, thick


def chunks_of(words, rects):
    """Cut the words over the regions in proportion to the area of each region. The last region takes the rest. Python round() is half to even."""
    areas = [max(1.0, (r[2] - r[0]) * (r[3] - r[1])) for r in rects]
    total, cum, prev, cut = sum(areas), 0.0, 0, []
    for a in areas:
        cum += a
        k = int(round(len(words) * cum / total))
        cut.append((prev, k))
        prev = k
    cut[-1] = (cut[-1][0], len(words))
    return [" ".join(words[a:b]) if b > a else "" for a, b in cut]


def wrap(text, measure, px, width):
    """Greedy word wrap. A word that is wider than the width is cut by characters."""
    lines, cur = [], ""
    for word in text.split():
        trial = word if not cur else cur + " " + word
        if measure(trial, px) <= width:
            cur = trial
            continue
        if cur:
            lines.append(cur)
            cur = ""
        while measure(word, px) > width and len(word) > 1:
            k = len(word)
            while k > 1 and measure(word[:k], px) > width:
                k -= 1
            lines.append(word[:k])
            word = word[k:]
        cur = word
    if cur:
        lines.append(cur)
    return lines


def fit(text, width, height, px_min, px_max, measure):
    """The largest whole size in [px_min, px_max] at which the wrapped text fits. Return (size, lines, ok). No fit: the smallest size and ok False."""
    lo, hi, best = int(math.ceil(px_min)), int(max(math.ceil(px_min), px_max)), None
    while lo <= hi:
        mid = (lo + hi) // 2
        ls = wrap(text, measure, mid, width)
        if len(ls) * mid * LINE_HEIGHT <= height:
            best, lo = (mid, ls), mid + 1
        else:
            hi = mid - 1
    if best:
        return best[0], best[1], True
    px = int(math.ceil(px_min))
    return px, wrap(text, measure, px, width), False


def min_px_for(width, pt=None):
    """MIN_PT (or pt) on an A4 page of 210 mm, for an image of this width in px."""
    return (MIN_PT if pt is None else pt) / (210.0 / 25.4 * 72.0 / width)


def pt_of(px, width):
    return px * (210.0 / 25.4 * 72.0 / width)


# ------------------------------------------------------------------ the frame rule (Q-A 3:170.5)

def frame_size(vw, vh):
    """The frame that the OCR page is fitted into. The Viewer image of a 1240 px wide page that is shorter than 1650 px lost its bottom strip (kata_full 1240 x 1566),
    so the frame keeps the full height 1650. FIT-CHECK: with this frame all 20 pages of kata_full reach 0.85 to 0.95."""
    if vw == 1240 and vh < 1650:
        return 1240, 1650
    return vw, vh


def contain_map(ow, oh, fw, fh):
    """Scale the OCR page into the frame so that the whole page fits (contain), centered. Return (scale, left, top)."""
    s = min(fw / ow, fh / oh)
    return s, (fw - ow * s) / 2.0, (fh - oh * s) / 2.0


def orientation_ok(ow, oh, fw, fh):
    """The one guard: a page that is wide in one image and tall in the other is turned. No picture then."""
    return (ow >= oh) == (fw >= fh)


def map_rect(r, s, left, top):
    return [left + r[0] * s, top + r[1] * s, left + r[2] * s, top + r[3] * s]


def clip_rect(r, w, h, min_side=2.0):
    """The part of the rectangle that lies on the image, or None when less than min_side px is left in one direction."""
    c = [max(0.0, r[0]), max(0.0, r[1]), min(float(w), r[2]), min(float(h), r[3])]
    return c if (c[2] - c[0]) >= min_side and (c[3] - c[1]) >= min_side else None


# ------------------------------------------------------------------ plan: which English goes to which Japanese lines

SIDECAR_SCHEMA = "positions-sidecar-v1"


def apply_positions_sidecar(ts_doc, side):
    """Unit TR115 (Q-A 3:170.3, 3:176.6): a copy of TS_n with the positions of the sidecar file results/positions_TS_<n>.json.

    The Translator command relink-page writes the sidecar. An item that the sidecar lists gets its position (a dict with a box, or None).
    The other items keep the position of TS_n. The same rule as app/lib/positions-sidecar.ts applyPositionsSidecar.
    Return (doc, used): used is the number of items that got a position from the sidecar. Without a usable sidecar the doc itself and 0.
    """
    s, root = _obj(side), _obj(ts_doc)
    items = _obj((s or {}).get("items"))
    if s is None or s.get("schema") != SIDECAR_SCHEMA or items is None or root is None:
        return ts_doc, 0
    key = "after_program_step" if _obj(root.get("after_program_step")) else "model_result" if _obj(root.get("model_result")) else None
    if key is None:
        return ts_doc, 0
    used, out = 0, {}
    for name, value in root[key].items():
        if not isinstance(value, list):
            out[name] = value
            continue
        new = []
        for it in value:
            o = _obj(it)
            iid = o.get("item_id") if o is not None else None
            if o is None or not isinstance(iid, str) or iid not in items:
                new.append(it)
                continue
            pos = items[iid]
            if pos is not None and _obj(pos) is None:    # a broken entry leaves the position of TS_n
                new.append(it)
                continue
            used += 1
            new.append(dict(o, position=pos))
        out[name] = new
    if used == 0:
        return ts_doc, 0
    doc = dict(root)
    doc[key] = out
    return doc, used


def page_inputs(ts_doc, ed_doc):
    """The pieces of TS_3 and ED_3 that the drawing uses: the English items and the position box of each Japanese item. Used for the plan and for the hash."""
    tp, ep = parts(ts_doc), parts(ed_doc)
    pos = {}
    for k in KINDS:
        for it in _arr(tp.get(k)):
            o = _obj(it)
            if o and isinstance(o.get("item_id"), str) and o["item_id"]:
                pos[o["item_id"]] = box_of((_obj(o.get("position")) or {}).get("box"))
    items = []
    for k in KINDS:
        for it in _arr(ep.get(k)):
            o = _obj(it)
            if o and isinstance(o.get("text"), str) and o["text"].strip():
                refs = [r for r in _arr(o.get("ja_refs")) if isinstance(r, str)]
                order = _num(o.get("order"))
                items.append({"item_id": o.get("item_id") if isinstance(o.get("item_id"), str) else "", "text": o["text"], "ja_refs": refs, "order": order})
    lines = [_obj(it) for it in _arr(tp.get("lines"))]
    ts_lines = [o for o in lines if o is not None]
    return {"items": items, "pos": pos, "ts_lines": len(ts_lines), "ts_lines_with_position": sum(1 for o in ts_lines if box_of((_obj(o.get("position")) or {}).get("box")) is not None)}


def build_plan(inp):
    """Chain the English items that share a Japanese line and collect the positioned rectangles of each chain (OCR pixels)."""
    items, pos = inp["items"], inp["pos"]
    parent = list(range(len(items)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    owner = {}
    for n, it in enumerate(items):
        for r in it["ja_refs"]:
            if r in owner:
                parent[find(n)] = find(owner[r])
            owner[r] = n
    groups = {}
    for n in range(len(items)):
        groups.setdefault(find(n), []).append(n)
    counts = {"en_items": len(items), "chains": len(groups), "drawn_items": 0, "no_position": 0, "partial": 0, "ts_lines": inp["ts_lines"], "ts_lines_with_position": inp["ts_lines_with_position"]}
    chains, no_position_ids = [], []
    for members in groups.values():
        refs = []
        for n in members:
            for r in items[n]["ja_refs"]:
                if r not in refs:
                    refs.append(r)
        rects = [pos[r] for r in refs if pos.get(r) is not None]
        if not rects:
            counts["no_position"] += len(members)
            no_position_ids.extend(items[n]["item_id"] for n in members)
            continue
        if len(rects) < len(refs):
            counts["partial"] += len(members)
        ordered = sorted(members, key=lambda n: (items[n]["order"] if items[n]["order"] is not None else n))
        chains.append({"text": " ".join(items[n]["text"] for n in ordered), "rects": rects, "n_items": len(members)})
        counts["drawn_items"] += len(members)
    return {"chains": chains, "counts": counts, "no_position_ids": no_position_ids}


def map_chains(plan, s, left, top, w, h):
    """Put the chains on the Viewer image: scale, shift, clip to the image. A chain with no rectangle left on the image is off the page: its Japanese stays."""
    out, off_page = [], 0
    for c in plan["chains"]:
        rects = [clip_rect(map_rect(r, s, left, top), w, h) for r in c["rects"]]
        rects = [r for r in rects if r is not None]
        if not rects:
            off_page += c["n_items"]
            continue
        out.append({"text": c["text"], "rects": rects, "n_items": c["n_items"]})
    return out, off_page


def make_regions(chains):
    """One text region for each group of rectangles. The words of a chain are shared over its regions by area."""
    regions = []
    for ci, c in enumerate(chains):
        gs, thick = groups_of(c["rects"])
        rects = [union(g) for g in gs]
        texts = chunks_of(c["text"].split(), rects)
        for g, r, t in zip(gs, rects, texts):
            reg = {"chain": ci, "box": r, "ja": g, "thick": thick, "text": t, "tall": is_tall(r), "n_items": c["n_items"]}
            if c.get("heading"):
                reg["heading"] = True   # unit VW141: a row of the erase list
            regions.append(reg)
    return regions


def scale_regions(regions, k):
    """A copy of the regions with every coordinate multiplied by k (the work image is k times larger than the Viewer image)."""
    out = []
    for r in regions:
        c = dict(r)
        c["box"] = [v * k for v in r["box"]]
        c["ja"] = [[v * k for v in j] for j in r["ja"]]
        c["thick"] = r["thick"] * k
        out.append(c)
    return out


def painted_boxes(regions, k, w, h, margin=2):
    """The rectangles of the Viewer image (whole pixels) that the drawing changes: every text region and every Japanese rectangle, with a margin."""
    out = []
    for r in regions:
        for b in [r["box"]] + list(r["ja"]):
            x0, y0 = max(0, int(math.floor(b[0] / k)) - margin), max(0, int(math.floor(b[1] / k)) - margin)
            x1, y1 = min(w, int(math.ceil(b[2] / k)) + margin), min(h, int(math.ceil(b[3] / k)) + margin)
            if x1 > x0 and y1 > y0:
                out.append((x0, y0, x1, y1))
    return out


def compose(im, work_out, regions, k):
    """The Viewer image with the drawn parts taken from the scaled-down work image. Every other pixel stays as it is in the original (no blur)."""
    from PIL import Image
    down = work_out.resize(im.size, Image.LANCZOS)
    res = im.copy()
    for b in painted_boxes(regions, k, im.width, im.height):
        res.paste(down.crop(b), (b[0], b[1]))
    return res


# ------------------------------------------------------------------ grow into free space (Q-A 3:175.2: "auto shrink the text to fit the box", then more room)

def dilate(a, n):
    """A boolean array with every True spread n pixels in x and then in y (a square of 2n+1 pixels)."""
    out = a.copy()
    for s in range(1, n + 1):
        out[:, s:] |= a[:, :-s]
        out[:, :-s] |= a[:, s:]
    mid = out.copy()
    for s in range(1, n + 1):
        out[s:, :] |= mid[:-s, :]
        out[:-s, :] |= mid[s:, :]
    return out


class Grower:
    """Finds free room around a text region. Two boolean maps at the size of the Viewer image: ink (dark pixels spread 2 px, and a free band at the page edge) and claimed (the boxes of all text regions)."""

    SKIP = 3  # ink within this many px of the region is its own glyph edge, not a neighbour

    def __init__(self, gray, regions, k):
        import numpy as np
        self.h, self.w = gray.shape
        self.k = k
        self.ink = dilate(gray < INK_LEVEL, 2)
        m = max(2, int(round(GROW_MARGIN * self.w)))
        self.ink[:m, :] = True
        self.ink[-m:, :] = True
        self.ink[:, :m] = True
        self.ink[:, -m:] = True
        self.claimed = np.zeros((self.h, self.w), dtype=bool)
        for r in regions:
            self.claim(r["box"])

    def px(self, box):
        """The box (work px) as whole Viewer pixels, clipped to the image."""
        k = float(self.k)
        return (max(0, int(math.floor(box[0] / k))), max(0, int(math.floor(box[1] / k))), min(self.w, int(math.ceil(box[2] / k))), min(self.h, int(math.ceil(box[3] / k))))

    def claim(self, box):
        x0, y0, x1, y1 = self.px(box)
        self.claimed[y0:y1, x0:x1] = True

    def extent(self, px, side):
        """How many whole pixels the box can grow on this side before it meets ink or another region."""
        x0, y0, x1, y1 = px
        if side == "right":
            sl = (self.ink[y0:y1, x1:], self.claimed[y0:y1, x1:])
        elif side == "left":
            sl = (self.ink[y0:y1, :x0][:, ::-1], self.claimed[y0:y1, :x0][:, ::-1])
        elif side == "down":
            sl = (self.ink[y1:, x0:x1].T, self.claimed[y1:, x0:x1].T)
        else:
            sl = (self.ink[:y0, x0:x1][::-1].T, self.claimed[:y0, x0:x1][::-1].T)
        ink, cl = sl[0].any(axis=0).copy(), sl[1].any(axis=0)
        ink[:self.SKIP] = False
        blocked = ink | cl
        if blocked.size == 0:
            return 0
        return int(blocked.argmax()) if blocked.any() else int(blocked.size)


def grow_region(r, grower, measure, min_px, want_px, pad_min):
    """Give a region that does not fit more room: first along the text line, then across it. The new box is as small as it can be.
    Aim for want_px; when even the most room does not give want_px, aim for min_px. Return True when the box changed."""
    k = grower.k
    x0, y0, x1, y1 = grower.px(r["box"])
    turned = r["tall"]
    along = ("up", "down") if turned else ("left", "right")
    across = ("left", "right") if turned else ("up", "down")
    e_al = [grower.extent((x0, y0, x1, y1), s) for s in along]
    full_al = grow_box((x0, y0, x1, y1), along, e_al)
    e_ac = [grower.extent(full_al, s) for s in across]

    def box_at(t):
        t1, t2 = min(t, 1.0), max(0.0, t - 1.0)
        b = grow_box((x0, y0, x1, y1), along, [int(round(t1 * e)) for e in e_al])
        b = grow_box(b, across, [int(round(t2 * e)) for e in e_ac]) if t2 > 0 else b
        return [v * k for v in b]

    def fits(box, px):
        w, h = box[2] - box[0], box[3] - box[1]
        if turned:
            w, h = h, w
        pad = max(pad_min, 0.04 * min(w, h))
        return fit(r["text"], w - 2 * pad, h - 2 * pad, px, px, measure)[2]

    if not any(e_al) and not any(e_ac):
        return False
    top = box_at(2.0)
    px = want_px if fits(top, want_px) else min_px
    if not fits(top, px):
        r["box"] = top
        grower.claim(top)
        return True
    lo, hi = 0.0, 2.0
    for _ in range(12):
        mid = (lo + hi) / 2.0
        if fits(box_at(mid), px):
            hi = mid
        else:
            lo = mid
    r["box"] = box_at(hi)
    grower.claim(r["box"])
    return True


def grow_box(b, sides, amounts):
    """The box (x0, y0, x1, y1) grown by the amounts on the two sides (names up, down, left, right)."""
    x0, y0, x1, y1 = b
    for s, a in zip(sides, amounts):
        if s == "left":
            x0 -= a
        elif s == "right":
            x1 += a
        elif s == "up":
            y0 -= a
        else:
            y1 += a
    return (x0, y0, x1, y1)


def place_regions(regions, measure, min_px, pad_min=2.0, grow=None):
    """Find the size and the lines of each text region. The page uses one common size: the median of the sizes that fit. A region never gets more than that size.
    Fills size, lines, ok, turned, w, h, pad in each region. Return the summary.
    grow is None or a function (region, cap) that gives a region that does not fit more room (it may change r["box"] and returns True then)."""
    first = []
    for r in regions:
        if not r["text"] or r.get("heading"):   # a hand-written heading (unit VW141) does not set the common size of the page
            continue
        w, h = r["box"][2] - r["box"][0], r["box"][3] - r["box"][1]
        if r["tall"]:
            w, h = h, w
        pad = max(pad_min, 0.04 * min(w, h))
        size, _, ok = fit(r["text"], w - 2 * pad, h - 2 * pad, min_px, CAP * r["thick"], measure)
        if ok:
            first.append(size)
    common = float(statistics.median(first)) if first else None
    bad_chains, grown = set(), 0
    for r in regions:
        r["size"], r["lines"], r["ok"], r["turned"] = None, [], True, False
        if not r["text"]:
            continue
        w, h = r["box"][2] - r["box"][0], r["box"][3] - r["box"][1]
        turned = r["tall"]
        if turned:
            w, h = h, w
        pad = max(pad_min, 0.04 * min(w, h))
        cap = CAP * r["thick"] if common is None else max(min_px, min(CAP * r["thick"], common))
        if r.get("heading"):   # unit VW141 (Q-A 3:182.4, R4): a hand-written heading may grow up to the thickness of the Japanese heading
            cap = max(min_px, CAP * r["thick"])
        size, lines, ok = fit(r["text"], w - 2 * pad, h - 2 * pad, min_px, cap, measure)
        if not ok and grow is not None and grow(r, cap):
            grown += 1
            w, h = r["box"][2] - r["box"][0], r["box"][3] - r["box"][1]
            if turned:
                w, h = h, w
            pad = max(pad_min, 0.04 * min(w, h))
            size, lines, ok = fit(r["text"], w - 2 * pad, h - 2 * pad, min_px, cap, measure)
        r.update({"size": size, "lines": lines, "ok": ok, "turned": turned, "w": w, "h": h, "pad": pad})
        if not ok:
            bad_chains.add(r["chain"])
    return {"common_px": common, "overflow_chains": len(bad_chains), "grown": grown}


def ink_for(bg):
    return (0, 0, 0) if 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] > 128 else (255, 255, 255)


# ------------------------------------------------------------------ the drawing (needs Pillow and numpy)

def ring_colour(arr, r, grow, inner):
    """The median colour of a ring of pixels around the rectangle r (an outer ring of `grow` px, with a gap of `inner` px next to the rectangle)."""
    import numpy as np
    h, w = arr.shape[:2]
    x0, y0, x1, y1 = max(0, int(r[0]) - grow), max(0, int(r[1]) - grow), min(w, int(r[2]) + grow), min(h, int(r[3]) + grow)
    ix0, iy0, ix1, iy1 = max(0, int(r[0]) - inner), max(0, int(r[1]) - inner), min(w, int(r[2]) + inner), min(h, int(r[3]) + inner)
    strips = [arr[y0:iy0, x0:x1].reshape(-1, 3), arr[iy1:y1, x0:x1].reshape(-1, 3), arr[iy0:iy1, x0:ix0].reshape(-1, 3), arr[iy0:iy1, ix1:x1].reshape(-1, 3)]
    strips = [s for s in strips if len(s)]
    px = np.concatenate(strips) if strips else arr.reshape(-1, 3)[:1]
    return tuple(int(v) for v in np.median(px, axis=0))


def make_measure(font_path):
    from PIL import ImageFont
    cache = {}

    def font(px):
        px = max(1, int(round(px)))
        if px not in cache:
            cache[px] = ImageFont.truetype(font_path, px)
        return cache[px]

    def measure(text, px):
        return font(px).getlength(text)

    measure.font = font
    return measure


def render(im, regions, measure, scale):
    """Draw the regions on a copy of the image (RGB). Return the new image. `scale` is the scale from OCR pixels to image pixels (sets the ring sizes)."""
    import numpy as np
    from PIL import Image, ImageDraw
    arr = np.asarray(im)
    out = im.copy()
    d = ImageDraw.Draw(out)
    grow_r, grow_j, inner = max(3, int(round(12 * scale))), max(2, int(round(8 * scale))), max(1, int(round(2 * scale)))
    by_chain = {}
    for r in regions:
        by_chain.setdefault(r["chain"], []).append(r)
    for rs in by_chain.values():
        for r in rs:
            r["bg"] = ring_colour(arr, r["box"], grow_r, inner)
            for j in r["ja"]:
                d.rectangle([j[0] - 1, j[1] - 1, j[2] + 1, j[3] + 1], fill=ring_colour(arr, j, grow_j, inner))
        for r in rs:
            d.rectangle(r["box"], fill=r["bg"])
    frame_w = max(3, im.width // 400)  # 6 px on the work image, 3 px on the Viewer image (a thinner line loses its colour in the WebP)
    for r in regions:
        if not r["text"]:
            continue
        w, h, pad, size = r["w"], r["h"], r["pad"], r["size"]
        cv = Image.new("RGB", (max(1, int(w)), max(1, int(h))), r["bg"])
        cd = ImageDraw.Draw(cv)
        f = measure.font(size)
        ink = ink_for(r["bg"])
        y = pad
        for ln in r["lines"]:
            if y + size > h + (0 if r["ok"] else size):
                break
            cd.text((pad, y), ln, font=f, fill=ink)
            y += size * LINE_HEIGHT
        if r["turned"]:
            cv = cv.rotate(-90, expand=True)
        out.paste(cv, (int(r["box"][0]), int(r["box"][1])))
        d = ImageDraw.Draw(out)
        if not r["ok"]:
            d.rectangle(r["box"], outline=(255, 0, 0), width=frame_w)
        elif r.get("heading"):   # unit VW141 (Q-A 3:182.4, R7): mark a hand-written heading
            d.rectangle(r["box"], outline=HEADING_MARK, width=frame_w)
    return out


# ------------------------------------------------------------------ the ink score (log only, FIT-CHECK method)

def _ink(im):
    import numpy as np
    a = np.asarray(im.convert("L"), dtype=np.float32)
    lo, hi = np.percentile(a, 2), np.percentile(a, 98)
    return 1.0 - np.clip((a - lo) / max(hi - lo, 1.0), 0, 1)


def _ncc(a, b):
    import numpy as np
    a = a - a.mean()
    b = b - b.mean()
    d = float(np.sqrt((a * a).sum() * (b * b).sum()))
    return float((a * b).sum() / d) if d > 0 else 0.0


def fit_score(viewer_im, trans_path, s, left, top, q=4, win=6):
    """FIT-CHECK score (1 = the same picture): the ink of the Translator image, placed by the frame rule, against the ink of the Viewer image. Search a shift of +-win/q px."""
    import numpy as np
    from PIL import Image
    t = Image.open(trans_path)
    wv, hv = viewer_im.size
    mw, mh = max(1, round(t.width * s)), max(1, round(t.height * s))
    a = _ink(viewer_im.resize((max(1, wv // q), max(1, hv // q)), Image.BILINEAR))
    t.draft("L", (mw // q * 2, mh // q * 2))
    b = _ink(t.resize((max(1, mw // q), max(1, mh // q)), Image.BILINEAR))
    best = None
    for dy in range(-win, win + 1):
        for dx in range(-win, win + 1):
            canvas = np.zeros_like(a)
            x0, y0 = int(round(left)) // q + dx, int(round(top)) // q + dy
            xs, ys = max(0, x0), max(0, y0)
            xe, ye = min(a.shape[1], x0 + b.shape[1]), min(a.shape[0], y0 + b.shape[0])
            if xe <= xs or ye <= ys:
                continue
            canvas[ys:ye, xs:xe] = b[ys - y0:ye - y0, xs - x0:xe - x0]
            c = _ncc(a, canvas)
            if best is None or c > best:
                best = c
    return None if best is None else round(best, 3)


# ------------------------------------------------------------------ files, pointers, hash, log

def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False, sort_keys=True)
        f.write("\n")
    os.replace(tmp, path)


def write_text_atomic(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


def file_sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def best_pointer(data_dir, book, page):
    """The newest accepted PASS pointer of a page. The book store holds the current run (pages/) and the phase 3 store (agent-phase-3/pages/).
    Return (pointer, why): the pointer dict, or None with the reason."""
    found, accepted = [], []
    for sub in ("pages", os.path.join("agent-phase-3", "pages")):
        p = os.path.join(data_dir, "book-store", book, sub, page + ".json")
        if os.path.isfile(p):
            try:
                d = read_json(p)
            except (OSError, ValueError):
                continue
            if isinstance(d, dict):
                found.append(d)
                if d.get("accepted") is True and d.get("verdict") == "PASS" and isinstance(d.get("folder"), str):
                    accepted.append(d)
    if not found:
        return None, "no pointer"
    if not accepted:
        return None, "no accepted PASS run"
    accepted.sort(key=lambda d: str(d.get("accepted_utc") or ""))
    return accepted[-1], ""


def page_hash(inp, ocr_size, img_sha, frame, font_sha, erase=None):
    """The text hash of a page: everything that decides the picture. A rerun redraws a page only when this value changes.
    erase: the rows of the erase list for this page (unit VW141). A page with no rows adds no key, so its hash is the same as before the unit."""
    ed = [[it["item_id"], it["text"], it["ja_refs"], it["order"]] for it in inp["items"]]
    refs = sorted({r for it in inp["items"] for r in it["ja_refs"]})
    pos = [[r, inp["pos"].get(r)] for r in refs]
    doc = {"v": PROGRAM_VERSION, "ed": ed, "pos": pos, "ocr": list(ocr_size), "img": img_sha, "frame": list(frame), "font": font_sha}
    if erase:
        doc["erase"] = EL.hash_part(erase)
    blob = json.dumps(doc, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def expand_pages(spec, digits):
    """'p001,5,p010-p020,30-33' -> page names. A number is written with `digits` digits."""
    out = []

    def name(tok):
        tok = tok.strip()
        if tok.startswith("p"):
            tok = tok[1:]
        if not tok.isdigit():
            raise ValueError("Bad page: " + tok)
        return "p" + tok.zfill(digits)

    for part in [s for s in spec.split(",") if s.strip()]:
        if "-" in part:
            a, b = part.split("-", 1)
            na, nb = int(name(a)[1:]), int(name(b)[1:])
            out.extend("p" + str(i).zfill(digits) for i in range(na, nb + 1))
        else:
            out.append(name(part))
    seen = set()
    return [p for p in out if not (p in seen or seen.add(p))]


def load_log(out_dir, book):
    p = os.path.join(out_dir, "_log", book + ".json")
    try:
        d = read_json(p)
    except (OSError, ValueError):
        return {"program": PROGRAM_VERSION, "pages": {}}
    if not isinstance(d, dict) or not isinstance(d.get("pages"), dict):
        return {"program": PROGRAM_VERSION, "pages": {}}
    return d


def write_logs(out_dir, book, log):
    log["program"] = PROGRAM_VERSION
    write_json_atomic(os.path.join(out_dir, "_log", book + ".json"), log)
    lines = []
    for page in sorted(log["pages"]):
        rec = log["pages"][page]
        if rec.get("status") == "no_picture":
            lines.append("%s/%s no picture: %s" % (book, page, rec.get("reason", "")))
        elif rec.get("status") == "drawn" and isinstance(rec.get("score"), (int, float)) and rec["score"] < LOW_FIT:
            lines.append("%s/%s drawn, low fit %.2f: the OCR positions may sit off the printed lines" % (book, page, rec["score"]))
    write_text_atomic(os.path.join(out_dir, "_log", book + "-no-picture.txt"), "\n".join(lines) + ("\n" if lines else ""))


# ------------------------------------------------------------------ one page

def process_page(cfg, book, page, measure, font_sha, log, force=False, dry=False, score=True):
    """Draw one page. Return a result dict with status drawn, unchanged, planned (dry run) or no_picture, and a short reason. Never raises for a data problem."""
    from PIL import Image
    key = page
    out_path = os.path.join(cfg["out"], book, page + ".webp")

    def none(reason):
        res = {"status": "no_picture", "reason": reason}
        if not dry:
            if os.path.isfile(out_path):
                os.remove(out_path)
                res["removed_old_file"] = True
            log["pages"][key] = {"status": "no_picture", "reason": reason, "utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        return res

    ptr, why = best_pointer(cfg["data"], book, page)
    if ptr is None:
        return none(why)
    run = os.path.join(cfg["root"], ptr["folder"])
    ts_p, ed_p, ocr_p = (os.path.join(run, "results", "TS_%d.json" % STAGE), os.path.join(run, "results", "ED_%d.json" % STAGE), os.path.join(run, "page", "ocr.json"))
    for p, what in ((ts_p, "TS_3"), (ed_p, "ED_3"), (ocr_p, "page/ocr.json")):
        if not os.path.isfile(p):
            return none("missing " + what)
    img_p = os.path.join(cfg["images"], book, page + ".webp")
    if not os.path.isfile(img_p):
        return none("no Viewer image")
    try:
        ts_doc, ed_doc, ocr = read_json(ts_p), read_json(ed_p), read_json(ocr_p)
    except (OSError, ValueError):
        return none("a result file is not valid JSON")
    # Unit TR115: the sidecar file of the Translator command relink-page is read FIRST (its positions replace those of TS_3).
    side_p = os.path.join(run, "results", "positions_TS_%d.json" % STAGE)
    side_used, side_turn = 0, None
    if os.path.isfile(side_p):
        try:
            side = read_json(side_p)
        except (OSError, ValueError):
            return none("the positions sidecar is not valid JSON")
        ts_doc, side_used = apply_positions_sidecar(ts_doc, side)
        side_turn = (_obj(side) or {}).get("turn") if side_used else None
    ow, oh = _num((ocr or {}).get("width")), _num((ocr or {}).get("height"))
    if not ow or not oh or ow <= 0 or oh <= 0:
        return none("no OCR page size")
    im = Image.open(img_p)
    vw, vh = im.size
    fw, fh = frame_size(vw, vh)
    if not orientation_ok(ow, oh, fw, fh):
        return none("orientation differs (OCR page %dx%d, Viewer frame %dx%d)" % (ow, oh, fw, fh))
    inp = page_inputs(ts_doc, ed_doc)
    if not inp["items"]:
        return none("no English text")
    erase_rows = EL.rows_for(cfg.get("erase"), book, page)   # unit VW141: the hand list of Japanese ink to erase on this page ([] for most pages)
    h = page_hash(inp, (ow, oh), file_sha256(img_p), (fw, fh), font_sha, erase=erase_rows)
    old = log["pages"].get(key) or {}
    if not force and old.get("status") == "drawn" and old.get("hash") == h and os.path.isfile(out_path):
        return {"status": "unchanged", "reason": ""}
    plan = build_plan(inp)
    s, left, top = contain_map(ow, oh, fw, fh)
    chains, off_page = map_chains(plan, s, left, top, vw, vh)
    plan["counts"]["no_position"] += off_page
    plan["counts"]["drawn_items"] -= off_page
    if not chains:
        return none("no position" if off_page == 0 else "no position on the image")
    if plan["counts"]["no_position"] > NO_POS_MAX * plan["counts"]["en_items"]:
        return none("most English text has no position (%d of %d items)" % (plan["counts"]["no_position"], plan["counts"]["en_items"]))
    # Unit VW141: a row of the erase list is one more chain with one rectangle (Viewer pixels). Without text the region is painted with the paper colour only.
    list_chains, list_off = EL.chains_of(erase_rows, vw, vh)
    chains = chains + list_chains
    k = SUPERSAMPLE
    regions = scale_regions(make_regions(chains), k)
    import numpy as np
    grower = Grower(np.asarray(im.convert("L")), regions, k)
    min_px = min_px_for(vw * k)
    summary = place_regions(regions, measure, min_px, pad_min=max(1.0, 2.0 * s * k),
                            grow=lambda r, cap: grow_region(r, grower, measure, min_px, max(min_px, min(min_px_for(vw * k, COMFORT_PT), cap)), max(1.0, 2.0 * s * k)))
    if dry:
        return {"status": "planned", "reason": "", "regions": len(regions), "overflow": summary["overflow_chains"]}
    rgb = im.convert("RGB")
    work = rgb.resize((vw * k, vh * k), Image.BICUBIC)
    out_im = compose(rgb, render(work, regions, measure, s * k), regions, k)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = out_path + ".tmp"
    out_im.save(tmp, format="WEBP", quality=WEBP_QUALITY, method=4)
    os.replace(tmp, out_path)
    sizes = [pt_of(r["size"], vw * k) for r in regions if r["size"] is not None]
    sc = None
    if score:
        rel = (_obj(read_json(os.path.join(run, "page", "page.json"))) or {}).get("image") if os.path.isfile(os.path.join(run, "page", "page.json")) else None
        tp = os.path.join(cfg["root"], rel) if isinstance(rel, str) else ""
        if tp and os.path.isfile(tp):
            try:
                sc = fit_score(im.convert("RGB"), tp, s, left, top)
            except Exception:  # the score is a log value only
                sc = None
    rec = {"status": "drawn", "hash": h, "run": ptr["folder"], "regions": len(regions), "overflow_chains": summary["overflow_chains"], "grown": summary["grown"], "no_position": plan["counts"]["no_position"],
           "partial": plan["counts"]["partial"], "smallest_pt": round(min(sizes), 1) if sizes else None, "median_pt": round(float(statistics.median(sizes)), 1) if sizes else None,
           "score": sc, "frame": [fw, fh], "bytes": os.path.getsize(out_path), "utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    if side_used:
        rec["sidecar_items"] = side_used     # unit TR115: this many positions came from results/positions_TS_3.json
        rec["sidecar_turn"] = side_turn
    if erase_rows:
        rec["erase_rows"] = len(list_chains)                             # unit VW141: rows of the erase list that were applied
        rec["erase_text_rows"] = sum(1 for c in list_chains if c["text"])  # rows that also drew an English heading
        rec["erase_off_image"] = list_off
    log["pages"][key] = rec
    return {"status": "drawn", "reason": "", **{k: rec[k] for k in ("regions", "overflow_chains", "no_position", "smallest_pt", "score")}}


def book_pages(cfg, book):
    """All page names that have a pointer in the book store (both stores), sorted."""
    names = set()
    for sub in ("pages", os.path.join("agent-phase-3", "pages")):
        d = os.path.join(cfg["data"], "book-store", book, sub)
        if os.path.isdir(d):
            names.update(f[:-5] for f in os.listdir(d) if f.startswith("p") and f.endswith(".json"))
    return sorted(names)


def digits_of(cfg, book, fallback=3):
    d = os.path.join(cfg["images"], book)
    try:
        names = [f for f in os.listdir(d) if f.startswith("p") and f.endswith(".webp")]
    except OSError:
        return fallback
    return len(names[0]) - len("p.webp") if names else fallback


def default_config(args):
    data = args.translator_data
    if not data:
        cfgp = os.path.join(V2, "app", "viewer.config.json")
        data = read_json(cfgp).get("translatorDataDir")
    if not data or not os.path.isdir(data):
        raise SystemExit("STOP: no Translator data folder. Give --translator-data <folder> or set translatorDataDir in app/viewer.config.json.")
    data = os.path.abspath(data)
    return {"data": data, "root": os.path.dirname(data), "images": os.path.abspath(args.images or os.path.join(V2, "data", "page-images")),
            "out": os.path.abspath(args.out or os.path.join(V2, "data", "page-images-en"))}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Draw the English text of translated pages onto the Viewer page images (unit VW139). No model call.")
    ap.add_argument("--book", action="append", required=True, help="book slug, for example etiqu1_full (repeat for more books)")
    ap.add_argument("--pages", help="pages of the book: p005,7,p010-p020 (default: every page that has a pointer)")
    ap.add_argument("--translator-data", help="the Translator data folder (default: translatorDataDir of app/viewer.config.json)")
    ap.add_argument("--images", help="folder of the Viewer page images (default <V2>/data/page-images)")
    ap.add_argument("--out", help="the English folder (default <V2>/data/page-images-en)")
    ap.add_argument("--font", default=DEFAULT_FONT)
    ap.add_argument("--erase-list", help="the hand list of Japanese ink to erase (unit VW141; default: erase_list.json next to this program, none when the file is missing)")
    ap.add_argument("--force", action="store_true", help="draw again even when the text hash has not changed")
    ap.add_argument("--dry-run", action="store_true", help="write nothing: show what would be drawn")
    ap.add_argument("--no-score", action="store_true", help="skip the FIT-CHECK score (log value only)")
    args = ap.parse_args(argv)
    cfg = default_config(args)
    try:
        cfg["erase"] = EL.load(args.erase_list or DEFAULT_ERASE_LIST, must_exist=bool(args.erase_list))
    except EL.EraseListError as e:
        raise SystemExit("STOP: " + str(e))
    if not os.path.isfile(args.font):
        raise SystemExit("STOP: no font file " + args.font)
    measure = make_measure(args.font)
    font_sha = file_sha256(args.font)[:16]
    errors = 0
    total = {}
    for book in args.book:
        if not book.replace("_", "").isalnum() or book != book.lower():
            raise SystemExit("STOP: bad book slug " + book)
        pages = expand_pages(args.pages, digits_of(cfg, book)) if args.pages else book_pages(cfg, book)
        log = load_log(cfg["out"], book)
        counts = {}
        for page in pages:
            try:
                res = process_page(cfg, book, page, measure, font_sha, log, force=args.force, dry=args.dry_run, score=not args.no_score)
            except Exception as e:  # one bad page must not stop the book
                errors += 1
                res = {"status": "error", "reason": type(e).__name__}
                if not args.dry_run:
                    log["pages"][page] = {"status": "error", "reason": type(e).__name__}
            counts[res["status"]] = counts.get(res["status"], 0) + 1
            extra = " ".join("%s=%s" % (k, v) for k, v in res.items() if k not in ("status", "reason") and v is not None)
            print("%s/%s %s%s%s" % (book, page, res["status"], (": " + res["reason"]) if res.get("reason") else "", (" " + extra) if extra else ""), flush=True)
        if not args.dry_run and pages:
            write_logs(cfg["out"], book, log)
        print("== %s: %s" % (book, ", ".join("%s %d" % (k, v) for k, v in sorted(counts.items())) or "no pages"), flush=True)
        for k, v in counts.items():
            total[k] = total.get(k, 0) + v
    print("== all: %s" % (", ".join("%s %d" % (k, v) for k, v in sorted(total.items())) or "no pages"))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
