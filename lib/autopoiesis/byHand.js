// A finger on the page, independent of the clock.
// Store column positions rather than a recording of the person's gestures.
const { SIZE, SAMPLES, cut, weigh, bow, limit } = require("./difference");
const { RATE } = require("./reels");
const { indent } = require("./woodcut");

const outline = () => Array.from({ length: 5 }, () => new Array(SIZE));
const column = (x) => limit(Math.floor(x * SIZE),0,SIZE-1);

function trace(row, point, previous) {
  const start = column((previous || point).x);
  const end = column(point.x);
  for (let n = Math.min(start,end); n <= Math.max(start,end); n++) {
    const t = start === end ? 1 : (n-start)/(end-start);
    const y = previous ? (1-t)*previous.y + t*point.y : point.y;
    row[n] = { x:(n+0.5)/SIZE, y, drawn:true };
  }
}

// Keep the contact tone and the preview of the same column's fifth string
// in one short monophonic grain. This bus is never in the recorded work.
function pluck(ink, point, page) {
  const x = column(point.x), index = page * SIZE + x;
  const strand = indent(cut(ink,x),x,{ ...point, drawn:true }).line;
  const pressure = weigh(strand);
  const fifth = bow()(strand,index,pressure);
  const out = new Float32Array(SAMPLES);
  const pitch = 110 * 2 ** (Math.round(30*(1-point.y) + pressure.red*3)/12);
  for (let j=0;j<SAMPLES;j++) {
    const t=j/RATE, a=2*Math.PI*pitch*t;
    const env = Math.min(1,j/109) * (1-j/SAMPLES)**2;
    const struck = Math.sin(a+pressure.red*Math.sin(2.01*a)*Math.exp(-31*t))*Math.exp(-9*t);
    out[j] = env*(0.138*struck + 0.65*fifth[j]);
  }
  return out;
}

function byHand() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const level = ctx.createGain();
  level.gain.value=0.75;
  level.connect(ctx.destination);
  let last = -1;
  const ready = ctx.resume();
  const close=()=>ctx.close().catch(()=>{});
  function play(ink, point, page) {
    if (ctx.state!=="running" || ctx.currentTime-last<0.039) return;
    last=ctx.currentTime;
    const samples=pluck(ink,point,page);
    const note=ctx.createBufferSource();
    note.buffer=ctx.createBuffer(1,SAMPLES,RATE);
    note.buffer.copyToChannel(samples,0);
    note.connect(level);
    note.start();
  }
  return { ready, play, close };
}

// Stitch a line between cells. A break in the paper remains a rest.
function sketch(canvas, row, start) {
  const g = canvas.getContext("2d");
  g.save();
  g.lineWidth=canvas.width*0.009;
  g.lineCap="round";
  g.lineJoin="round";
  g.beginPath();
  let up = true;
  for (let x=start;x<SIZE;x++) {
    const p = row[x];
    if (!p) { up=true; continue; }
    const a=p.x*canvas.width, b=p.y*canvas.height;
    if (up) g.moveTo(a-0.5,b);
    g.lineTo(a,b);
    up=false;
  }
  g.strokeStyle="#fff5d6";
  g.stroke();
  g.lineWidth=canvas.width*0.005;
  g.strokeStyle="#d6270f";
  g.stroke();
  g.restore();
}

module.exports = { outline, trace, pluck, byHand, sketch };
