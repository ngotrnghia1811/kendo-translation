#!/usr/bin/env python3
"""Unit VW141 (plan P54, card P54.25): the hand list of Japanese ink that the English picture erases.

Owner design: Q-A 3:181.1 "Hand list of pages" (a small file lists pages and rectangles; the picture program erases only those rectangles),
3:181.2 (erase to the paper colour; a row may also carry an English heading that the owner writes, the program draws it in the same rectangle),
3:181.3 (first pages: left_foot_full p022 and p062), 3:181.4 ("Build now, redraw listed pages only": the other pictures keep their hash).
Why a list and not a rule: a test "big OCR line that no text item uses" also hits chapter titles on contents pages, contents lines, circle and cross marks,
notes and chart labels. Only a person can tell a display heading from these (checked on 14 pages, tools/aki-main/VW140/pictures/big-lines-sheet-1.png).

The file is erase_list.json next to draw_english.py. Form:
  {"schema": "erase-list-v1", "pages": {"<book>/<page>": [{"rect": [x0, y0, x1, y1], "text": "optional English heading", "note": "free note"}]}}
The rect is in pixels of the Viewer page image (data/page-images/<book>/<page>.webp), not in OCR pixels. The program adds PAD pixels on each side.
No page text is stored here except the English heading that the owner writes in "text". This module only reads files. It has no Pillow or numpy code.
"""
import json
import os
import re

SCHEMA = "erase-list-v1"
ERASE_VERSION = "vw141-1"   # goes into the hash of a LISTED page only. Change it to draw the listed pages again. Pages that are not listed keep their hash.
PAD = 4                     # pixels added on each side of a rectangle (the ink of a stroke spills over the measured box)
MAX_TEXT = 300
ROW_KEYS = ("rect", "text", "note")
KEY_RE = re.compile(r"^[a-z0-9_]+/p[0-9]+$")


class EraseListError(ValueError):
    """The erase list is not usable. The program stops, because a silently ignored row would leave a heading that the owner wanted erased."""


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def parse(doc):
    """Check the document. Return {"<book>/<page>": [{"rect": [x0, y0, x1, y1], "text": str}, ...]}. Raise EraseListError with the place of the fault."""
    if not isinstance(doc, dict):
        raise EraseListError("the erase list must be a JSON object")
    if doc.get("schema") != SCHEMA:
        raise EraseListError('the erase list needs "schema": "%s"' % SCHEMA)
    pages = doc.get("pages")
    if not isinstance(pages, dict):
        raise EraseListError('the erase list needs "pages": an object')
    out = {}
    for key, rows in pages.items():
        if not isinstance(key, str) or not KEY_RE.match(key):
            raise EraseListError("bad page key %r (use <book>/<page>, for example left_foot_full/p062)" % (key,))
        if not isinstance(rows, list) or not rows:
            raise EraseListError("%s: the rows must be a list with at least one row" % key)
        clean = []
        for n, row in enumerate(rows, 1):
            where = "%s row %d" % (key, n)
            if not isinstance(row, dict):
                raise EraseListError("%s: a row must be an object" % where)
            for k in row:
                if k not in ROW_KEYS:
                    raise EraseListError("%s: unknown key %r (allowed: rect, text, note)" % (where, k))
            rect = row.get("rect")
            if not (isinstance(rect, list) and len(rect) == 4 and all(_num(v) for v in rect)):
                raise EraseListError('%s: "rect" must be 4 numbers [x0, y0, x1, y1]' % where)
            if min(rect) < 0 or rect[2] <= rect[0] or rect[3] <= rect[1]:
                raise EraseListError('%s: "rect" needs 0 <= x0 < x1 and 0 <= y0 < y1' % where)
            text = row.get("text", "")
            if not isinstance(text, str) or len(text) > MAX_TEXT:
                raise EraseListError('%s: "text" must be a string of at most %d characters' % (where, MAX_TEXT))
            if "note" in row and not isinstance(row["note"], str):
                raise EraseListError('%s: "note" must be a string' % where)
            clean.append({"rect": [float(v) for v in rect], "text": text.strip()})
        out[key] = clean
    return out


def load(path, must_exist=False):
    """Read the erase list file. A missing file gives an empty list (unless must_exist). A file that is not valid raises EraseListError."""
    if not os.path.isfile(path):
        if must_exist:
            raise EraseListError("no erase list file " + path)
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
    except (OSError, ValueError) as e:
        raise EraseListError("the erase list is not valid JSON: %s" % type(e).__name__)
    return parse(doc)


def rows_for(lst, book, page):
    return (lst or {}).get("%s/%s" % (book, page), [])


def hash_part(rows):
    """The part of the page hash for a listed page: the version, the rectangles, and the English heading texts."""
    return [ERASE_VERSION] + [[r["rect"], r["text"]] for r in rows]


def padded(rect, w, h, pad=PAD):
    """The rectangle plus pad pixels on each side, clipped to the image (w x h). None when less than 2 pixels remain on a side."""
    x0, y0, x1, y1 = max(0.0, rect[0] - pad), max(0.0, rect[1] - pad), min(float(w), rect[2] + pad), min(float(h), rect[3] + pad)
    if x1 - x0 < 2.0 or y1 - y0 < 2.0:
        return None
    return [x0, y0, x1, y1]


def chains_of(rows, w, h):
    """One chain for each row, in the form that make_regions takes: {"text", "rects", "n_items"}. A row with no text makes an empty text region:
    the picture program paints its rectangle with the paper colour and writes nothing. A row that lies off the image is dropped.
    Each chain has heading True (unit VW141, Q-A 3:182.4: a hand-written heading may be larger than the common size and gets a mark). Return (chains, off_image)."""
    chains, off = [], 0
    for r in rows:
        rect = padded(r["rect"], w, h)
        if rect is None:
            off += 1
            continue
        chains.append({"text": r["text"], "rects": [rect], "n_items": 0, "heading": True})
    return chains, off
