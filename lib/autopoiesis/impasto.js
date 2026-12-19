/* A plate in three passes. The blue field is permanent. A strip of red,
   its split and the fine wires are re-impressed by each phrase. */
const plate = require("./strips.json");
const cap = (a,x,b) => Math.max(a,Math.min(b,x));
function press(canvas) {
  const w=700,h=800, dark='#111d25',ink='#122233', paper='#f3ecd9', bone='#eee6cf',
    cobalt='#143dbf', indigo='#071d57', peacock='#006d75', tint='#64c1b6',
    hot='#e1351c',scarlet='#c62216', brick='#88251a',yellow='#f1aa20';
  const base=document.createElement('canvas'),grain=document.createElement('canvas');
  let g,rand;
  function seed(s){rand=()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296}}
  const f=(a,b)=>a+(b-a)*rand(),one=a=>a[Math.floor(rand()*a.length)];
  function start(c){c.width=1400;c.height=1600;g=c.getContext('2d',{alpha:false});g.scale(2,2)}
  function line(points,color,wide,alpha=1) {
    g.beginPath();g.moveTo(points[0],points[1]);
    if(points.length===8)g.bezierCurveTo(...points.slice(2));else for(let k=2;k<points.length;k+=2)g.lineTo(points[k],points[k+1]);
    g.strokeStyle=color;g.lineWidth=wide;g.globalAlpha=alpha;g.stroke();g.globalAlpha=1;
  }
  function path(d,color,a=1){g.globalAlpha=a;g.fillStyle=color;g.fill(new Path2D(d));g.globalAlpha=1}
  function mark(x,y,r,color,a=1){g.globalAlpha=a;g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();g.globalAlpha=1}
  // A scored brush, individual hairs share a curve but break at different points.
  function scrape(curve,size,palette,density=1) {
    const [x,y,c,d,e,l,u,v]=curve;
    const dx=u-x,dy=v-y,mag=Math.hypot(dx,dy)||1, nx=-dy/mag,ny=dx/mag;
    const kink=f(-.25,.25), tilt=f(-.19,.13);
    for(let k=0;k<Math.ceil(10+size*1.21*density);k++){
      const s=f(-.5,.5),o=s*size, q=Math.abs(s)*2;
      let a=Math.pow(rand(),4)*.21+tilt*s+.05*q,b=1-Math.pow(rand(),3)*.16-q*.041+kink*s;
      let ox=o*nx,oy=o*ny,noise=f(.22,1.18),brush=one(palette);
      if(k<4){a=.04;b=.93;ox*=.67;oy*=.67}
      const feather=rand()<.26;
      g.beginPath();
      for(let j=0;j<=23;j++){
        let t=a+(b-a)*j/23,m=1-t,scale=.71+.36*Math.sin(3.14*t)+kink*t;
        let X=x*m*m*m+3*c*t*m*m+3*e*t*t*m+u*t*t*t+ox*scale+f(-noise,noise);
        let Y=y*m*m*m+3*d*t*m*m+3*l*t*t*m+v*t*t*t+oy*scale+f(-noise,noise);
        if(!j||feather&&rand()<.16)g.moveTo(X,Y);else g.lineTo(X,Y);
      }
      g.lineWidth=k<4?size*.41:f(.24,Math.min(size*.24+1,3.3))*(feather?.47:1);
      g.globalAlpha=k<4?.85:f(.38,.95);g.strokeStyle=brush;g.stroke();
    }
    g.globalAlpha=1;
  }
  function flecks(x,y,sx,sy,N,pal){
    for(let i=0;i<N;i++){
      let u=x+(rand()+rand()-1)*sx,v=y+(rand()+rand()-1)*sy;
      let r=f(.29,1.18);if(i%29===0)r*=2.75;
      line([u,v,u+f(.1,2.44)*r,v-f(.3,1)*r],one(pal),r,f(.19,.91));
    }
  }
  seed(2026);start(base);g.fillStyle=paper;g.fillRect(0,0,w,h);
  for(let i=0;i<1600;i++){
    let x=f(0,w),y=f(0,h);line([x,y,x+f(-22,22),y+f(-5,5)],'#6e5741',f(.15,.5),f(.06,.22));
  }
  path('M26 558 L281 201 454 131 294 418 336 622 194 688Z','#dfd2ac',.66);
  path('M560 135L640 503 556 659 410 532Z','#d4d6bb',.8);
  path('M104 734Q218 720 328 584L364 635 556 722 300 692Z',ink);
  // The underdrawing deliberately misses the body at both ends.
  for(let k=0;k<11;k++)line([f(66,85),f(568,645),96+f(-27,17),164,321,23+f(-26,26),590,125+f(-15,15)],ink,f(.27,.92),f(.3,.81));
  line([106,696,195,480,447,99,647,220],ink,1.8);
  path('M110 397Q91 177 278 119L444 80 579 190 542 258 425 297 155 355Z',indigo);
  const blues=[ink,indigo,'#0a246b','#001846',cobalt,'#1332a0'];
  // Equally pitched, differently articulated.
  for(let i=0;i<23;i++){
    const x=100+i*13,y=301-i*5.22;
    scrape([x+f(-24,7),y+f(-28,34),x+66,y-87,x+102,y-137,x+f(130,220),y-f(16,102)],
      f(12,58),i%3?blues:[cobalt,cobalt,'#2256de','#173fa8',indigo]);
  }
  scrape([89,344,150,213,247,125,381,74],17,[ink,ink,indigo]);
  scrape([141,332,155,286,345,140,442,155],26,[peacock,indigo,'#00928d',ink]);
  scrape([192,275,313,254,361,199,564,126],34,[cobalt,'#195bd0','#2661df',indigo]);
  scrape([169,307,254,251,381,273,570,154],24,[tint,peacock,'#008c8c',indigo]);
  scrape([121,346,206,221,351,334,527,207],16,[peacock,ink,tint]);
  scrape([190,326,311,321,444,208,539,245],24,[ink,indigo,'#005d73']);
  for(let i=0;i<22;i++){
    const x=f(97,430),y=320-(x-97)*.39+f(-56,15);
    line([x,y,x+70,y-88,x+60,y+45,x+148,y-62],one([paper,tint,ink]),f(.34,1.34),f(.35,.93));
  }
  flecks(172,211,136,122,1470,[ink,cobalt,ink,indigo]);flecks(427,114,143,94,890,[indigo,cobalt]);
  // Jaw. The stroke folds up inside itself.
  path('M124 385L191 549Q293 719 441 605L527 525 583 290 472 428 291 487Z',ink);
  scrape([114,330,114,458,145,517,261,608],37,[dark,ink,peacock,'#1e443f']);
  for(let i=0;i<15;i++){
    let y=439+i*11.7;
    scrape([143+i*5,y-43,232,y+90,429,y+143,555-i*4.2,350+i*11.19],f(11,39),
      i%4===2?[peacock,'#146966',ink,'#004e58']:[ink,indigo,dark,cobalt]);
  }
  scrape([235,598,356,691,526,501,547,391],17,[cobalt,'#1744bc',ink,tint]);
  scrape([199,571,291,682,441,629,487,552],12,[dark,ink,brick]);
  scrape([273,589,304,611,403,590,443,558],14,[yellow,'#c05216',dark]);
  scrape([168,463,263,550,377,534,422,476],24,[ink,peacock,indigo,tint]);
  scrape([209,498,264,525,337,513,405,477],9,[paper,ink,paper]);
  scrape([274,625,287,677,160,679,93,755],30,[ink,peacock,indigo]);
  scrape([384,612,392,673,541,696,593,731],31,[ink,peacock,'#174349']);
  scrape([233,701,316,645,534,742,626,708],9,[ink,indigo]);
  flecks(250,611,129,116,1000,[ink,peacock,ink,indigo]);flecks(500,548,114,92,630,[ink,cobalt,indigo]);
  for(let i=0;i<19;i++){
    const z=f(-12,12);
    line([134+z,370,160,642+z,422+z,803,569,364+z],one([paper,ink,tint]),f(.29,1.45),f(.24,.71));
  }
  // Paper grain stays in register.
  start(grain);const noise=g.createImageData(1400,1600);
  for(let i=0;i<noise.data.length;i+=4){
    let n=128+(rand()+rand()+rand()-1.5)*84;
    noise.data[i]=noise.data[i+1]=noise.data[i+2]=n;noise.data[i+3]=255;
  }
  g.putImageData(noise,0,0);
  const out=canvas.getContext('2d',{alpha:false});out.setTransform(2,0,0,2,0,0);
  return (state,bias=0)=>{
    g=out;seed(11637);g.drawImage(base,0,0,w,h);
    let {gap,row,x0,x1,energy,bright,section,slant}=state;
    gap=cap(.015,gap+bias*.38,.99);
    let cx=335+(x0+x1-1)*97,spread=gap*98;
    // Cut the plate in two faces. The edges of this quiet area give the tongue its delay.
    let A=cx-spread*.51,B=cx+spread*.51;
    path('M'+(A-45)+' 238 L'+(B+40)+' 240 '+(B-22)+' 324 '+(B+12)+' 409 '+(B+77)+' 448 '+(B+12)+' 467 '+(B-35)+' 567 '+(A+2)+' 547 '+(A+38)+' 433 '+(A-14)+' 401 '+(A+24)+' 368Z',paper);
    const reds=[brick,scarlet,hot,'#ee421a','#ef321c','#a61c14'];
    for(let i=0;i<15;i++){
      const [left,right,weight]=plate.cut[i],e=energy[i],d=bright[i];
      const top=268+i*12.04, x=left*.76-9-e*116, y=top+42-(i%3)*3;
      const end=right*.97+12+e*139,low=top-32-e*31;
      const hinge=A+Math.sin(i*.49)*17+(i===8?49:0)+e*51;
      const bridge=B+Math.sin(i*.51)*26+Math.min(45,d*92)-8;
      let pal=i===0||i===12?[ink,scarlet,brick]:i<10?reds:[brick,yellow,'#e9590d',hot];
      scrape([x,y,195,y-17,253,top+14,hinge,top+5],9+weight*14+e*17,pal,.79);
      if(i!==12&&i!==13) scrape([bridge,top-3,436,top-12,511,low+28,end,low],8+weight*13+e*23,i===11?[peacock,ink,cobalt]:reds,.86);
      if(i%3===0){
        line([x-24,y+4,hinge-19,top+11],ink,i%2?1.04:2.1);
        line([bridge,top-2,end+32,low-8],bone,1.53);
      }
    }
    scrape([73,375,183,344,259,354,A+23,333],10,[ink,ink,brick]);
    scrape([B-22,320,476,306,590,282,653,274],8,[scarlet,hot,brick]);
    scrape([152,429,193,397,276,436,A+12,412],9,[yellow,'#ffc02b','#ee6422']);
    flecks(127,363,95,85,410,[ink,hot,scarlet]);flecks(548,313,118,103,490,[scarlet,brick,ink]);
    // The wire runs back through the opening. It may carry considerably less than a word.
    for(let i=0;i<8;i++){
      let dy=i*2;
      line([57+dy,536-dy,248,650-dy*2,cx+36,166+dy*2,645,198+dy],i===0?ink:i%2?dark:paper,i===0?2.7:.66,i===0?1:.65);
    }
    line([114,185,A+17,316,A-23,352,A+31,378,A-17,403,A+10,421,239,540],dark,1.67);
    line([B+33,266,B+9,334,B+38,357,B-20,389,B+64,411,B+11,438,B-17,527],ink,2.01);
    for(let i=0;i<16;i++){
      const z=energy[i],x=cx+(i-8)*(4+gap*3.9),y=393+21*Math.sin(i*.43)-z*156;
      line([x-4,y-24*slant,x,y+6],i%4===0?ink:scarlet,.81,.97);
      if(i%3===1)mark(x,y+4,1.1+z*12,cobalt);
    }
    mark(cx-7,376,4.43,hot);mark(cx+20+16*gap,306,2.5,ink);
    line([43,605,251,544,423,697,621,409],dark,1.46);
    line([63,643,144,597,506,761,633,390],scarlet,.85);
    line([117,706,339,676,423,619,584,452],paper,1.85);
    for(let j=0;j<6;j++){
      let y=471+j*7;
      line([454+j*5,y,555,y-63,587,468+j*7,610,432],ink,.61);
    }
    g.globalCompositeOperation='overlay';g.globalAlpha=.39;g.drawImage(grain,0,0,w,h);
    g.globalAlpha=1;g.globalCompositeOperation='source-over';
  };
}

module.exports = { press };
