"""Build data/goetia/spirits.json and the seal images from one pinned scan.

Usage:
    python3 scripts/buildGoetia.py path/to/lesserkeyofsolom00dela.pdf

The PDF is the Internet Archive scan `lesserkeyofsolom00dela` of the 1916
de Laurence printing. It is not committed; the script refuses any file whose
SHA-256 differs from the pinned one. Needs poppler-utils (pdftotext,
pdftoppm), Pillow with WebP support, and NumPy.

Names, ranks and legion counts are entered by hand below, each with the page
it came from. The script then checks every value against the scan's own OCR
text and fails on any mismatch it has not been told about. The two known OCR
gaps are listed in KNOWN_GAPS with the reason they were checked by eye.
"""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "goetia" / "spirits.json"
SEALS = ROOT / "public" / "goetia" / "seals"
PDF_SHA256 = "511dd4799d0fcf97198d3f801d35203461abab42d1d1d7251b62bd53ae33873f"
PDF_URL = "https://archive.org/download/lesserkeyofsolom00dela/lesserkeyofsolom00dela.pdf"
THUMB = 64  # px; the ring draws medallions at up to 32 CSS px
BOOK_PAGE_OFFSET = 12  # printed page = PDF page - 12 in the Goetia section
ENTRY_PAGES = range(34, 58)  # PDF pages holding the 72 entries

# Spellings as printed in the "Classified list of the 72 chief spirits of the
# Goetia, according to respective rank" (book pp. 47-48, PDF pp. 59-60).
NAMES = [
    "Bael", "Agares", "Vassago", "Samigina", "Marbas", "Valefor", "Amon",
    "Barbatos", "Paimon", "Buer", "Gusion", "Sitri", "Beleth", "Lerajé",
    "Eligos", "Zepar", "Botis", "Bathim", "Sallos", "Purson", "Marax", "Ipos",
    "Aim", "Naberius", "Glasya-Labolas", "Buné", "Ronové", "Berith",
    "Astaroth", "Forneus", "Foras", "Asmoday", "Gäap", "Furfur", "Marchosias",
    "Stolas", "Phenex", "Halphas", "Malphas", "Räum", "Focalor", "Vepar",
    "Sabnock", "Shax", "Viné", "Bifrons", "Vual", "Häagenti", "Crocell",
    "Furcas", "Balam", "Alloces", "Caïm", "Murmur", "Orobas", "Gremory", "Ose",
    "Amy", "Orias", "Vapula", "Zagan", "Valac", "Andras", "Haures",
    "Andrealphus", "Cimeies", "Amdusias", "Belial", "Decarabia", "Seere",
    "Dantalion", "Andromalius",
]

# The same classified list, by rank, in the book's order.
RANK_MEMBERS = {
    "king": [1, 9, 13, 20, 32, 45, 51, 61, 68],
    "duke": [2, 6, 8, 11, 15, 16, 18, 19, 23, 26, 28, 29, 41, 42, 47, 49, 52,
             54, 56, 60, 64, 67, 71],
    "prince": [3, 12, 22, 33, 36, 55, 70],
    "marquis": [4, 7, 14, 24, 27, 30, 35, 37, 43, 44, 59, 63, 65, 66, 69],
    "president": [5, 10, 17, 21, 25, 31, 33, 39, 48, 53, 57, 58, 61, 62],
    "earl": [17, 21, 25, 27, 34, 38, 40, 45, 46, 72],
    "knight": [50],
}

# Book p. 46 gives each rank its planet and metal; book p. 47 gives the hours.
RANKS = [
    {"id": "king", "label": "Kings", "planets": ["sun"], "metals": ["gold"],
     "hours": "from 9 till 12 o'clock at Noon, and from 3 till Sunset"},
    {"id": "duke", "label": "Dukes", "planets": ["venus"], "metals": ["copper"],
     "hours": "from Sunrise till Noonday in Clear Weather"},
    {"id": "prince", "label": "Princes and Prelates", "planets": ["jupiter"],
     "metals": ["tin"], "hours": "any hour of the Day"},
    {"id": "marquis", "label": "Marquises", "planets": ["moon"],
     "metals": ["silver"],
     "hours": "from 3 in the afternoon till 9 at Night, and from 9 at Night till Sunrise"},
    {"id": "president", "label": "Presidents", "planets": ["mercury"],
     "metals": ["mercury"],
     "hours": "any time, excepting Twilight, at Night, unless the King whom they are under be Invocated"},
    {"id": "earl", "label": "Earls, or Counts", "planets": ["venus", "moon"],
     "metals": ["copper", "silver"],
     "hours": "any hour of the Day, so it be in Woods, or in any other places whither men resort not, or where no noise is"},
    {"id": "knight", "label": "Knights", "planets": ["saturn"], "metals": ["lead"],
     "hours": "from Dawning of Day till Sunrise, or from 4 o'clock till Sunset"},
]

