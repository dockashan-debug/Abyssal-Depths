// Original pixel cels. Run with Node 24 in any directory to rebuild the PNGs.
// Coordinates in the paper doll are relative to the soles, positive y down.
const {deflateSync,crc32}=require('node:zlib'),fs=require('node:fs');
const W=64,H=56,N=6,DIR=['down','up','right','left'];
const rows=['idle','walk','attack','skill','hurt','death'].flatMap(a=>DIR.map(d=>a+'_'+d));
const sheets=['skeletalArcher','abyssalBomber','bloodshade','ironshield','undeadCleric'];
const ink='100912',palette={
 '#':ink,F:'8c4741',W:'fff6ae',K:'271c22','+':'fffad7','1':'33212a','2':'654032','3':'995c37','4':'d98841','5':'ffce68',
 b:'776359',c:'b89974',d:'efd099',e:'fff1bf',s:'392e38',t:'655458',u:'93857b',v:'d1c5ac',
 r:'820e22',o:'ef2919',y:'ff8d26',w:'fff07a',g:'5b8e25',G:'a2cd3a',i:'dbff80'
};
// Cloth, secondary metal, edge light, spell light.
const ramps=[
 '201a23 392832 583c36 8d5841 c88554 43363a 71605e ac9887 e4d1ad ff9228',
 '210e20 3d1523 711322 ae1921 ff4330 342331 583240 914338 e59f72 ff6327',
 '15101d 23192c 372539 544052 886079 453140 7c5460 be8a79 f8d7ae ff193a',
 '102222 173a31 285338 528530 8bb345 344041 62705a 9eaa77 def3ac b7ff52',
 '340f22 5e1026 95132a c32b2c f75432 793623 b45b23 f69934 ffe17b ffe653'
];
let pix,p,mirror;
function dot(x,y,key){
 x=Math.round(x);y=Math.round(y);
 if(x< -30||x>29||y< -49||y>2)throw Error(x+','+y+' '+key);
 if(key==='.'||key===' ')return;
 if(!p[key])throw Error(key);
 pix[(y+51)*W+32+(mirror?-x:x)]=p[key];
}
function stamp(x,y,art){
 art.trim().split('\n').forEach((r,j)=>[...r.trim()].forEach((k,i)=>dot(x+i,y+j,k)));
}
function stroke(x,y,X,Y,key,r=0){
 const n=Math.max(1,Math.abs(X-x),Math.abs(Y-y));
 for(let i=0;i<=n;i++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)
  if(a*a+b*b<=r*r+r/2)dot(x+(X-x)*i/n+a,y+(Y-y)*i/n+b,key);
}
function rod(x,y,X,Y,a,b,c){
 stroke(x,y,X,Y,'#',3);stroke(x,y,X,Y,a,2);stroke(x,y-1,X,Y-1,b,1);stroke(x,y-2,X,Y-2,c);
}
const heads=[
`
.....###ss#....
...#uvuutUs#...
..#udeddctMs#..
.#uddeeeddctK#.
.#tcddddcdcbs#.
.#bcbcdddcbbK#.
.#d##scds##bc#.
.#c#X#cb#X#cb#.
..#bbc##dbbU#..
...#dcdcdc##...
...#b#c#c#b#...
....#bcbcb#....
`,`
....#CAA.##...
..#FDAACACD#..
.#FCDFDADADA#.
.#DBCADoACBF#.
#FCBBoBoAADAC#
#DBAAoyABBAoB#
#Bo##AyBA##Ao#
.#AyX#o#XyoA#.
.#FBor#AroAD#.
..#ACoDoCAB#..
..#o#E#o#E#...
..#BBAAoBA#...
....##o##.....
`,`
.....##BB#.....
....#DECDC#....
...#ECCBDCB#...
..#DCBBBCCCB#..
.#DCCBDBABCCB#.
.#CCBDDB#ABCB#.
#DCCDBA###ACCB#
#BCDB#######CB#
#CCD#oX###XoAB#
#BCDA#r###r#AC#
.#BCBACBABAAB#.
#.ACCBADCCABBA#
..#BBCAAABBA#..
`,`
.........#VT#.........
.......#TUWVMT#.......
......#UTUTWVUM#......
.....#VUMTMVMTUM#.....
.....#TMTMMVMMTU#.....
....#UWVVVVWVVVVU#....
#G..#TMTUTUMTUTUM#..Gi
.gGg#MMgTgGTGgMTT#gGG.
.g4gMgGGggGggGggMg3g..
..g2BM#gGGgGgg#MB2g...
..#Bg#Xi##g##iX#gB#...
...#gBggGggggggBB#....
....#gde#ggg#edg#.....
....#Bed#####deB#.....
.....#ggggggggB#......
.......#BBgBB#........
`,`
......#5#......
.....#4+4#.....
....#E5W5D#....
...#ECD5DCC#...
..#DCCW5WCBC#..
..#CDC5#4DCB#..
.#DCD5#e#4CB#..
.#CC5#ded#4CC#.
#DC5#scdcs#4CB#
#CW#X##b##X#4C#
#C5#by#b#yb#WC#
#B4B#cd#dc#A5B#
#B3BA#bcb#AB3B#
.AB4B#c#c#B4BA.
..ABBBAAABBBA..
`];
const profiles=[
`
...#sstUu#...
..#sucddedc#.
.#Uccdededdd#
#Tbbbddddcdc#
#sbcbbcdcdcc#
#Kb#bcbdc##b#
.#bubcbcb#X##
..#bbc#bcdb#.
...#cb##cd#b#
....#bc#c#c#.
.....#bbbb#..
`,`
...#CCDF#...
..#BDooDCB#.
.#DoDCroFDA#
#DoDArroABBA
#CCAoACCoyCB
#ABAoyCAoAB#
#oBBoCF###o#
.#ACBBDoXy##
..#EoArBoA#A
..#BB#oAD#E#
...#BFo#o##
`,`
.......#CB#....
.....#DCCDC#...
...#DCCBBDCD#..
..#CCBBBABDCB#.
..#DCBCCABCDC#.
.#CCBCBBAAADC#.
#CCBCCAABABADC#
#BBCAAABCB##AC#
#BAACCBAB###Xr#
.ABCCBAB####r#.
..BBAABCCABBA#.
..#BACCBBBAA#..
`,`
........#VTM#...
......#UTUWVT#..
.....#UTMTUVMT#.
....#UTMMTTWMTU#
....#WWVVVVWVVV#
...#TMTUTUTMTUT#
..G#MMTgTgMTgMM#
...GGggGgGggGg#.
...g23gGgggMgGg#
....g2Bggg##XX##
.....#BggggGgggg
......#Bgggd#gg#
......#Bggge###d
.......#Bgggggg#
........#BBBB#..
`,`
.........#W...
........#54#..
......#EC5DD#.
.....#DCBCW5#.
....#DCBCC5W5#
...#DCCBBD4#W#
..#DCCBAD4#ec#
..#CCBACC5#dd#
.#CBBACB5#bc##
.#CBABBC4#s#X#
#BBACBC4B#bb##
#BAACBC3B#cdc#
.#ACBC4A#bc#c#
.#BAB4AB#bcb#.
..#ABAABAA#...
`];
const hoods=[
`
...#utcbb#...
..#ucdddcub..
.#udddeddcb#.
#uccddddcctb#
#ccdccdcbbtb#
#bcbcbbcbttb#
#UbbbbbbtttU#
.#UuttttstU#.
..#UsssstU#..
....#bbb#....
`,`
....#FDAC#...
..#DDoCABB#..
.#FBBoAroCB#.
#DDBroyooABF#
#CACAoACoADB#
#ABAoyArBBAC#
#oAoBBCCBADC#
.#ABCBoBACA#.
..#ECBoAADC..
...#CBoABA...
`,`
.....#CDC#.....
....#DECBC#....
...#DCBCDCB#...
..#DCCBBBCCB#..
.#DCBBBABCCCB#.
.#CCBBBABABCB#.
#DCBBCBBBBBCCB#
#BCABCCBABBCBB#
#CCBABBCCCBAAB#
#BCBBAAABBBABC#
.#BCBBAAAABAB#.
#.AACCBBBBCCA#.
..#BBBCAAABB#..
`,`
.........#VT#.........
.......#TUWVMT#.......
......#UTUTWVUM#......
.....#VUMTMVMTUM#.....
.....#TMTMMVMMTU#.....
....#UWVVVVWVVVVU#....
#G..#TMTUTUMTUTUM#..Gi
.gGg#MMTMTTMTMTTM#gGG.
.gGgMTUMMTUMTUTTMggg..
..ggBMUTMTUMTTTMBgg...
..#Bg#MTMTTMTMM#gB#...
...#gB#TUUVUUT#BB#....
....#ggMMMMMMMgg#.....
.....#BBBBBBBBB#......
`,`
......#5#......
.....#4W4#.....
....#ED5DD#....
...#ECC5DCC#...
..#DCCB5DBBC#..
..#CDCB4CDCB#..
.#DCCBB3BBBCC#.
.#CCBBC4BCBCC#.
#DCCBBC5CBBCCB#
#CCBBB545BBBCC#
#CCBB44544BBBC#
#BCB4BC5CB4BCB#
#BB4BCB3BCB4BB#
.A4BBBA3ABBB4A.
..ABBBAAABBBA..
`];
const torsos=[
`#TUTUD4CTUTT#
#TMD4433BMTM#
#MB3Ucdc3CMM#
#AC#cbc##34M#
#Acbcdccb#4D#
#C##cc##43CC#
#Dcbbc433#BM#
#B#C433#b#BB#
.4343Bbb#MCB.
.32235W5332B.
.BBCB354BCCA.
#DCBCAABBCBA#
.CABB#.ABCA#.
.A.B#...#AB..
`,
`#DoCBAoBAoDCB#
#ABoyAyACoyAB#
#BCAoXyXyoAFC#
#ADoXywyXoDAB#
#CoXyw+wyXoAB#
#BAoXywyXoACo#
#oBAoXyXoBBoA#
#AroBroBBorAB#
.#BFoAorBoAB#.
.#DCABroBCDA#.
..BAoABAroAB..
.#BCAoBBArCA#.
.##AC#Ao#AB#..
`,
`#BDrrroorrCB#
#CBCDroorECB#
#MCABrrrCMTM#
#TMCAA#MTTBM#
#ABMTUTTMBCA#
#ACATMTBAMBA#
.BCBAMACMMBA.
.BBBCBMMBBBA.
.rrooDTTorro.
.rorrT#TrrrB.
.BCBBAAABCCA.
#BBCA#r#BBBA#
.BBA.ror.ABB.
.A..rr#r..#B.
....r..r.....
`,
`#UVVTMMTMMTMVVT#
#TMMTVVVVVVTMUM#
#TVTMMTUTUMMTVT#
#MMTUVTMMTUVTMM#
#UTTMMUVVUMMTTU#
#MTUTTMWWMTTUTM#
#BMMTTUVVUTTMMB#
#UTTMMTMMTMMTTU#
#BMMTTMMMMTTMMB#
#22333455433322#
#322225WW522223#
#UMTMMT55TMMTMU#
#MTUMMTMMTMMUTM#
#TMMTUTMMTUTMMT#
#MMTMMTMMTMMTMM#
`,
`#W4D4CCCC4D4W#
#54BD5DD5DB45#
#4CBBC55CBBC4#
#3BB44WW44BB3#
#CBA5WXXW5ABC#
#DBA45WW54ABD#
#DBCB4554BCBD#
#CBACB45BCABC#
#B4433WW3344B#
#CDBB4554BBDC#
#DCB4B44B4BCD#
#DBC4B55B4CBD#
#CBC4C44C4CBC#
#BBC4D55D4CBB#
#ADC4C44C4CDA#
#DCB45WW54BCD#
#CB4B4554B4BC#
#B4BCC44CCB4B#
#45D5D55D5D54#
#3B3B3443B3B3#
`];
const shield=`
.......#VWV#.......
....#VVVTTUVVV#....
.#VWWUUgggggUUWWV#.
#WUTTgGgGGGgggTTUW#
#VTVGggDgGgDggGUTV#
#UTgGBBBDgDBBBggTU#
#VTgDgTBBDDBTgDgTV#
#UTgBTVTBBBTUTBgTU#
#VTgDgUVTUTVUgDgTV#
#UTgBDgTVWVTgDBgTU#
#VTDgBDTWXWTDBgDTU#
#UTDBBDTWiWTDBBDTU#
#VTDBBgTVWVTgBBDTU#
#UTBDgUVTUTVUgDBTU#
.UTgDTVTBBBTUTDgTU.
.VUVgUTBCDCBTUgVUV.
..UTgDBBDgDBBDgTU..
..VUTgBDgGgDBgTUV..
...UVTgDgGgDgTVU...
....UVTggGggTVU....
.....TUVTgTVUT.....
.......UVTVU.......
........TUT........
`;
function paint(k,mode,dir,f){
 pix=Array(W*H);mirror=dir==='left';
 p={...palette,...Object.fromEntries([...'ABCDEMTUVX'].map((key,i)=>[key,ramps[k].split(' ')[i]]))};
 const back=dir==='up',side=mirror||dir==='right',front=!back&&!side;
 const ar=k===0,bomb=k===1,shade=k===2,tank=k===3,priest=k===4;
 const walk=mode==='walk',atk=mode==='attack',skill=mode==='skill',hurt=mode==='hurt',dy=mode==='death',cast=atk||skill;
 const wind=cast&&f<3,release=cast&&f===3;
 const step=walk?[0,1,1,0,-1,-1][f]:0,bob=walk?[1,0,-1,1,0,-1][f]:[0,0,-1,-1,-1,0][f];
 const fall=dy?[0,3,8,13,17,19][f]:0,recoil=hurt?[1,3,4,3,2,1][f]:0;
 const lean=side&&cast?[0,-1,-2,4,2,1][f]:0;
 let x=lean-recoil-(dy?f*2:0),y=-(tank?24:22)+bob+fall+(hurt?2:0);
 if(cast)y+=[0,1,2,-1,1,2][f];
 if(priest&&skill&&wind)y-=f*2;
 if(bomb||shade&&skill)p.X=(cast||f===2||f===3)?'ffdc52':'ff4619';
 if(bomb&&cast&&f>=2){p.o='ff9028';p.y='ffe857';p.A='86111b';p.C='ff4420';p.D='ffb541'}
 const arms=tank?10:7;
 const L=side?-4:-arms,R=side?5:arms;
 function center(cx,cy,art){stamp(cx-Math.floor(art.trim().split('\n')[0].length/2),cy,art)}
 function leg(a){
  if(dy&&f>=3){
   rod(0,-4,a*9+5,-3,'A','B','C');return;
  }
  let foot=a*(tank?5:4)+(side?a*step*5-a*3:0),toe=-1-(step*a<0?(side?3:4):0);
  if(side&&cast)foot=a*6;
  let knee=foot+(side?2:2*a),h=toe-6;
  rod(a*3,Math.min(-6,y+11),knee,h,ar?'b':'A',ar?'c':'C',ar?'e':'D');
  rod(knee,h,foot,toe-2,'1','2','3');
  if(tank||shade)stamp(knee-2,h-2,`UVVVU
TUTUT
.MTM.
..M..`);
  stamp(foot-(side?2:3),toe-4,back?`TUTTT.
M3M2M.
A212A.
A222A.
AAAAA.`:`MUTTM..
2M3M2..
A2422A.
A323332
AA1111A`);
  if(bomb)stroke(foot,h-2,foot+1,h+2,'o');
 }
 leg(-1);leg(1);
 if(shade||ar||priest){
  const hem=Math.min(0,y+(priest?19:shade?16:13));
  for(let i=-6;i<=6;i++){
   const X=x+i+(side?-4:Math.sign(i)*2)+step,Y=hem-(Math.abs(i+f%2)%3);
   stroke(x+i,y+3,X,Y,'A',1);stroke(x+i,y+3,X,Y-1,i%3?'B':'C');
   if(priest)dot(X,Y-1,'4');
  }
 }
 if(shade&&!dy){
  for(let i=0;i<2;i++){
   const tail=x-(side?14:12)-step*2-i*2;
   stroke(x,y+1,tail+4,y+2+i*4+bob,'r',1);
   stroke(tail+4,y+2+i*4+bob,tail,y+1+i*5-step,'o');
  }
 }
 function quiver(){
  const q=x-(side?8:back?-6:6);
  for(let a=-1;a<=1;a++){
   const dx=q+a*3+(back?2:-2),dy=y-9+(a===0?-2:0);
   stroke(q,y+3,dx,dy,'4');stroke(dx,dy+2,dx,dy,'c',1);dot(dx,dy,'e');
  }
  rod(q,y-3,q+(back?-3:3),y+8,'1','2','3');
  stamp(q-3,y-4,`T54543T
.32322.
.21112.`);
 }
 if(ar&&!back&&!dy)quiver();
 function arm(a){
  const swing=walk?a*step:0,raise=cast?[1,3,5,6,3,1][f]:0;
  let ax=x+(a===1?R:L),ay=y+2;
  let X=ax+a*2+(side?swing*4:0),Y=ay+7-swing*2;
  if(ar&&a===1){X=x+(side?10:8)+(cast?2:0);Y-=raise}
  if(ar&&a===-1&&cast){X=x+[1,-1,-4,-6,-4,-5][f];Y=y+[6,5,3,2,5,7][f]}
  if(bomb&&cast){
   X=ax+a*(2+raise);Y=ay+7-raise*2;
   if(skill){Y-=2;X+=a*2}
  }
  if(shade&&cast){
   X=x+(side?1:a)*(release?13:wind?8:6)+(side&&a<0?-6:0);
   if(skill){X=x+(side?-11:a*11);Y=ay+2+Math.abs(f-3)}else Y=ay+5+(wind?(-a*f*3):release?a*3:0);
  }
  if(tank&&a===1&&!dy){
   X=x+(side?10:back?-6:5);Y=y+8;
   if(atk){X+=side?[-2,-5,-7,5,0,-3][f]:[2,5,9,-4,1,6][f];Y+=[1,2,3,0,2,3][f]}
   if(skill){
    X+=front?[-2,-4,-5,-4,-3,-1][f]:[2,1,-1,0,1,0][f];
    Y-=[1,2,3,2,1,0][f];
   }
  }
  if(priest){
   X=x+(side?(a>0?11:-3):a*10);Y=ay+7-raise*(a===1?1:2);
   // Push the staff forward to launch a bolt. In the ritual, lift the
   // empty hand above the head and draw embers to the fingertips.
   if(atk){
    if(a===1)X+=[0,1,3,7,4,1][f];
    else {X+=side?3:raise;Y=ay+6-raise}
   }
   if(skill&&a===-1){
    Y-=raise;
    for(let j=0;j<4;j++){
     const u=X+((j*3+f)%7)-3,v=Y-3-((j+f)%4)*2;
     stroke(u,v,u,v-1,j%2?'5':'o');dot(u,v-2,'w');
    }
   }
  }
  if(dy){X=x+a*(arms+f);Y=Math.min(-4,Y+f);ay=Math.min(ay,-4)}
  rod(ax,ay,Math.round((X+ax)/2)-a,Math.round((Y+ay)/2)+1,'A','C','D');
  rod(Math.round((X+ax)/2)-a,Math.round((Y+ay)/2)+1,X,Y,ar?'b':'M',ar?'c':'T',ar?'e':'U');
  if(!bomb)center(ax,ay-2,tank?`..V.W.V..
.UWUWUWU.
UVVVVVVVU
UTUMMMUTU
VTTUTUTTV
.MTTTTTM.
..MMMMM..`:`.UUVU.
UTTTTU
TMUMTM
.MTTM.`);
  else {stroke(ax,ay,X,Y,'o');dot(ax,ay+1,'y')}
  if(shade&&!dy){
   const vx=side?(cast&&!release?-7:8):a*7,vy=cast?(release?-4:-8):5;
   stroke(X,Y,X+vx,Y+vy,'M',1);stroke(X,Y-1,X+vx,Y+vy-1,'v');
   stroke(X+vx,Y+vy-1,X+vx+Math.sign(vx)*2,Y+vy-4,'e');
   stroke(X-2,Y+1,X+2,Y-2,'4');
  }
  if(ar&&a===1&&!dy){
   const nock=cast?[4,8,14,2,4,3][f]:3;
   for(let j of [-1,1]){
    stroke(X-nock,Y,X-3,Y+j*12,'c');
    stroke(X,Y,X+2,Y+j*5,'2',1);stroke(X+2,Y+j*5,X-3,Y+j*12,'2',1);
    stroke(X+1,Y,X+3,Y+j*5,skill?'w':'4');stroke(X+3,Y+j*5,X-3,Y+j*12,skill?'y':'4');
    dot(X-3,Y+j*12,'e');
   }
   if(wind&&!side){
    const sign=back?-1:1;
    stroke(X-7,Y-sign*4,X-3,Y+sign*4,skill?'y':'d');
    stamp(X-4,Y+sign*4-1,skill?'www\n.w.':'eve\n.v.');
   }
   if(wind&&side){
    const end=X+6;
    stroke(X-nock-2,Y,end,Y,skill?'y':'d');
    stamp(end,Y-2,skill?`w...
yww.
yww+
yww.
w...`:`v...
uvv.
uvve
uvv.
v...`);
   }
  }
  if(priest&&a===1&&!dy){
   stroke(X,Y-12,X,Math.min(0,Y+11),'2',1);stroke(X,Y-12,X,Math.min(0,Y+11),'4');
   center(X,Y-20,`.....W.....
....W54....
..4.454.4..
.45..5..54.
.54.5W5.45.
4W45X+X54W4
.545XwX545.
.45.5W5.54.
..45.5.54..
...45W54...
....454....
...WW5W4...
....454....`);
   if(cast)for(let i=-1;i<=1;i++)stroke(X+i*4,Y-15,X+i*6,Y-19-(f+i+1)%3,'w');
  }
  center(X,Y-2,tank?`.TUVUT.
TgGGggT
BgBgBgB
.BBBBB.`:ar||priest?`.bcc.
bdecd
bcdcb
.bb#.`:`.TUT.
TUMTM
MTMTM
.MMM.`);
  if(tank&&a===1&&!dy){
   if(side&&!dy){
    rod(X,Y-9,X,Y+10,'M','U','V');
    stroke(X+2,Y-8,X+2,Y+8,'D',1);
    stroke(X+3,Y-6,X+3,Y+6,'G');stamp(X+2,Y-3,`VU.
TVU
VXV
ViV
TUT
VU.`);
   }else center(X,Y-10,shield);
  }
 }
 if(back||side&&shade)arm(1);
 if(back)arm(-1);
 const body=torsos[k].trim().split('\n');
 if(!back)center(x,y,body.slice(0,Math.max(3,Math.min(body.length,1-y))).join('\n'));
 else{
  for(let i=-arms+2;i<=arms-2;i++){
   const h=Math.min(-1,y+(tank?14:priest?19:12)-Math.abs(i)%3);
   stroke(x+i,y,x+i+step,h,tank?'M':'B');stroke(x+i,y,x+i+step,h-1,i%3?'C':'D');
   if(priest||tank)dot(x+i+step,h-1,'U');
  }
  if(tank&&!dy)center(x,y+2,`UTTMMTUTUTMMTTU
TMMTVVVUVVVTMMT
MTTMMTTUTTMMTTM
TMMTMMTVTMMTMMT
UTTUMMTUTMMUTTU
MTTMMTTVTTMMTTM
333333444333333
MMTUTMTMTMTUTMM
MTUTMTMTMTMTUTM`);
  if(ar&&!dy)quiver();
  if(bomb&&!dy){stroke(x,y,x,y+10,'o');for(let a of [-1,1])stroke(x,y+4,x+4*a,y+2,'y')}
  if(priest&&!dy)stamp(x-2,y+3,`..5..
.454.
45W54
.454.
..5..
..4..`);
 }
 const head=side?profiles[k]:back?hoods[k]:heads[k];
 const hx=x+(side?2:0)-(dy?f:0),hy=y-head.trim().split('\n').length+(tank?4:priest?3:2)+(dy?Math.min(2,f):0);
 center(hx,hy,head);
 if(!back)arm(-1);
 if(front||side&&!shade)arm(1);
 if(bomb&&atk&&f>=2){
  for(const a of [-1,1]){
   stroke(x+a*3,y+1,x+a*8,y-1,'o');
   stroke(x+a*8,y-1,x+a*10,y-4,'y');
   dot(x+a*10,y-6,'w');
  }
 }
 if(bomb&&skill&&f>=3){
  const X=x,Y=y+4;
  for(let i=0;i<22;i++){
   const a=i*2.4,r=4+(i%6)+3*(f-3),dx=Math.cos(a),dy=Math.sin(a);
   stroke(X+dx*3,Y+dy*3,X+dx*r,Y+dy*r,'o',2);stroke(X,Y,X+dx*r,Y+dy*r,'w',1);
  }
 }
 if(dy&&f>1)for(let i=0;i<40;i++)dot((i*7%43)-21,-(i*3%11)-f,i%2?'T':'C');
 // Inky outside contour with transparent gutters between frames.
 const out=[];
 for(let i=0;i<W*H;i++){
  const color=pix[i]||([i-1,i+1,i-W,i+W].some(j=>pix[j])&&ink);
  out.push(color?parseInt(color+'ff',16):0);
 }
 return out;
}
function word(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(name,b){const data=Buffer.concat([Buffer.from(name),b]);return Buffer.concat([word(b.length),data,word(crc32(data))])}
for(let k=0;k<sheets.length;k++){
 const width=W*N,height=H*rows.length,stride=1+4*width,rgba=Buffer.alloc(stride*height);
 for(const [j,row] of rows.entries())for(let f=0;f<N;f++){
  const a=paint(k,...row.split('_'),f);
  a.forEach((v,i)=>rgba.writeUInt32BE(v,1+stride*(j*H+Math.floor(i/W))+4*(f*W+i%W)));
 }
 const img=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(width),word(height),Buffer.from([8,6,0,0,0])])),chunk('IDAT',deflateSync(rgba,{level:9})),chunk('IEND',Buffer.alloc(0))]);
 fs.writeFileSync(__dirname+'/'+sheets[k]+'.png',img);
}

// Keep the offline distribution in sync with the art source on request.
if(process.argv.includes('--embed')){
 const html=__dirname+'/../../ABYSSAL_DEPTHS_v18_Ultimates (1).html';
 const src=fs.readFileSync(html,'utf8');
 const key='const UNQUIET_SHEETS=';
 const data=Object.fromEntries([...sheets].sort().map(k=>[k,'data:image/png;base64,'+fs.readFileSync(__dirname+'/'+k+'.png').toString('base64')]));
 const i=src.indexOf(key),end=src.indexOf('};',i)+1;
 if(i<0||end<=i||src.slice(i,end).includes('\n'))throw Error('Unquiet atlas table not found');
 fs.writeFileSync(html,src.slice(0,i)+key+JSON.stringify(data)+src.slice(end));
}
