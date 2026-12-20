// The Fifth String · five scenes, twenty seconds each.
// Codex after a poem and a set of prints and recordings by Christopher Woodyard.
// This is an orchestration, not a transcription. No recordings are sampled.
const { RATE } = require("./reels");
const { SIZE, SAMPLES, COUNT, attacks, weigh, cut, bow, hear, sheet, limit } = require("./difference");
const { home, indent, borrow } = require("./woodcut");

const base = [38,50,50,62,38,50,50,62,50,50];
const tail = [1.93,1.33,2.23,1.52,0.53,0.19,1.08,0.19,0.22,0.73];
const thumb = 0, wire = 1, hair = 2, glass = 3, heel = 4;
const scrape = 5, brass = 6, pin = 7, cuff = 8, breath = 9;
const steps = [0,2,3,5,7,10,12,14,15,17,19,22,24,26,27,29];
const head = [2, 6, 5, 1, 3, 0, 4, 2, 7, 6];
const feet = [38, 36, 31, 34, 33];
const place = [0, 3, 5, 8, 9, 12, 14];
const answer = [0, 2, 5, 6, 9, 12, 13, 15];

// Re-voice the walking call, leaving a displaced accent at the far end.
// A visitor's gesture changes both the fingering and the order of the reply.
function score(i, ink, crease, hand) {
  if (ink.mass < 0.015) return [];
  const page = Math.floor(i / SIZE), j = i % SIZE;
  const unit = j % 16, bar = Math.floor(j / 16);
  const left = hand.x < 0.42, right = hand.x > 0.58;
  const lift = Math.round((0.5 - hand.y) * 9);
  const twist = ink.red > 0.48;
  const transpose = [0, -2, 0, 3, 0][page];
  const pigment = Math.round((ink.height - 0.51) * 12 + 2 * (ink.red - 0.41));
  const degree = (n) => 50 + transpose + steps[limit(n + lift,0,15)];
  const key = (n) => degree(head[(n + 10) % 10] + pigment);
  const bass = feet[bar] + transpose + (left ? -5 : right ? 5 : 0);
  const noise = limit((ink.edges - 1) / 6);
  const pressure = limit((ink.mass / 80 - 0.11) * 1.3, 0.18, 1.15);
  const events = [];
  const strike = (voice, pitch, gain, at = 0, duration = tail[voice], bend = 0) => {
    const elbow = at + (voice === heel || voice === pin ? 0 : 0.0023 * (unit % 3));
    events.push({ voice, pitch, gain: gain * (0.74 + 0.29 * pressure), at: elbow, duration, bend });
  };
  const hook = (loud, high = 0) => {
    const n = place.indexOf(unit);
    if (n < 0) return;
    const step = left ? 6 - n : right ? (n + 3) % 7 : n;
    const ringing = (n === 1 || n === 4) !== twist;
    const pitch = key(step + (bar > 2 ? 2 : 0)) + high;
    strike(ringing ? glass : wire, pitch, loud * [1,0.91,0.88,0.58,0.97,0.63,0.78][n], n % 2 ? 0.018 : 0.003,
      n===3 ? 0.12 : n===4 ? 0.66 : 0.44, n === 4 ? -1.1 : 0);
    if (n === 2 || n === 5) strike(wire, pitch - (twist ? 5 : 3), loud * 0.44, 0.139, 0.17, -0.55);
  };
  const punctuate = () => {
    strike(scrape, 43, 0.149, 0, 0.083);
    strike(cuff, 51, 0.106, 0.089, 0.041);
    strike(pin, 61, 0.124, 0.19);
  };
  const roll = (v, p, n, gain, span) => {
    for (let k=0; k<n; k++) {
      const w = k/n;
      strike(v, p + (twist ? 1 : -1) * Math.floor(span*w), gain * (1 - w*0.59),
        0.239*w + (k % 2)*0.004, 0.202/n, 0.84);
    }
  };

  if (page === 0) {
    if (j === 0) { strike(scrape,41,0.17,0.012); strike(thumb,38,0.38,0.104,1.47); }
    if (j === 1 || j === 2) strike(cuff,33+j*2,0.088,0.088);
    if (j === 3) strike(glass,key(0)+12,0.16,0.09,0.61);
    if (j > 3 && j < 74) hook(0.30);
    if ([5,12,16,23,28,32,35,42,48,55,60,64,69].includes(j)) {
      strike(thumb,bass+(unit===12 ? 7 : 0),0.37,0.005,1.33,unit===7 ? 2.3:0);
    }
    if (unit===7 || (unit===13 && j < 60)) {
      strike(scrape,37+noise*13,0.079+noise*0.063,0.064);
    }
    if (j>=24 && j<62 && (unit===0 || unit===10)) strike(heel,39,0.249);
    if (j===34 || j===54) strike(hair,key(2)-10,0.209,0.128,2.07,1.13);
    if (j===59) roll(wire,key(1)+9,4,0.143,10);
    if (j===68 || j===75) strike(brass,bass+12,0.184,0.013,0.38);
    if (j===72) strike(breath,50,0.116);
    if (j===76) punctuate();
    if (j===78) strike(wire,key(2),0.23,0.06);
  }

  if (page===1) {
    // A falling staircase. Break the run for a brass sound in the middle.
    const n = answer.indexOf(unit);
    if (j<46 || j>=56) {
      if (n>=0) {
        const r = right ? n : 7-n;
        const step = limit(r + pigment + (bar===3 ? 3:0),0,12);
        const tone = degree(step)+(bar===1 ? -12:bar===4 ? 12:0);
        strike(n%3 || left ? wire : glass, tone, 0.29-(n%3)*0.046, n%2 ? 0.027 : 0.003,
          n===3 ? 0.164 : 0.81, n===0 ? 1.01 : -0.21);
        if (bar===1 || bar===2) strike(glass,tone+12,0.116,0.129,0.21);
      }
      if (unit===0 || unit===7 || unit===12) strike(thumb,bass+(unit===7 ? 10 : 0),0.326,0,0.714);
      if (unit===4 || unit===11) strike(heel,35,0.26,0.029,0.32);
      if ([3,10,14].includes(unit)) strike(cuff,45+noise*9,0.154);
      if (j>7 && j<72 && unit%4) {
        strike(scrape,47+13*crease.fold,0.076,0.126,0.093);
        if (noise>0.31 && unit%3===1) strike(pin,49+noise*3,0.055,0.187);
      }
    }
    if (j===43) roll(wire,69,5,0.128,12);
    if (j===48) strike(brass,37,0.28,0,1.5,-3.2);
    if (j===53) punctuate();
    if (j===54) strike(breath,55,0.125);
    if (j===72) strike(hair,46,0.167,0,1.71,-1.1);
    if (j===79) strike(pin,65,0.134,0.187);
  }


  if (page===2) {
    // For a moment the listener can keep the beat without any percussion.
    const pairs = [[38,57],[36,58],[39,55],[31,53],[33,52]];
    if (unit===0 || unit===7 || unit===13) {
      const f = pairs[bar][unit===7 ? 1 : 0]+lift;
      strike(hair,f,0.274,0.012,2.36,unit===7 ? -0.98:0.17);
      if (j>8 && j<63) strike(hair,f+0.16+ink.red*0.07,0.131,0.096,1.82,0.16);
    }
    if ([3,5,10].includes(unit) && j<65) {
      strike(glass,degree(6+pigment+(unit===5?4:0)),unit===5?0.156:0.123,0.04,0.96);
    }
    if (j>=16 && j<32 && unit%3===0) strike(thumb,bass,0.228);
    if (j===28 || j===58) strike(breath,46,0.134);
    if (j===36 || j===51) strike(brass,45+lift,0.222,0,0.944,-0.81);
    if (j>=47 && j<64 && unit%2) {
      strike(wire,key(unit%5),0.19,0,0.47);
      if (twist) strike(wire,key(unit%5)+12,0.098,0.121,0.34);
    }
    if (j===70) strike(thumb,29,0.34,0.08,1.68,-2.03);
    if (j===75) strike(scrape,32,0.14,0.143);
    if (j===78 || j===79) roll(wire,58+lift,j===78?3:5,0.193,11);
  }

  if (page===3) {
    // Interrupted motor. One long rest removes every centre onset for 2.5s.
    if (j<32 || (j>=42 && j<76)) {
      const n = left ? (15-unit) : unit;
      if ([0,3,6,8,11,14].includes(n)) strike(heel,38+(n===14 ? 4:0),0.39);
      if ([3,7,12].includes(unit)) strike(cuff,48+pressure*4,0.21,0.022);
      if ([0,2,3,6,9,11,13,15].includes(n)) {
        strike(thumb,bass+(twist ? 12 : 0),0.341,0.02,0.18,n===15?-4:0);
      }
      const pitch = degree((2*unit + bar + Math.round(crease.fold*6))%9 + (bar===1 ? 4:0));
      if (unit===2 || unit===9 || unit===13) {
        strike(brass, pitch-12,0.215,0.03,0.26,1.36);
      }
      if (unit!==7 && unit!==15) {
        const r = bar===1 || right ? 4 : noise>0.45 ? 3 : 2;
        roll(twist ? glass:wire,pitch,r,0.13+noise*0.066,twist?5:11);
        strike(scrape,50+26*ink.red,0.113,0.114,0.095);
      }
      if (unit===7 || unit===15) punctuate();
    }
    if (j===31) strike(thumb,29,0.38,0.14,0.64,-3.9);
    if (j===42) strike(brass,45,0.214,0.019,1.13);
    if (j===45) strike(breath,52,0.151);
    if (j===56) roll(pin,67,5,0.119,12);
    if (bar===4 && unit<12) hook(0.181,0);
    if (j===76) punctuate();
    if (j===77) strike(glass,77+lift,0.177,0.053,1.84,-2);
  }

  if (page===4) {
    if (j<16) {
      if (j===0) strike(thumb,38,0.296,0.026,2.25);
      if (j===6) strike(hair,45+lift,0.187,0.107,2.02,0.2);
      if ([3,5,7,11].includes(j)) strike(wire,key(7-j%3),0.147,0.123,0.48);
      if (j===13) strike(scrape,37,0.12);
    }
    if (j>=16 && j<60) {
      hook(0.24,bar===2 ? 12:0);
      if ([0,6,9].includes(unit)) strike(thumb,bass+(unit===9?7:0),0.327,0.03,0.91);
      if (unit===5 || unit===13) strike(cuff,38+noise*6,0.149,0.013);
      if (unit===4 || unit===14) strike(heel,36,0.219,0.032);
      if (unit===9) strike(hair,key(1)-12,0.217,0.07,1.33,0.81);
    }
    if (j===57) strike(breath,57,0.108);
    if (j===61) punctuate();
    if (j===64) {
      strike(thumb,38,0.338,0,2.16);
      strike(hair,45,0.168,0.05,2.35,-0.24);
      strike(glass,65+lift,0.187,0.12,1.37);
    }
    if (j===69) strike(wire,63+lift,0.237,0.087,0.58,0.42);
    if (j===71) strike(glass,62+lift,0.19,0.105,1.62);
    if (j===76) strike(scrape,36,0.094,0.132);
  }
  for (const [offset, amount] of attacks(i)) {
    if (page === 0 && j >= 8 && j < 60) strike(scrape,37+noise*6,0.045*amount,offset,0.063);
    if (page === 1 && j < 46) strike(pin,53+pigment,0.078*amount,offset,0.131);
    if (page === 2 && j < 47) strike(wire,degree(3+Math.round(ink.red*3)),0.125*amount,offset,0.321,-0.74);
    if (page === 3 && (j<32 || j>=42 && j<76)) strike(cuff,47+pigment,0.154*amount,offset,0.078);
    if (page === 4 && j>=16 && j<55) strike(glass,degree(5+pigment),0.135*amount,offset,0.116);
  }
  // A visitor can strike across the written rests with a second rhythm.
  if (crease.pressure > 0.14 && (unit % 4 === 1 || unit % 4 === 3 && right)) {
    strike(left ? brass : wire,degree(2+Math.round(5*ink.red)),0.21*crease.pressure,
      0.032+hand.x*0.104,0.35,left?-1.71:1.47);
  }
  return events;
}