# Words the entries use for each rank, for the cross-check against the text.
RANK_WORDS = {
    "king": ["king"], "duke": ["duke"], "prince": ["prince", "prelate"],
    "marquis": ["marquis"], "president": ["president"],
    "earl": ["earl", "count"], "knight": ["knight"],
}

LEGIONS = [
    66, 31, 26, 30, 36, 10, 40, 30, 200, 50, 40, 60, 85, 30, 60, 26, 60, 30,
    30, 22, 30, 36, 26, 19, 36, 30, 19, 26, 40, 29, 29, 72, 66, 26, 30, 26,
    20, 26, 40, 30, 30, 29, 50, 30, 36, 6, 37, 33, 48, 20, 40, 36, 30, 30, 20,
    26, 30, 36, 30, 36, 33, 38, 30, 36, 30, 20, 29, 50, 30, 26, 36, 36,
]

NOTES = {
    9: "Two further Kings, Labal and Abalim, attend him with 25 Legions (book p. 25).",
    18: "The entry and the seal spell the name Bathin.",
    53: "The entry reads Camio, or Caim, and the seal is lettered CAMIO.",
    57: "Printed as 30, with the footnote 'Should be 30.' The footnote belonged to a source that read 3 (book p. 41).",
    62: "The entry heading reads Volac, or Valak, or Valu (book p. 42).",
}

# Values the OCR text cannot confirm on its own, each checked on the page image.
KNOWN_GAPS = {
    ("rank", 10): "OCR splits 'Presi-dent' across a line break; read on book p. 25.",
    ("legions", 23): "OCR moves another line between '26' and 'Legions'; read on book p. 29.",
}

# Plate layout: figure numbers as printed, row by row (PDF pages 8-11).
PLATES = {
    8: [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16],
        [17, 18, 19, 20], [21, 22, 23, 24]],
    9: [[25, 26, 27, 28], [33, 34, 35, 36], [41, 42, 43, 44], [49, 50, 51, 52],
        [57, 58, 59, 60], [65, 66, 67, 68]],
    10: [[29, 30, 31, 32], [37, 38, 39, 40], [45, 46, 47, 48], [53, 54, 55, 56],
         [61, 62, 63, 64], [69, 70, 71, 72]],
    11: [[73, 74, 75, 76], [77, 78, 79, 80]],
}
# Eight spirits have two printed seals; every other figure is one spirit, in order.
SECOND_SEALS = {10: 9, 15: 13, 17: 14, 22: 18, 31: 26, 48: 42, 54: 47, 78: 70}


