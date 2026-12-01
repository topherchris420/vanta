# The Goetia and the Liber florum, as data

Two books from opposite ends of one tradition. [`/seventy-two`](../pages/seventy-two.js) plays the first; the second is recorded for later.

| File | What it holds |
| --- | --- |
| [`data/goetia/spirits.json`](../data/goetia/spirits.json) | The 72 spirits of the *Goetia*: name, rank, planet, metal, legion count, seals, page |
| [`public/goetia/seals/`](../public/goetia/seals/) | The 80 seal figures, cropped from the plates (`fig-01.webp` … `fig-80.webp`), with 64 px copies in `thumb/` for the ring |
| [`data/liberFlorum/structure.json`](../data/liberFlorum/structure.json) | The parts, sections and dates of John of Morigny's *Liber florum*, with edition page references |
| [`scripts/buildGoetia.py`](../scripts/buildGoetia.py) | Rebuilds the first two from the pinned scan, checking every value as it goes |

## Why these two

The *Lesser Key of Solomon* lists five books. Its fifth "is one of Prayers and Orations", titled "Ars Nova, the New Art, and Ars Notaria, the Notary Art" (book pp. 18–19). The *Goetia*, its first book, binds 72 spirits with seals.

John of Morigny, a Benedictine monk, began with that same Ars notoria and reworked it into his own prayers for knowledge, written at Orléans between 1301 and 1308. A chronicle reports his book burned at Paris in 1323 for reviving the ritual. One book commands with seals; the other petitions with prayers, and its figures went through two versions by 1315.

## The Goetia

**Source.** The 1916 de Laurence printing, scanned by the Internet Archive as [`lesserkeyofsolom00dela`](https://archive.org/details/lesserkeyofsolom00dela). Its preface names Mathers and Crowley: it reprints their 1904 translation, which is the one to cite. Published in the United States in 1916, it is in the public domain there. The script refuses any PDF whose SHA-256 is not `511dd479…873f`.

**What comes from where.**

- *Names and ranks:* the book's "Classified list of the 72 chief spirits" (book pp. 47–48), read on the page image. Spellings, accents included, are the list's (Viné, Gäap, Caïm). Where the entry or the seal spells a name differently, the spirit carries a `note`.
- *Planets and metals:* the rank table on book p. 46: Kings, Sun, gold; Marquises, Moon, silver; Dukes, Venus, copper; Princes and Prelates, Jupiter, tin; Knights, Saturn, lead; Presidents, Mercury, mercury; Earls, Venus and Moon, copper and silver. A spirit with two ranks takes both. The editor's suggestion that Earls should be iron, for Mars, is recorded in `editorNote` and not applied.
- *Binding hours:* each rank's `hours`, verbatim from book p. 47.
- *Legion counts:* each spirit's entry. Paimon's two attendant Kings and their 25 Legions are a note, not part of his 200. Ose's entry prints 30 under a footnote that reads "Should be 30."
- *Seals:* the plates on PDF pp. 8–11. Figure numbers are the ones printed on the plates. Eight spirits have two seals (Paimon, Beleth, Lerajé, Bathim, Buné, Vepar, Vual, Seere), so 72 spirits have 80 figures.

**How it is checked.** The script compares every legion count, in reading order, against the scan's OCR text, and looks for each rank word near its entry. It fails on any mismatch not listed in `knownGaps`. Two are listed, where the OCR splits a word or number across a line; both were read on the page image. The seal-to-spirit mapping was checked figure by figure against the letters printed around each seal.

**Limits.** Seal images are scans of a 1916 printing, not drawings, and keep its paper tone. A few crops keep a trace of a plate's ruled line, and some ring edges are clipped. No descriptions, appearances or powers are included: the OCR scrambles them, and nothing has been corrected by hand yet.

## The Liber florum

**Source.** Claire Fanger and Nicholas Watson's edition (Pontifical Institute of Mediaeval Studies, 2015), read from its front matter only. The edition is in copyright. The record holds facts and page references: the parts, the three sections of the Book of Prayers (Seven Prayers, Thirty Prayers, First Procedure), the two Books of Figures, the dates and the base manuscripts. It reproduces no Latin, translation, figure or plate.

**Not yet recorded:** which discipline each prayer asks for, and the figures themselves. Both need the edition's body or reusable manuscript images.

## Seventy-Two

`/seventy-two` sets the 72 seals in a ring, clockwise from the top in the book's order, each tinted by its rank's metal. The book supplies the order, the ranks, the metals and the seals. Everything audible is a choice, and the page says so: 72 equal steps of one octave from A3 (`lib/studio/seventyTwo.js`), each metal struck as an ideal free bar with a decay chosen by ear, and mercury, a liquid, swelling instead of striking. Receipts link into the scan's PDF at the exact page.

## Rebuild

```sh
curl -LO https://archive.org/download/lesserkeyofsolom00dela/lesserkeyofsolom00dela.pdf
python3 scripts/buildGoetia.py lesserkeyofsolom00dela.pdf
```

Needs poppler-utils (`pdftotext`, `pdftoppm`), Pillow with WebP support, and NumPy. `npm test` checks the result without the PDF.
