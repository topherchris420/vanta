// A moving proof. On the left, only the tones recovered from the stereo
// difference. On the right, the untouched pull. No frequency bars or meter.
const { limit } = require("./difference");

function drawPage(g, page, returnPrint, fraction, hand, tension, plain = false) {
  const w = g.canvas.width;
  g.drawImage(page,0,0,w,w);
  if (fraction > 0 && returnPrint) {
    g.save();
    g.beginPath(); g.rect(0,0,w*limit(fraction),w); g.clip();
    g.drawImage(returnPrint,0,0,w,w);
    g.restore();
  }
  if (plain) return;
  const pressure = limit(2*Math.hypot(hand.x-0.5,hand.y-0.5));
  if (fraction < 0 && pressure < 0.002) return;
  // One side travels over the paper, the other is tethered to the hand.
  g.save();
  g.scale(w/1000,w/1000);
  const z = 1000*limit(fraction);
  const a = hand.x*1000, b = hand.y*1000;
  const pin = pressure ? a : z;
  const bend = pressure ? b : 500+110*(tension-0.45);
  const p = new Path2D();
  p.moveTo(z-13,-4);
  p.quadraticCurveTo((pin+z)/2-36*tension, bend*0.71, pin, bend);
  p.quadraticCurveTo((pin+z)/2+20*tension, 1000-(1000-bend)*0.71, z+9,1004);
  g.translate(1.3,1.6);
  g.lineWidth=6; g.strokeStyle="#15151cac"; g.stroke(p);
  g.translate(-1.3,-1.6);
  g.lineWidth=3.5; g.strokeStyle="#fff9da"; g.stroke(p);
  g.lineWidth=1.6; g.strokeStyle="#e52e13"; g.stroke(p);
  const r = 6 + pressure*8 + tension*3;
  g.beginPath(); g.arc(pin,bend,r,0,Math.PI*2);
  g.fillStyle="#e8321c";g.fill();
  g.strokeStyle="#fff7d8";g.lineWidth=3;g.stroke();
  g.restore();
}

module.exports = { drawPage };
