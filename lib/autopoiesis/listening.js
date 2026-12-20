// Monitor only. Saving and rereading a take always use the original PCM.
// Split the two loudspeakers into their shared voice and their difference.
// Ramps also let a listener switch in the middle of a sustained stroke.
const modes = ["Stereo", "Four strings", "Fifth alone"];
function listening(ctx, initial) {
  const bus = ctx.createChannelSplitter(2);
  const out = ctx.createChannelMerger(2);
  const matrix = Array.from({ length:4 }, (_, i) => {
    const v = ctx.createGain();
    bus.connect(v, i % 2);
    v.connect(out, 0, Math.floor(i / 2));
    return v.gain;
  });
  const listen = (mode, first = false) => {
    // When isolating the fifth, centre it so it survives one loudspeaker.
    const gains = [[1,0,0,1], [0.5,0.5,0.5,0.5], [1.34,-1.34,1.34,-1.34]][mode];
    matrix.forEach((v, i) => {
      if (first) v.value = gains[i];
      else v.setTargetAtTime(gains[i], ctx.currentTime, 0.012);
    });
  };
  out.connect(ctx.destination);
  listen(initial, true);
  return { bus, listen };
}
module.exports = { modes, listening };
