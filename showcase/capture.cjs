const {chromium}=require('playwright')
const fs=require('node:fs'),http=require('node:http'),{once}=require('node:events')
const {spawn,execFileSync}=require('node:child_process')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const role=process.argv[2]
if(!['vanguard','rogue','arcanist','ranger','merchant'].includes(role))throw Error('Choose a scene')
const base='takes/'+role
if(fs.existsSync(base+'.mkv'))throw Error('Keep original takes. Use a fresh directory for retakes')
const server=http.createServer((req,res)=>{
 if(req.url!=='/')return res.writeHead(204).end()
 res.setHeader('Content-Type','text/html; charset=utf-8')
 fs.createReadStream('../ABYSSAL_DEPTHS_v18_Ultimates (1).html').pipe(res)
})
// Read coordinates from the production pointer listener's closure without patching the game.
async function observe(p){
 const c=await p.context().newCDPSession(p)
 const {result}=await c.send('Runtime.evaluate',{expression:'getEventListeners(document.querySelector("#game")).pointerdown[0].listener',includeCommandLineAPI:true})
 const props=objectId=>c.send('Runtime.getProperties',{objectId,ownProperties:true})
 const scopes=(await props(result.objectId)).internalProperties.find(q=>q.name==='[[Scopes]]').value
 for(const slot of (await props(scopes.objectId)).result){
  if(!slot.value?.description?.startsWith('Closure'))continue
  const game=(await props(slot.value.objectId)).result.find(q=>q.name==='game')?.value
  if(!game?.objectId)continue
  return async fn=>{
   const r=await c.send('Runtime.callFunctionOn',{objectId:game.objectId,functionDeclaration:'function(){return ('+fn+')(this)}',returnByValue:true})
   if(r.exceptionDetails)throw Error(r.exceptionDetails.exception.description)
   return r.result.value
  }
 }
 throw Error('Game observer unavailable')
}
let zero
const marks={start:0}
function mark(name){
 marks[name]=+(performance.now()/1000-zero).toFixed(3)
 console.log(role,name,marks[name])
 fs.writeFileSync(base+'.json',JSON.stringify(marks,null,2))
}
async function run(){
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:false,ignoreDefaultArgs:['--mute-audio'],args:['--window-position=0,0','--window-size=1924,1180','--disable-infobars','--disable-dev-shm-usage','--disable-background-networking','--no-first-run']})
 try{
 const p=await browser.newPage({viewport:{width:1920,height:1080}})
 p.setDefaultTimeout(9000)
 p.on('pageerror',e=>console.error(e.message))
 await p.goto('http://127.0.0.1:'+server.address().port+'/',{timeout:40000})
 await p.waitForSelector('#titleScreen.show')
 await sleep(600);await p.mouse.click(30,40);await p.mouse.move(1910,1070);await sleep(1000)
 if(await p.evaluate(()=>[screenX,screenY,outerWidth,outerHeight,innerWidth,innerHeight].join())!=='0,0,1928,1165,1920,1080')throw Error('Check screen geometry')
 if(!execFileSync('pactl',['list','short','sink-inputs']).length)throw Error('No Chromium audio')
 zero=performance.now()/1000
 const ff=spawn('ffmpeg',['-loglevel','warning','-n','-thread_queue_size','64','-f','x11grab','-draw_mouse','0','-framerate','30','-video_size','1920x1080','-i',process.env.DISPLAY+'+0,87',
 '-thread_queue_size','512','-f','pulse','-fragment_size','3840','-isync','0','-i','depths.monitor','-copyts','-start_at_zero',
 '-vf','fps=30,format=yuv420p','-c:v','libx264','-threads','2','-preset','ultrafast','-crf','14','-af','aresample=48000:async=1000:first_pts=0','-c:a','pcm_s16le',base+'.mkv'],{stdio:['pipe','ignore','inherit']})
 const done=once(ff,'exit')
 try{
 await sleep(role==='vanguard'?6600:2200)
 await p.getByRole('button',{name:'Start New Run'}).click()
 await sleep(900);await p.mouse.move(1900,1060);mark('classes')
 if(role==='vanguard'){for(const n of ['2','3','4','1']){await sleep(1800);await p.keyboard.press(n)}await sleep(1800)}
 await p.click('.cs-card[data-class='+(role==='merchant'?'arcanist':role)+']')
 await p.click('#csStart')
 await p.click('[data-run-difficulty=story]')
 await p.fill('#runSeedInput','BADA55')
 await p.click('#runConfigureReview')
 mark('review'); if(role==='vanguard')await sleep(5600)
 await p.click('#runConfigureStart')
 await p.waitForSelector('#modal.cine-floor.show')
 await p.mouse.move(1919,1079)
 const read=await observe(p)
 mark('intro');if(role==='vanguard')await sleep(5500)
 for(let i=0;i<8&&await p.isVisible('#modal.cine-floor.show');i++)await p.keyboard.press('Enter')
 await p.waitForSelector('#modal.show',{state:'hidden'})
 mark('play')
 if(role==='ranger')await require('./pilot.cjs')(p,read,mark)
 else await require('./shorts.cjs')(p,read,mark,role)
 mark('end')
 }finally{
 await sleep(1200);ff.stdin.end('q')
 if((await done)[0])throw Error('Capture failed')
 }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
