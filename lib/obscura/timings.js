// What each pass costs on the GPU. Speed can only be judged on a real GPU,
// so the engine stamps the start and end of its passes with timestamp
// queries where the device offers them (timer.js) and reads them back
// here, on the CPU. Pure, so it is checked in node.

// `ticks` holds a begin and an end timestamp in nanoseconds for each label;
// a pass that ran as several encoder passes (bloom) appears once per pass and
// is summed. A pair left unwritten, or written backwards, counts nothing.
// Returns milliseconds by label, and their total.
function passDurations(labels, ticks) {
  const durations = {};
  let total = 0;
  labels.forEach((label, index) => {
    const elapsed = ticks[index * 2 + 1] - ticks[index * 2];
    const ms = ticks[index * 2] > 0n && elapsed > 0n ? Number(elapsed) / 1e6 : 0;
    durations[label] = (durations[label] ?? 0) + ms;
    total += ms;
  });
  durations.total = total;
  return durations;
}

// A running average, so the numbers can be read while they change. A pass
// that did not run this frame (the shadow map is redrawn only when something
// moves) keeps what it cost the last time it ran.
function smoothTimings(previous, next, weight = 0.1) {
  if (!previous) return { ...next };
  const smoothed = { ...previous };
  for (const [label, ms] of Object.entries(next)) {
    smoothed[label] = label in previous ? previous[label] + (ms - previous[label]) * weight : ms;
  }
  return smoothed;
}

module.exports = { passDurations, smoothTimings };
