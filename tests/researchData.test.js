const assert = require('node:assert/strict');
const test = require('node:test');
const { validateDocument, validateGraphNode, validateGraphEdge, normalizeKnowledgeData } = require('../lib/research/types');
const rawCuratedKnowledge = require('../data/research/curatedKnowledge.json');

function isValidUrl(value) {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

test('curated knowledge dataset contains at least 25 structured records across every offered discipline', () => {
  const { documents, graph } = normalizeKnowledgeData(rawCuratedKnowledge);
  assert.ok(Array.isArray(documents), 'Documents must be an array');
  assert.ok(documents.length >= 25, `Expected at least 25 records, found ${documents.length}`);

  const expectedDomains = require('../lib/research/workbench').DISCIPLINES.filter(
    (discipline) => discipline !== 'All'
  );

  const foundDomains = new Set();
  const ids = new Set();

  documents.forEach((doc) => {
    // Validate each document against schema
    assert.doesNotThrow(() => validateDocument(doc), `Document ${doc.id} failed validation`);

    // Verify ID uniqueness
    assert.ok(!ids.has(doc.id), `Duplicate document ID: ${doc.id}`);
    ids.add(doc.id);

    // Verify fields
    assert.ok(doc.title.length > 5, 'Title too short');
    assert.ok(doc.abstract.length > 20, 'Abstract too short');
    assert.ok(doc.authors.length >= 1, 'Authors required');
    assert.ok(doc.tags.length >= 1, 'Tags required');
    assert.ok(doc.entities.length >= 1, 'Entities required');
    assert.ok(isValidUrl(doc.url), `Invalid URL for ${doc.id}: ${doc.url}`);

    // Track domains
    doc.tags.forEach((tag) => {
      expectedDomains.forEach((domain) => {
        if (tag.toLowerCase().includes(domain.toLowerCase())) {
          foundDomains.add(domain);
        }
      });
    });
  });

  expectedDomains.forEach((domain) => {
    assert.ok(foundDomains.has(domain), `Missing coverage for domain: ${domain}`);
  });
});

test('types validation correctly accepts and rejects nodes, edges, and documents', () => {
  assert.throws(() => validateDocument({}), /requires a valid string id/);
  assert.throws(() => validateGraphNode({ id: 'n1', label: 'L', type: 'InvalidType', provenance: 'Local Index' }), /invalid type/);
  assert.throws(() => validateGraphNode({ id: 'n1', label: 'L', type: 'Paper', provenance: 'FakeProvenance' }), /invalid provenance/);
  assert.throws(() => validateGraphEdge({ source: 'a', target: 'b', relationship: 'INVALID_REL' }), /invalid relationship/);

  // Validate oversight node & edge types are accepted
  assert.doesNotThrow(() => validateGraphNode({ id: 'm1', label: 'M', type: 'Memorandum', provenance: 'Declassified Record' }));
  assert.doesNotThrow(() => validateGraphNode({ id: 'h1', label: 'H', type: 'Hearing', provenance: 'Source Verified' }));
  assert.doesNotThrow(() => validateGraphNode({ id: 'ag1', label: 'A', type: 'Agency', provenance: 'Source Verified' }));
  assert.doesNotThrow(() => validateGraphEdge({ source: 'a', target: 'b', relationship: 'SUPERVISED' }));
  assert.doesNotThrow(() => validateGraphEdge({ source: 'a', target: 'b', relationship: 'TESTIFIED_IN' }));
  assert.doesNotThrow(() => validateGraphEdge({ source: 'a', target: 'b', relationship: 'CORRELATED_WITH' }));
});

test('corrected Coherence Depth is indexed against the public, pinned manuscript', () => {
  const record = rawCuratedKnowledge.documents.find(d => d.id === 'paper-coherence-depth-revision-2');
  const work = require('../data/practice').works.find(w => w.id === 'coherence-depth');
  assert.deepEqual(record.practice, [work.id]);
  assert.equal(record.url, work.evidence[0].href);
  assert.equal(record.title, 'Coherence Depth and Spectral Stability');
  assert.match(record.abstract, /neither identifies zeta zeros nor tests the Riemann Hypothesis/);
  assert.ok(rawCuratedKnowledge.graph.nodes.some(node => node.id === record.id));
});
