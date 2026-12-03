# English page pictures

This folder holds the program that draws the English text of a translated page onto its page image (unit VW139, plan P54). The result is a second picture of the page, stored next to the original. Staff see both pictures on the Page view of `/translate/<book>` and in the Reader.

## Owner decisions

- Q-A 3:173.2: a program draws the English text onto each translated page image once. The database stores the original and the English picture. The panel shows two plain pictures.
- Q-A 3:174.2: the program draws on the Viewer WebP (same size, same file name). The folder is `data/page-images-en/<book>/pNNN.webp`.
- Q-A 3:174.3: you run the program by command, for one book at a time. It makes no model call. A text hash log makes a second run draw only the pages that changed.
- Q-A 3:174.4: a page with no position or a failed guard gets no file. The panel shows the original and the note "No English picture for this page."
- Q-A 3:174.5: the panel has a switch (Original, English, Side by side). The default is Original.
- Q-A 3:174.6: the hosted site (a second server folder and a PocketBase hook change) is an owner step for later.

## Files

- `draw_english.py`: the program. It uses Python 3, Pillow and numpy.
- `erase_list.py` and `erase_list.json`: the hand list of Japanese ink to erase (unit VW141, see "Erase list" below).
- `test_draw_english.py`: the tests (made-up data, no network, no real page).
- Output folder: `data/page-images-en/`. Git ignores it (`data/*` in `.gitignore`).
- Log files: `data/page-images-en/_log/<book>.json` (the text hash of each page) and `data/page-images-en/_log/<book>-no-picture.txt` (one line for each page with no picture, or with a low fit score).

## What the program reads (read only)

- The page pointer in the Translator book store: `<translatorDataDir>/book-store/<book>/pages/pNNN.json`, and the phase 3 store `<book>/agent-phase-3/pages/pNNN.json`. The newest pointer with `accepted` true and verdict PASS wins.
- In the run folder of that pointer: `results/ED_3.json` (English), `results/TS_3.json` (Japanese lines with positions), and `page/ocr.json` (the size of the OCR page).
- The Viewer page image `data/page-images/<book>/pNNN.webp`.
- Unit TR115 (Q-A 3:170.3, 3:176.6): the sidecar file `results/positions_TS_3.json` of the same run folder, read FIRST. The Translator command `relink-page <book> <page>` writes it for a page whose text positions were missing (a dotted contents line, a turned scan). An item that the sidecar lists gets the position of the sidecar (or no position when the entry is null). The other items keep the position of `TS_3.json`. The sidecar must have the schema text `positions-sidecar-v1`. A file that is not valid JSON gives no picture (reason "the positions sidecar is not valid JSON"). The log record of a page that used it has `sidecar_items` (how many positions) and `sidecar_turn` (0, 90, 180 or 270). The program never writes a sidecar. After `relink-page`, run this program again for that page: the page hash changes by itself when the positions change.

## Rules (the program, in short)

- A text region is the page area that holds the Japanese lines of one English text. The program paints it with the colour of a ring of pixels around it, then writes the English at the largest size that fits (up to 1.15 times the thickness of the Japanese lines).
- The smallest size is 5 pt on an A4 page 210 mm wide (owner pick, Q-A 3:175.4: "Allow 5 pt"; it was 6 pt).
- Fit order (owner note, Q-A 3:175.2: "I though I said just auto shrink the text to fix the box? fix them"):
  - 1. The English shrinks until it fits the text region, down to 5 pt.
  - 2. If it still does not fit, the text region grows into free paper. It grows along the text line first, then across it. The new box is as small as it can be. The aim is 6 pt. When even all the free room does not give 6 pt, the aim is 5 pt.
  - 3. Free paper means: no ink (a Viewer pixel darker than 170, spread 2 px), no other text region (grown regions count too), and not the band of 1.5 percent of the page width at the page edge.
  - 4. Only when all the room gives less than 5 pt, the text is clipped and the region gets a red frame.
- A page whose English items have no position for more than half of them gets no picture (the Japanese would stay almost everywhere). The log reason is "most English text has no position (n of m items)". Example: `left_foot_full` p086 (the OCR read the vertical text of this landscape page as junk lines, so 27 of 28 items have no position).
- A tall narrow text region (higher than 1.5 times its width) holds vertical text. The English is turned 90 degrees clockwise.
- English items with no position stay Japanese.
- The OCR page is placed on the Viewer image with the contain fit rule (FIT-CHECK, `tools/aki-main/fit-check/REPORT.md`). A 1240 px wide image that is shorter than 1650 px uses the frame height 1650 (the pages of `kata_full`).
- Guard: if the OCR page and the Viewer frame have opposite orientations, the page gets no picture.
- The program draws at twice the size and shrinks the result. It changes only the pixels of the painted text regions. All other pixels stay as in the original.
- The FIT-CHECK score (ink correlation, 1 means the same picture) goes into the log. It does not stop a picture.

