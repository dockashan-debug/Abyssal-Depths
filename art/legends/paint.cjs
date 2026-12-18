// Draw in world pixels, facing right. Each pose is rasterised separately, including the bow string and nock.
// Node 24, @napi-rs/canvas 0.1.100. No build dependencies ship with the game.
const {createCanvas}=require('@napi-rs/canvas'),fs=require('node:fs'),path=require('node:path');
const out=n=>path.join(__dirname,n),tau=Math.PI*2;
const ink='#120d20',bronze='#76312c',gold='#ffae39',cream='#fff2a8',silver='#bacfe8',white='#ffffef';
const specs={
 emberbrand:['#ff812e','#cb2018',330,41,[-32,-42,-58,-75,-78,-59,-32,0,29,52,62,28,-16]],
 glacial:['#70e6ff','#1663bc',196,37,[-34,-38,-49,-64,-81,-91,-63,0,39,49,47,24,-17]],
 stormcaller:['#81abff','#5240e0',494,33,[-29,-39,-53,-64,-62,-47,-21,0,8,4,-6,-12,-22]],
 voidreaper:['#cb72ff','#671cb5',147,42,[-35,-51,-70,-83,-74,-54,-28,0,34,61,74,34,-14]],
 bloodfang:['#ff4460','#a50a38',440,25,[-26,-34,-42,-55,-61,-48,-26,0,26,43,47,19,-14]],
 sunhammer:['#ffc143','#cb5416',165,35,[-24,-27,-37,-54,-74,-93,-75,0,29,21,28,14,-13]],
 soulreaper:['#d9acff','#9131d1',247,36,[-34,-40,-49,-61,-70,-55,-31,0,15,21,14,-7,-25]],
 viperspear:['#a1ff55','#448c2d',370,60,[-15,-14,-10,-7,-4,-2,-1,0,1,2,4,0,-9]],
 runicSword:['#70caff','#2940c8',554,42,[-41,-52,-67,-76,-69,-44,-19,0,23,46,54,26,-15]],
 arcusCaeli:['#9bedff','#557ad9',659,21,[12,8,5,3,1,0,0,0,-4,-7,-4,2,8]]
};
let g,key,lit,dark,L,t,heat,pose;
function line(c,w,...p){g.beginPath();g.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.lineWidth=w;g.strokeStyle=c;g.stroke()}
function poly(c,...p){line('transparent',1,...p);g.closePath();g.fillStyle=c;g.fill()}
function edge(c,...p){poly(c,...p);g.lineWidth=1.15;g.strokeStyle=ink;g.stroke()}
function disk(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill()}
function push(x,y,a,fn){g.save();g.translate(x,y);g.rotate(a);fn();g.restore()}
function sides(fn){for(const s of [-1,1]){g.save();g.scale(1,s);fn(s);g.restore()}}
function gem(x,y,r,c=lit){
 edge(gold,x-r-1,y,x,y-r-1,x+r+1,y,x,y+r+1);
 poly(dark,x-r,y,x,y-r,x+r,y,x,y+r);poly(c,x-r,y,x,y-r,x+r,y);disk(x-.4,y-.6,r*.43,white);
}
function gleam(x,y,r){poly(white,x-r,y,x-.55,y-.5,x,y-r*1.5,x+.55,y-.5,x+r,y,x+.55,y+.5,x,y+r*1.5,x-.55,y+.5)}
function shaft(start,end){
 line(ink,5,start,0,end,0);line(bronze,3.2,start,0,end,0);line('#f79748',.8,start,-1,end,-1);
 for(let a=start+2;a<end-1;a+=3)line(a%2?ink:gold,.9,a,-1.5,a+1,1.5);
 for(let a of [start,end])line(cream,1.5,a,-2,a,2);
 line(gold,1,start+3,-1.7,end-2,-1.7);
 gem(start-1,0,2);
}
function flame(x,y,h,q){
 push(x,y,q,()=>{let b=Math.sin(t+2*x)*h*.25;
 poly(dark,-3,0,-4,-h*.5,-1,-h*.33,b,-h,2,-h*.57,3,-h*.72,3,0);
 poly(lit,-2,0,-2,-h*.48,0,-h*.31,b,-h*.84,2,-h*.29,2,0);
 poly(cream,-1,0,b*.56,-h*.6,1.6,0)})
}
function rune(x,y,n){
 push(x,y,0,()=>{line(lit,1.7,-2,1,0,-1,2,1);if(n%2)line(white,.9,0,-2,0,2);else line(white,1,-1,1,1,1)})
}
function arrow(f){
 line(ink,3,-13,0,8,0);line(white,1.65,-12,0,9,0);
 sides(()=>{poly(lit,-12,0,-15,3,-10,2,-7,0);poly(silver,5,0,3,4,15,0);poly(white,7,0,5,2,15,0)});
 gem(6,0,1.7);gleam(9+f,0,2);
}
function bow(){
 const pull=pose<0?0:[2,4,7,10,13,15,-2,1,-1,0,0,0][pose];
 const u=-9-pull*.39,v=22-Math.max(0,pull)*.17;
 line(heat>.5?white:lit,1,u,-v,-10-pull,0,u,v);
 sides(()=>{
  edge('#37528b',0,0,4,7,3,12,0,15,u,v,u+2,v-5,-2,11,-4,14,-2,5);
  poly(silver,0,2,3,8,2,12,u,v,-1,12);
  line(white,1,1,2,3,9,1,13,u,v);
  line(gold,1.2,1,3,-1,10,-5,13,-1,7);gem(1,8,1.55);gleam(u,v,1.6+heat);
  poly(cream,1,5,8,9,4,4,7,4,1,2)
 });
 if(pose<6)push(3-pull,0,0,()=>arrow(0));
 gem(0,0,2.2);
}
function blade(){
 if(key==='arcusCaeli'){bow();return}
 const fang=key==='bloodfang',spear=key==='viperspear',hammer=key==='sunhammer',axe=key==='glacial',storm=key==='stormcaller';
 const shaftEnd=fang?4:spear?L-20:hammer?L-9:storm?L-11:axe?L-12:key.endsWith('reaper')?L-7:8;
 shaft(spear?-18:fang?-4:-6,shaftEnd);
 if(fang||key==='emberbrand'||key==='runicSword'){
  const a=shaftEnd,w=fang?3.2:4.35;
  if(key==='emberbrand')sides(()=>{for(let i=0;i<5;i++)flame(12+i*5,2,4+(i%2)*2+Math.sin(i+t)*1.6+heat*4,2.38+.2*Math.cos(i+t))});
  edge(dark,a,-w,L-7,-w+.5,L,0,L-7,w-.5,a,w);
  poly(lit,a,0,a,-w+.9,L-7,1-w,L,0);
  poly(key==='runicSword'?silver:cream,a,-w+.45,L-7,.5-w,L,0,L-8,2-w,a,2-w);
  line(white,.85,a,w-.5,L-7,w-1,L,0);
  line(ink,1.6,a,0,L-5,0);
  if(key==='runicSword')for(let i=0;i<5;i++){rune(12+i*5,0,i);if((i+Math.floor(t*2))%5===0||heat>.85)gleam(12+i*5,0,1.7)}
  else line(fang?'#ff3664':gold,.85,a+3,0,L-5,0);
  sides(()=>{edge(key==='runicSword'?silver:gold,a-4,1,a,2,a+4,fang?6:10,a,fang?5:8,a-2,9,a-2,5);line(cream,1,a-2,3,a+2,fang?5:8)});
  sides(()=>{
   line(gold,1,a-4,1,a-2,5,a+3,fang?5:9);
   line(cream,.9,a-2,3,a+1,5,a+4,4);
   if(key==='emberbrand')line(gold,1,a,3,a+3,5,a+11,3,a+17,5,a+20,3);
  });
  gem(a-1,0,2.8);gleam(L-7,-3,1.5+heat*2);
 }else if(axe){
  sides(()=>{
   edge('#183977',L-14,1,L-18,6,L-25,10,L-19,14,L-8,14,L-2,11,L-6,10,L,7,L-10,6,L-9,2);
   poly(dark,L-21,10,L-13,6,L-3,11,L-11,14);
   poly(lit,L-25,10,L-17,12,L-10,11,L-3,9,L-6,13,L-17,15);
   poly(white,L-20,14,L-6,12,L-4,11,L-7,14,L-12,14,L-10,17,L-16,14);
   poly('#c8ffff',L-15,7,L-12,13,L-11,9,L-5,11);
   line(gold,1.5,L-16,2,L-14,7,L-9,5,L-10,2);gleam(L-9,13,2+heat*2)
  });edge(silver,L-12,-3,L,0,L-12,3);gem(L-12,0,4)
 }else if(hammer){
  push(L-10,0,0,()=>{
   for(let j=0;j<12;j++)push(0,0,j*tau/12+t*.09,()=>poly(gold,10,-1,14+heat*5+2*(j%2),0,10,1));
   edge('#7c3b1a',-9,-12,9,-12,9,12,-9,12);
   sides(()=>{edge(gold,-11,9,-8,7,9,7,11,9,11,14,-11,14);line(cream,2,-10,10,10,10);line(bronze,1,-8,12,9,12);
    poly('#fac056',-8,7,-3,2,5,1,8,7,0,4)});
   line(cream,2,8,-9,8,9);disk(0,0,8,ink);disk(0,0,7,gold);disk(0,0,6,bronze);
   for(let j=0;j<8;j++)push(0,0,j*tau/8,()=>poly(cream,2,-2,9,0,2,2));gem(0,0,4);gleam(0,0,3+heat*4)
  })
 }else if(storm){
  push(L-11,0,t*.15,()=>{
   for(let i=0;i<8;i++)push(0,0,i*tau/8,()=>{
    edge(gold,6,-3,13,0,8,3);line(cream,1,6,-2,12,0);
    if(i%2)line(lit,1.35,6,1,11,3,10,5,14+Math.sin(t+i)*3,8+heat*4)
   });
   for(let [r,c] of [[9,ink],[8,gold],[7,bronze],[6,dark],[4,lit],[2,white]])disk(0,0,r,c);
   for(let j=0;j<3;j++)push(0,0,t+j*tau/3,()=>line(lit,1.4,6,3,9,7,8,10,12,10));
   line(white,1.2,-6,4,0,-1,-1,2,5,-5);gleam(1,-1,2+heat*5)
  })
 }else if(spear){
  sides(()=>{
   edge('#86704f',L-23,0,L-25,7,L-13,5,L-16,8,L,0);
   poly('#ffefc2',L-23,5,L-17,1,L-9,3,L-4,1,L-14,5,L-13,3);
   line(lit,1,L-30,0,L-23,4,L-18,3,L-14,1);
   poly(lit,L-21,3,L-15,2,L-19,1)
  });
  edge('#caa466',L-17,-3,L,0,L-17,3,L-22,0);line(cream,1.3,L-16,-2,L,0);line(lit,1,L-20,0,L-5,0);gem(L-20,0,2);
  sides(()=>{
   line(cream,1.5,L-9,4,L-15,6,L-20,5,L-25,7,L-21,3);
   line(lit,1.2,L-39,1,L-35,3,L-30,2,L-26,-1,L-23,0,L-18,3);
   poly(white,L-16,3,L-21,4,L-23,7)
  });
  disk(L-21+Math.cos(t)*3,7+Math.sin(t)*2,1.3,lit)
 }else{
  const soul=key==='soulreaper';
  push(L-7,0,0,()=>{
   for(const sign of soul?[1]:[-1,1]){
    g.save();g.scale(1,sign);
    const len=soul?26:19;
    edge('#321446',-3,-2,5,0,4,8,-2,15,-12,len,-24,len+1,-13,len-4,-6,10,-5,5,-11,6);
    poly(dark,3,1,2,9,-6,17,-22,len+1,-8,len-4,-3,10);
    line(lit,1.6,3,3,1,10,-6,len-3,-13,len,-23,len+1);
    line(white,1,-4,7,-7,12,-13,len-4,-22,len);
    line(gold,1,-7,4,-1,3,0,8,-4,12);
    for(let j=0;j<3;j++)disk(-12-j*4+Math.sin(t+j)*2,len-10-j*3+Math.cos(t+j)*2,1+heat,lit);
    g.restore()
   }
   sides(()=>{
    line(gold,.95,-8,1,-5,3,-2,2,0,5,4,2,6,5);
    if(soul)poly('#b99bd4',0,1,-1,7,-6,10,-3,5,-8,6,-5,2);
   });
   if(soul){
    edge(silver,-5,-3,0,-6,5,-4,6,2,2,6,-3,5,-6,1);
    sides(()=>{disk(1,2.3,2,ink);disk(1,2.3,1,lit);poly(gold,4,3,2,10,0,5)});
    for(let i=-1;i<=1;i++)line(ink,.8,-5,i*1.6,-2,i*1.6)
   }else{edge(gold,-6,-4,8,0,-6,4);gem(0,0,3.3)}
  })
 }
}
function missile(i){
 const f=i*tau/4;
 if(key==='arcusCaeli'){arrow(i);gleam(-6+i*3,-4,1.5);return}
 if(key==='stormcaller'){
  let p=[-17,Math.sin(f)*4,-6,-4,0,3,10,-1];
  line(ink,5,...p);line(lit,3,...p);line(white,1.25,...p);
  edge(lit,-5,1,6,-6,5,-2,14,-4,0,6,2,1);poly(white,-4,1,6,-4,4,-1,11,-3,1,4,3,0);line(lit,1,-9,-3,-3,1,1,1);
  line(lit,1,-9,-2,-7,2,-10,5+i)
 }else{
  for(let j=-1;j<=1;j++)poly(lit,4,0,-2,j*6,-16,j*6+Math.sin(f+j)*4,-4,j*2);
  disk(4,0,7,ink);disk(4,0,6,lit);disk(5,0,5,white);
  sides(()=>{disk(5,2.2,1.7,dark);line(dark,1,8,1.5,10,1.5)})
 }
}
const W=180,H=180,rows={},atlas=createCanvas(16*W,10*H),pack=atlas.getContext('2d');
const shots=createCanvas(160,120),sp=shots.getContext('2d');
let n=0,j=0;
function finish(c){
 const a=g.getImageData(0,0,c.width,c.height),d=a.data;
 for(let i=3;i<d.length;i+=4){
  d[i]=d[i]>78?255:0;
  if(d[i] && c.width===128){
   // Broken specular bands across the polished surfaces, leaving ink and glints unchanged.
   const x=(i>>2)%128,y=(i>>2)>>7;
   const band=(x-y+270)%27,grain=((x*313+y*173+x*y*91)%13)/100;
   const k=(band<3?1.26:band<7?1.1:band>19?.74:.94)+grain;
   for(let j=i-3;j<i;j++)if(d[j]>32&&d[j]<246)d[j]*=k;
  }
  if(d[i]&&(i<4*c.width||i>=d.length-4*c.width||(i>>2)%c.width===0||(i>>2)%c.width===c.width-1))throw Error(key+' cropped '+pose)
 }
 g.resetTransform();g.clearRect(0,0,c.width,c.height);g.putImageData(a,0,0)
}
for(key of Object.keys(specs)){
 const [color,shade,note,length,angles]=specs[key];lit=color;dark=shade;L=length;
 const bowKey=key==='arcusCaeli',pair=key==='bloodfang',spear=key==='viperspear';
 const meta=rows[key]={y:n++*H,color,shade,note,length,angles};
 for(let i=0;i<16;i++){
  const cell=createCanvas(W,H);g=cell.getContext('2d');g.translate(90,90);
  pose=i-4;t=i*tau/(pose<0?4:12);heat=pose<0?.14+.1*Math.sin(t):[.18,.3,.5,.65,.8,1,.95,.83,.57,.37,.25,.13][pose];
  const angle=pose<0?angles[0]+Math.sin(t)*3:angles[pose+1];
  const dx=pose<0?10+Math.cos(t):spear?[9,7,5,2,-1,3,20,18,15,13,12,10][pose]:bowKey?[11,12,13,14,15,16,14,12,11,10,10,10][pose]:[10,9,8,7,7,11,15,14,12,10,9,10][pose];
  if(pair)push(7,7,(pose<0?31+Math.cos(t)*4:[40,46,52,61,70,61,50,36,11,-14,4,22][pose])*tau/360,blade);
  push(0,pair?-5:0,angle*tau/360,()=>push(dx,0,0,blade));
  finish(cell);pack.drawImage(cell,i*W,meta.y)
 }
 const icon=createCanvas(128,128);g=icon.getContext('2d');pose=-1;t=.7;heat=.45;
 const center=bowKey?-4:spear?19:(L-9)/2;
 const s=bowKey?2.48:spear?1.9:pair?2.85:({glacial:2.28,stormcaller:2.3,voidreaper:2.25,soulreaper:2.06,sunhammer:2.25}[key]||2.65);
 g.translate(64,64);g.rotate(bowKey?-.32:-.79);g.scale(s,s);g.translate(-center,0);
 if(pair){push(-2,6,.14,blade);push(1,-6,-.14,blade)}else blade();
 finish(icon);fs.writeFileSync(out(key+'.png'),icon.toBuffer('image/png'));
 if(['arcusCaeli','soulreaper','stormcaller'].includes(key)){
  meta.missile=j++*40;meta.anchorX=bowKey?35:20;
  for(let i=0;i<4;i++){const c=createCanvas(40,40);g=c.getContext('2d');g.translate(20,20);missile(i);finish(c);sp.drawImage(c,i*40,meta.missile)}
 }
}
const meta={w:W,h:H,x:90,y:90,idle:4,release:10,count:16,shot:{size:40,count:4,anchorY:20},rows};
fs.writeFileSync(out('held.png'),atlas.toBuffer('image/png'));
fs.writeFileSync(out('shots.png'),shots.toBuffer('image/png'));
fs.writeFileSync(out('frames.json'),JSON.stringify(meta,null,2)+'\n');
if(process.argv.includes('--embed')){
 const file=out('../../ABYSSAL_DEPTHS_v18_Ultimates (1).html');
 let html=fs.readFileSync(file,'utf8');
 const uri=k=>'data:image/png;base64,'+fs.readFileSync(out(k+'.png')).toString('base64');
 for(const k of Object.keys(rows))html=html.replace(new RegExp('setSprite\\("w_'+k+'","[^"]+"\\);'),'setSprite("w_'+k+'","'+uri(k)+'");');
 for(const [k,v] of Object.entries({ARSENAL:meta,ARM_SHEET:uri('held'),ARM_SHOTS:uri('shots')})){
  const line=new RegExp('^const '+k+'=.*;$','m');if(!line.test(html))throw Error(k);
  html=html.replace(line,'const '+k+'='+JSON.stringify(v)+';')
 }
 fs.writeFileSync(file,html)
}