// Preserve tails and the body of the instrument across the quarter-second
// scheduling boundary. Only the shared part goes through the wood and limiter.
function body(voices) {
  const rings = [0.0387,0.0619,0.1021,0.1473].map(t=>new Float32Array(Math.round(RATE*t)));
  const heads = [0,0,0,0], damp = [0,0,0,0];
  let sounding = [], smooth = 0;
  return (events, index, opening) => {
    const out = new Float32Array(SAMPLES);
    for (const { voice, pitch, gain, at, duration, bend } of events) {
      const cell = voices[voice], speed = 2 ** ((pitch - base[voice])/12);
      const span = Math.min(Math.round(duration*RATE),Math.floor((cell.length-2)/speed));
      sounding.push({ gain, speed, span, cell, pos:0, time:-Math.round(at*RATE), bend });
    }
    for (const v of sounding) {
      for (let n = Math.max(0,-v.time); n < SAMPLES; n++) {
        const j = v.time + n, f = Math.floor(v.pos);
        if (j>=v.span || f+1>=v.cell.length) { v.pos=v.cell.length; break; }
        const a = v.cell[f] + (v.pos-f)*(v.cell[f+1]-v.cell[f]);
        const fade = Math.min(1,(v.span-j)/Math.min(v.span*0.23, 1570), (v.cell.length - v.pos)/215);
        out[n] += a*v.gain*fade;
        v.pos += v.speed * (1 + 0.05776 * v.bend * (j/v.span)**2);
      }
      v.time += SAMPLES;
    }
    sounding = sounding.filter(v => v.pos < v.cell.length-1 && v.time<v.span);
    for (let n=0; n<SAMPLES; n++) {
      let room = 0;
      smooth += (out[n]-smooth)*0.62;
      for (let m=0; m<4; m++) {
        const v = rings[m], at = heads[m];
        damp[m] += (v[at]-damp[m])*(0.42-0.068*m);
        room += damp[m]*(m%2 ? -0.74 : 0.98);
        v[at] = smooth + damp[m]*(0.28+opening*0.37);
        heads[m] = (at+1)%v.length;
      }
      const dry = out[n] + room*(0.08 + opening*0.14);
      const end = Math.min(1,((COUNT-index)*SAMPLES-n-1)/(RATE*0.76));
      out[n] = 0.693 * Math.tanh(2.19 * dry) * end;
    }
    return out;
  };
}

