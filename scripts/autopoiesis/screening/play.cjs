const fs=require('fs'), {wav,unpack}=require('./reels'), {readPrint}=require('./woodcut'), {SAMPLES,COUNT,readWave,attacks,band}=require('./difference'),{perform}=require('./stringScore');
const voice=unpack(fs.readFileSync("Rosin.wav"),"Rosin");
const sheets=Array.from({length:5},(_,n)=>readPrint({data:fs.readFileSync("recto"+n+".rgba"),width:1440,height:1440}));
const render=perform(voice,sheets);
const bytes=wav(COUNT*SAMPLES);const dv=new DataView(bytes.buffer);
const motion=[];
for(let n=0;n<COUNT;n++){
 const {audio:[a,b],impulse,fold}=render(n);
 motion.push([n,impulse,fold,attacks(n)]);
 for(let i=0;i<SAMPLES;i++){
   dv.setInt16(44+(n*SAMPLES+i)*4,Math.round(32767*a[i]),true);
   dv.setInt16(46+(n*SAMPLES+i)*4,Math.round(32767*b[i]),true);
 }
}
fs.writeFileSync("movement.json",JSON.stringify(motion));fs.writeFileSync("bands.json",JSON.stringify(Array.from({length:80},(_,i)=>band(i))));
fs.writeFileSync("proof.wav",bytes);
const {pages}=readWave(fs.readFileSync("proof.wav"));
for(let i=0;i<5;i++)fs.writeFileSync("read"+i+".f",Buffer.from(pages[i].buffer));
console.log(pages.length,bytes.length)
