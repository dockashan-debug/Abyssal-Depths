const sleep=ms=>new Promise(r=>setTimeout(r,ms))
module.exports=async function shorts(p,read,mark,hero){
 const kb=p.keyboard
 await sleep(800)
 mark('walk')
 const key=['vanguard','merchant'].includes(hero)?'d':'s'
 await kb.down(key)
 let hit=false
 for(let i=0;i<160;i++){
  const s=await read(g=>({x:g.player.x,y:g.player.y,k:g.player.kills,d:Math.min(...g.dungeon.enemies.map(e=>Math.hypot(g.player.x-e.x,g.player.y-e.y)))}))
  if(hero==='merchant'&&s.x>=410)break
  if(hero==='vanguard'&&i===12)await kb.press('l')
  const range={rogue:58,vanguard:78,arcanist:145}[hero]
  if(s.d<range&&!hit){
   if(hero==='arcanist')await kb.up(key)
   await kb.press('q');mark('cast');hit=true;await sleep(280)
  }
  if(hit&&s.d<55)await kb.press('Space')
  if(s.k){mark('kill');break}
  await sleep(55)
 }
 await kb.up(key)
 if(hero==='merchant'){
  await kb.press('e')
  const shop=p.getByRole('button',{name:/Browse supplies/})
  await shop.waitFor();mark('talk');await sleep(8700)
  await shop.click();await p.mouse.move(1919,1079);mark('shop');await sleep(7600)
  return
 }
 if(!hit)throw Error('Missing encounter')
 await sleep(3300)
 if(hero!=='vanguard')return
 for(const [k,id] of [['f','map'],['i','pack'],['k','skills'],['g','gear']]){
  await kb.press(k)
  await p.waitForSelector('#modal.show')
  mark(id)
  console.log(await p.locator('#modalTitle').innerText())
  await sleep(6100)
  await kb.press('Escape')
  await p.waitForSelector('#modal.show',{state:'hidden'})
  await sleep(500)
 }
}
