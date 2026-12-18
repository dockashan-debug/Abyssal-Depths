// Articulated guardians. Run with Node and @napi-rs/canvas + sharp. The game only reads the packed PNGs.
const {createCanvas,loadImage}=require('@napi-rs/canvas'),sharp=require('sharp'),path=require('node:path'),fs=require('node:fs');
const out=n=>path.join(__dirname,n),tau=Math.PI*2,D=tau/360;
const {sample,ease,attackKey}=require('../poses.cjs');
const wind=16,recovery=10;
const size=320,ax=160,ay=202;
const bosses={
 'glacial-sovereign':{name:'queen',paint:queen,h:102,stage:300,attacks:['volley','wave','prison'],parts:[]},
 'cinder-colossus':{name:'furnace',paint:furnace,h:108,stage:378,attacks:['punch','slam','stomp','fissure'],
 parts:[[28,399,225,300],[315,384,300,369],[667,401,296,339],[998,400,306,310],[43,757,190,386],[313,759,239,386],[598,756,391,390],[1091,754,109,390]]},
 'mycelium-matriarch':{name:'colony',h:96,stage:350,attacks:['volley','snare','bloom','pulse'],paint:colony,
 parts:[[675,402,342,204],[1018,365,236,266],[725,650,263,271],[1020,656,211,277],[717,925,250,300],[1003,960,241,241]]},
 'bone-regent':{name:'regent',h:94,stage:390,attacks:['cleave','grave','summon'],paint:regent,
 parts:[[42,445,209,259],[310,416,264,286],[637,398,238,378],[921,418,295,322],[56,780,190,415],[301,764,178,459],[511,778,508,462],[976,741,234,500]]},
};
let g,parts;
function at(x,y,rot,fn,mirror=1){g.save();g.translate(x,y);g.rotate(rot*D);g.scale(mirror,1);fn();g.restore()}
function img(n,x,y,w,h,rot=0,u=.5,v=.5,mirror=1){
 at(x,y,rot,()=>g.drawImage(parts[n],-w*u,-h*v,w,h),mirror)
}
function stroke(c,w,...p){
 g.beginPath();g.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
 g.strokeStyle=c;g.lineWidth=w;g.stroke()
}
function poly(c,...p){stroke('transparent',1,...p);g.closePath();g.fillStyle=c;g.fill()}
function glow(x,y,r,color,k){
 if(k<=0)return;
 const grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
 g.save();g.globalAlpha*=k;g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2);g.restore()
}
function jewel(x,y,r,c){
 poly('#1b1026',x,y-r-1,x+r*.7+1,y,x,y+r+1,x-r*.7-1,y);
 poly(c,x,y-r,x+r*.7,y,x,y+r,x-r*.7,y);poly('#fff9ed',x,y-r,x,y+1,x-r*.55,y)
}
const clamp=x=>Math.max(0,Math.min(1,x));
function pose(type,i,n,form,paint){
 const canvas=createCanvas(size*2,size*2);g=canvas.getContext('2d');g.scale(2,2);g.translate(ax,ay);
 const loop=type==='walk'||type==='idle',attack=n===wind+recovery;
 const t=loop?i/n:i/(n-1),beat=type==='hurt'?0:t;
 const a=tau*beat,b=Math.sin(a),step=type==='walk'?b:0;
 const hit=type==='hurt'?sample([.12,1,.75,.34,.09,0],t*5):0;
 const death=type==='death'?t:0,entry=type==='entry'?1-ease(t):0;
 const shift=type==='shift'?Math.sin(Math.PI*t):0;
 const power=type==='shift'?ease(t):death?1-ease(death*1.7):form-1;
 const key=attack?attackKey(i,11,wind,recovery):0;
 const prep=attack?sample([0,.21,.56,.86,.97,1,0],key):0;
 const blow=attack?sample([0,0,0,0,0,0,1,.96,.73,.39,.13,0],key):0;
 paint({type,i:beat*10,key,t,a,b,step,hit,death,entry,shift,power,prep,blow});
 const small=createCanvas(size,size),ctx=small.getContext('2d');
 ctx.imageSmoothingQuality='high';ctx.drawImage(canvas,0,0,size,size);
 const buf=ctx.getImageData(0,0,size,size),data=buf.data;
 let l=size,r=0,u=size,v=0;
 for(let p=0;p<data.length;p+=4){
  if(data[p+3]<70){data[p+3]=0;continue}
  const x=p/4%size,y=Math.floor(p/4/size);
  l=Math.min(l,x);r=Math.max(r,x);u=Math.min(u,y);v=Math.max(v,y);
  for(let j=0;j<3;j++)data[p+j]=data[p+j]*1.14-6;
  data[p+3]=255
 }
 if(!l||!u||r>=size-1||v>=size-1||r<l)throw Error([type,i,l,r,u,v]);
 ctx.putImageData(buf,0,0);
 return {small,l,u,w:r-l+1,h:v-u+1}
}
function regent({type,key,t,a,b,step,hit,death,entry,shift,power,prep,blow}){
 const cut=type==='cleave',cast=type==='grave'||type==='summon';
 const rise=type==='grave'?prep*.45:cast?prep:shift,fall=clamp(death*1.45),scatter=clamp((death-.33)*1.5);
 const x=step*2-hit*5+(cut?blow*9-prep*4:0),y=b*1.3-step*step*2+fall*31+entry*17-3*rise;
 const tilt=hit*-13+step*3+(cut?blow*17-prep*8:0)-fall*28;
 // Cape and greaves
 img(6,x-5,y-64,78+power*17+6*b+18*rise,65-fall*35-entry*14,step*6-b*4, .5,0);
 for(const s of [-1,1]){
  if(power>.05)at(x+20*s,y-57,s*(34+5*b),()=>{
   const h=(50+8*Math.cos(a))*power;
   poly('#410d29',-7,0,7,0,6,h,-1,h-9,-6,h);stroke('#ffb546',1,4,0,4,h-5);
   for(let j=0;j<4;j++)stroke('#ffdf8b',1,-4,h*(.18+.14*j),2,h*(.16+.14*j))
  });
  img(5,12*s+step*s*8+s*scatter*14,1-Math.max(0,step*s)*7,14,36-entry*14-fall*12,4*s+s*fall*64,.5,1,-s)
 }
 at(x,y-49,tilt,()=>{
  img(2,0,6,34,52-fall*12);
  const head=-18+hit*4+fall*17;
  img(0,2,head,19,23,-tilt*.52+fall*72);
  // Keep the crown in one coordinate system throughout the fall.
  const drop=clamp((death-.32)/.53);
  const bounce=death>.85?Math.sin((death-.85)*Math.PI/.15)*4:0;
  img(1,2+26*drop,head-12-b-6*power+20*drop*drop-bounce,26+power*7,20+power*8,-tilt*.4+b*3+drop*122);
  glow(5,head+1,6,'#ff3610',.3+.4*power);
  if(power>0){
   stroke('#ffaf36',1,0,-10,-6,-3,0,2,-5,9);glow(0,-4,12,'#ff4b0c',.65*power);
   for(let j=-1;j<=1;j++)jewel(j*12,head-24-Math.cos(a+j)*3,4*power,'#f43534')
  }
  for(const s of [-1,1]){
   const right=s===1;
   const arm=right?(cut?sample([16,42,79,118,151,166,84,51,21,5,9,16],key):16-rise*67+blow*14):type==='grave'?42+prep*53-blow*32:42-85*rise+blow*23;
   const handX=right?(cut?blow*15:0):0;
   at(s*(17+15*scatter),-6+scatter*17,arm*-s+step*15+s*b*3,()=>{
    if(right){
     const angle=cut?sample([-5,-15,-25,-48,-63,-67,60,98,109,76,25,-5],key):-5+5*b-24*rise+blow*22+80*fall;
     img(7,8+handX,20,36,85,angle+arm-tilt-step*15-b*3,.5,.53);
     if(power||prep)glow(8+handX,20,14,'#ff6015',.41*(power+prep))
    }
    img(4,0,0,17+handX*.48,31+handX*.6,0,.76,.06,-s)
   });
   img(3,(21+scatter*23)*s,-9+scatter*25-3*rise,29,26,s*(10+power*22+scatter*67+step*4),.5,.5,-s)
  }
 });

 if(!death)for(let j=0;j<5;j++){
  let q=a+j*tau/5;
  at(Math.cos(q)*(40+power*9),-32+25*Math.sin(q),q*57,()=>stroke('#f6dbac',1.6,-2,0,2,0))
 }
}
async function pack(id,spec){
 const file=out(spec.name+'.png'),raw=spec.paint===queen?archive():fs.readFileSync(file),source=await loadImage(await sharp(raw).png().toBuffer());
 parts=spec.parts.map(([x,y,w,h])=>{const c=createCanvas(w,h);c.getContext('2d').drawImage(source,x,y,w,h,0,0,w,h);return c});
 const art=await sharp(raw).extract({left:0,top:0,width:source.width,height:spec.stage}).resize(920).webp({quality:91}).toBuffer();
 fs.writeFileSync(out(id+'.webp'),art);
 if(spec.name==='colony'){
  // Separate the full portrait from the joint kit along the transparent gutters.
  const c=createCanvas(743,872),p=c.getContext('2d');p.beginPath();p.moveTo(0,0);
  for(const [x,y] of [[665,0],[669,199],[706,259],[704,677],[743,844],[743,872],[0,872]])p.lineTo(x,y);
  p.clip();p.drawImage(source,0,-357);
  fs.writeFileSync(out('colony.webp'),await sharp(c.toBuffer('image/png')).resize(470).webp({quality:94}).toBuffer())
 }
 const frames={},list=[];let x=1,y=1,line=0;
 function anim(type,n,phase=1,key=type){
  const row=frames[key]=[];
  for(let i=0;i<n;i++){
   const {small,l,u,w,h}=pose(type,i,n,phase,spec.paint);
   if(x+w+1>2048){x=1;y+=line+2;line=0}
   list.push({small,l,u,w,h,x,y});row.push([x,y,w,h,ax-l,ay-u]);line=Math.max(line,h);x+=w+2
  }
 }
 for(let z of [1,2]){
  for(let [clip,count] of [['idle',24],['walk',20],['hurt',7],...spec.attacks.map(k=>[k,wind+recovery])])anim(clip,count,z,clip+z)
 }
 anim('shift',30);anim('entry',32);anim('death',44,2);
 if(spec.name==='colony'){
  const fx=await loadImage(out('spores.png')),fxRows={"fx_shot":[[1,1,128,29,115.2,14.5]],"fx_cloud":[[131,1,66,30,32.9,29.4],[199,1,64,55,32.2,54.6],[265,1,78,70,38.5,69.3],[345,1,102,81,50.4,80.5]],"fx_root":[[449,1,69,25,33.6,24.5],[520,1,71,49,36.4,48.3],[593,1,75,70,36.4,69.3],[670,1,75,85,37.1,84.7],[747,1,91,90,46.2,88.9]]};
  y+=line+2;line=92;
  for(const [k,row] of Object.entries(fxRows))frames[k]=row.map(([x,v,...rest])=>[x,v+y,...rest]);
  list.push({small:fx,l:0,u:0,w:839,h:92,x:0,y})
 }
 const atlas=createCanvas(2048,y+line+1),ctx=atlas.getContext('2d');
 for(const f of list)ctx.drawImage(f.small,f.l,f.u,f.w,f.h,f.x,f.y,f.w,f.h);
 const buf=await sharp(atlas.toBuffer('image/png')).png({palette:true,colours:256,dither:0}).toBuffer();
 fs.writeFileSync(out(id+'.png'),buf);
 const data={bh:100,t:spec.h,wind,dfd:54,life:3600,frames};
 fs.writeFileSync(out(id+'.json'),JSON.stringify(data)+'\n');
 console.log(id,list.length,atlas.height)
}
async function main(){
 for(const [id,spec] of Object.entries(bosses))if(process.argv.length===2||process.argv.includes(id)||process.argv.includes('--embed'))await pack(id,spec);
 if(process.argv.includes('--embed')){
  const file=out('../../ABYSSAL_DEPTHS_v18_Ultimates (1).html');
  let html=fs.readFileSync(file,'utf8');
  html=html.replace(/^BOSS_INTRO_ART\["mycelium-matriarch"\]=.*;$/m,'BOSS_INTRO_ART["mycelium-matriarch"]="data:image/webp;base64,'+fs.readFileSync(out('colony.webp')).toString('base64')+'";');
  for(const id in bosses){
   for(const ext of ['png','webp','json']){
    const key='// '+id+'.'+ext;
    const value=ext==='json'?fs.readFileSync(out(id+'.json'),'utf8').trim():JSON.stringify('data:image/'+ext+';base64,'+fs.readFileSync(out(id+'.'+ext)).toString('base64'));
    if(!html.includes(key))throw Error(key);
    html=html.replace(new RegExp('^(.+?=).+?; '+key+'$','m'),(_,start)=>start+value+'; '+key)
   }
  }
  fs.writeFileSync(file,html)
 }
}
main().catch(error=>{console.error(error);process.exitCode=1})
function colony({type,i,t,a,b,step,hit,death,entry,shift,power,prep,blow}){
 const volley=type==='volley',bloom=type==='bloom',snare=type==='snare',pulse=type==='pulse';
 const recoil=hit*9+(pulse?prep*11:0),open=shift+(bloom?blow:0),fall=clamp(death*1.28);
 const x=step*4+2*Math.sin(a-.6),y=-48+b*2+recoil+entry*21+fall*34-open*4;
 // Back roots lift in alternation. The secondary caps sprout from the root joints.
 for(const s of [-1,1]){
  const swing=(snare?prep*33-blow*44:0)+(pulse?blow*50:0);
  for(let j=0;j<2;j++){
   const trail=Math.sin(a+.7*j+s)*(5+power*7);
   const rx=s*(14+j*14+fall*17+6*power);
   at(rx+x,y+14+j*4,s*(43+j*20+swing+trail+fall*32),()=>{
    img(2,0,0,38,45+power*11,0,.46,.79,s);
    if(power>.05)img(5,0,-27,29*power,26*power)
   })
  }
 }
 img(1,x/2,1,72+fall*31+step*3,-y+14,0,.5,1);
 for(const s of [-1,1]){
  img(2,21*s+step*6,-15+Math.min(0,s*step)*5,41,33+4*b,s*(13+8*b+fall*49),.5,.5,-s);
  if(power>.1)img(4,s*28+x,y+14+Math.sin(a+s)*4,16*power,21*power,s*26)
 }
 const beat=1+.12*Math.sin(a*2)+.35*open+.24*prep;
 if(death<.87){
  img(4,x,y+10,beat*23,beat*27);
  glow(x,y+11,27*beat,'#e2ff42',(.42+.2*b+.24*prep)*(1-death))
 }
 const lift=(volley?prep*9-blow*6:0)+open*8;
 for(const s of [-1,1]){
  img(0,x+s*(28+8*open),y-12-lift,55,34,s*(18+open*22+fall*16+b*4));
  if(power>.06)img(0,x+s*31,y-30-lift,50*power,30*power,s*26)
 }
 img(0,x,y-25-lift,81+power*10+b*4+(volley?prep*25:0),44-13*fall+lift*.38,b*3+step*5+death*16);
 for(let j=-2;j<=2;j++){
  const f=1-.28*Math.abs(j),alpha=(1-entry)*(1-fall)*(.68+.3*Math.cos(a+j*2)+prep*.4);
  if(alpha<=0)continue;
  g.save();g.globalAlpha=clamp(alpha);
  img(3,x+j*16,y-11+Math.abs(j)*3-lift*.8+Math.cos(a+j)*2,14*f,20*f,j*9);g.restore()
 }
 for(let j=0;j<13;j++){
  const q=(j/13+i/10)%1,r=19+(j*17%43);
  g.fillStyle=j%2?'#eaff93':'#ffbf52';
  g.fillRect(Math.cos(j*4+.46*b)*r,-(1-death)*(25+68*q)-3,1+j%2,2)
 }
}
function furnace({type,i,t,a,b,step,hit,death,entry,shift,power,prep,blow}){
 const punch=type==='punch',slam=type==='slam',stomp=type==='stomp',vent=type==='fissure';
 const fold=clamp(death*1.55)+entry,heat=power+shift,fall=clamp((death-.26)*1.46);
 const x=(punch?blow*14-prep*6:0)+step*3-6*hit;
 const y=-60+b*1.5+fold*27+hit*6-step*step*3+(slam||stomp?blow*10-prep*6:0);
 for(const s of [-1,1]){
  const leg=stomp&&s>0?prep*23:0;
  img(5,s*(16+8*fold)+step*s*5,-Math.max(step*s,0)*8-leg,24,39-12*fold-leg*.24,s*(5+fold*27)+step*8,.5,1);
  img(7,x+s*(26+power*8),y+5,9,41-fall*22,s*(6+b*7+fold*51+heat*10),.5,0)
 }
 at(x,y,(punch?blow*12-prep*5:0)-hit*7+step*2,()=>{
  img(1,0,12,57+6*heat,61);
  const {sample,ease,attackKey}=require('../poses.cjs');
const wind=16,recovery=10;
const size=23+10*power+5*prep+2*b;
  if(death>=.93){g.fillStyle='#181519';g.beginPath();g.arc(0,-1,9,0,tau);g.fill()}else img(6,0,-1,size,size,step*8+b*4);
  glow(0,0,25+heat*16,'#ff7404',(.3+.13*b+.26*heat+.19*prep)*(1-death));
  img(0,3,-23+8*fold+hit*3,23,28,step*4+death*17);
  for(const s of [-1,1]){
   const front=s>0,drive=punch&&front,extension=drive?blow*39-prep*12:vent?blow*18:0;
   const high=(slam?prep*61:vent?prep*32:drive?prep*22:stomp?prep*10:0);
   const endX=s*(36+power*6+extension+fold*8+high*.24);
   const endY=26-high+(slam||vent?blow*15:drive?-blow*17:0)+s*step*10-10*fold;
   const startX=s*26,startY=-5-4*power;
   const angle=Math.atan2(startX-endX,endY-startY)/D;
   const len=Math.hypot(endX-startX,endY-startY);
   img(4,startX,startY,19,len,angle,.5,0);
   img(2,s*(26+power*7+5*shift),-5-heat*7+b*s+fall*21,36,33,s*(high*.55-13-heat*18+fall*32),.5,.5,s);
   img(3,endX,endY,31+(drive?blow*11:0),34,angle*.7+s*6,.5,.5,s);
   if(heat>0){
    const z=heat*5;
    stroke('#ff8324',2,s*6,-11,s*13,-18,s*(18+z),-16,s*(22+z),-25);
    stroke('#fff8ab',1,s*7,-11,s*13,-18,s*(18+z),-16);
    glow(endX,endY,21,'#ff5b0a',.35*heat)
   }
   if(!death){
    const q=(i*.1+(s>0?.4:0))%1;
    g.save();g.globalAlpha=(1-q)*.65;
    for(let j=0;j<3;j++){
     glow(s*(32+Math.sin(a+j)*3),-20-q*24-j*5,4+j,'#ded7ca',.94)
    }
    g.restore()
   }
  }
 });
 if(death>0){
  g.save();g.globalCompositeOperation='source-atop';
  g.fillStyle='rgba(13,18,29,'+(death*.78)+')';g.fillRect(-110,-148,220,190);g.restore();
  if(death<.94)for(let s of [-1,1])img(7,s*(25+fall*11),-27+fall*26,5,29,s*fall*88,.5,.5)
 }
}

