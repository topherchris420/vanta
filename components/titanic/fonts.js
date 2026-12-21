import localFont from "next/font/local";

// The crossing's three faces, as in games/folio/game/fonts (SIL OFL 1.1,
// licences beside the files): EB Garamond for the book lines, Barlow Semi
// Condensed for the radio caps, Caveat for the letter's hand. Latin subsets.
export const book = localFont({
  src: "../../styles/fonts/folio-book-latin.woff2",
  weight: "400 800",
  variable: "--folio-book",
  display: "swap",
});

export const radio = localFont({
  src: "../../styles/fonts/folio-radio-latin.woff2",
  weight: "500",
  variable: "--folio-radio",
  display: "swap",
});

export const ink = localFont({
  src: "../../styles/fonts/folio-ink-latin.woff2",
  weight: "400 700",
  variable: "--folio-ink",
  display: "swap",
});

export const faces = `${book.variable} ${radio.variable} ${ink.variable}`;
