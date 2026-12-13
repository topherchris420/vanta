(() => {
  "use strict";
  const panel = document.querySelector("#panel");
  const stop = document.querySelector("#stop");
  let rows = null, ctx = null, source = null, run = 0;
  let step = 0, busy = false, timeout;
  const el = id => document.getElementById(id);
  function show(label, title, content) {
    panel.innerHTML = '<div class="kicker">' + label + '</div><h2 tabindex="-1">' +
      title + '</h2>' + content;
    panel.querySelector("h2").focus({preventScroll:true});
    if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView({block:"start"});
  }
  function erase(reason) {
    ++run;
    clearTimeout(timeout);
    rows = null;
    busy = false;
    step = 0;
    if (source) {
      source.onended = null;
      try { source.stop(); } catch { /* already stopped */ }
      source.disconnect();
      source = null;
    }
    if (ctx) { ctx.onstatechange = null; ctx.close().catch(() => {}); ctx = null; }
    stop.hidden = true;
    show("Session closed", "The page has been cleared.",
      "<p>" + reason + "</p><p>Nothing was sent. Any copy already downloaded remains on your device. You may close this page.</p>");
  }
  stop.onclick = () => erase("Your session has ended.");
  window.addEventListener("pagehide", () => erase("Page closed."));
  const interrupted = () => erase("Playback was interrupted. This session cannot be exported.");
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && busy) interrupted();
  });
  async function play(makePCM, done) {
    if (busy || !rows) return;
    busy = true;
    const token = run;
    el("play").disabled = true;
    el("status").textContent = "Playing. Keep this page open.";
    timeout = setTimeout(interrupted, 15000);
    try {
      if (document.hidden) throw Error();
      ctx ??= new AudioContext();
      await ctx.resume();
      if (run !== token) return;
      if (ctx.state !== "running") throw Error();
      ctx.onstatechange = () => {
        if (busy && ctx && ctx.state !== "running") interrupted();
      };
      const pcm = makePCM();
      const audio = ctx.createBuffer(1, pcm.length, Study.rate);
      const channel = audio.getChannelData(0);
      for (let j = 0; j < pcm.length; j++) channel[j] = pcm[j] / 32768;
      source = ctx.createBufferSource();
      source.buffer = audio;
      source.connect(ctx.destination);
      source.onended = () => {
        if (token !== run) return;
        if (document.hidden || ctx.state !== "running") return interrupted();
        clearTimeout(timeout);
        source.disconnect();
        source = null;
        busy = false;
        done();
      };
      source.start();
    } catch {
      if (token === run) interrupted();
    }
  }
  function setup() {
    show("Sound check", "Find a comfortable level.",
      '<p>Use headphones in a quiet room. Start at a low volume. The check plays three tones. Repeat it if needed, then keep the same settings. Stop if you feel uncomfortable.</p>' +
      '<p id="status" class="soft" role="status">Only the sound check can be replayed.</p>' +
      '<div class="actions"><button id="play">Play sound check</button><button class="primary" id="ready" disabled>I heard all three comfortably</button></div>');
    el("play").onclick = () => {
      el("ready").disabled = true;
      play(() => Study.phrase([64,64,64]), () => {
        el("status").textContent = "If unclear, adjust the volume or stop.";
        el("ready").disabled = el("play").disabled = false;
        el("ready").focus();
      });
    };
    el("ready").onclick = trial;
  }
  function trial() {
    const i = Math.floor(step / 3), pass = step % 3, row = rows[i];
    const position = 'Phrase ' + (i+1) + ' of 12 &nbsp; / &nbsp; Clip ' + (pass+1) + ' of 3';
    show(position, "Listen to the last note.",
      '<progress aria-label="Clips answered" max="36" value="' + step + '"></progress>' +
      '<p>Imagine the note that comes next. Each clip plays once.</p>' +
      '<p class="soft" id="status" role="status">Stay on this page during playback.</p>' +
      '<div class="actions"><button class="primary" id="play">Play clip · ' + (pass ? 6 : 2) + ' s</button></div>');
    el("play").onclick = () => play(() => Study.clip(row.phrase, row.sequence[pass-1]), () => {
      show(position, "Where would the next note go?",
        '<p>Compare it with the last note you heard. Choose “Not sure” if neither direction comes to mind.</p>' +
        '<div class="actions choices">' + Study.options.map(x => '<button>' + x + '</button>').join("") + '</div>');
      panel.querySelectorAll("button").forEach(button => {
        button.onclick = () => {
          if (!rows || !panel.contains(button)) return;
          row.answers.push(button.textContent);
          if (++step === rows.length * 3) finish();
          else trial();
        };
      });
    });
  }
  function finish() {
    show("36 of 36 clips", "What changed on the return?",
      '<p>The opening was copied exactly. Sometimes the ending switched direction, sometimes it repeated. We compare how expectations change in both cases. There is no correct answer.</p>' +
      '<p>Nothing has been sent. You can erase everything now or save an anonymous review file to inspect yourself. Keep it private. A download may leave a local history or synced copy.</p>' +
      '<label><input id="opt" type="checkbox" autocomplete="off">I choose to save a local copy of my answers, phrase numbers and presentation order.</label>' +
      '<div class="actions"><button id="discard" class="primary">Erase without saving</button><button id="download" disabled>Save review JSON</button></div>');
    el("discard").onclick = () => erase("No file was requested.");
    el("opt").onchange = () => { el("download").disabled = !el("opt").checked; };
    el("download").onclick = () => {
      if (!rows || !el("opt").checked) return;
      const blob = new Blob([JSON.stringify(Study.record(rows))], {type:"application/json"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "returning-note-review.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      erase("A local download was requested. If you change your mind, delete the file and any copies.");
    };
  }
  show("Research edition &nbsp; / &nbsp; Consent preview", "What note do you expect next?",
    '<p>Christopher Woodyard at Vers3Dynamics is exploring how short melodies shape expectations. This is a private rehearsal. No study is open.</p>' +
    '<p>Allow 7–10 minutes for 12 phrases. After each of 36 clips, choose higher, lower or not sure. There is no score. Use headphones and keep the volume comfortable.</p>' +
    '<p class="soft">Listening may cause fatigue or discomfort. No benefit or payment is promised. You may decline or stop without penalty at any time. Leaving during playback ends the session.</p>' +
    '<p class="soft">No microphone, tracking or upload. Answers stay in this page until cleared or closed. Only you can choose to download a file at the end. Do not share rehearsal files. Once shared anonymously, a file may be impossible to trace or withdraw.</p>' +
    '<label><input id="agree" type="checkbox" autocomplete="off">I am 18 or older, have read this information and freely agree to this offline rehearsal.</label>' +
    '<div class="actions"><button class="primary" id="begin" disabled>Continue to sound check</button><button id="decline">Decline</button></div>');
  el("decline").onclick = () => erase("You declined.");
  el("agree").onchange = () => { el("begin").disabled = !el("agree").checked; };
  el("begin").onclick = () => {
    if (!el("agree").checked) return;
    try { rows = Study.schedule(); } catch { return erase("Randomization unavailable."); }
    stop.hidden = false;
    setup();
  };
})();