// Isolde's articulated pixel drawing. Local origins are at the waist, wrists and diadem.
function ice(x,y,w,h,tilt=0,muted=false){
 at(x,y,tilt,()=>{
  poly('#111835',0,-h,w,-h*.31,0,2,-w,-h*.31);
  poly(muted?'#8194bb':'#76e6ff',0,0,-w+1,-h*.31,0,-h+2,w-1,-h*.31);
  poly('#2953a1',0,1,0,-h+2,w-1,-h*.31);
  stroke('#f2fcff',1,-w+.8,-h*.32,0,-h+1,w-.7,-h*.32)
 })
}
function queen({type,i,t,a,b,step,hit,death,entry,shift,power,prep,blow}){
 const ink='#101029',gold='#ebb04d',silver='#deefff',navy='#243265',shade='#4f71ac',white='#fffef2',ruby='#ca0c3a';
 const wave=type==='wave',volley=type==='volley',prison=type==='prison',glide=type==='walk'?Math.sin(a*.5)**2:0;
 const kneel=ease(death*1.7),fall=ease((death-.35)*2),x=-hit*5+step*1.6,y=-48+b*(death?0:2)-24*entry+28*kneel-5*shift;
 const lift=prep+shift+entry*.65,cast=blow*(prison?1.5:volley?1:-.8);
 function shape(c,...p){poly(c,...p);g.strokeStyle=ink;g.lineWidth=1.3;g.stroke()}
 // Scarlet mantle lined in ermine
 for(const s of [-1,1])at(x,y-17,0,()=>{
  const h=62-25*kneel,w=37+power*6+lift*6+4*Math.cos(a)+s*(-glide*7+hit*5);
  shape('#520e30',4,0,14,-3,22,8,w-8,h-12,w+4,h-1,w-4,h+2,0,h-3);
  poly('#a31637',13,1,19,9,w-5,h-5,w-13,h-13);
  stroke(gold,1,14,4,w-11,h-11,w,h-2);
  for(let j=0;j<10;j++){
   const u=j/10,X=16+u*(w-20),Y=u*(h-8);
   poly(j%3?silver:shade,X-1,Y,X+4,Y-1,X+6,Y+9,X+3,Y+6,X+2,Y+11)
  }
 },s);
 // Pleated gown and gilded tabard
 at(x,y,0,()=>{
  const h=46-25*kneel;
  for(let j=-3;j<=3;j++){
   const f=j*9-7*glide+Math.sin(a+j)*3,v=h-Math.abs(j)*2;
   shape(shade,j*2-3,-2,j*2+3,-2,f+6,v-6,f,v+1,f-6,v-4);
   poly(silver,j*2,2,f+5,v-7,f,v,f-2,v-5);
   stroke(white,1.2,j*2,6,f+4,v-7);
   stroke(gold,1.3,f-5,v-9,f,v-5,f+5,v-10)
  }
  shape(navy,-8,-2,8,-2,5,h*.68,0,h*.88,-6,h*.68);
  stroke(gold,1.8,-7,1,-5,h*.66,0,h*.84,5,h*.66,7,1);
  jewel(0,h*.49,4,'#96edff');jewel(0,8,6,ruby)
 });
 at(x,y,hit*-16+step*3+kneel*19,()=>{
  // Hair behind the collar
  for(let j=0;j<4;j++){
   const X=-18-j*3-9*glide+5*Math.sin(a+j);
   shape(shade,-8,-39,4,-36,-6,-12,X-6,-10+j*6,X-8,5+j*3,X-10,-9+j*6,-14,-25);
   stroke(silver,2,-6,-36,-13,-23,X-6,-11+j*6,X-8,-5+j*5)
  }
  function arm(side,angle,rot){
   at(side*13,-18,angle,()=>{
    shape(navy,-3,0,4,-1,4,15,-3,16);
    stroke(silver,2,3,1,3,12);
    at(0,13,rot,()=>{
     shape(shade,-5,-2,5,0,3,13,-3,13);
     poly(silver,-3,0,4,1,1,12);stroke(gold,2,-4,11,4,11);
     if(side>0){
      shape(silver,-2,13,3,13,5,16,4,20,1,17,-2,21,-4,17);
      if(lift>.12&&!entry){glow(0,22,15,'#65dfff',lift*.8);for(let h=prison?-1:0;h<=(prison?1:0);h++)ice(0,20,wave?8:5,(wave?10:16)*lift+3,180+h*42)}
     }else at(0,16,-angle-rot+blow*(wave?-19:14)+step*6-60*kneel,()=>{
      stroke(ink,5,0,-31,0,37);stroke(gold,3,0,-31,0,35);stroke(white,1,-1,-30,-1,35);
      for(let s of [-1,0,1])ice(s*3,-31,5,18-6*Math.abs(s),s*29);
      stroke(gold,2,-10,-35,0,-29,10,-35);
      jewel(0,-30,4,ruby);jewel(0,33,4,'#75dfff');jewel(0,0,4,silver)
     })
    })
   })
  }
  arm(-1,32+20*lift+(wave?34:prison?-16:0)*prep-31*blow-18*kneel,37+10*lift);
  arm(1,-44-(wave?28:prison?88:58)*lift-36*cast+33*kneel+step*8,-58+(prison?18:volley?43:66)*blow+(wave?58:prison?-2:18)*prep+48*kneel);
  shape(navy,-12,-21,0,-27,12,-21,8,-3,0,4,-9,-3);
  for(const s of [-1,1])at(0,0,0,()=>{
   for(let j=0;j<3;j++){
    let Y=-20+j*6;
    shape(shade,0,Y+5,10-j,Y,9-j,Y+6,0,Y+11);
    stroke(silver,2,1,Y+6,9-j,Y+1);stroke(gold,1,0,Y+10,8-j,Y+5)
   }
   for(let j=0;j<3;j++)ice(11+3*j,-18,4,14+10*power-j*2,14+20*j);
   shape(shade,8,-21,14,-25,23,-16,15,-17,8,-12);
   stroke(gold,2,9,-21,14,-24,21,-17);jewel(14,-19,3,ruby)
  },s);
  jewel(0,-17,5,'#6cefff');jewel(0,0,4,ruby);
  at(0,-33,13*kneel,()=>{
   shape(silver,-10,-4,-6,-11,4,-12,10,-6,7,6,2,10,-6,6);
   poly('#92bdeb',-8,-4,-1,-4,-2,3,2,9,-6,6);
   stroke(ink,1.5,-4,0,0,1);stroke(ink,1.5,5,1,8,0);stroke('#731636',1.1,1,6,4,6);
   if(!death)stroke('#20ddff',1,-2,2,0,2);
   shape(silver,-10,12,-12,-4,-6,-12,3,-14,10,-8,12,5,5,-5,-4,-2,-7,7);
   stroke('#779bd5',1.6,-10,3,-8,-5,2,-11,8,-8);
   stroke(gold,1.4,-9,-6,2,-4,8,-7);jewel(2,-5,2,ruby)
  })
 });
 const crownY=y-43-4*power-5*shift-b*1.6;
 at(x+30*fall,crownY*(1-fall)-4*fall,fall*45,()=>{
  for(let j=-2;j<=2;j++)ice(j*(4+power*2),-1,4+power,16+8*power-3*Math.abs(j),j*14,!!death);
  stroke(gold,2,-11-3*power,-5,0,1,11+3*power,-5);jewel(0,-2,3.5,ruby)
 });
 if(death<.42)for(let j=0;j<6;j++){
  const q=a+j*tau/6,X=x+(43+16*hit+7*power)*Math.cos(q),Y=y+Math.sin(q)*29+death*98;
  if(power>.45&&j%2){
   at(X,Y,Math.cos(q)*24,()=>{
    shape('#e5dabc',-4,-6,4,-6,4,6,-4,6);stroke(shade,1,-3,-3,3,-3,-2,0,2,0);jewel(3,4,2,ruby)
   })
  }else ice(X,Y,3,hit?4:9,13*Math.cos(q))
 }
}

