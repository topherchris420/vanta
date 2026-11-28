/** Exact catalog identities, not fuzzy prose or confirmation of an external claim. */
const DOI = /^10\.\d{4,9}\/\S+$/i;
const ARXIV = /^((?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7}))(v[1-9]\d*)?$/i;

function doiKey(value) {
  return DOI.test(value) ? { kind: 'DOI', key: `doi:${value.toLowerCase()}` } : null;
}

function arxivKey(value) {
  const match = value.match(ARXIV);
  if (!match) return null;
  const unversioned = `arxiv:${match[1].toLowerCase()}`;
  return {
    kind: 'arXiv identifier',
    key: unversioned + (match[2] || '').toLowerCase(),
    unversioned,
  };
}

function decodeIdentifier(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * An identifier-shaped query opts out of fuzzy matching. Only equivalent
 * citation formats are aliased; an explicit arXiv version is never replaced
 * with a different version.
 */
function sourceLookup(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const input = trimmed.replace(/^<([^<>]+)>$/, '$1');
  const doi = doiKey(input.replace(/^doi:\s*/i, ''));
  if (doi) return doi;

  const explicitArxiv = input.match(/^arxiv:\s*(.+)$/i);
  const arxiv = arxivKey(explicitArxiv?.[1] || input);
  if (arxiv) return arxiv;

  const urlInput = /^www\./i.test(input) ? `https://${input}` : input;
  if (!/^https?:\/\//i.test(urlInput) || /\s/.test(urlInput)) return null;
  let url;
  try {
    url = new URL(urlInput);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;

  if (['doi.org', 'dx.doi.org'].includes(url.host)) {
    const identifier = doiKey(decodeIdentifier(url.pathname.slice(1)));
    if (identifier) return identifier;
  }
  if (['arxiv.org', 'www.arxiv.org', 'export.arxiv.org'].includes(url.host)) {
    const path = url.pathname.match(/^\/(?:abs|pdf|html)\/(.+?)\/?$/i);
    const identifier = path && arxivKey(decodeIdentifier(path[1]).replace(/\.pdf$/i, ''));
    if (identifier) return identifier;
  }

  let path = url.pathname.replace(/\/$/, '');
  // GitHub repository owners and names are case-insensitive. File paths aren't.
  if (url.host === 'github.com' && /^\/[^/]+\/[^/]+$/.test(path)) {
    path = path.replace(/\.git$/i, '').toLowerCase();
  }
  return { kind: 'source link', key: `url:${url.host}${path}${url.search}` };
}

function catalogSourceKeys(doc) {
  const keys = new Set();
  for (const value of [doc.doi, doc.url]) {
    if (!value) continue;
    const lookup = sourceLookup(value);
    if (lookup) {
      keys.add(lookup.key);
      if (lookup.unversioned) keys.add(lookup.unversioned);
    }
  }
  return keys;
}

module.exports = { sourceLookup, catalogSourceKeys };
