// The Chord Press, mobile and screen share the same bass-to-treble order.
const voices = channels => [...channels].sort((a, b) => a.frequency - b.frequency);

const displayVoices = (ordered, sounding) => {
  const selected = ordered.filter(({ id }) => sounding.has(id));
  const notes = selected.length ? selected : ordered;
  return {
    frequencies: notes.map(note => note.frequency),
    caption: notes.map(note => note.note).join(" · "),
  };
};

// A damped pendulum about each plate's suspension point. Use the exact
// underdamped step so a slow frame can't inject energy into the swing.
function advanceSwing(plate, dt, reduced) {
  if (reduced || Math.abs(plate.velocity) + Math.abs(plate.angle) < 0.0001) {
    plate.velocity = plate.angle = 0;
    return;
  }
  const damping = 1.5;
  const k = 9.81 / plate.length;
  const omega = Math.sqrt(k - damping * damping);
  const c = Math.cos(omega * dt);
  const s = Math.sin(omega * dt) / omega;
  const decay = Math.exp(-damping * dt);
  const { angle, velocity } = plate;
  plate.angle = decay * (angle * c + (velocity + damping * angle) * s);
  plate.velocity = decay * (velocity * c - (k * angle + damping * velocity) * s);
}

module.exports = { voices, displayVoices, advanceSwing };
