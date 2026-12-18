// Offline source for the Last Knight. Node with @napi-rs/canvas and sharp.
// node art/bosses/paint.cjs [--embed]   (no dependencies in the game)
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const sharp=require('sharp'),fs=require('node:fs'),path=require('node:path');
const out=file=>path.join(__dirname,file);
const pieces={
 down:[110,0,247,410],right:[538,0,185,410],up:[899,0,241,410],
 spaulder:[60,444,334,317],arm:[550,415,148,362],leg:[945,415,199,362],
 sword:[103,782,244,472],cloak:[408,795,436,444],silk:[944,784,202,460]
};
const TAU=Math.PI*2,rad=Math.PI/180;
const width=240,height=200,ax=120,ay=160;
const {sample,ease,attackKey}=require('../poses.cjs');
const wind=12,recovery=8,rush=6;
const clips={idle:16,walk:16,melee:wind+recovery,charge:wind+rush+recovery,fan:wind+recovery,pulse:wind+recovery,ring:wind+recovery,hurt:6};
const frames={},cels=[];
let parts;
function pose(type,f,n,dir,form){
 const canvas=createCanvas(width*2,height*2),g=canvas.getContext('2d');
 g.scale(2,2);g.translate(ax,ay);
 const side=dir==='right',back=dir==='up',walk=type==='walk',death=type==='death',turn=type.startsWith('phase');
 const t=f/(n-1),cycle=walk||type==='idle'?f/n:type==='hurt'?0:t*.94;
 const s=cycle*TAU,b=Math.sin(s),beat=Math.sin(s-.9),step=walk?b:0;
 // The moving part of the charge occupies its own span between windup and recovery.
 const charge=type==='charge',rushT=charge?Math.max(0,Math.min(1,(f-wind)/rush)):0;
 const key=turn?t*10:type==='hurt'?t*5:charge&&f>=wind?
   (f<wind+rush?6+2*rushT:8+2*(f-wind-rush)/(recovery-1)):
   attackKey(f,type==='melee'||charge?10:9,wind,recovery);
 const fall=death?ease(t*1.65):0;
 const level=turn?(t<.42?form-1:form):death?Math.max(1,3-Math.floor(t*4)):form;
 const choose=a=>sample(a,key);
 // Signed angles in screen space, zero is a heavy, hanging blade.
 let dx=side?2:step*1.8,dy=walk?-step*step*3:1.6*b,tilt=side?6:0;
 let arm=side?-16:14,off=-12,angle=side?-38:24,lunge=0,lift=0,fold=1;
 arm+=step*23+beat*3;off-=step*27+beat*3;angle+=beat*4+step*9;
 if(type==='melee'){
  lift=choose([0,.3,.68,1,1,1,.86,.6,.45,.23,0]);
  lunge=choose([0,-2,-5,-7,-7,-4,9,12,7,3,0]);
  arm=choose([-16,39,103,156,188,202,250,281,304,332,344]);
  angle=choose([-41,23,86,130,152,180,250,285,304,316,319]);
  if(!side){arm=choose([23,45,85,124,146,151,90,8,-31,-18,14]);angle=choose([22,55,93,139,160,164,86,-13,-53,-15,22])}
  off-=lift*44;
 }
 if(type==='charge'){
  lift=choose([.1,.4,.7,.87,1,1,1,.94,.86,.4,0]);
  lunge=choose([0,-2,-4,-5,-3,0,12,14,10,4,0]);
  arm=side?choose([-15,0,15,35,47,52,-73,-78,-61,-40,-16]):15+lift*31;
  angle=side?choose([-37,-48,-62,-80,-87,-90,-94,-91,-79,-59,-38]):24-22*lift;
  off=side?-12-lift*68:-12-lift*25;
  if(!side)fold=1-lift*.48;
  const drive=Math.sin(Math.PI*rushT);
  tilt+=drive*4;dy-=drive*3;angle-=drive*10;off-=drive*12;
 }
 if(['fan','pulse','ring','intro'].includes(type)){
  lift=type==='intro'?t:choose([0,.22,.54,.81,.96,1,.89,.59,.27,0]);
  const point=type==='pulse';
  arm+=(side?-1:1)*lift*(point?54:118);
  angle+=(side?-1:1)*lift*(point?61:143);
  off-=lift*(point?84:type==='ring'?79:43);
  dy-=lift*5;tilt-=lift*6;
  if(type==='ring'){
   // Lift the hilt inward, then plant the point at the knight's feet.
   arm=choose([side?-16:14,38,70,91,106,95,14,-9,2,side?-16:14]);
   angle=choose([side?-41:24,11,4,0,-9,-13,-18,-9,7,side?-41:24]);
   dy=choose([0,-3,-6,-8,-10,-7,8,6,3,0]);
  }
 }
 if(type==='hurt'){
  const recoil=choose([.11,1,.77,.38,.12,0]);
  dy+=recoil*6;dx-=recoil*6;tilt-=recoil*14;arm+=recoil*42;off-=recoil*36;angle+=recoil*12;
 }
 if(turn){
  lift=Math.sin(Math.PI*t);
  dy=choose([0,5,11,14,6,-4,-9,-6,-3,-1,0]);
  tilt=lift*-12;arm+=lift*(form===2?63:124);off-=lift*(form===2?67:116);angle+=lift*(form===2?68:148);
 }
 if(death){
  dy=fall*33;dx=-fall*4;tilt=fall*-9;
  arm=15+Math.sin(t*Math.PI)*34;off=-14-Math.sin(t*Math.PI)*26;
  angle=22+fall*49;
 }
 dx+=lunge;tilt+=lunge*(side?1.3:.42);dy+=Math.abs(lunge)*.62+(type==='charge'?lift*9:0);
 const waist=dy-48,neck=waist-29;
 function part(k,x,y,w,h,a=0,m=1,u=.5,v=.5){
  g.save();g.translate(x,y);g.rotate(a*rad);g.scale(m,1);
  g.drawImage(parts,...pieces[k],-u*w,-v*h,w,h);g.restore();
 }
 function line(col,l,...xy){
  g.strokeStyle=col;g.lineWidth=l;g.beginPath();g.moveTo(...xy[0]);for(const pt of xy.slice(1))g.lineTo(...pt);g.stroke();
 }
 function shard(x,y,r,a){
  g.save();g.translate(x,y);g.rotate(a);
  g.fillStyle='#a514f6';g.beginPath();g.moveTo(0,-r);g.lineTo(r*.4,0);g.lineTo(0,r);g.lineTo(-r*.4,0);g.closePath();g.fill();
  g.strokeStyle='#ffa5ff';g.lineWidth=1;g.stroke();line('#fff7ff',1,[0,-r*.7],[0,r*.55]);g.restore();
 }
 function chain(x,y,count,sign){
  for(let i=0;i<count;i++){
   g.strokeStyle=i%2?'#bd6c39':'#ffe190';g.lineWidth=1.3;
   g.beginPath();g.ellipse(x+sign*2*Math.sin(s-i*.5),y+i*3.2,i%2?.75:1.8,2.35,0,0,TAU);g.stroke();
  }
 }
 function cloak(){
  const drag=side?-(14+step*4+lift*6):beat*5;
  g.save();g.translate(dx,neck-6);g.transform(1,0,drag/85,1,0,0);
  part('cloak',0,0,(side?58:86)+4*beat,(back?76:82)-dy+beat*2,0,1,.5,0);g.restore();
 }
 if(level>1){
  for(const sign of [-1,1])for(let i=0;i<(level===3?4:2);i++){
   const a=sign*(.24+.38*i);
   shard(dx+Math.sin(a)*45,neck-Math.cos(a)*42+Math.sin(s+i)*3,level===3?10-i:6,a);
  }
 }
 if(!back)cloak();
 function leg(sign){
  const advance=step*sign,raised=walk?Math.max(0,sign*Math.sin(s))*7:0;
  let foot=sign*(side?8:13)+advance*(side?13:2),y=-raised+(side?0:advance*3);
  if(type==='charge'||type==='melee')foot+=sign*lift*5;
  const x=dx+sign*(side?3:9);
  if(death&&sign===-1)foot-=fall*20;
  const a=Math.atan2(x-foot,y-waist-2);
  part('leg',x,waist-3,side?26:24,Math.hypot(foot-x,y-waist+3),a/rad,side?1:sign,.37,0);
  if(death&&fall>.35&&sign===1)part('spaulder',14,-11,26,24,45,-1);
 }
 leg(-1);leg(1);
 if(!back)part('silk',dx+(side?6:0),waist,side?15:21,43-dy*.72,step*10+beat*4,1,.5,.1);
 const sx=dx+Math.sin(tilt*rad)*30;
 function limb(sign,blade){
  const x=sx+sign*(side?5:17),y=neck+1;
  const a=(blade?arm:off)*(back?-1:1);
  const hx=x-Math.sin(a*rad)*30,hy=y+Math.cos(a*rad)*30;
  part('arm',x,y,16,39,a,blade?1:-1,.5,.08);
  if(blade){
   const drop=death?Math.max(0,Math.min(1,(t-.44)*3.8)):0;
   const bx=hx+(-19-hx)*drop,by=hy+(-5-hy)*drop,rot=angle+(90-angle)*drop;
   g.save();g.translate(bx,by);g.rotate(rot*rad*(back?-1:1));
   if(level>1||lift>.65){
    g.shadowColor=level===3?'#ff23da':'#900dff';g.shadowBlur=12;
    line(level===3?'#f648eb':'#982cff',level===3?10:6,[0,12],[0,45*fold]);
    g.shadowBlur=0;
   }
   part('sword',0,0,33,65*fold,0,1,.5,.19);
   if(level===3)for(const k of [-1,1])shard(k*8,29*fold+beat*2,7,k*.12);
   g.restore();
  }
  if(!death||t<.67)chain(x,y+9,5+level,sign);
  part('spaulder',x,y,side?31:33,30,tilt+sign*lift*13,-sign);
  if(level>1){
   const pts=[[x-7,y-8],[x-2,y-3],[x-4,y],[x+4,y+7],[x+3,y+10]];
   line('#9e0ebe',3,...pts);line('#ffccff',1,...pts);
   if(level===3)line('#fff2ff',1.4,pts[2],[x+4,y-2],[x+8,y-7]);
  }
 }
 if(side)limb(1,false);
 if(back)limb(1,true);
 g.save();g.translate(dx,waist);g.rotate(tilt*rad);
 if(death){
  const bow=Math.max(0,t-.55)/.45;
  g.drawImage(parts,110,155,247,255,-17,-29,34,35);
  g.save();g.translate(-bow*3,-26+bow*5);g.rotate(-bow*.25);
  g.drawImage(parts,110,0,247,168,-17,-23,34,24);g.restore();
 }else part(dir,0,0,side?25:34,57,0,1,.5,.89);
 if(!back){
  const u=side?9:0;
  if(level>1){
   line('#fe50f0',1.6,[u-9,-32],[u-4,-29],[u-5,-24],[u,-18],[u-4,-13],[u,-7]);
   if(level===3)line('#fff3fe',1.7,[u,-18],[u+7,-20],[u+6,-26],[u+10,-30]);
  }
  g.globalCompositeOperation='lighter';
  g.fillStyle='rgba(202,37,255,'+(.20+.11*b+.14*(level-1))+')';
  g.beginPath();g.ellipse(u,-36,level*1.4+3,level+1,0,0,TAU);g.fill();
  g.fillRect(u-2,-24,4,5);
 }
 g.restore();
 if(back)cloak();
 if(!side)limb(back?-1:1,false);
 if(!back)limb(-1,true);
 if(!death){
  for(let j=0;j<level+2;j++){
   const q=(cycle+j*.618)%1;
   g.fillStyle=j%2?'#ff9dff':'#c97bff';g.fillRect(dx+(j%2?-1:1)*(29+5*Math.sin(q*TAU)),-18-q*64,1.5,2);
  }
 }
 return {canvas,fade:death?Math.min(1,t*1.25):0};
}
async function bake(){
 parts=await loadImage(out('warden-parts.png'));
 function add(name,type,dir,level,n){
  const row=frames[name]=[];
  for(let i=0;i<n;i++){
   const {canvas,fade}=pose(type,i,n,dir,level);
   const small=createCanvas(width,height),g=small.getContext('2d');
   g.drawImage(canvas,0,0,width,height);
   const data=g.getImageData(0,0,width,height),p=data.data;
   let x0=width,y0=height,x1=0,y1=0;
   for(let j=0;j<p.length;j+=4){
    if(p[j+3]<106){p[j+3]=0;continue}
    p[j+3]=255;
    const x=j/4%width,y=Math.floor(j/4/width);
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    if(fade){
     const v=(p[j]*.35+p[j+1]*.50+p[j+2]*.15);
     for(let k=0;k<3;k++)p[j+k]=p[j+k]*(1-fade)+v*fade*[1.08,.99,.90][k];
    }
   }
   if(!x0||!y0||x1>=width-1||y1>=height-1)throw Error([name,i,x0,y0,x1,y1]);
   const w=x1-x0+1,h=y1-y0+1;
   g.putImageData(data,0,0);
   const cel=createCanvas(w,h);cel.getContext('2d').drawImage(small,-x0,-y0);
   const rect=[0,0,w,h,ax-x0,ay-y0];row.push(rect);cels.push({cel,rect});
  }
 }
 for(let level=1;level<=3;level++)for(const dir of ['down','right','up']){
  for(const [type,n] of Object.entries(clips)){
   if((type==='ring'&&level<3)||(type==='pulse'&&level<2))continue;
   add(type+'_'+dir+level,type,dir,level,n);
  }
 }
 add('phase2','phase2','down',2,20);add('phase3','phase3','down',3,20);
 add('intro','intro','down',1,26);add('death','death','down',3,46);
 let x=2,y=2,h=0;
 const W=4096;
 for(const {rect} of cels.sort((a,b)=>b.rect[3]-a.rect[3])){
  if(x+rect[2]+2>W){x=2;y+=h+3;h=0}
  rect[0]=x;rect[1]=y;x+=rect[2]+3;h=Math.max(h,rect[3]);
 }
 const atlas=createCanvas(W,y+h+2),g=atlas.getContext('2d');
 for(const {cel,rect} of cels)g.drawImage(cel,rect[0],rect[1]);
 const png=await sharp(atlas.toBuffer('image/png')).png({palette:true,colours:256,dither:0,effort:7}).toBuffer();
 fs.writeFileSync(out('void-warden.png'),png);
 const metadata={bh:100,t:82,wind,rush,dfd:56,life:3400,frames};
 if(process.argv.includes('--embed')){
  const file=out('../../ABYSSAL_DEPTHS_v18_Ultimates (1).html');
  const line=' BOSS_SPRITE_SHEETS["void-warden"]='+JSON.stringify({...metadata,src:'data:image/png;base64,'+png.toString('base64')})+';';
  const html=fs.readFileSync(file,'utf8').replace(/^ BOSS_SPRITE_SHEETS\["void-warden"\]=.*\n/m,'');
  fs.writeFileSync(file,html.replace('/* v12.9: boss intro art',line+'\n/* v12.9: boss intro art'));
 }
 console.log(cels.length,'cels',W,atlas.height,png.length);
}
bake().catch(err=>{console.error(err);process.exitCode=1});
