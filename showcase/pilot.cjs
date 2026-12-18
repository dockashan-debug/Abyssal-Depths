const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const tile=o=>o.y*64+o.x
function step(s,walls,goal){
 const start=Math.floor(s.y/24)*64+Math.floor(s.x/24),q=[start],prev=new Map([[start,null]])
 for(const t of q){
  if(t===goal)break
  for(const d of [1,-1,64,-64]){
   const n=t+d
   if(!prev.has(n)&&!walls.has(n)){prev.set(n,t);q.push(n)}
  }
 }
 if(!prev.has(goal))throw Error('Unreachable '+goal)
 const path=[goal]
 while(path[0]!==start)path.unshift(prev.get(path[0]))
 const d=path[1]-start
 let target=start
 for(const t of path.slice(1)){if(t-target!==d)break;target=t}
 return [target%64*24+12-s.x,(target>>6)*24+12-s.y]
}
const state=g=>({f:g.floor,x:g.player.x,y:g.player.y,hp:g.player.hp,max:g.player.maxHp,pots:g.player.potions,
 kills:g.player.kills,cd:g.player.attackCd,q:g.player.abilityCd,sigil:g.player.liftSigils,
 enemies:g.dungeon.enemies.filter(e=>e.hp>0).map(e=>[e.x-g.player.x,e.y-g.player.y,e.kind,e.hp,!!e.boss]),
 modal:document.querySelector('#modal.show')?.className,title:document.querySelector('#modalTitle')?.textContent})
const layout=g=>{
 const d=g.dungeon
 return {walls:[...d.grid.flat().flatMap((v,i)=>v?[]:[i]),...d.decorSolid,...d.gates.filter(g=>!g.open).flatMap(g=>(g.cells||[g]).map(c=>c.y*64+c.x))],
 exit:d.exit,token:d.items.find(i=>i.kind==='liftSigil')}
}
module.exports=async function pilot(p,read,mark){
 const kb=p.keyboard,press=k=>kb.press(k)
 let held=''
 async function move(keys){
  for(const k of held)if(!keys.includes(k))await kb.up(k)
  for(const k of keys)if(!held.includes(k))await kb.down(k)
  held=keys
 }
 const dir=(dx,dy,t)=>(Math.abs(dx)>t?dx>0?'d':'a':'')+(Math.abs(dy)>t?dy>0?'s':'w':'')
 let f=0,map,prev,cast=0,kill=0,interact=0,fight=0
 const until=Date.now()+330000
 while(Date.now()<until){
  await sleep(35)
  const s=await read(state),now=Date.now()
  if(s.hp<=0||fight&&now-fight>24000)break
  if(f!==s.f){
   f=s.f;map=await read(layout);map.walls=new Set(map.walls)
   mark('floor'+f)
  }
  if(s.modal){
   await move('')
   if(s.modal.includes('cine-floor')){await sleep(1800);await press('Enter');continue}
   if(/elevator awaits/i.test(s.title)){await sleep(1200);await p.getByText('Use sigil',{exact:true}).click();continue}
   if(s.modal.includes('cine-boss')){
    mark('guardian');await sleep(7100)
    await p.click('#modalActions button.primary')
    fight=Date.now();mark('battle');continue
   }
   mark('modal'+s.kills);await sleep(500);await press('Escape');continue
  }
  if(s.kills>kill){kill=s.kills;mark('kill'+kill)}
  if(s.hp<s.max*.60&&s.pots)await press('h')
  const [x,y,kind,hp,boss]=s.enemies.sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1]))[0]||[999,999]
  const distance=Math.hypot(x,y)
  if(distance<145&&(!s.q||!s.cd)){
   await move(dir(x,y,distance*.39));await move('')
   if(!s.q){
    await press('q')
    if((await read(state)).q>0)mark('cast'+(++cast))
    await sleep(270)
   }else{await press('Space');await sleep(100)}
   if(boss&&distance<70){await move(dir(-x,-y,6));await sleep(140);await move('')}
   continue
  }
  const goal=tile(s.sigil||!map.token?map.exit:map.token)
  const [a,b]=step(s,map.walls,goal)
  const near=Math.hypot(goal%64*24+12-s.x,(goal>>6)*24+12-s.y)
  if(near<24){
   await move('')
   if(!fight&&now-interact>900){mark((s.sigil?'exit':'sigil')+f);await press('e');interact=now}
   continue
  }
  await move(dir(a,b,5))
  if(!prev||now-prev.time>2000){
   console.log(f,Math.round(s.x),Math.round(s.y),held,kind,Math.round(distance),hp,s.hp)
   if(prev&&Math.hypot(s.x-prev.x,s.y-prev.y)<4&&distance>145)await press('l')
   prev={time:now,...s}
  }
 }
 await move('')
}
