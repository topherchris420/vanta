// A compact deterministic projection of the existing catalog graph. Edges
// never acquire new meaning when projected and omitted records remain in the index.
function orbitLayout(graph, selectedId, limit = 44) {
  const ids = new Set(graph.nodes.map((node) => node.id));
  const endpoints = (e) => [e.source?.id ?? e.source, e.target?.id ?? e.target];
  const edges = graph.edges.flatMap((edge) => {
    const [source, target] = endpoints(edge);
    return ids.has(source) && ids.has(target) ? [{ source, target }] : [];
  });
  const neighbors = new Set(edges.flatMap(({source,target}) =>
    source === selectedId ? [target] : target === selectedId ? [source] : []
  ));
  const priority = (node) => Number(neighbors.has(node.id)) * 2 + Number(node.type === "Paper");
  const ranked = graph.nodes.filter((node) => node.id !== selectedId)
    .sort((a,b) => priority(b) - priority(a) || (a.id < b.id ? -1 : Number(a.id > b.id)));
  const selected = graph.nodes.find(({id}) => id === selectedId);
  const main = selected || ranked.shift();
  const points = main ? [{ node:main, x:320, y:195 }] : [];
  const remainder = ranked.slice(0, Math.max(0,limit-1));
  const bands = [7,13,23];
  let offset = 0;
  bands.forEach((capacity, band) => {
    const ring = remainder.slice(offset, offset + capacity);
    ring.forEach((node, index) => {
      const angle = (index / ring.length) * Math.PI * 2 - Math.PI / 2 + band*.23;
      points.push({ node, x:320+Math.cos(angle)*(79+band*78), y:195+Math.sin(angle)*(53+band*46) });
    });
    offset += capacity;
  });
  const visible = new Set(points.map(({node}) => node.id));
  return { points, edges:edges.filter(({source,target}) => visible.has(source) && visible.has(target)) };
}
module.exports = { orbitLayout };
