// Index only what the public portfolio already links to. No remote search,
// history or persistent queries. Match both "R.A.I.N." and "rain".
const normalize = (value) => value.toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f.]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function buildDirectory({ channels, works }, experiments) {
  const projects = new Map(works.map(work => [work.id, work]));
  const entries = channels.flatMap(channel => channel.works.map(id => {
    const work = projects.get(id);
    return {
      kind: "work", summary: work.question || work.body,
      title: work.title, group: channel.title, href: "#work-" + id,
      detail: [id, channel.lede, work.question, work.body, ...work.status].join(" "),
    };
  }));
  for (const { title, href, action, description, companion } of experiments) {
    entries.push({ kind: "experiments", summary: action, title, href, group: "Experiment", detail: action + " " + description });
    if (companion) {
      entries.push({ kind: "experiments", summary: companion.description, title: companion.title, href: companion.href, group: "Companion", detail: companion.description });
    }
  }
  return entries.map(({ detail, ...entry }) => ({
    ...entry,
    name: normalize(entry.title),
    text: normalize([entry.title, entry.group, detail].join(" ")),
  }));
}

function searchDirectory(directory, query, scope = "all") {
  const entries = scope === "all" ? directory : directory.filter(entry => entry.kind === scope);
  const phrase = normalize(query);
  if (!phrase) return entries;
  const terms = phrase.split(" ");
  const rank = ({ name }) => name === phrase ? 0 : name.includes(phrase) ? 1 : 2;
  return entries.filter(item => terms.every(term => item.text.includes(term)))
    .sort((a, b) => rank(a) - rank(b));
}

module.exports = { buildDirectory, searchDirectory };
