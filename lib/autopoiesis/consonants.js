/* Borrowed Consonants, score for two mouths and the space between.
   Plate.cut holds [left, right, fraction red] for fifteen strips.
   Each call to phrase() produces 2.5 seconds of stereo, then reads it back.
   All sound comes from the 12 instruments in Mouth.scd. No browser mic. */
const SR=48000, beat=SR*0.625, step=beat/4, bar=16*step, bars=36;
const cap=(a,x,b)=>Math.max(a,Math.min(x,b));
const names=['A lip','Teeth','The borrowed part','An intake','Two vowels','Dry speech','Under the tongue','One lip'];
const act=b=>b<4?0:b<8?1:b<14?2:b<16?3:b<22?4:b<24?5:b<31?6:7;
const key=[57,57,57,57,57,45,33,48,48,48,48,48];
// A hole in IX can catch an attack in VIII. Each of ten folds owns a
// quarter-second of each phrase. Held sounds still cross those boundaries.
const attacks = new Set([1, 4, 7, 8, 9, 11]);
function instrument(reel,plate,gaps=null) {
  const L=new Float32Array(bar*4), R=new Float32Array(L.length);
  const dl=new Float32Array(11317), dr=new Float32Array(16543);
  const room=[1493,1789,2141,3011,3361,3979].map(x=>new Float32Array(x));
  let cursor=0, level=0, wetL=0,wetR=0, history=.26, saved=.5;
  const consonants=[[],[]];
  const motif=[55,60,64,58,53]; // Study I kept intact for the first five attacks
  const bass=[31,29,34,27,31,29,24,26];
  const harms=[[55,58,62,69],[53,57,60,64],[50,58,65,72],[51,55,62,65],
    [43,53,58,69],[53,57,62,64],[48,55,63,70],[50,57,60,66]];
  const hook=[[67,72,76,70,65,69,70,62,60,58],[65,69,72,67,64,62,60,57,53,55],
    [62,65,72,70,69,65,62,60,58,53],[63,67,69,70,65,62,55,58,62,65]];
  function phrase(b,touch=0,loop=true) {
    let section=act(b), ix=([0,0,1,7,0,1,2,3,0,1,2,3,4,7,0,0,4,5,6,7,2,3,6,7,0,1,2,3,4,5,7,0,1,2,7,0])[b];
    let h=harms[ix],t=hook[ix%4],root=bass[ix],events=[];
    const pressure=loop?history:.26;
    const row=(b*4+Math.round(pressure*6))%15;
    const [left,right,red]=plate.cut[row];
    const gap=cap(.02,.05+pressure*.65+(red-.5)*.65+touch*.38,.98);
    // The same two coordinates cut the image and divide the instrument.
    const x0=left/720-.09*gap, x1=right/720+.09*gap;
    const width=cap(.01,(x1-x0-.32)*1.75,.99);
    const departure=cap(0,(gap-.12)*1.5,1);
    const slant=plate.bands[b%5][1];
    const slide=(b<4?[0,.05,.18,.255][b]:b===35?0:departure);
    const withheld = [];
    function play(id,at,n,vol,pan=0,length=4,rev=false) {
      if(vol<=0||at<0)return;
      if (gaps && attacks.has(id)) {
        const time = (b * bar + at * step) / SR;
        const cell = time * 4;
        const index = Math.floor(cell) % 10;
        if (gaps[index] && time < bars * bar / SR) {
          const rib = Math.floor(5 * (cell - Math.floor(cell)));
          withheld.push({ time, index, rib, key: Math.round(n) % 12, level: vol });
          return;
        }
      }
      const v=reel[id], ratio=2**((n-key[id])/12), len=Math.min(Math.floor(v.length/ratio)-2, Math.round(step*length));
      const start=Math.round(at*step), angle=(cap(-1,pan,1)+1)*Math.PI/4;
      const l=vol*Math.cos(angle),r=vol*Math.sin(angle);
      let tail=Math.min(930,len*.24), head=rev?300:16;
      events.push([id,+at.toFixed(3),+n.toFixed(3),+vol.toFixed(3),+pan.toFixed(3)]);
      for(let j=0;j<len;j++){
        let q=(rev?len-j-1:j)*ratio, k=Math.floor(q), y=(v[k]+(q-k)*(v[k+1]-v[k]))*Math.min(1,(len-j)/tail,j/head);
        let u=(start+j)%L.length;L[u]+=y*l;R[u]+=y*r;
      }
    }
    function say(at,n,vol,dur,index,side=-.21) {
      const detach=slide*(index%3===2?.46:1);
      const lag=detach*(index%2===0?2.88:1.49)*(0.59+width*.67);
      const rebound=(index%2===0?-1:1);
      play(0,at,n,vol*(1-.21*detach),side,dur);
      play(1,at+lag,n+rebound*detach*4.8,vol*(.65+.37*detach),side+(.71*detach),.99);
      if(detach>.51&&index%3===0)play(11,at+lag+.192,42+rebound*4,vol*.39,.49,.58);
    }
    function groove(density,flip=false) {
      const kick=flip?[0,2.78,7,8.56,11.1,14]:b%2?[0,5.55,7,10,14.5]:[0,3,6.58,8,10.97];
      kick.forEach((q,i)=>play(7,q,48+i%2*.4,density*(i===0?.78:i===2?.48:.65),0,3));
      [4.064,12.084].forEach((q,i)=>{
        play(8,q,46+i*1.1,density*(i?.52:.59),.09,1.75);
        play(11,q-.052,37+i*2,density*.35,-.23,.9);
        play(9,q+.073,41.5,density*.19,.32,.63);
      });
      [2,3.09,5.12,6,8.98,10,11.04,13.12,14,15.08,15.55].forEach((q,i)=>{
        if(i>8&&b%2===0)return;
        play(9,q,48+[1,-3,4,0,-2][i%5],density*[.24,.084,.089,.18,.071,.22,.096][i%7],-.43+i*.07,i%3?.25:.65);
      });
      [0,3.04,6.61,9.51,14.12].forEach((q,i)=>play(6,q,root+[0,12,7,0,b%2?-2:12][i],
        density*[.54,.33,.29,.51,.35][i],0,[2.85,1.55,1.93,3.52,1.74][i]));
    }
    if(b<4) {
      const map=[[0,3.06,4.79,8.55,10.03],[0,2.94,4.74,7.87,10.48],[.13,3.27,5.01,8.3,10.18],[0,1.61,2.92,6.81,9.18]][b];
      map.forEach((q,i)=>{
        const n=[motif,[55,60,64,58,65],[57,60,65,59,52],[53,58,62,64,57]][b][i];
        say(q,n,[.5,.36,.51,.43,.38][i],i===4?4.57:3.21,i);
      });
      if(b>0)play(5,10.14,[0,43,41,38][b],.21,.18,5.45);
      if(b===1)play(4,13.27,76,.24,.52,4.8);
      if(b===2)play(2,2.88,52,.175,.35,12);
      if(b===3)play(10,11.36,48,.245,.39,4.6);
    }
    if((b>=4&&b<14)||(b>=24&&b<31)){
      const fast=b>=24, back=b===12||b===13||b===28;
      let line=back?[...t].reverse():t.slice();
      const times=fast?[0,1.56,2.51,3.08,5.05,6.52,7.12,9.96,11.61,14.06]:
          [0,1.03,2.54,3.49,6.08,7.09,8.01,10.56,11.09,13.06];
      times.forEach((q,i)=>{
        if((b===4&&i%3===1)||(b===13&&q>9)||(b===30&&q>10))return;
        let n=line[i]-(b===4?12:0);
        say(q,n,[.43,.32,.49,.35,.395,.27,.46,.31,.37,.34][i],i===9?2.59:1.82,i,fast?-.32:-.17);
        if(i===2||i===6)play(4,q+.06,n-12,.195,.28,3.4);
      });
      if(b>=7 && b!==13 && b!==30 && b!==27)groove(b===7?.63:.92,fast);
      if(b===6||b===13||b===30||b===27) {
        play(7,0,47,.61,0,3.3);play(6,0,root,.43,0,7.5);
        play(8,4.1,43,.36,.14,1.3);
      }
      if(b===4||b===5)play(6,0,root,.41,0,10);
      if(b%2===1&&b!==13||b===30)play(5,fast?7.53:8.5,root+12,.245,.1,b===30?3:5.68);
      if(b===27) {
        [8.05,8.54,9.04,10.5,10.95,11.46,11.91,12.96,14.06].forEach((q,i)=>{
          play(5,q,[36,37,36,43,48,48,49,36,41][i],.36,-.31+i*.067,i===8?1.92:.34,i%2===0);
          play(8,q+.023,36+3*(i%3),.29,.16,.23);
        });
      }
      if([6,9,11,25,27,29].includes(b)){
        let ks=[h[1],h[2],h[3],h[2]+12,h[3],h[1]];
        ks.forEach((n,i)=>play(i===2?1:4,13.04+i*.48,n,.205+.019*i,.47-.127*i,.82));
      }
      if(fast&&b!==30){
        play(3,.18,h[1],.193,.23,9.8);
        play(2,5.38,h[2],.16,.37,8.7);
      }
    }
    if(b===14){
      // The expected downbeat is allowed to pass.
      play(11,3.1,34,.16,.55,1);
      play(4,5.99,76,.205,.27,5.7,true);play(1,11.76,77,.25,.38,.89);
    }
    if(b===15){play(10,2.39,42,.33,-.17,7.5);play(3,6.27,55,.285,-.25,10.8)}
    if(b>=16 && b<22){
      h.forEach((n,i)=>{
        const q=[0,.12,3.89,7.34][i]+(b%2?.27:0);
        play(i===2&&b%2===0?3:2,q,n,[.28,.195,.22,.174][i],[-.19,.28,-.47,.51][i],i===3?8.15:13.52);
      });
      [0,2.91,5.12,6.86,9.47,11.12,12.21,14.43].forEach((q,i)=>{
        if(b===16&&i>3 || b===21&&i>4)return;
        let n=h[[0,2,1,3,1,2,3,2][i]]+[0,0,0,0,0,0,0,12][i];
        play(4,q,n,i%3===0?.37:.205,.38-i*.095,5.41);
        if(i%2===0)play(1,q+slide*2.7,n,.21,.53,.84);
      });
      if(b>=18)play(6,.01,root,.295,0,10);
      if(b===21)play(10,10.92,47,.28,0,5);
    }
    if(b===12||b===13)consonants[b-12]=events.filter(ev=>ev[0]===1||ev[0]===11);
    if(b===22||b===23){
      // Borrow the actual attacks from ten phrases ago, including the visitor's delays.
      consonants[b-22].forEach(([id,q,n,v,p],i)=>{
        play(id,q,n,v*1.19,-p,1.05);
        if(b===23){
          play(9,q-.052,39+i*.65,.165,.21,.37);
          play(11,q*.75+4.4,40+i*.51,v*.78,.49,.59);
        }
      });
      [0,4.06,7.61,12.1].forEach((q,i)=>play(i%2?8:7,q,47,.54,0,2));
      if(b===23)play(5,12.53,43,.29,-.29,3.45,true);
    }
    if(b>=31){
      let sequence=b===31?[65,58,64,60,55]:b===32?[65,57,64,60,53]:motif;
      [0,3.06,4.79,8.55,10.03].forEach((q,i)=>{
        if(b===34&&i>1 || b===35&&i>2)return;
        let n=sequence[i];
        if(b===31||b===32)play(4,q,n,.42,-.21,4.3);
        else say(q+(b===35?1.2:0),n+(b===35?12:0),.43-i*.027,3.34,i);
        if(b<34)play(0,q+1.42+gap*1.92,n+12,.179,.44,2.67);
      });
      if(b===31)play(3,2.23,55,.18,.12,12.1);
      if(b===34)play(10,9.61,44,.125,-.36,5.81,true);
      if(b===35)play(11,9.13,37,.285,.26,1.53);
    }
    // Short, unequal reflections, a cross-fed body, then a bounded output stage.
    const audio=[new Float32Array(bar),new Float32Array(bar)];
    const energy=[],bright=[];
    let sum=0,edges=0,old=0;
    for(let j=0;j<bar;j++,cursor++){
      let a=L[j],c=R[j], m=(a+c)*.5;
      const pos=cursor%dl.length, pos2=cursor%dr.length;
      wetL+=.36*(dl[pos]-wetL);wetR+=.38*(dr[pos2]-wetR);
      dl[pos]=a+wetR*.31;dr[pos2]=c+wetL*.29;
      let l=0,r=0;
      for(let k=0;k<6;k++){
        let line=room[k],z=cursor%line.length,p=line[z];
        line[z]=m+(p*.67+line[(z+1)%line.length]*.18)*.89;
        if(k%2)r+=p;else l+=p;
      }
      let space=section===4?.093:section===3?.102:.047;
      a+=l*space+wetR*.172;c+=r*space+wetL*.163;
      let peak=Math.max(Math.abs(a),Math.abs(c));level=Math.max(peak,level*.99973);
      let factor=1.76/(1+.54*level);
      const fade=b===35?Math.min(1,(bar-j)/(step*4)):1;
      audio[0][j]=Math.tanh(a*factor)*.896*fade;
      audio[1][j]=Math.tanh(c*factor)*.896*fade;
      let v=(audio[0][j]+audio[1][j])*.5;
      sum+=v*v;edges+=(v-old)**2;old=v;
      if((j+1)%step===0){
        energy.push(Math.sqrt(sum/step));
        bright.push(Math.sqrt(edges/(sum+.00001)));
        edges=0;sum=0;
      }
    }
    for(let x of [L,R]){x.copyWithin(0,bar);x.fill(0,x.length-bar)}
    const sharp=bright.reduce((s,x,i)=>s+Math.min(.98,x*6.9)*Math.min(1,energy[i]*19),0)/16;
    const prev=saved;saved=sharp;
    history=cap(0,history*.34+.66*sharp+Math.abs(sharp-prev)*.33,1);
    return {audio,events,withheld,frame:{b,section,energy,bright,sharp,gap,row,x0,x1,width,slide,slant,history}};
  }
  return phrase;
}

module.exports = { instrument, bars, bar, names, act, SR };