## Erase list (unit VW141, plan P54, card P54.25)

- Why: a big Japanese display heading that no English item covers stays on the picture. A test "big OCR line that no text item uses" cannot find it safely. It also hits chapter titles on contents pages, contents lines, circle and cross marks, notes and chart labels. Only a person can tell. So the owner picks the pages (Q-A 3:181.1 "Hand list of pages").
- File: `erase_list.json` next to the program. Form: `{"schema": "erase-list-v1", "pages": {"<book>/<page>": [{"rect": [x0, y0, x1, y1], "text": "optional English heading", "note": "free note"}]}}`.
  - `rect` is in pixels of the Viewer page image (`data/page-images/<book>/<page>.webp`), not in OCR pixels. The program adds 4 pixels on each side and clips to the image.
  - A row with no `text` erases to the paper colour (Q-A 3:181.2 "Erase to paper colour"). The paper colour is the median colour of a ring around the rectangle, as for every text region.
  - A row with `text` also draws that English heading in the same rectangle (Q-A 3:181.2 "Erase and draw my English heading"). The owner writes the text. The heading uses the normal fit order and a tall rectangle turns the text 90 degrees clockwise. A heading may be larger than the common size of the page: its largest size is 1.15 times the thickness of the Japanese heading (Q-A 3:182.4 "Change R4: bigger heading size"). A heading does not change the common size of the other text. A thin blue frame (RGB 30, 90, 220) marks a hand-written heading (Q-A 3:182.4 "Change R7: mark a hand-written heading"; the owner named no mark, so the frame is the pick of aki-main). A heading that does not fit gets the red frame, not the blue one. A row with no text has no frame.
  - `note` is for people. The program ignores it. An unknown key, a wrong number of numbers, a negative number, a rectangle with no area, a bad page key, a text over 300 characters, or a wrong schema stops the program before any page is drawn. A silent skip would leave a heading that the owner wanted erased.
- A listed page is drawn again when its rows change. The hash of a page that is not listed does not change, so a rerun leaves the other pictures alone (Q-A 3:181.4 "redraw listed pages only"). To draw all listed pages again, change `ERASE_VERSION` in `erase_list.py`.
- A listed page that gets no picture (FAIL page, no accepted run, most English text has no position) still gets no picture. The list never makes a picture (rule D12 stays).
- The log record of a listed page has `erase_rows` (rows applied), `erase_text_rows` (rows with an English heading) and `erase_off_image` (rows that lie off the image). The log has no heading text.
- Add a row: measure the rectangle on the Viewer image, add the row, run `draw_english.py --book <slug> --pages <page>`. The command `--dry-run` shows the pages that would change. Option `--erase-list <file>` uses another list file (the program stops when the named file is missing).
- First rows (2026-12-02): `left_foot_full` p062 (1 row) and p022 (2 rows). Measured with `tools/aki-main/VW140/kept_ink.py` (ink of the original image that the English picture did not change).
- A new scan of a listed page changes the image hash, so the page is drawn again, but the old rectangle may not fit. Look at the picture and fix the row.

## Commands

Use the Pillow of the NDLocr virtual environment. Run from this folder:

```
/Users/nghiango-mbp/projects/kendo-translation/tools/ndlocr-lite/venv/bin/python -B draw_english.py --book etiqu1_full
```

Options:

- `--book <slug>`: a book. Repeat the option for more books. Required.
- `--pages p005,7,p010-p020`: pages of the book. Default: every page that has a pointer.
- `--dry-run`: write nothing. Show what the program would draw.
- `--force`: draw again, even when the text hash has not changed.
- `--no-score`: skip the FIT-CHECK score.
- `--erase-list <file>`: another hand list (default `erase_list.json` next to the program).
- `--translator-data`, `--images`, `--out`, `--font`: other folders. The defaults are `translatorDataDir` of `app/viewer.config.json`, `data/page-images`, `data/page-images-en`, and Arial of macOS.

The program prints one line for each page and a total for each book. It prints no page text. The exit code is 1 when a page raised an error. The next pages are still drawn.

Run the tests:

```
TMPDIR=<a folder> /Users/nghiango-mbp/projects/kendo-translation/tools/ndlocr-lite/venv/bin/python -B test_draw_english.py
```

## Rerun

- A page is drawn again when its text, its positions, its Viewer image, its frame, the font, or the program version changes. Otherwise the program prints "unchanged".
- A page that has no picture now (for example a page that is not accepted any more) loses its old English file.
- The program draws only translated pages. Books with no accepted page (for example the nine `kendojidai_*` year folders) get no picture until their pages are translated and you run the command for them.

## Viewer side

- The route `/api/read/image-en/<book>/<page>` serves the file. Staff accounts only (translator, admin). A reader account gets 403. It works in files mode on this Mac. The hosted site answers 404 until the owner step for the server folder is done.
- The folder is `VIEWER_PAGE_IMAGE_EN_DIR` (default `../data/page-images-en` from the app folder).