// Listen at the bridge to the actual centre signal. The motion of the bow
// responds to transients, even if the score asked for a completely still note.
function movement(signal) {
  let v = 0, d = 0;
  for (let i=3;i<signal.length;i+=3) {
    v += signal[i] ** 2;
    d += (signal[i]-signal[i-3]) ** 2;
  }
  return limit(Math.sqrt(v * 3 / signal.length)*3.86 + Math.sqrt(d*3/signal.length)*7.3);
}

function perform(voices, prints, point = () => home) {
  const string = bow(), play = body(voices);
  const heard = Array.from({length:5},sheet);
  let impulse = 0;
  return i => {
    const page = Math.floor(i/SIZE), x = i%SIZE;
    const earlier = page>0 && cut(heard[page-1], SIZE-1-x);
    const amount = [0,0.11,0.16,0.28,0.19][page] * (0.42 + impulse);
    const mark = borrow(cut(prints[page],x),earlier,amount);
    const hand = point(i);
    const crease = indent(mark,x,hand,impulse);
    const weight = weigh(crease.line);
    const events = score(i, weight, crease, hand);
    const mid = play(events, i, (page===2 ? 0.78 : 0.12) + weight.red * 0.18);
    const side = string(crease.line, i, weight, mid);
    impulse = 0.38*impulse + 0.62*movement(mid);
    const left = new Float32Array(SAMPLES), right = new Float32Array(SAMPLES);
    for (let n=0;n<SAMPLES;n++) {
      const headroom = 0.958 - Math.abs(side[n]);
      const sample = limit(mid[n], -headroom, headroom);
      left[n] = sample + side[n];
      right[n] = sample - side[n];
    }
    const line = hear(left,right,i);
    for (let k=0;k<line.length;k++) line[k] = limit(line[k]);
    cut(heard[page],x).set(line);
    return { audio:[left,right], page, x, line, fold:crease.fold, impulse };
  };
}
module.exports = { score, movement, perform };
