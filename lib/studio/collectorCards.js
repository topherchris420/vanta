// A dated reading of the public collection, not a live price feed or sale offer.
// Factual catalogue metadata only; view the original card scans on Courtyard.
const snapshotDate = "2026-12-28";
const source = "https://courtyard.io/user/vers3dynamics/collection";
const cards = [
  ["grey-felt-hat", "Pikachu with Grey Felt Hat", "2023 · Black Star Promos – Scarlet & Violet SVPEN #085 · Pokémon × Van Gogh", "CGC 9 MINT", 62130],
  ["tauros", "Tauros", "1997 · Pokémon Jungle", "CGC 10 GEM MINT", 2600],
  ["psychic-energy", "Psychic Energy", "1999 · Base Set #101/102", "CGC 10 GEM MINT", 3240],
  ["ancient-mew", "Ancient Mew", "2000 · Movie Promo · Pokémon Movie 2000", "CGC 10 GEM MINT", 43450],
  ["professors-research", "Professor’s Research", "2023 · Scarlet & Violet #240/198 · Ultra Rare Holo", "CGC 10 GEM MINT", 2310],
  ["mr-mime", "Mr. Mime", "1997 · Japanese Carddass Pocket Monsters #122", "PSA 9 MINT", 15400],
  ["charmeleon", "Charmeleon", "1996 · Base Set", "CGC 10 GEM MINT", 8290],
  ["poliwrath", "Poliwrath", "1998 · Japanese Red Green Gift Set #62", "PSA 10 GEM MINT", 310000],
  ["kanazawas-pikachu", "Kanazawa’s Pikachu", "2020 · Japanese Sword & Shield Promos #144 · Holo", "PSA 10 GEM MINT", 27680],
  ["hop", "Hop", "2020 · Champion’s Path #073/073 · Ultra Rare Holo", "CGC 10 PRISTINE", 2210],
  ["electrode", "Electrode", "1997 · Japanese Jungle #101 · Holo", "PSA 10 GEM MINT", 41100]
].map(([id, name, edition, grade, fmvCents]) => ({ id, name, edition, grade, fmvCents }));
const totalCents = cards.reduce((sum, card) => sum + card.fmvCents, 0);
const usd = cents => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
module.exports = { snapshotDate, source, cards, totalCents, usd };
