const assert = require('node:assert/strict');
const test = require('node:test');
const SearchEngine = require('../lib/research/searchEngine');
const curatedKnowledge = require('../data/research/curatedKnowledge.json');

test('SearchEngine initializes and indexes documents with exact field weights', () => {
  const engine = new SearchEngine(curatedKnowledge);
  const docs = engine.getAllDocuments();
  assert.ok(docs.length >= 25, 'Should have indexed documents');

  // Search keyword in title vs abstract vs entities
  const res = engine.search('Fubini');
  assert.ok(res.results.length >= 1);
  assert.equal(res.results[0].document.id, 'zenodo-geometric-dlt');
  assert.ok(res.results[0].score > 0.3);
});

test('SearchEngine performs fuzzy matching and tolerance for slight typos', () => {
  const engine = new SearchEngine(curatedKnowledge);

  // Slight typo "teleporttion" instead of "teleportation"
  const res = engine.search('teleporttion');
  assert.ok(res.results.length >= 1, 'Should find teleportation documents with fuzzy match');
  assert.ok(res.results[0].document.title.toLowerCase().includes('teleportation'));
});

test('SearchEngine provenance filters isolate verified vs inferred subsets', () => {
  const engine = new SearchEngine(curatedKnowledge);

  // Verified only filter
  const resVerified = engine.search('', { provenanceFilter: 'verifiedOnly' });
  assert.ok(resVerified.results.length >= 1);
  resVerified.results.forEach((r) => {
    assert.ok(
      r.document.source.toLowerCase().includes('arxiv') ||
      r.document.source.toLowerCase().includes('openalex') ||
      r.document.source.toLowerCase().includes('ssrn') ||
      r.document.source.toLowerCase().includes('physical review') ||
      r.document.source.toLowerCase().includes('declassified') ||
      Boolean(r.document.doi)
    );
  });

  // Dynamic graph extraction with verifiedOnly
  assert.ok(resVerified.graph.nodes.length >= 1);
  resVerified.graph.edges.forEach((edge) => {
    assert.equal(edge.verified, true);
  });
});

test('SearchEngine supports administrative era and agency filtering', () => {
  const engine = new SearchEngine(curatedKnowledge);

  // Filter by era
  const resEra = engine.search('', { era: 'Church Committee Era' });
  assert.ok(resEra.results.length >= 1, 'Should find Church Committee era records');
  resEra.results.forEach((r) => {
    assert.ok(r.document.era.includes('Church Committee'));
  });

  // Filter by agency
  const resAgency = engine.search('', { agency: 'Department of Defense' });
  assert.ok(resAgency.results.length >= 1, 'Should find Department of Defense records');
  resAgency.results.forEach((r) => {
    assert.ok(r.document.agency.includes('Department of Defense'));
  });
});

test('SearchEngine dynamically extracts 1-hop and 2-hop connected subgraphs', () => {
  const engine = new SearchEngine(curatedKnowledge);

  // Search single focused topic
  const res = engine.search('Dynamic Resonance Rooting', { hops: 2 });
  assert.ok(res.results.length >= 1);

  // Subgraph should include the matched paper node plus connected concept/technology/author nodes
  assert.ok(res.graph.nodes.length > res.results.length);
  assert.ok(res.graph.edges.length >= 1);

  const matchedId = res.results[0].document.id;
  const hasPaperNode = res.graph.nodes.some((n) => n.id === matchedId);
  assert.ok(hasPaperNode, 'Graph must contain the matching paper node');
});

test('SearchEngine autocomplete suggestions return relevant entity and tag matches', () => {
  const engine = new SearchEngine(curatedKnowledge);

  const suggestions = engine.suggest('quant', 5);
  assert.ok(suggestions.length >= 1);
  assert.ok(suggestions.some((s) => s.toLowerCase().includes('quant')));
});

test('SearchEngine.reciprocalRankFusion fuses multiple ranked result sets with RRF formula', () => {
  const listA = [{ id: 'doc-1' }, { id: 'doc-2' }, { id: 'doc-3' }];
  const listB = [{ id: 'doc-2' }, { id: 'doc-1' }, { id: 'doc-4' }];

  const scores = SearchEngine.reciprocalRankFusion([listA, listB], 60);

  assert.ok(scores.has('doc-1'));
  assert.ok(scores.has('doc-2'));
  assert.ok(scores.has('doc-3'));
  assert.ok(scores.has('doc-4'));

  // doc-1 score = 1/(60+1) + 1/(60+2) = 1/61 + 1/62
  const expectedDoc1 = 1 / 61 + 1 / 62;
  assert.ok(Math.abs(scores.get('doc-1') - expectedDoc1) < 1e-6);

  // doc-1 and doc-2 are in both lists top 2, should beat doc-3 and doc-4
  assert.ok(scores.get('doc-1') > scores.get('doc-3'));
  assert.ok(scores.get('doc-2') > scores.get('doc-4'));
});


test('catalog source lookups accept DOI text and resolver links without fuzzy lookalikes', () => {
  const engine = new SearchEngine(curatedKnowledge);
  for (const q of [
    '10.5281/zenodo.18263032',
    'DOI: 10.5281/ZENODO.18263032',
    'https://doi.org/10.5281/zenodo.18263032',
    '<http://dx.doi.org/10.5281%2Fzenodo.18263032>',
  ]) {
    const result = engine.search(q);
    assert.equal(result.lookup, 'DOI', q);
    assert.deepEqual(result.results.map(row => row.document.id), ['zenodo-location-dynamic-variable'], q);
    assert.ok(result.graph.nodes.some(node => node.id === 'zenodo-location-dynamic-variable'));
  }
  const missing = engine.search('https://doi.org/10.5281/zenodo.18263039');
  assert.equal(missing.lookup, 'DOI');
  assert.equal(missing.total, 0);
  assert.deepEqual(missing.graph, { nodes: [], edges: [] });
});

test('arXiv source lookup keeps explicit versions and accepts abstract and PDF formats', () => {
  const engine = new SearchEngine(curatedKnowledge);
  for (const q of [
    'arXiv:2608.17470v1',
    '2608.17470',
    'https://arxiv.org/abs/2608.17470v1',
    'https://arxiv.org/pdf/2608.17470.pdf?download=1',
  ]) {
    const result = engine.search(q);
    assert.equal(result.lookup, 'arXiv identifier', q);
    assert.deepEqual(result.results.map(row => row.document.id), ['arxiv:2608.17470v1'], q);
  }
  assert.equal(engine.search('2608.17470v2').total, 0);
  assert.equal(engine.search('https://example.org/pdf/2608.17470.pdf').total, 0);
});

test('source links are exact by host and path, and respect active research filters', () => {
  const engine = new SearchEngine(curatedKnowledge);
  const repository = 'https://github.com/TopherChris420/Dynamic-Resonance-Rooting.git/';
  assert.deepEqual(engine.search(repository).results.map(row => row.document.id), ['app-drr-framework']);
  assert.equal(engine.search(repository, { tag: 'Definitely not a tag' }).total, 0);
  assert.equal(engine.search(repository.replace('github.com', 'example.org')).total, 0);
  const file = 'https://github.com/topherchris420/james_library/blob/main/papers/Resonant%20Intelligence.md';
  assert.deepEqual(engine.search(file).results.map(row => row.document.id), ['paper-resonant-intelligence']);
  assert.equal(engine.search(file.toLowerCase()).total, 0);
  assert.equal(engine.search('Dynamic Resonance Rooting').lookup, null);
});
