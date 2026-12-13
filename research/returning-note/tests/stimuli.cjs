const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const study = require('../design.js');
const fs = require("node:fs");
const path = require("node:path");

function bytes(pcm) {
  const b = Buffer.alloc(pcm.length*2);
  pcm.forEach((v,i) => b.writeInt16LE(v,i*2));
  return b;
}
test("PR 100 reference PCM, excluding WAV headers", () => {
  const hashes = [
    "2810de3a8d985464ba2f646531242f6b26b8755c6fbf865dedacce764a3fa1f4",
    "2e5739e76903ee6a7b62bdf5a3702bc03c0f7dd22354b0144f5d35acfe81ed78",
    "9d18be06a6fdf612e4ff59e94fc3476539f7d9dbae092589313f2709c22e9d4c"
  ];
  const reference = path.join(__dirname,"../../../lib/studio/returningNote.js");
  [undefined,"D","U"].forEach((direction,i) => {
    const pcm = bytes(study.clip(1,direction));
    assert.equal(crypto.createHash('sha256').update(pcm).digest('hex'),hashes[i]);
    if (fs.existsSync(reference)) {
      const wav = require(reference).createRecording([null,"down","up"][i]);
      assert.deepEqual(pcm, Buffer.from(wav.subarray(44)));
    }
  });
});
test("all 12 contours, levels, durations and exact repetition", () => {
  const intervals = new Set();
  assert.equal(study.rate,24000);
  study.bank.forEach(([[a,b,c],down,up],n) => {
    intervals.add([b-a,c-b].join(","));
    assert.ok(down.every(x => x<c) && up.every(x => x>c));
    assert.ok(down[0]>down[1] && down[1]>down[2] && up[0]<up[1] && up[1]<up[2]);
    const bare = study.clip(n+1), d = study.clip(n+1,"D"), u = study.clip(n+1,"U");
    assert.equal(bare.length,48000);
    for (const clip of [d,u]){
      assert.equal(clip.length,144000);
      assert.deepEqual(clip.slice(0,48000), bare);
      assert.deepEqual(clip.slice(96000), bare);
      assert.ok(clip.every(x => Math.abs(x)<6400));
      for(const start of [0,48000,96000]){
        assert.ok(clip.slice(start,start+36000).some(x=>x!==0));
        assert.ok(clip.slice(start+36000,start+48000).every(x=>x===0));
      }
    }
    assert.notDeepEqual(d,u);
    for(const dir of ["D","U"]) assert.deepEqual(study.clip(n+1,dir),dir==="D"?d:u);
  });
  assert.equal(intervals.size,12);
  assert.throws(()=>study.clip(0));
  assert.throws(()=>study.clip(1,"X"));
});
test("blocked shuffle preserves exposure and variable assignments", () => {
  const possible = Array.from({length:12},()=>new Set());
  for(let n=0;n<1000;n++){
    const rows = study.schedule();
    assert.deepEqual(rows.map(r=>r.phrase).sort((a,b)=>a-b), Array.from({length:12},(_,i)=>i+1));
    for(let b=0;b<12;b+=4)
      assert.deepEqual(rows.slice(b,b+4).map(r=>r.sequence).sort(),[...study.cells].sort());
    rows.forEach(r=>possible[r.phrase-1].add(r.sequence));
  }
  assert.ok(possible.every(s=>s.size===4));
});
test("incomplete responses refused and output contains only listed fields",()=>{
  const rows = study.schedule();
  assert.throws(()=>study.record(rows));
  for(const r of rows){r.extra="drop";r.answers=[...study.options];}
  const out=study.record(rows);
  assert.deepEqual(Object.keys(out).sort(),["consent","modality","rows","version"]);
  assert.ok(out.rows.every(r=>!('extra' in r)));
  rows[0].answers[0]="free text";
  assert.throws(()=>study.record(rows));
});