function archive(){
 const c=createCanvas(920,300);g=c.getContext('2d');
 const f=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
 const ink='#0a1023',navy='#18213f',blue='#2c4365',iceBlue='#87cced',gold='#bf9265';
 f(ink,0,0,920,300);
 let seed=14;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let s of [1,-1])at(460,0,0,()=>{
  for(let X of (s===1?[0,175,364]:[175,364])){
   // Traceried windows
   for(let j=-1;j<=1;j++){
    const x=X+j*34,top=14+24*Math.abs(j);
    poly(blue,x-16,189,x-16,top+28,x,top,x+16,top+28,x+16,189);
    poly('#5188ab',x-12,173,x-12,top+30,x,top+8,x+12,top+30,x+12,173);
    stroke(iceBlue,2,x-11,154,x-11,top+30,x,top+10,x+11,top+30,x+11,154);
    for(let y=top+36;y<159;y+=26)stroke(blue,2,x-11,y,x,y+13,x+11,y,x,y-13,x-11,y);
    stroke(blue,2,x,top+16,x,167)
   }
   glow(X,89,115,'#6aeaff',.32)
  }
  for(const X of [67,286,424]){
   f(navy,X-4,16,72,226);
   for(let j=0;j<7;j++){
    const y=26+j*30;
    f(ink,X,y,64,26);
    for(let u=1;u<60;){
     const w=3+Math.floor(rand()*6),h=15+Math.floor(rand()*10);
     f([blue,'#492e46','#614251','#314656','#544d6d'][Math.floor(rand()*5)],X+u,y+26-h,w,h);
     f(gold,X+u,y+29-h,w,1);f('#99836e',X+u,y+22,w,1);u+=w+1
    }
    f('#537897',X-2,y+26,68,2);
    for(let k=0;k<6;k++)ice(X+rand()*64,y+26,2,4+rand()*11,178)
   }
  }
  for(let X of [55,135,232,279,357,413]){
   f(ink,X-10,0,22,243);f(blue,X-9,0,16,236);f(navy,X-4,0,9,229);f(iceBlue,X-8,0,2,218);
   for(let y of [22,37,70,181,205,219,226]){
    f(ink,X-14,y,28,9);f(blue,X-13,y,26,6);f(iceBlue,X-14,y,28,1)
   }
   stroke(blue,5,X,72,X-17,36,X-48,8,X-65,0);
   for(let j=0;j<6;j++)ice(X+rand()*20-10,235,9,20+rand()*70,rand()*40-20)
  }
  // The effigies of Vael
  f(gold,236,68,40,74);f(ink,238,70,36,70);f('#40283c',241,73,30,64);
  poly('#917379',244,135,244,116,253,107,250,92,261,91,265,105,262,111,269,117,269,135);
  stroke(gold,2,250,96,249,86,254,91,257,84,261,91,265,85,264,96,250,96);
  stroke(ink,2,259,101,265,100);stroke(gold,2,245,116,257,125,267,116);
  f('#83ceec33',238,70,36,70);
  for(let i=0;i<7;i++){
   const y=212+i*12;
   f(navy,0,y,460,12);f(blue,0,y,97+16*i,8);f('#47658a',0,y,96+16*i,2);f(ink,0,y+8,99+16*i,2);
   f('#522438',0,y,31+7*i,11);f(gold,29+7*i,y,1,12)
  }
  poly(ink,0,73,38,121,42,176,59,165,60,220,0,220);
  poly('#52223d',0,89,26,120,26,183,0,187);
  stroke(gold,3,0,79,34,119,34,178,53,171,53,213,0,213);
  for(let i=0;i<4;i++)ice(37+4*i,160,7,65-i*10,9);
  jewel(0,109,12,'#c91339');
  for(let j=0;j<55;j++){
   let x=113+rand()*355,y=231+rand()*57;
   if(j%3)ice(x,y,6+rand()*12,rand()*79+11,rand()*42-25);
   else at(x,y,rand()*24-12,()=>{f('#39283b',-17,-4,34,8);f('#ae98a1',-16,-3,32,5);f(iceBlue,-17,-5,34,1)})
  }
 },s);
 for(let j=0;j<1600;j++)f('#bcecfe70',rand()*920,rand()*300,1,1);
 glow(460,174,300,'#5ca5f7',.21);
 return c.toBuffer('image/png')
}