def fold(text):
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def run(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def page_texts(pdf):
    return {p: run("pdftotext", "-f", str(p), "-l", str(p), str(pdf), "-")
            for p in range(1, 97)}


def figure_spirits():
    spirits, n = {}, 0
    for fig in range(1, 81):
        if fig in SECOND_SEALS:
            spirits[fig] = SECOND_SEALS[fig]
        else:
            n += 1
            spirits[fig] = n
    if n != 72:
        raise SystemExit(f"Seal layout covers {n} spirits, expected 72")
    return spirits


def locate_entries(texts):
    """PDF page of each '(n.)' marker, and each entry's text window."""
    stream, offsets = "", {}
    for p in ENTRY_PAGES:
        offsets[p] = len(stream)
        stream += texts[p] + "\n"
    found = {}
    for m in re.finditer(r"\((\d{1,2})\.?\)", stream):
        n = int(m.group(1))
        if 1 <= n <= 72 and n not in found and n == len(found) + 1:
            found[n] = m.start()
    if len(found) != 72:
        raise SystemExit(f"Found {len(found)} entry markers, expected 72")
    pages, windows = {}, {}
    for n, at in found.items():
        pages[n] = max(p for p, o in offsets.items() if o <= at)
        end = found.get(n + 1, len(stream))
        # Margin headings are printed beside the opening line, so the OCR can
        # place the rank before the marker. Take a little text on either side.
        windows[n] = stream[max(0, at - 400):end + 200]
    return pages, windows, stream


def check_legions(stream):
    expected = LEGIONS[:9] + [25] + LEGIONS[9:]  # Paimon's attendants follow him
    flat = re.sub(r"\s+", " ", stream)
    found = [int(x) for x in re.findall(r"(\d+)\s+(?:\d\s+)?Legions", flat)]
    matcher = SequenceMatcher(a=expected, b=found, autojunk=False)
    matched = set()
    for block in matcher.get_matching_blocks():
        matched.update(range(block.a, block.a + block.size))
    problems = []
    for i in range(len(expected)):
        if i in matched:
            continue
        n = i + 1 if i < 9 else (9 if i == 9 else i)
        if ("legions", n) not in KNOWN_GAPS:
            problems.append(f"legions of spirit {n}: {expected[i]} not found in OCR order")
    return problems


def check_ranks(windows):
    problems, unstated = [], []
    for rank, members in RANK_MEMBERS.items():
        for n in members:
            window = fold(windows[n])
            if not any(word in window for word in RANK_WORDS[rank]):
                unstated.append((n, rank))
    for n, rank in unstated:
        if ("rank", n) not in KNOWN_GAPS:
            problems.append(f"{NAMES[n - 1]} ({n}): '{rank}' not stated near its entry")
    return problems


def check_classified_list(texts):
    listed = fold(texts[59] + texts[60])
    numbers = [int(x) for x in re.findall(r"\((\d{1,2})\.\)", listed)]
    problems = []
    for rank, members in RANK_MEMBERS.items():
        for n in members:
            if n not in numbers:
                problems.append(f"({n}.) missing from the classified list OCR")
    memberships = sum(len(m) for m in RANK_MEMBERS.values())
    if memberships != 79 or sorted({n for m in RANK_MEMBERS.values() for n in m}) != list(range(1, 73)):
        problems.append("rank memberships must cover spirits 1-72 in 79 places")
    return problems


def crop_seal(cell):
    """Trim a plate cell to its seal: drop ruled lines, then pad to a square."""
    a = np.array(cell, dtype=np.uint8)
    dark = a < 135
    h, w = dark.shape
    paper = int(np.median(a[~dark]))
    edge_r, edge_c = int(h * 0.15), int(w * 0.15)
    band_r, band_c = slice(h // 5, h - h // 5), slice(w // 5, w - w // 5)
    # A plate rule runs straight through the middle of the cell's edge band;
    # the seal's ring only touches it. Paint rules out, a pixel either side.
    for j in list(range(edge_c)) + list(range(w - edge_c, w)):
        if dark[band_r, j].mean() > 0.5:
            a[:, max(0, j - 1):j + 2] = paper
    for i in list(range(edge_r)) + list(range(h - edge_r, h)):
        if dark[i, band_c].mean() > 0.5:
            a[max(0, i - 1):i + 2, :] = paper
    dark = a < 135
    rows = np.where(dark.sum(axis=1) > 2)[0]
    cols = np.where(dark.sum(axis=0) > 2)[0]
    top, bottom, left, right = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
    seal = a[top:bottom, left:right]
    side = max(seal.shape) + 12
    out = np.full((side, side), paper, dtype=np.uint8)
    y, x = (side - seal.shape[0]) // 2, (side - seal.shape[1]) // 2
    out[y:y + seal.shape[0], x:x + seal.shape[1]] = seal
    return Image.fromarray(out)


def grid_rows(a):
    """Horizontal ruled lines, kept only where they repeat at the cell pitch."""
    dark = a < 120
    profile = dark.mean(axis=1)
    lines = []
    for i in np.where(profile > 0.45)[0]:
        if lines and i - lines[-1][-1] <= 4:
            lines[-1].append(i)
        else:
            lines.append([i])
    centres = [round(sum(g) / len(g)) for g in lines]
    pitch = np.median(np.diff(centres))
    kept = [centres[0]]
    for c in centres[1:]:
        if abs((c - kept[-1]) - pitch) < 25:
            kept.append(c)
    return kept, pitch


def grid_left(a, top, bottom, pitch):
    """The leftmost vertical rule that has a partner one cell pitch away."""
    profile = (a[top:bottom] < 120).mean(axis=0)
    candidates = np.where(profile > 0.45)[0]
    for c in candidates:
        if any(abs(d - c - pitch) < 12 for d in candidates):
            return int(c)
    return int(candidates[0])


def build_seals(pdf, workdir):
    (SEALS / "thumb").mkdir(parents=True, exist_ok=True)
    written = {}
    for page, layout in PLATES.items():
        stem = workdir / f"plate{page}"
        run("pdftoppm", "-f", str(page), "-l", str(page), "-r", "300", "-gray",
            "-png", str(pdf), str(stem))
        image = Image.open(next(workdir.glob(f"plate{page}*.png"))).convert("L")
        a = np.asarray(image)
        rows, pitch = grid_rows(a)
        if len(rows) < len(layout) + 1:
            raise SystemExit(f"PDF page {page}: found {len(rows)} ruled rows")
        left = grid_left(a, rows[0], rows[len(layout)], pitch)
        for r, figures in enumerate(layout):
            for c, fig in enumerate(figures):
                x0, x1 = round(left + c * pitch), round(left + (c + 1) * pitch)
                cell = image.crop((x0 + 8, rows[r] + 8, x1 - 8, rows[r + 1] - 8))
                seal = crop_seal(cell)
                seal.save(SEALS / f"fig-{fig:02d}.webp", "WEBP", quality=82, method=6)
                # Ring-sized copy: 72 of these load at once on /seventy-two.
                seal.resize((THUMB, THUMB), Image.LANCZOS).save(
                    SEALS / "thumb" / f"fig-{fig:02d}.webp", "WEBP", quality=78, method=6)
                written[fig] = page
    if sorted(written) != list(range(1, 81)):
        raise SystemExit("Seal crops must cover figures 1-80")
    return written


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    pdf = Path(sys.argv[1])
    digest = hashlib.sha256(pdf.read_bytes()).hexdigest()
    if digest != PDF_SHA256:
        raise SystemExit(f"Unexpected PDF (sha256 {digest})")

    texts = page_texts(pdf)
    pages, windows, stream = locate_entries(texts)
    problems = check_legions(stream) + check_ranks(windows) + check_classified_list(texts)
    if problems:
        raise SystemExit("Checks failed:\n  " + "\n  ".join(problems))

    with tempfile.TemporaryDirectory() as tmp:
        plate_pages = build_seals(pdf, Path(tmp))
    fig_spirit = figure_spirits()

    rank_of = {r["id"]: r for r in RANKS}
    spirits = []
    for n in range(1, 73):
        ranks = [r for r, members in RANK_MEMBERS.items() if n in members]
        planets, metals = [], []
        for r in ranks:
            planets += [p for p in rank_of[r]["planets"] if p not in planets]
            metals += [m for m in rank_of[r]["metals"] if m not in metals]
        spirit = {
            "n": n,
            "name": NAMES[n - 1],
            "ranks": ranks,
            "planets": planets,
            "metals": metals,
            "legions": LEGIONS[n - 1],
            "seals": [
                {"figure": fig, "src": f"/goetia/seals/fig-{fig:02d}.webp",
                 "thumb": f"/goetia/seals/thumb/fig-{fig:02d}.webp",
                 "pdfPage": plate_pages[fig]}
                for fig in sorted(f for f, s in fig_spirit.items() if s == n)
            ],
            "pdfPage": pages[n],
            "bookPage": pages[n] - BOOK_PAGE_OFFSET,
        }
        if n in NOTES:
            spirit["note"] = NOTES[n]
        spirits.append(spirit)

    data = {
        "schema": "vanta-goetia/v1",
        "title": "The seventy-two spirits of the Goetia",
        "source": {
            "edition": "The Lesser Key of Solomon, Goetia: The Book of Evil Spirits, ed. L. W. de Laurence (Chicago: de Laurence, Scott & Co., 1916)",
            "origin": "A reprint of the 1904 English Goetia translated by S. L. MacGregor Mathers and published by Aleister Crowley; this printing's preface names both. Cite the 1904 edition as the translation.",
            "scan": "https://archive.org/details/lesserkeyofsolom00dela",
            "pdf": PDF_URL,
            "digitized": "Internet Archive, 2017, with funding from Brigham Young University",
            "pdfSha256": PDF_SHA256,
            "rights": "Published in the United States in 1916 and in the public domain there.",
        },
        "method": [
            "Names and ranks follow the book's classified list of the 72 spirits (book pp. 47-48, PDF pp. 59-60), checked against the page image.",
            "Planets and metals come from the rank table on book p. 46; binding hours from book p. 47. A spirit with two ranks takes both.",
            "Legion counts come from each spirit's entry. scripts/buildGoetia.py checks every count, and every rank word, against the scan's OCR text.",
            "Seals are cropped from the plates on PDF pp. 8-11. Figure numbers are the ones printed on the plates; eight spirits have two seals, so 72 spirits have 80 figures.",
        ],
        "editorNote": "On book p. 48 the editor suggests that Earls' seals should probably be iron, for Mars, and Presidents' a mixture of metals, since otherwise Mars has no metal. This dataset records the grimoire's own assignment, not that suggestion.",
        "knownGaps": [{"field": f, "spirit": n, "how": why} for (f, n), why in KNOWN_GAPS.items()],
        "moonDays": [2, 4, 6, 8, 10, 12, 14],
        "ranks": RANKS,
        "spirits": spirits,
    }
    DATA.parent.mkdir(parents=True, exist_ok=True)
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    print(f"Wrote {DATA.relative_to(ROOT)} and {len(plate_pages)} seals")


if __name__ == "__main__":
    main()
