// Quiet, interruptible artist gestures. The studio's walker and camera remain
// under visitor control; only the existing rig's idle posture is animated.
const { shortestAngle, yawToward } = require("./navigation");
const GESTURES = ["reading", "reflection", "writing", "music"];

const ease = (value) => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};

const openingReflection = (time) => {
  const part = time % 26;
  return ease((part - 8) / 2.4) * ease((15 - part) / 2.4);
};

const createChriswPresence = (objects) => {
  const keyboard = objects.find(({ id }) => id === "keyboard");
  const library = objects.find(({ id }) => id === "book-location-papers");
  // A note is taken on a hand-held folio by the right edge of the Hall desk.
  // The desk, Library table and synth keep their current colliders/geometry.
  const stations = [
    { activity: "writing", x: 0.8, z: -0.18, reach: 1.16, fromZ: 0.25, toZ: 0.87 },
    ...(library ? [{
      activity: "reading", x: library.anchor[0], z: library.anchor[2],
      reach: 1.03, fromZ: library.stand[1] - 0.18, toZ: library.stand[1] + 0.28,
    }] : []),
    ...(keyboard ? [{
      activity: "music", x: keyboard.anchor[0], z: keyboard.anchor[2],
      reach: 0.98, fromZ: keyboard.stand[1] - 0.16, toZ: keyboard.stand[1] + 0.19,
    }] : []),
  ];

  let idle = 0;
  let opening = 0;
  let activityTime = 0;
  let previous = "idle";
  const weights = { reading: 0, reflection: 0, writing: 0, music: 0 };
  const result = { weights, activityTime: 0 };

  return ({ mode, x, z, yaw, dt, active, reduced, showAvatar }) => {
    let activity = "idle";

    if (mode === "intro") {
      idle = 0;
      activityTime = 0;
      previous = "opening";
      if (!reduced) opening += dt;
      weights.reading = 1;
      weights.reflection = reduced ? 0 : openingReflection(opening);
      weights.writing = weights.music = 0;
      result.activityTime = opening;
      return result;
    }

    if (mode === "walk" && showAvatar && !active && !reduced) {
      idle += dt;
      if (idle >= 2.65) {
        const station = stations.find((item) =>
          z >= item.fromZ && z <= item.toZ && Math.hypot(item.x - x, item.z - z) <= item.reach
          && Math.abs(shortestAngle(yaw, yawToward(x, z, item.x, item.z))) < 0.50
        );
        if (station) activity = station.activity;
        // A pause at the north glass, not an unexplained glance in every room.
        else if (z < -8.28 && Math.abs(x) < 2.06 && Math.abs(shortestAngle(yaw, 0)) < 0.45) {
          activity = "reflection";
        }
      }
    } else {
      idle = 0;
    }

    activityTime = activity === previous ? activityTime + dt : 0;
    previous = activity;
    result.activityTime = activityTime;
    // Keep a rest between phrases. The underlying skeleton always blends;
    // reduced motion and hidden avatar modes instead deterministically reset.
    const phrase = activityTime % 15;
    const expression = activity === "music" || activity === "writing"
      ? ease((11.5 - phrase) / 1.4) * ease(phrase / 0.7)
      : 1;
    const blend = 1 - Math.exp(-(active ? 12 : 4.5) * dt);
    for (const kind of GESTURES) {
      if (reduced || mode !== "walk" || !showAvatar) weights[kind] = 0;
      else if (activity === kind) weights[kind] += (expression - weights[kind]) * blend;
      else weights[kind] *= 1 - blend;
    }
    return result;
  };
};

// Read across a line and return to the margin. Offset the iris in atlas
// space and close the upper lid independently of the head motion. Reduced
// motion holds the middle of the page with eyes open.
function readingGaze(eyes, time, activityTime, reading, reflection, working, yaw, portrait, reduced) {
  const line = reduced ? .5 : (activityTime * .32) % 1;
  const scan = line < .9 ? line / .9 : 1 - ease((line - .9) * 10);
  const page = portrait ? 0 : reading * (1 - reflection);
  const clock = time + .62 * Math.sin(.73 * time) + .25 * Math.sin(1.2 * time);
  const beat = (clock + 1.85) % 4.68;
  eyes.set(.013 * (scan - .5) * page + .013 * yaw, .009 * page + .007 * working,
    reduced ? 0 : ease(beat / .095) * (1 - ease((beat - .12) / .16)));
}

module.exports = { readingGaze, createChriswPresence, openingReflection };
