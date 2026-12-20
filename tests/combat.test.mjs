import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";

const gameFile = new URL("../ABYSSAL_DEPTHS_v18_Ultimates (1).html", import.meta.url);

async function openBrowser(directory) {
  const config = join(directory, "config");
  await mkdir(config);
  const browser = spawn(process.env.CHROMIUM || "chromium", [
    "--headless", "--disable-dev-shm-usage", "--disable-background-networking",
    "--remote-debugging-pipe", `--user-data-dir=${join(directory, "profile")}`,
    ...(process.env.CHROMIUM_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
    "about:blank",
  ], {
    env: { ...process.env, XDG_CONFIG_HOME: config, XDG_CACHE_HOME: directory },
    stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
  });
  let nextId = 0;
  let output = "";
  let errors = "";
  let failure;
  const pending = new Map();
  const events = [];
  browser.stderr.setEncoding("utf8").on("data", chunk => {
    errors = (errors + chunk).slice(-6000);
  });
  function fail(error) {
    failure = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }
  browser.on("error", fail);
  browser.on("exit", code => fail(new Error(`Chromium exited (${code}).\n${errors}`)));
  browser.stdio[4].setEncoding("utf8").on("data", chunk => {
    output += chunk;
    let end;
    while ((end = output.indexOf("\0")) !== -1) {
      const message = JSON.parse(output.slice(0, end));
      output = output.slice(end + 1);
      const reply = pending.get(message.id);
      if (reply) {
        pending.delete(message.id);
        if (message.error) reply.reject(new Error(message.error.message));
        else reply.resolve(message.result);
      } else {
        events.push(message);
      }
    }
  });

  function send(method, params = {}, sessionId) {
    if (failure) return Promise.reject(failure);
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
  }

  return {
    browser,
    send,
    events,
    async tab() {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      return (method, params) => send(method, params, sessionId);
    },
  };
}

async function evaluate(tab, expression) {
  const { result, exceptionDetails } = await tab("Runtime.evaluate", {
    expression, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

async function waitFor(tab, expression) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await evaluate(tab, expression)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Browser did not reach: ${expression}`);
}

const fixture = `
showTitle();
window.combatTest = {
  worldEventStart, get activeEvent(){return worldEventActive}, canOccupy,
  ARSENAL, WEAPONS, V18_ULTS, SPR, WSPR, giveWeapon, invBuild, switchWeapon, v18Awaken, v18Active,
  legendsReady(){return !!(SPR.legendHeld&&SPR.legendShots&&LEGEND_WEAPONS.every(id=>SPR[WSPR[id]]))},
  legendFrame(){
    const out={},original=ctx.drawImage;
    ctx.drawImage=function(img,x,y,...args){
      if(img===SPR.legendHeld)out.held=[x/ARSENAL.w,y];
      if(img===SPR.legendShots)out.shot=[x/40,y];
      return original.call(this,img,x,y,...args)
    };
    try{updateFov();draw();drawHUD(true);return out}finally{ctx.drawImage=original}
  },
  BOSS_SPRITE_SHEETS,viewCamera,wardMotion,guardianPose,GUARDIANS,guardianView,guardianTick,BOSS_AI_HANDLERS,ANIM,
  contactProgress,wardenWarning,guardianWarnings,drawWardenWarnings,
  beginBoneCleave,beginGraveBurst,mmBegin,cinderBegin,sovBegin,depthsPlusDifficulty,getBossProgress,
  guardianRendered(e){
    const original=ctx.drawImage;let seen=false;
    ctx.drawImage=function(img,...args){seen ||= img===ANIM[e.bossId].img;return original.call(this,img,...args)};
    try{drawEnemy(e,0,0);return seen}finally{delete ctx.drawImage}
  },
  guardianAudio(){
    const original=playTone,unlock=audioUnlocked,muted=sfxMuted,old={...preferences},notes=[];
    try{
      playTone=(freq)=>notes.push(freq);audioUnlocked=true;
      for(const id in GUARDIANS){
        preferences.cues=preferences.ambience=true;sfxMuted=true;guardianSound(id,"entry");sfxMuted=false;
        preferences.cues=preferences.ambience=false;guardianSound(id,"idle");guardianSound(id,"cast")
      }
      if(notes.length)return false;
      preferences.cues=preferences.ambience=true;
      const pitches=new Set();
      for(const id in GUARDIANS){
        const offset=notes.length;guardianSound(id,"entry");
        if(notes.length<=offset)return false;
        pitches.add(notes.at(-1))
      }
      return pitches.size===4
    }finally{playTone=original;audioUnlocked=unlock;sfxMuted=muted;Object.assign(preferences,old)}
  },
  makeBoss, wardenAttack, wardenPose, cinematicReplay, cinematicPause,
  probeWardenAudio(){
    const original=playTone,unlock=audioUnlocked,muted=sfxMuted,old={...preferences};
    let played=0;
    try{
      playTone=()=>played++;
      for(const [open,mute,cues,ambience] of [[false,false,true,true],[true,true,true,true],[true,false,false,false]]){
        audioUnlocked=open;sfxMuted=mute;Object.assign(preferences,{cues,ambience});
        wardenSound("breathe");wardenSound("drop");
      }
      const quiet=played;
      preferences.cues=preferences.ambience=true;
      for(const key of Object.keys(WARD_NOTES))wardenSound(key);
      return quiet===0&&played>20;
    }finally{playTone=original;audioUnlocked=unlock;sfxMuted=muted;Object.assign(preferences,old)}
  },
  wardenSheet(){return ANIM[WARDEN]},
  wardenRendered(e){
    const original=ctx.drawImage;let seen=false;
    ctx.drawImage=function(img,...args){seen ||= img===ANIM[WARDEN].img;return original.call(this,img,...args)};
    try{drawEnemy(e,0,0);return seen&&BOSS_RENDERERS[WARDEN]===drawVoidWarden}
    finally{delete ctx.drawImage}
  },
  UNQUIET, veiled, enchNearest, unquietBook, unquietRoll, unquietWave, RNG, hashSeed,
  draw, openStats, closeStats, detonate:unquietDetonate, events:WORLD_EVENT_DEFS, worldEventSpawnEnemies, worldEventAliveCount,
  clearDiscoveries(){for(const k in UNQUIET)delete STATS["seen_"+k]},
  sheetsReady(){return Object.keys(UNQUIET).every(k=>animOn(k))},
  inspectSheets(){
    const cv=document.createElement("canvas");cv.width=64;cv.height=56;
    const g=cv.getContext("2d",{willReadFrequently:true});
    return Object.keys(UNQUIET).map(k=>{
      const {img,m}=ANIM[k];
      const rows=Object.keys(m).filter(a=>a!=="death").map(row=>{
        const frames=new Set();
        for(const [x,y,w,h] of m[row]){
          g.clearRect(0,0,64,56);g.drawImage(img,x,y,w,h,0,0,w,h);
          const rgba=g.getImageData(0,0,w,h).data;
          let n=0;
          for(let i=0;i<w*h;i++)if(rgba[i*4+3]){
            if(i%w===0||i%w===w-1||i<w||i>=w*(h-1))throw Error("edge "+k+" "+row+" "+x+" "+i);
            n++;
          }
          if(n<100)throw Error("empty "+row);
          frames.add(cv.toDataURL());
        }
        return frames.size;
      });
      return [k,rows];
    });
  },
  special(kind,dx,dy=0){
    const p=game.player,d=game.dungeon,e=makeEnemy(kind,0,0,game.floor,d.rng);
    e.x=p.x+dx;e.y=p.y+dy;e.attackCd=0;
    d.enemies.push(e);updateFov();return e;
  },
  get game(){return game},
  get gameOver(){return gameOver},
  openGear, openShop, openInventory, openPreferences, openFloorMap, markFloor, togglePause, storyQuest, updateHUD,
  applyDebuff, emApplyDot, vdApply, fzApply, debuffTick,
  get paused(){return paused},
  ticked(effect){return tickTimes.has(effect)},
  probeOfflineAudio(){
    const mute=sfxMuted,unlock=audioUnlocked,online=preferences.recordings;
    const initial=spatialActiveSources.size,counts=[];
    try{
      preferences.recordings=false;
      for(const [locked,muted] of [[true,false],[false,true],[false,false],[false,false]]){
        audioUnlocked=!locked;sfxMuted=muted;
        playPlayerSpatialSfx("arrowHit");
        counts.push(spatialActiveSources.size-initial);
      }
      return counts;
    }finally{sfxMuted=mute;audioUnlocked=unlock;preferences.recordings=online}
  },
  checkLevelUp,
  previewFrames(){
    openClassSelect();
    const proto=CanvasRenderingContext2D.prototype,original=proto.drawImage;
    let count=0;
    proto.drawImage=function(image,sx,sy,sw,sh,x,y,w,h){
      const cv=this.canvas;
      if(cv.classList.contains("cs-walk")){
        if(x<=0||y<=0||x+w>=cv.width||y+h>=cv.height)throw new Error("Cropped preview "+cv.closest(".cs-card").dataset.class);
        count++;
      }
      return original.apply(this,arguments);
    };
    try{
      for(const height of [88,148,190]){
        for(const stage of document.querySelectorAll(".cs-stage"))stage.style.height=height+"px";
        for(let dir=0;dir<4;dir++)for(let i=0;i<4;i++)drawClassPreviews(dir*1500+i*125);
      }
      return count;
    }finally{
      proto.drawImage=original;
      for(const stage of document.querySelectorAll(".cs-stage"))stage.style.removeProperty("height");
      csCancel();
    }
  },
  swingOrigins(){
    const origins=[],oldArc=ctx.arc;
    ctx.arc=function(...args){
      // The swing is the only circular path larger than the player sprite.
      if(args[2]>15){
        const {e,f}=this.getTransform();
        origins.push([e,f]);
      }
      return oldArc.apply(this,args);
    };
    try{drawPlayer(game.player,0,0);return origins}
    finally{ctx.arc=oldArc}
  },
  probeEdges(){
    const p=game.player,list=conditions(p);
    ctx.clearRect(0,0,CW,CH);
    drawConditions(p,list,performance.now());
    const alpha=(x,y)=>ctx.getImageData(x,y,1,1).data[3];
    return {keys:list.map(c=>c.kind),alpha:alpha(CW/2,0),center:alpha(CW/2,CH/2)};
  },
  artSource(key){return ABYSSAL_ART[key]},
  async decodeArt(){
    const notes={count:0,bytes:0,pixels:0,invalid:[]};
    for(const [key,src] of Object.entries(ABYSSAL_ART)){
      const img=new Image();img.src=src;
      try{
        await img.decode();
        if(!src.startsWith("data:image/png;base64,")||!img.naturalHeight||!img.naturalWidth||img.naturalWidth>180||img.naturalHeight>70)notes.invalid.push(key);
        const sample=document.createElement("canvas");
        sample.width=img.naturalWidth;sample.height=img.naturalHeight;
        const paint=sample.getContext("2d");
        paint.drawImage(img,0,0);
        const data=paint.getImageData(0,0,sample.width,sample.height).data;
        let transparent=false,painted=false;
        for(let i=3;i<data.length && !(transparent&&painted);i+=4){
          transparent ||= data[i]===0;
          painted ||= data[i]>0;
        }
        if(!transparent||!painted)notes.invalid.push(key+" alpha");
        notes.count++;
        notes.bytes+=src.length;
        notes.pixels+=sample.width*sample.height;
      }catch{notes.invalid.push(key)}
    }
    return notes;
  },
  async wardFrame(seconds){
    await LYSA_SHEET.decode();
    const proto=CanvasRenderingContext2D.prototype,old=proto.drawImage,time=lysaTime;
    let result=null;
    try{
      lysaTime=seconds;
      proto.drawImage=function(image,x,y,...rest){
        if(image===LYSA_SHEET)result=[x/32,y/44,this.getTransform().a<0];
        return old.apply(this,arguments);
      };
      updateFov();draw();
      return result;
    }finally{proto.drawImage=old;lysaTime=time}
  },
  async drawArtFrame(){
    updateFov();draw();
    await Promise.all([...ART_DECODED.values()].map(img=>img.decode()));
    const originals=CanvasRenderingContext2D.prototype;
    const drawImage=originals.drawImage,used=new Set();
    const keys=new Map(Object.entries(ABYSSAL_ART).map(([key,src])=>[src,key]));
    originals.drawImage=function(source,...args){
      const key=keys.get(source.src);
      if(key)used.add(key);
      return drawImage.call(this,source,...args);
    };
    try{draw();return [...used]}
    finally{originals.drawImage=drawImage}
  },

  fight(id="vanguard"){
    selectedClassId=id;hideTitle();newRun();closeModal();
    recalcMods(game.player);
    const d=game.dungeon,p=game.player;
    d.grid=Array.from({length:MH},()=>Array(MW).fill(1));
    d.enemies=[];d.chests=[];d.traps=[];d.projectiles=[];d.gates=[];d.items=[];
    d.decorSolid=new Set();d.liftSigil=null;d.npcs=[];d.veins=[];d.pillars=[];d.library=null;d.worldEvent=null;
    p.x=252;p.y=252;p.faceX=1;p.faceY=0;
  },
  startStory(){selectedClassId="vanguard";hideTitle();newRun()},
  interactTarget, generateFloor, storyJournal, factionJournal, factionRank, shopPrice, cinematicArchive,
  isBossFightActive, openSkillTree, tryOpenChest, openChest, drinkPotion,
  meleeCue(enemy){
    const counts={arcs:0,lines:0},oldArc=ctx.arc,oldLine=ctx.lineTo;
    ctx.arc=function(...args){counts.arcs++;return oldArc.apply(this,args)};
    ctx.lineTo=function(...args){counts.lines++;return oldLine.apply(this,args)};
    try{drawEnemy(enemy,0,0);return counts}
    finally{ctx.arc=oldArc;ctx.lineTo=oldLine}
  },
  depthsPostGame, evaluateDepthsEndings, collectRelic, updateVoidWarden, resolveWardenCast, lineOfSight, showTitle, tsAct, csStart,
  buildRunConfig, newRun, runHistory, runRule, runVision, runSiteAction, runTakeRemnant, runBossPressure, runUpdate, runCustom, runInteract, runEnemyStep,
  runExampleEnemy(){return makeEnemy("skeleton",0,0,1,RNG(5))},
  equipRevival(){const p=game.player;p.gear.chest={slot:"chest",tier:0,affixes:[]};enchListFor("armour","chest",p).push("unbreakableWill")},
  openTW, lineInspect, wsToggleBay, wsRecall, wsDeal, wsState, storyBeforeDescent, storyRecord, whispersVerdict,
  cinematicTick, showBossReveal, BOSS_STORY, CINE_BOSS, DEPTHS_ENDINGS, STORY_ENDINGS, ENDING_PLATES,
  get scene(){return CINEMA.current},
  get camera(){return cinematicFrame(viewCamera(game.player,0,0))},
  cinematicStep(seconds){cinematicTick(seconds);draw()},
  probeCinematicAudio(){
    const oldTone=playTone,oldMute=sfxMuted,oldUnlock=audioUnlocked;
    let played=0;
    try{
      playTone=()=>played++;
      audioUnlocked=false;sfxMuted=false;cinematicAudio(100,"dust",true);const locked=played;
      audioUnlocked=true;sfxMuted=true;cinematicAudio(100,"dust",true);const muted=played;
      sfxMuted=false;cinematicAudio(100,"dust",true);
      return [locked,muted,played];
    }finally{playTone=oldTone;sfxMuted=oldMute;audioUnlocked=oldUnlock}
  },
  nightFrames(){
    const original=ctx.drawImage,opacity=[];
    ctx.drawImage=function(img,...args){
      if(img===ANIM.class_rogue.img)opacity.push(this.globalAlpha);
      return original.call(this,img,...args);
    };
    try{drawPlayer(game.player,0,0);return opacity}finally{delete ctx.drawImage}
  },
  target(dx,dy=0,kind="skeleton"){
    const p=game.player,d=game.dungeon,e=makeEnemy(kind,0,0,1,d.rng);
    e.x=p.x+dx;e.y=p.y+dy;e.hp=e.maxHp=100;e.speed=0;e.attackCd=20;
    d.enemies.push(e);return e;
  },
  step(n=1){for(let i=0;i<n;i++)update(FRAME_STEP)},
  riftPoint,riftStride,moveEntity,ascRestore,respecClassTree,ascCast,ascTick,strideSpeed,attackRecovery,classTreeSpent,
  attack, dash, activateClassAbility, v18ActivateUltimate, addDot, hurtPlayer, damageEnemy,
  advanceProjectile, weaponDamageFor, strike, recalcMods, saveRun, loadRun, closeModal, loadFloor, collectItems, pickUpItem, useLiftSigil,
};
`;

it("boots the game and verifies combat and narrative in Chromium", { timeout: 150000 }, async t => {
  const html = await readFile(gameFile, "utf8");
  const startup = "showTitle();requestAnimationFrame(frame);";
  assert.ok(html.includes(startup));
  const instrumented = html.replace(startup, fixture);
  const server = createServer((request, response) => {
    if (request.url === "/favicon.ico") {
      response.writeHead(204).end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(request.url === "/fixture" ? instrumented : html);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}`;
  const directory = await mkdtemp(join(tmpdir(), "abyssal-combat-"));
  const { browser, tab, events } = await openBrowser(directory);
  const closed = new Promise(resolve => browser.once("close", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    browser.kill();
    await closed;
    await rm(directory, { recursive: true, force: true });
  });

  const page = await tab();
  await page("Runtime.enable");
  const navigation = await page("Page.navigate", { url });
  assert.equal(navigation.errorText, undefined);
  try {
    await waitFor(page, '!!document.querySelector("#titleScreen.show")');
  } catch (error) {
    const details = await evaluate(page, '({ location:location.href, title:document.title, state:document.readyState })');
    throw new Error(JSON.stringify({ details, exceptions: events.filter(e => e.method === "Runtime.exceptionThrown") }), { cause: error });
  }
  await evaluate(page, 'Array.from(document.querySelectorAll("#titleScreen button")).find(b => b.textContent.includes("Start New Run")).click()');
  await waitFor(page, '!!document.querySelector("#csStart")');
  await evaluate(page, 'document.querySelector("#csStart").click();document.querySelector("#runConfigureReview").click();document.querySelector("#runConfigureStart").click()');
  await waitFor(page, 'document.querySelector("#floorLabel").textContent.includes("Floor 1") && document.querySelector("#modalTitle").textContent.includes("The First Burial")');
  await evaluate(page, 'while (document.querySelector("#modal.cine-floor.show")) document.querySelector("#modalActions button.primary").click()');
  await evaluate(page, 'window.dispatchEvent(new KeyboardEvent("keydown",{code:"Space"}));window.dispatchEvent(new KeyboardEvent("keyup",{code:"Space"}))');
  await waitFor(page, 'JSON.parse(localStorage.getItem("abyssalStats") || "{}").attacks >= 1');

  await page("Page.navigate", { url: url + "/fixture" });
  await waitFor(page, "!!window.combatTest");

  async function scenario(name, body, classId = "vanguard") {
    await t.test(name, async () => {
      const result = await evaluate(page, `(()=>{
        const c=window.combatTest;
        c.fight(${JSON.stringify(classId)});
        const { player:p, dungeon:d }=c.game;
        const check=(ok,message)=>{if(!ok)throw new Error(message)};
        const near=(a,b)=>Math.abs(a-b)<.001;
        const shot=(x,y,overrides={})=>({x,y,vx:600,vy:0,damage:20,life:1,owner:"player",wid:"sword",...overrides});
        const random=Math.random;Math.random=()=>.99;
        try {
          ${body}
          return true;
        } finally {Math.random=random}
      })()`);
      assert.equal(result, true);
    });
  }

  await waitFor(page, "combatTest.sheetsReady() && !!combatTest.wardenSheet()");
  await waitFor(page, "combatTest.legendsReady()");
  const legends = [
    ["emberbrand","vanguard",60,.46,56,14,3,"burn"],
    ["glacial","vanguard",72,.62,54,16,1],
    ["stormcaller","arcanist",44,.40,360,15,1],
    ["voidreaper","vanguard",64,.55,60,17,1],
    ["bloodfang","rogue",26,.20,40,13,5,"bleed"],
    ["sunhammer","vanguard",110,.95,50,18,1],
    ["soulreaper","arcanist",48,.52,330,16,1],
    ["viperspear","rogue",50,.42,80,15,1,"poison"],
    ["runicSword","vanguard",66,.42,56,16,3,"curse"],
    ["arcusCaeli","ranger",65,.34,360,16,2,"curse"]
  ];
  for(const [i,entry] of legends.entries()){
    await scenario(`${entry[0]} art, release, passive, awakening, Ultimate and reload`, `
      const [id,cls,dmg,interval,reach,cd,hits,dot]=${JSON.stringify(entry)};
      const w=c.WEAPONS[id],u=c.V18_ULTS[id],meta=c.ARSENAL.rows[id],icon=c.SPR[c.WSPR[id]];
      check(w.damage===dmg&&w.cooldown===interval&&w.reach===reach&&u.cd===cd,"original balance");
      check(icon.naturalWidth===128&&icon.naturalHeight===128&&meta.y===${i}*180,"correct art");
      c.giveWeapon(id,false);c.switchWeapon(2);
      const item=c.invBuild().find(x=>x.name===w.name);
      check(item.img===icon.src&&item.desc.includes(u.name)&&item.desc.includes(w.desc),"inventory");
      check(!c.v18ActivateUltimate()&&!c.v18Awaken(id),"locked");
      const idle=c.legendFrame();check(idle.held[0]<4&&idle.held[1]===meta.y,"held idle");
      check(document.querySelector("#armR").textContent.includes("Locked"),"locked control");
      const angle=${i}*Math.PI/4,dx=Math.cos(angle),dy=Math.sin(angle);
      Object.assign(p,{faceX:dx,faceY:dy,aimX:dx,aimY:dy,hp:p.maxHp-45});
      const foe=r=>{const e=c.target(r*dx,r*dy);e.hp=e.maxHp=5000;return e};
      const e=foe(w.projectile?44:32),other=foe(70),start=p.hp;
      if(id==="viperspear")d.enemies.pop();
      if(dot==="curse")Math.random=()=>.01;
      c.attack();
      check(near(p.attackAimAngle,Math.atan2(dy,dx)),"aim");
      const ticks=Math.ceil(p.pendingWeaponAttack.t*60-1e-7);
      c.step(ticks-1);
      const windup=c.legendFrame().held;
      check(windup[0]>=4&&windup[0]<10&&e.hp===5000&&!d.projectiles.length,"windup before damage");
      c.step();
      const release=c.legendFrame();
      check(release.held[0]>=10&&!p.pendingWeaponAttack&&p.attackAnim>0,"release at hit");
      if(w.projectile){
        check(d.projectiles.length===1&&release.shot[1]===meta.missile,"one weapon projectile");
        const pr=d.projectiles[0];
        check(near(pr.vx*dy,pr.vy*dx)&&pr.vx*dx+pr.vy*dy>0,"launch angle");
        if(id==="arcusCaeli")check(pr.pierceShot,"pierce proc");
        c.step(10)
      }
      const fx=d.armFx.filter(x=>x.id===id);
      check(e.hp<5000&&fx.filter(x=>x.kind==="impact"&&Math.hypot(x.x-p.x,x.y-p.y)<50).length===1,"one direct impact");
      if(dot)check(e.dots?.some(x=>x.id===dot&&x.t>0),"status "+dot);
      if(id==="glacial")check(e.slowT>0&&e.armFrost>0,"frost");
      if(id==="sunhammer")check(e.stunT>0&&Math.hypot(e.x-p.x,e.y-p.y)>32,"stun and knockback");
      if(id==="voidreaper")check(p.hp===start+Math.round((5000-e.hp)*.08)&&fx.some(x=>x.kind==="heal"),"life return");
      if(id==="stormcaller")check(other.hp<5000&&fx.some(x=>x.kind==="bolt"),"chain");
      if(id==="soulreaper"||id==="arcusCaeli")check(other.hp<5000,"piercing hit");
      Math.random=()=>.99;
      c.switchWeapon(1);check(p.weapon!==id&&!c.legendFrame().held,"no stale frame");
      c.switchWeapon(2);check(p.weapon===id&&c.legendFrame().held[1]===meta.y,"switch back");
      p.weaponUpgrades[id]=3;p.emberCores=14;p.amethystRunes=5;
      check(!c.v18Awaken(id)&&p.amethystRunes===5,"insufficient materials");
      p.emberCores++;
      check(c.v18Awaken(id)&&!p.emberCores&&!p.amethystRunes&&c.v18Active(p,id),"forge");
      check(document.querySelector(".ignition")?.textContent.includes(u.name),"awakened art");c.closeModal();
      d.enemies=[];d.projectiles=[];d.armFx=[];p.attackCd=0;p.faceX=1;p.faceY=0;
      const dummy=c.target(50);dummy.hp=dummy.maxHp=5000;
      c.legendFrame();
      check(document.querySelector("#armR").textContent.includes("Ready"),"ready");
      document.querySelector("#armR").click();
      check(near(p.ultCd,cd*Math.max(.55,1-p.mods.abilityCooldown))&&!c.v18ActivateUltimate(),"one cast and cooldown");
      check(c.legendFrame().held[0]===4,"cast pose");
      const impacts=new Set();
      for(let tick=1;tick<=205;tick++){
        c.step();
        for(const event of d.armFx)if(event.kind==="impact")impacts.add(event);
        if(tick%12===0&&tick<96)c.legendFrame()
      }
      check(impacts.size===hits&&dummy.hp<5000,"Ultimate impacts "+impacts.size);
      check(!d.armFx.length&&!d.v18fx.length,"effect cleanup");
      const remaining=p.ultCd;
      c.saveRun();check(c.loadRun(),"load");
      const q=c.game.player;
      check(q.weapon===id&&c.v18Active(q,id)&&near(q.ultCd,remaining),"persisted awakening and cooldown");
      c.closeModal()
    `,entry[1]);
  }

  for(const cls of ["vanguard","rogue","ranger","arcanist"]){
    await scenario(cls+" can switch every legend mid-windup without releasing a stale strike", `
      const base=p.weapon;
      for(const id of Object.keys(c.ARSENAL.rows)){
        p.weapons=[base,id];c.switchWeapon(2);p.attackCd=0;
        check(c.attack()&&p.attackWeaponId===id&&p.pendingWeaponAttack,"prepared "+id);
        check(c.legendFrame().held[1]===c.ARSENAL.rows[id].y,"art "+id);
        c.switchWeapon(1);
        check(!p.pendingWeaponAttack&&!p.attackAnim&&p.weapon===base,"cancel "+id)
      }
      c.step(60);check(!d.projectiles.length,"no stale shot")
    `,cls)
  }
  await scenario("legendary cels are transparent, bounded and unique", `
    const canvas=document.createElement("canvas"),g=canvas.getContext("2d",{willReadFrequently:true});
    const inspect=(img,y,w,h,n,label)=>{
      canvas.width=w*n;canvas.height=h;g.drawImage(img,0,-y);
      const seen=new Set();
      for(let f=0;f<n;f++){
        const pixels=new Uint32Array(g.getImageData(f*w,0,w,h).data.buffer);
        let hash=2166136261,count=0;
        for(let i=0;i<pixels.length;i++){
          const px=pixels[i];
          if(px>>>24){
            count++;
            check(i%w>0&&i%w<w-1&&i>=w&&i<w*(h-1),label+" clipped "+f)
          }
          hash=Math.imul(hash^px,16777619)
        }
        check(count>20&&!seen.has(hash),label+" empty or repeated "+f);seen.add(hash)
      }
    };
    const a=c.ARSENAL;
    for(const [id,row] of Object.entries(a.rows)){
      inspect(c.SPR[c.WSPR[id]],0,128,128,1,id+" icon");
      inspect(c.SPR.legendHeld,row.y,a.w,a.h,a.count,id+" pose");
      if(row.missile!=null)inspect(c.SPR.legendShots,row.missile,40,40,4,id+" shot")
    }
  `);
  await page("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  try {
    await scenario("reduced motion retains projectiles, R and crowded Warden warnings", `
      c.game.floor=25;
      const boss=c.makeBoss(6,10,25);boss.alert=true;d.enemies.push(boss);
      for(let n=0;n<28;n++)c.target(70+n%6*17,60-Math.floor(n/6)*27);
      c.giveWeapon("stormcaller",false);c.switchWeapon(2);
      p.weaponUpgrades.stormcaller=3;p.ultAwakened={stormcaller:true};
      c.attack();c.step(Math.ceil(p.pendingWeaponAttack.t*60-1e-7));
      check(c.legendFrame().shot?.[0]===0,"visible bolt");
      c.step(24);p.attackCd=0;
      window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyR"}));
      window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyR"}));
      check(p.ultCd>0,"keyboard");
      c.step(33);
      boss.wardCast=null;boss.wardTurn=1;c.wardenAttack(boss,p,d,2,96);
      check(boss.wardCast&&d.v18fx.length,"overlapping effects");
      check(c.legendFrame().held[0]===10,"reduced release");
      check(d.armFx.length<=56,"bounded feedback")
    `,"arcanist");
  } finally {
    await page("Emulation.setEmulatedMedia",{features:[]});
  }

  await waitFor(page,"Object.keys(combatTest.GUARDIANS).every(k=>combatTest.ANIM[k]&&combatTest.SPR['hall-'+k])");
  await scenario("guardian atlases have bounded, independently animated poses and dedicated renderers", `
    for(const floor of [5,10,15,20]){
      c.game.floor=floor;
      const e=c.makeBoss(14,10,floor),id=e.bossId,{img,m}=c.ANIM[id];
      check(c.guardianRendered(e),id+" renderer");
      const atlas=document.createElement("canvas");atlas.width=img.width;atlas.height=img.height;
      const g=atlas.getContext("2d",{willReadFrequently:true});g.drawImage(img,0,0);
      const pixels=new Uint32Array(g.getImageData(0,0,img.width,img.height).data.buffer);
      const actions=["idle","walk","hurt",...c.GUARDIANS[id].attacks];
      for(const key of ["entry","shift","death",...actions.flatMap(k=>[k+1,k+2])]){
        const hashes=new Set();
        check(m[key]?.length>=5,id+" "+key);
        for(const [x,y,w,h,ax,ay] of m[key]){
          check(x>=1&&y>=1&&x+w<img.width&&y+h<img.height&&ax>0&&ax<w&&ay>0,id+" "+key+" bounds");
          let hash=0,count=0;
          for(let j=-1;j<=h;j++)for(let i=-1;i<=w;i++){
            const pixel=pixels[(y+j)*img.width+x+i];
            if(pixel>>>24){
              check(i>=0&&j>=0&&i<w&&j<h,key+" gutter");
              count++;hash=Math.imul(hash^pixel,16777619);
            }
          }
          check(count>800,key+" silhouette");hashes.add(hash);
        }
        check(hashes.size>=m[key].length*.85,id+" "+key+" repeated frames");
      }
      c.guardianTick(e,.1);check(c.guardianPose(e).clip==="idle1",id+" idle");
      e.x+=7;c.guardianTick(e,.1);check(c.guardianPose(e).clip==="walk1",id+" movement");
      e.hit=.13;check(c.guardianPose(e).clip==="hurt1",id+" recoil");
    }
    check(c.guardianAudio(),"mute, ambience, cues and guardian pitches");
  `);

  const guardianFight=`
    function boss(n,second=false){
      c.game.floor=n;const e=c.makeBoss(14,10,n);
      Object.assign(e,{alert:true,gap:20,phase2:second,mode:"",phase:second?2:1});
      d.enemies=[e];d.pillars=[];
      Object.assign(p,{x:e.x-90,y:e.y,hp:900,maxHp:900,invuln:0,slow:0});
      return e
    }
    function advance(e,n){
      for(let j=0;j<n;j++){
        c.BOSS_AI_HANDLERS[e.bossId](e,p,d,1/60,false,Math.hypot(p.x-e.x,p.y-e.y));
        c.guardianTick(e,1/60)
      }
    }
    function release(e,k,n){
      advance(e,n-2);
      const pre=c.guardianPose(e);
      check(pre.clip===k&&pre.frame>=c.BOSS_SPRITE_SHEETS[e.bossId].wind-3&&pre.frame<c.BOSS_SPRITE_SHEETS[e.bossId].wind&&p.hp===900,k+" safe windup "+JSON.stringify(pre));
      for(let j=0;j<3&&!c.guardianView(e).impact;j++)advance(e,1);
      const hit=c.guardianPose(e);
      check(hit.clip===k&&hit.frame===c.BOSS_SPRITE_SHEETS[e.bossId].wind,k+" release "+JSON.stringify(hit))
    }
  `;
  await scenario("Regent cleave, evade, grave eruption and single summon",guardianFight+`
    let e=boss(5);c.beginBoneCleave(e,p);release(e,"cleave1",39);
    check(p.hp<900,"cleave connects");let hp=p.hp;p.invuln=0;advance(e,12);check(p.hp===hp,"no repeat");
    e=boss(5);c.beginBoneCleave(e,p);p.x=e.x+70;release(e,"cleave1",39);check(p.hp===900,"escaped arc");
    c.beginGraveBurst(e,p,d);release(e,"grave1",54);
    check(e.graveZones.every(z=>z.erupted),"grave eruption");
    e.hp=e.maxHp*.4;advance(e,3);const count=d.enemies.length;
    advance(e,55);check(count>1&&d.enemies.length===count&&e.phase2,"one summon");
  `);
  await scenario("Matriarch volley, delayed spores, root, bloom and contact pulse",guardianFight+`
    for(const z of [1,2]){
      let e=boss(10,z===2);c.mmBegin(e,p,d,"volley");release(e,"volley"+z,z===1?48:41);
      check(e.shots.length+e.pending.length===(z===1?5:7)&&e.pending.length===(z===1?0:3),"spore count");
      // Random floor entrances exclude nearby snare targets. Keep them outside the test arena.
      d.start=d.spawn=d.exit={x:2,y:2};
      e=boss(10,z===2);check(c.mmBegin(e,p,d,"snare"),"snare");release(e,"snare"+z,54);
      advance(e,2);check(e.zones[0].erupted&&p.slow>0,"root applies slow");
      e=boss(10,z===2);check(c.mmBegin(e,p,d,"bloom"),"bloom");release(e,"bloom"+z,72);
      check(e.clouds.length===2,"two clouds");
      e=boss(10,z===2);p.x=e.x-16;release(e,"pulse"+z,24);check(e.contactCd>1&&p.hp<900,"pulse");
    }
  `);
  await scenario("Colossus punch boundaries, double slam, shockwaves and cracks",guardianFight+`
    let e=boss(15);p.x=e.x-65;c.cinderBegin(e,p,d,"fist");release(e,"punch1",44);
    check(p.hp<900,"punch");const hp=p.hp;p.invuln=0;advance(e,17);check(p.hp===hp,"single strike");
    e=boss(15);c.cinderBegin(e,p,d,"fist");p.y+=65;release(e,"punch1",44);check(p.hp===900,"sidestep");
    e=boss(15,true);c.cinderBegin(e,p,d,"fist");
    const chain=[];
    for(let i=0;i<190;i++){
      advance(e,1);
      const pose=c.guardianPose(e);
      if(pose.frame===c.BOSS_SPRITE_SHEETS[e.bossId].wind&&chain.at(-1)?.[0]!==e.stage)chain.push([e.stage,pose.clip])
    }
    check(chain.map(row=>row[1]).join()==="punch2,punch2,slam2","combo "+JSON.stringify(chain));
    for(const z of [1,2]){
      e=boss(15,z===2);c.cinderBegin(e,p,d,"stomp");release(e,"stomp"+z,z===1?48:47);
      check(e.waves.length===z&&(z===1||e.waves[1].delay>0),"stomp waves");
      e=boss(15,z===2);check(c.cinderBegin(e,p,d,"fissure"),"fissure layout");release(e,"fissure"+z,26);
      check(e.cracks.length===1&&e.cracks[0].age<e.cracks[0].warn,"crack warning");advance(e,210);
      check(!e.cracks.length,"cracks expire");
    }
  `);
  await scenario("Sovereign staggered volleys, permafrost slow, prison spacing, ejection and thaw",guardianFight+`
    for(const z of [1,2]){
      let e=boss(20,z===2);c.sovBegin(e,p,d,"volley");release(e,"volley"+z,z===1?57:60);
      check(e.pending.length+e.shots.length===(z===1?6:4),"first volley");
      if(z===2){advance(e,32);check(!e.fired2,"no early volley");advance(e,2);check(e.fired2&&e.pending.length>0,"delayed volley")}
      e=boss(20,z===2);c.sovBegin(e,p,d,"wave");release(e,"wave"+z,54);
      check(e.waves.length===z&&(z===1||e.waves[1].delay>0),"delayed wave");advance(e,42);
      check(p.slow>0&&p.hp<900,"chill");
      e=boss(20,z===2);p.x=e.x-146;check(c.sovBegin(e,p,d,"prison"),"prison layout");
      const marks=e.markers.slice();
      check(marks.every((m,i)=>marks.slice(i+1).every(q=>Math.hypot(q.x-m.x,q.y-m.y)>=112)),"space to evade");
      release(e,"prison"+z,66);
      check(d.pillars.length===(z===1?marks.length:1)&&c.canOccupy(p.x,p.y,7),"solid pillar and ejection");
      advance(e,60);check(d.pillars.length===marks.length,"all pillars");advance(e,280);check(!d.pillars.length,"thaw");
    }
  `);
  for(const id of ["vanguard","ranger","arcanist","rogue"]){
    await scenario("guardian rewards survive reload once for "+id,`
      for(const n of [5,10,15,20]){
        c.loadFloor(n);c.closeModal();
        const e=c.game.dungeon.enemies.find(e=>e.boss),key=e.bossId;
        c.damageEnemy(e,1e6);c.closeModal();
        const box=()=>c.game.dungeon.chests.filter(q=>q.bossId===key&&!q.opened);
        check(box().length===1&&c.loadRun(),"save "+key);c.closeModal();
        check(box().length===1&&!c.game.dungeon.enemies.some(q=>q.boss),"restore chest "+key);
        c.openChest(box()[0]);c.closeModal();c.saveRun();check(c.loadRun(),"reopen "+key);c.closeModal();
        check(c.getBossProgress(key,n).chestOpened&&!box().length,"no duplicate "+key)
      }
    `,id)
  }
  await scenario("all four guardians retain difficulty scaling and New Game Plus",`
    const floors=[5,10,15,20],base=floors.map(n=>c.makeBoss(14,10,n));
    for(const [difficulty,hp,damage] of [["story",.85,.75],["adventurer",1,1],["veteran",1.4,1.35],["nightmare",1.9,1.7],["abyssal",2.5,2]]){
      c.newRun(c.buildRunConfig({difficulty},123));c.closeModal();
      floors.forEach((n,i)=>{
        c.game.floor=n;const e=c.makeBoss(14,10,n);
        check(e.hp===Math.round(base[i].hp*hp)&&e.damage===Math.round(base[i].damage*damage),difficulty+" "+n);
        const old={...e};c.depthsPlusDifficulty({enemies:[e],seed:1});
        check(e.hp===Math.round(old.hp*1.13)&&e.damage===Math.round(old.damage*1.07),"Plus "+n)
      })
    }
  `);
  await page("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  try{
    await scenario("reduced motion holds guardian frames and keeps windup and impact distinct",guardianFight+`
      for(const n of [5,10,15,20]){
        const e=boss(n);c.guardianTick(e,.7);check(c.guardianPose(e).frame===0,"idle");
        c.guardianView(e).change=.9;check(c.guardianPose(e).frame===c.ANIM[e.bossId].m.shift.length-1,"shift")
      }
      const e=boss(5);c.beginBoneCleave(e,p);release(e,"cleave1",39)
    `)
  }finally{await page("Emulation.setEmulatedMedia",{features:[]})}

  await scenario("boss cues stay anchored through releases, cooldowns and delayed waves",guardianFight+`
    let e=boss(5);
    const x=e.x,y=e.y;
    c.beginBoneCleave(e,p);release(e,"cleave1",39);advance(e,4);
    const hit=c.guardianView(e).cleave;
    check(hit.x===x&&hit.y===y&&e.x!==x,"cleave stays at the impact point");
    c.guardianWarnings(d,0,0);
    for(const floor of [10,15,20]){
      e=boss(floor,true);
      const duration=floor===10?.4:.45;
      e.contactT=1;e.contactCd=.7;
      check(!c.contactProgress(e,duration),"cooldown hides contact");
      e.contactCd=duration/2;
      check(near(c.contactProgress(e,duration),.5),"countdown reflects cooldown");
      e.mode="transform";check(!c.contactProgress(e,duration),"no stale contact ring");
      e.mode="";e.contactT=0;
      if(floor===10)c.mmBegin(e,p,d,"volley");
      else if(floor===15)c.cinderBegin(e,p,d,"stomp");
      else c.sovBegin(e,p,d,"wave");
      advance(e,floor===10?43:floor===15?49:56);
      const pending=floor===10?e.pending[0]:e.waves[1];
      check(pending.delay>0,"second attack queued");
      const delay=pending.delay;
      c.guardianWarnings(d,0,0);c.guardianWarnings(d,0,0);
      check(pending.delay===delay,"drawing does not advance a queued effect");
      advance(e,38);c.guardianWarnings(d,0,0);
      check(floor===10?!e.pending.length:pending.delay<=0,"delay expires");
    }
    e=boss(25);p.y+=120;
    c.wardenAttack(e,p,d,1,125);
    const cast=e.wardCast;
    e.wardCast=null;c.resolveWardenCast(e,p,d,cast);
    c.updateVoidWarden(e,p,d,.08,true,125);
    const path=c.wardenWarning(e);
    check(path.length<cast.length&&near(path.x+Math.cos(path.aim)*path.length,cast.x+Math.cos(cast.aim)*cast.length),"remaining charge lane");
    c.drawWardenWarnings(d,0,0);
    e.wardCharge.hit=true;
    check(!c.wardenWarning(e),"spent charge cannot hit twice");
  `);
  await scenario("Colossus fissure warning turns with the release target",guardianFight+`
    const e=boss(15);check(c.cinderBegin(e,p,d,"fissure"),"fissure setup");
    advance(e,19);p.x=e.x+90;advance(e,5);
    check(near(e.aim,0)&&!c.guardianPose(e).flip,"late turn matches the cracks");
    advance(e,2);check(e.cracks[0].paths[0][0].x>e.x,"eruption on the indicated side");
  `);

  await scenario("all bosses settle after movement and hold framing across simulation rates",guardianFight+`
    for(const n of [5,10,15,20,25]){
      const w=n===25,pose=e=>w?c.wardenPose(e):Object.values(c.guardianPose(e));
      const tick=(e,dt)=>w?c.wardMotion(e,dt):c.guardianTick(e,dt);
      const samples=[];
      for(const hz of [30,60,120]){
        const e=boss(n);tick(e,0);
        for(let i=0;i<hz;i++){
          tick(e,1/hz);
          const before=pose(e);
          check(JSON.stringify(before)===JSON.stringify(pose(e)),"rendering cannot advance animation");
          check(c.ANIM[e.bossId].m[before[0]][before[1]],"valid idle cell");
        }
        samples.push(pose(e)[1]);
        e.x+=2;e.wardWalk=true;e.wardStride=2;tick(e,1/60);
        check(pose(e)[0].startsWith("walk"),"begin stride");
        e.wardWalk=false;
        for(let i=0;i<9;i++)tick(e,1/60);
        check(pose(e)[0].startsWith("idle"),"finish stride");
        e.hit=.1;check(pose(e)[0].startsWith("hurt"),"hurt response");
        e.hit=0;check(pose(e)[0].startsWith("idle"),"recovered");
        const stable=c.viewCamera(p,0,0),shaken=c.viewCamera(p,7,-5);
        check(stable.x===shaken.x&&stable.y===shaken.y,"fight camera ignores impact motion");
      }
      check(Math.max(...samples)-Math.min(...samples)<=1,"frame cadence "+n);
    }
  `);
  await scenario("windup, charge and recovery survive hits and facing changes",guardianFight+`
    const e=boss(5);c.guardianTick(e,1/60);c.beginBoneCleave(e,p);advance(e,12);
    const first=c.guardianPose(e);
    p.x=e.x+8;e.hit=.14;advance(e,1);
    check(first.flip&&c.guardianPose(e).flip&&c.guardianPose(e).clip==="cleave1","locked windup");
    advance(e,28);check(c.guardianPose(e).clip==="cleave1","follow-through");
    const knight=boss(25),spec=c.BOSS_SPRITE_SHEETS[knight.bossId];
    knight.hit=.1;
    for(const kind of ["charge","fan","melee","ring","pulse"]){
      knight.wardenPhase=3;
      knight.wardCast={kind,aim:0,duration:1,left:.001};
      check(c.wardenPose(knight)[1]===spec.wind-1,"final windup "+kind);
      knight.wardCast=null;
      if(kind==="charge"){
        const poses=new Set();
        for(let i=0;i<25;i++){
          knight.wardCharge={kind,aim:0,left:.42-i/60};
          poses.add(c.wardenPose(knight)[1])
        }
        check(poses.size===spec.rush,"moving charge poses");
        knight.wardCharge=null
      }
      const expected=spec.wind+(kind==="charge"?spec.rush:0);
      knight.wardFinish={kind,aim:0,left:.41,duration:.41};
      check(c.wardenPose(knight)[1]===expected,"release "+kind);
      knight.wardFinish.left=.001;
      const [key,i]=c.wardenPose(knight);
      check(i===spec.frames[key].length-1,"settled "+kind);
      knight.wardFinish=null;
    }
  `);

  await scenario("the dedicated Warden atlas has a full set of bounded, distinct poses", `
    const e=c.makeBoss(12,12,25);
    check(c.wardenRendered(e),"drawEnemy must use the dedicated atlas");
    const {img,m}=c.wardenSheet();
    const atlas=document.createElement("canvas");atlas.width=img.width;atlas.height=img.height;
    const g=atlas.getContext("2d",{willReadFrequently:true});g.drawImage(img,0,0);
    const pixels=new Uint32Array(g.getImageData(0,0,img.width,img.height).data.buffer);
    for(const phase of [1,2,3])for(const dir of ["down","right","up"]){
      for(const action of ["idle","walk","charge","melee","fan","pulse","ring","hurt"]){
        if(action==="pulse"&&phase<2||action==="ring"&&phase<3)continue;
        check(m[action+"_"+dir+phase]?.length>=4,action+" "+dir+phase);
      }
    }
    for(const name of ["phase2","phase3","death","intro"])check(m[name]?.length>=8,name);
    for(const [name,row] of Object.entries(m)){
      const unique=new Set();
      for(const [x,y,w,h,ax,ay] of row){
        check(x>0&&y>0&&x+w<img.width&&y+h<img.height&&ax>=0&&ax<=w&&ay>0,name+" bounds");
        let hash=0,count=0;
        for(let j=-1;j<=h;j++)for(let i=-1;i<=w;i++){
          const pixel=pixels[(y+j)*atlas.width+x+i];
          if(pixel>>>24){
            check(i>=0&&j>=0&&i<w&&j<h,name+" bleeds into a neighbour");
            count++;hash=Math.imul(hash^pixel,16777619);
          }
        }
        check(count>500,name+" empty");unique.add(hash);
      }
      check(unique.size===row.length,name+" repeated frames");
    }
  `);

  for(const id of ["vanguard","ranger","arcanist","rogue"]){
    await scenario(id+" can counter the Warden and dash out of his locked melee arc", `
      const boss=c.makeBoss(11,10,25);
      boss.alert=true;boss.attackCd=0;boss.wardRecover=.5;d.enemies.push(boss);
      const hp=p.hp;
      c.step();
      check(boss.wardCast?.kind==="melee"&&p.hp===hp,"telegraphed before damage");
      const aim=boss.wardCast.aim;
      c.step(17);p.faceX=0;p.faceY=1;c.dash();c.step(16);
      check(!boss.wardCast&&boss.wardFinish?.aim===aim&&p.hp===hp,"locked swing misses");
      p.x=boss.x-24;p.y=boss.y;p.faceX=1;p.faceY=0;
      c.attack();c.step(13);
      check(boss.hp<boss.maxHp&&!boss.wardCast,"counter during recovery");
    `,id);
  }
  await scenario("charge, fan, and injunction match their warnings and do not stack hits", `
    const e=c.makeBoss(6,10,25);e.alert=true;e.damage=15;d.enemies=[e];
    c.wardenAttack(e,p,d,1,96);
    const charge=e.wardCast;e.wardCast=null;c.resolveWardenCast(e,p,d,charge);
    const hp=p.hp;
    for(let i=0;i<26;i++){p.invuln=0;c.updateVoidWarden(e,p,d,1/60,true,96)}
    check(p.hp===hp-21&&!e.wardCharge&&near(e.x,charge.x+charge.length),"one swept hit");
    e.x=charge.x;
    for(const phase of [1,2,3]){
      e.wardTurn=1;c.wardenAttack(e,p,d,phase,96);
      const cast=e.wardCast;e.wardCast=null;d.projectiles=[];
      c.resolveWardenCast(e,p,d,cast);
      check(d.projectiles.length===5+phase*2&&d.projectiles.every(pr=>pr.wardShard),"fan count");
      p.y+=180;const before=p.hp;
      for(const pr of d.projectiles)c.advanceProjectile(pr,d,p,1);
      check(p.hp===before,"leave the fan");p.y-=180;
    }
    e.wardTurn=0;c.wardenAttack(e,p,d,3,96);
    const ring=e.wardCast;
    for(const dx of [ring.inner-1,ring.outer+1,ring.inner,ring.outer]){
      p.x=e.x+dx;p.invuln=0;const before=p.hp;
      c.resolveWardenCast(e,p,d,ring);
      check((p.hp<before)===(dx>=ring.inner&&dx<=ring.outer),"boundary "+dx);
    }
  `);

  await scenario("every Unquiet atlas has 144 bounded transparent directional cels and distinct poses", `
    const list=c.inspectSheets();
    check(list.length===5,"five sheets");
    for(const [name,rows] of list){
      check(rows.length===24 && rows.every(n=>n>=2),name+" has animation in all rows "+rows);
    }
  `);

  await scenario("archer draws, locks its aim, shoots, retreats and charges every third arrow", `
    const e=c.special("skeletalArcher",132),s=e.special;
    c.step(45);
    check(s.action?.id==="shot"&&!d.projectiles.length,"windup");
    p.y+=36;c.step(38);
    const pr=d.projectiles[0];
    check(pr?.kind==="boneArrow"&&pr.vx<0&&near(pr.vy,0),"arrow locked on the original line");
    d.grid[10][14]=0;
    check(c.advanceProjectile(pr,d,p,1)&&p.hp===p.maxHp,"arrow stops at a wall");
    d.projectiles=[];d.grid[10][14]=1;p.y-=36;
    e.x=p.x+55;
    c.step(31);check(e.x>p.x+55,"backs away during cooldown");
    e.x=p.x+132;e.y=p.y;s.shots=2;e.attackCd=0;c.step(2);
    check(s.action?.id==="charged"&&s.action.wind>1,"charged tell");
    c.step(68);check(d.projectiles[0]?.charged&&d.projectiles[0].damage>e.damage,"charged damage");
    p.invuln=0;c.step(47);check(p.hp<p.maxHp,"player takes the hit");
  `);

  await scenario("bomber has an escape window, blast cover, friendly fire, capped damage and one kill credit", `
    const e=c.special("abyssalBomber",24),s=e.special;
    e.damage=500;
    const friend=c.target(24,24),sheltered=c.target(72);
    d.grid[10][12]=0;
    c.step(62);
    check(!s.action&&e.hp>0,"no spawn detonation");
    c.step(18);
    check(s.action?.id==="fuse"&&s.action.left>1,"clear escape window");
    c.draw();
    const hp=p.hp,kills=p.kills;
    c.step(80);
    check(e.hp===0&&friend.hp===0&&sheltered.hp===100,"blast clips to walls");
    check(p.hp<hp&&hp-p.hp<=Math.ceil(p.maxHp*.42),"damage ceiling");
    check(p.kills===kills+2&&d.enemies.length===1,"two removals");
    const loot=d.items.length;c.detonate(e,d,p);
    check(p.kills===kills+2&&d.items.length===loot,"no replay");
  `);

  await scenario("dodging, stunning and killing during a fuse each prevent a blast hit", `
    const e=c.special("abyssalBomber",24);
    c.step(80);e.stunT=.5;c.step(2);
    check(!e.special.action,"stun cancels");
    c.step(60);check(e.special.action?.id==="fuse","must start over");
    p.x-=85;c.step(90);
    check(!d.enemies.includes(e)&&p.hp===p.maxHp,"escaped");
    const b=c.special("abyssalBomber",24);c.step(84);c.damageEnemy(b,10000);c.step(100);
    check(!b.special.spent&&p.hp===p.maxHp,"dead bomb disarmed");
  `);

  await scenario("assassin evades automatic targeting until hit, warns before cutting, reveals once and dashes on cooldown", `
    const e=c.special("bloodshade",88),s=e.special;
    const ref={x:p.x,y:p.y};
    c.step(18);
    check(e.y!==p.y&&e.x<p.x+88&&c.veiled(e)&&!c.enchNearest(ref,2,200).includes(e),"stealth flank");
    for(let i=0;i<100&&!s.action;i++)c.step();
    check(s.action?.id==="cut"&&s.action.wind>.55&&p.hp===p.maxHp,"first tell");
    c.draw();p.x-=70;c.step(46);
    check(p.hp===p.maxHp,"dodged cut");
    e.x=p.x+24;e.y=p.y;
    const hit=shot(p.x,p.y);
    c.advanceProjectile(hit,d,p,.1);
    check(!c.veiled(e)&&s.reveal>0&&c.enchNearest(ref,2,200).includes(e),"manual hit reveals");
    c.step(15);const t=s.reveal;c.damageEnemy(e,1);
    check(near(s.reveal,t)&&s.dashCd>3,"only one reveal, dash active");
    c.step(62);check(!c.veiled(e)&&s.dashCd>1&&s.reveal===0,"stays visible");
  `);

  await scenario("ironshield uses the impact side, covers a narrow lane, and is vulnerable during bash and recovery", `
    const e=c.special("ironshield",30),s=e.special,ally=c.target(54),off=c.target(54,32);
    s.face=Math.PI;
    check(c.damageEnemy(e,20)===4&&s.block>0,"strong frontal block");
    check(c.damageEnemy(ally,20)===10&&c.damageEnemy(off,20)===20,"ally behind only");
    check(c.damageEnemy(e,20,{dot:true})===20,"status bypass");
    check(c.damageEnemy(e,20,{origin:{x:e.x+10,y:e.y}})===20,"rear vulnerable");
    e.hp=e.maxHp;
    const pr=shot(p.x,p.y,{pierce:true});p.x+=110;
    check(c.advanceProjectile(pr,d,p,.2)&&pr.blockedByShield&&ally.hp===90,"shield catches piercing shot against flight vector");
    p.x-=110;c.step(45);check(s.action?.id==="bash"&&c.damageEnemy(e,20)===20,"windup opening");
    p.y+=55;c.step(53);check(s.recovery>.8&&c.damageEnemy(e,20)===20&&p.hp===p.maxHp,"dodge and punish");
  `);

  await scenario("cleric heal is interruptible, bounded, line-of-sight limited and finite, then switches to bolts", `
    const e=c.special("undeadCleric",120),s=e.special;
    const a=c.target(96),b=c.target(120,48),blocked=c.target(168),other=c.target(96,24,"undeadCleric");
    a.hp=98;b.hp=40;blocked.hp=other.hp=40;
    other.special.charges=0;d.grid[10][16]=0;
    c.step(40);check(s.action?.id==="chant","heal wins over attack");
    c.damageEnemy(e,2);c.step(5);
    check(!s.action&&s.healCd>3&&a.hp===98&&s.charges===2,"interruption");
    s.healCd=0;c.step(80);
    check(a.hp===100&&b.hp===64&&other.hp===40&&blocked.hp===40,"only eligible injured allies");
    check(s.charges===1&&s.healCd>8,"cooldown applied");
    c.step(45);check(b.hp===64,"no repeated heal");
    s.healCd=0;c.step(85);check(s.charges===0&&b.hp===88,"second heal");
    e.attackCd=0;s.healCd=0;c.step(72);
    check(b.hp===88&&d.projectiles.some(pr=>pr.kind==="votive"),"finite heals and fallback attack");
  `);

  await scenario("seeded floor rolls are rare, biome specific, and match actual floor generation and reloads", `
    const types=new Set();let total=0;
    for(let f=1;f<=25;f++)for(let seed=0;seed<400;seed++){
      const k=c.unquietRoll(f,seed);
      if(!k)continue;
      const def=c.UNQUIET[k];
      check(f>=def.min&&f%5!==0&&def.weights[Math.floor((f-1)/5)]>0,"invalid floor");
      check(k===c.unquietRoll(f,seed),"unstable roll");
      total++;types.add(k);
    }
    check(types.size===5&&total>800&&total<1600,"rarity "+total);
    for(const f of [2,7,11,17,23]){
      let seed=1;
      while(!c.unquietRoll(f,c.hashSeed(seed,f)))seed++;
      c.game.runSeed=seed;
      const pity={...c.game.pity},a=c.generateFloor(f);
      c.game.pity=pity;
      const b=c.generateFloor(f),picks=d=>d.enemies.filter(e=>e.special);
      const e=picks(a)[0];
      check(picks(a).length===1&&picks(b).length===1&&e.kind===picks(b)[0].kind&&e.x===picks(b)[0].x&&e.y===picks(b)[0].y,"generation floor "+f+" "+JSON.stringify([picks(a),picks(b)]));
      check(Math.hypot(e.x/24-.5-a.start.x,e.y/24-.5-a.start.y)>=8,"start protected");
    }
  `);

  await scenario("invasion tables preserve ordinary support, wave sizes, elite slots and biome limits", `
    let samples=0,withSpecial=0,rare=0;
    for(const def of c.events){
      const f=def.biome<0?22:def.biome*5+4;
      for(let seed=1;seed<=200;seed++){
        const ev={id:def.id,def,wave:1,rng:c.RNG(seed)};
        const picks=c.unquietWave(ev,f,def.count);
        check(picks.length<def.count&&picks.length===new Set(picks).size,"budget "+def.id);
        for(const kind of picks)check(c.UNQUIET[kind].weights[Math.floor((f-1)/5)],"wrong biome");
        if(picks.length===3){rare++;check(def.id==="starless-tide"&&picks.includes("undeadCleric"),"rare elite composition")}
        if(picks.length)withSpecial++;
        samples++;
      }
    }
    check(withSpecial>samples*.5&&rare>0&&rare<40,"event rarity "+withSpecial+" "+rare);
    c.game.floor=4;
    const ev={def:c.events[0],id:"kings-ledger",x:p.x+72,y:p.y,pool:["skeleton"],wave:1,rng:c.RNG(20)};
    for(const [wave,count] of [[1,2],[2,3]]){
      ev.wave=wave;c.worldEventSpawnEnemies(ev,count,wave===2);
      check(c.worldEventAliveCount(ev)===count&&d.enemies.every(e=>Math.hypot(e.x-p.x,e.y-p.y)>=72),"full safe wave");
      if(wave===2)check(d.enemies[0].special&&d.enemies.at(-1).elite&&!d.enemies.at(-1).special,"final elite");
      for(const e of d.enemies.slice())c.damageEnemy(e,10000);
      check(!c.worldEventAliveCount(ev),"all deaths counted");
    }
  `);

  await scenario("actual Ledger wave transition preserves the elite and pays its reward once", `
    c.game.floor=4;
    c.worldEventStart(c.events.find(d=>d.id==="kings-ledger"),c.RNG(40));
    check(c.activeEvent?.wave===1&&d.enemies.length===2,"two initial attackers");
    for(const e of d.enemies.slice())c.damageEnemy(e,1e4);
    c.step(2);
    check(c.activeEvent?.wave===2&&d.enemies.length===3&&d.enemies.at(-1).elite&&d.enemies.some(e=>e.special),"mixed wave with elite");
    c.draw();
    for(const e of d.enemies.slice())c.damageEnemy(e,1e4);
    const gold=p.gold;
    c.step(2);
    check(!c.activeEvent&&p.gold>gold&&c.game.worldEvents.floors[4].rewardClaimed,"paid");
    const after=p.gold;c.step(30);check(after===p.gold,"no duplicate");
  `);

  await scenario("a generated cleric keeps its injuries and spent heals on Continue, and drops one persistent reward", `
    c.newRun(c.buildRunConfig({},1));c.closeModal();c.loadFloor(7);c.closeModal();
    const find=()=>c.game.dungeon.enemies.find(e=>e.kind==="undeadCleric");
    const e=find();check(e?.special&&e.forgeEntityId,"seed 1 on floor 7");
    e.special.charges=1;e.special.healCd=4;
    c.damageEnemy(e,7);const hp=e.hp;
    c.saveRun();check(c.loadRun(),"continue");c.closeModal();
    const again=find();
    check(again.hp===hp&&again.special.charges===1&&again.special.healCd===4,"persistent budget");
    c.damageEnemy(again,1e5);
    const kills=c.game.player.kills,drops=()=>c.game.dungeon.items.filter(i=>i.runLootId&&i.kind==="gold");
    check(drops().length===1&&c.loadRun(),"one gold drop");c.closeModal();
    check(!find()&&c.game.player.kills===kills&&drops().length===1,"dead cleric stays dead");
    const coin=drops()[0];c.game.player.x=(coin.x+.5)*24;c.game.player.y=(coin.y+.5)*24;c.collectItems();
    check(c.loadRun()&&drops().length===0&&!find(),"no farming by reloading");c.closeModal();
  `);

  await scenario("pursuit detours around a pillar and special enemies inherit the expedition difficulty", `
    const e=c.special("abyssalBomber",120);
    c.step(3);
    d.grid[10][13]=0;
    let detour=false;
    for(let i=0;i<210;i++){
      c.step();
      check(c.canOccupy(e.x,e.y),"solid collision");
      if(Math.abs(e.y-p.y)>16)detour=true;
      if(e.special.action)break;
    }
    check(detour&&e.special.action?.id==="fuse","pursues past cover");
    const base=c.special("ironshield",132);
    c.game.runConfig=c.buildRunConfig({difficulty:"abyssal"},1);
    const scaled=c.special("ironshield",156);
    check(scaled.hp===Math.round(base.hp*2.25)&&scaled.damage===base.damage*2&&scaled.speed>base.speed,"scaled health damage and movement");
  `);

  await scenario("the lifetime Bestiary hides unseen enemies and saves art, counters and kills on discovery", `
    c.clearDiscoveries();
    check(!c.unquietBook().includes("Archer"),"entries hidden");
    const enemies=Object.keys(c.UNQUIET).map((k,i)=>c.special(k,72,i*24));
    c.step(3);
    check(!c.unquietBook().includes("Bloodshade")&&c.unquietBook().includes("Archer"),"veil respects discovery");
    for(const e of enemies)c.damageEnemy(e,1e4);
    c.openStats();
    const book=document.querySelector(".unquiet-book");
    check(book.querySelectorAll("article").length===5&&book.querySelector("span").style.backgroundImage.includes("data:image/png"),"all unlocked with art");
    const saved=JSON.parse(localStorage.abyssalStats);
    for(const k of Object.keys(c.UNQUIET))check(saved["seen_"+k]===1&&saved["kill_"+k]>=1&&book.textContent.includes(c.UNQUIET[k].ability),"persisted "+k);
    c.closeStats();
  `);

  await scenario("condition edges respond to real ticks, stacking, cleanse and expiry without changing combat", `
    c.emApplyDot("bleed",4,2,2);
    c.emApplyDot("burn",4,2,1);
    c.applyDebuff("poison",3,2);
    c.vdApply("curse",2,4);
    c.fzApply(2,1,.3,4);
    const before=JSON.stringify(p);
    const edges=c.probeEdges();
    check(edges.alpha>0 && edges.alpha<120 && edges.center===0,"bounded edges and clear centre");
    check(edges.keys.join()==="bleed,burn,poison,curse,frost,slow","all simultaneous conditions identified");
    check(JSON.stringify(p)===before,"renderer is read-only");
    c.debuffTick(.51);
    check(c.ticked(p.debuffs.bleed)&&c.ticked(p.debuffs.burn),"stack damage pulses");
    c.debuffTick(.5);
    check(c.ticked(p.debuffs.poison)&&c.ticked(p.debuffs.curse),"actual poison and curse ticks");
    c.fzApply(6);c.vdApply("fear",5,4);
    check(c.probeEdges().keys.includes("frozen")&&c.probeEdges().keys.includes("panic"),"loss of control alerts");
    c.drinkPotion();
    check(!p.debuffs.burn&&!p.debuffs.bleed&&!p.debuffs.curse,"potion removes corresponding conditions");
    for(let n=0;n<100;n++)c.debuffTick(.05);
    p.slow=0;
    check(c.probeEdges().alpha===0,"no residual edges");
    p.hp=p.maxHp/4;
    check(c.probeEdges().keys.join()==="low","low health threshold");
    p.hp++;
    check(c.probeEdges().alpha===0,"healing removes warning");
  `);

  await scenario("presentation switches persist, suppress effects and leave condition timers intact", `
    c.applyDebuff("frail",3);
    c.togglePause();c.openPreferences();
    for(const name of ["edges","flashes","shake","weather","cues","ambience"]){
      const b=document.querySelector('[data-setting="'+name+'"]');
      b.click();
      check(b.getAttribute("aria-checked")==="false"&&!JSON.parse(localStorage.abyssalPresentation)[name],"saved "+name);
    }
    const result=c.probeEdges();
    check(!result.alpha&&result.keys.includes("frail")&&p.debuffs.frail.t===3,"edges suppressed without changing timers");
    document.querySelectorAll('[data-setting][aria-checked=false]').forEach(b=>b.click());
    c.closeModal();check(c.paused,"settings preserve manual pause");c.togglePause();
  `);

  await scenario("map limits beacons to explored floor tiles and clears them on descent", `
    d.seen[2][3]=false;
    check(!c.markFloor(3,2),"fog protected");
    d.seen[2][3]=true;d.grid[2][3]=0;
    check(!c.markFloor(3,2),"wall protected");
    d.grid[2][3]=1;
    c.openFloorMap();
    const map=document.querySelector("#atlas"),box=map.getBoundingClientRect();
    map.dispatchEvent(new MouseEvent("click",{clientX:box.left+box.width*3.5/64,clientY:box.top+box.height*2.5/42}));
    check(d.waypoint.x===3&&d.waypoint.y===2,"map coordinate conversion");
    document.querySelectorAll("#modalActions button")[1].click();check(!d.waypoint,"clear");
    c.markFloor(3,2);c.closeModal();c.loadFloor(2);
    check(!c.game.dungeon.waypoint,"floor-local marker");
  `);

  await scenario("pinned quest survives a save, updates and unpins at resolution", `
    c.storyJournal();
    const pin=document.querySelector('[data-track="descent"]');
    pin.click();check(pin.getAttribute("aria-pressed")==="true","pin state");
    c.closeModal();check(c.loadRun()&&c.game.player.trackedQuest==="descent","saved selection");
    const objective=()=>document.querySelector("#logObjective").textContent;
    const start=objective();
    c.storyQuest("descent","active","return");c.updateHUD();
    check(start!==objective()&&objective().includes("◆"),"objective follows quest step");
    c.storyQuest("descent","completed","lift");c.updateHUD();
    check(!c.game.player.trackedQuest&&!objective().includes("◆"),"automatic unpin");
    check(document.querySelector("#logToasts").textContent.includes("Quest complete"),"completion announcement");
  `);

  await scenario("gear swaps keep unique items, upgrades and enchantments through reload", `
    p.gear.chest={slot:"chest",tier:1,affixes:[],upgradeRank:2,enchants:["fortified"]};
    p.gearBag=[{slot:"chest",tier:3,affixes:[],signature:"witnessPlate",enchants:["frostGuardian"],upgradeRank:1}];
    c.recalcMods(p);
    c.openInventory();
    const click=sel=>document.querySelector(sel).click();
    click("[data-filter=Armour]");
    check(document.querySelector(".inv-detail .gear-compare")&&document.querySelector(".inv-detail").textContent.includes("Last Witness Plate"),"compare unique gear");
    click("#invAct");click("#modalActions .good");
    check(p.gear.chest.signature==="witnessPlate"&&p.gear.chest.enchants[0]==="frostGuardian","unique item equipped");
    check(p.gearBag[0].enchants[0]==="fortified"&&p.gearBag[0].upgradeRank===2,"previous equipment intact");
    check(c.loadRun(),"swap saved");
    c.closeModal();c.openGear();
    click("[data-gear-review]");click("#modalActions .good");
    const q=c.game.player;
    check(q.gear.chest.enchants[0]==="fortified"&&q.gearBag[0].signature==="witnessPlate","round trip");
    c.openInventory();const gold=q.gold;
    click("[data-salvage-tier='3']");
    check(q.gold>gold&&!q.gearBag.length&&q.gear.chest.upgradeRank===2,"only unclaimed items salvaged");
    check(document.querySelector("#ppTitle").textContent==="Salvaged","salvage receipt");
    c.closeModal();
  `);

  await scenario("Mira shows affordability, saves purchases and prevents duplicate charges", `
    p.gold=0;c.openShop();
    const buy=id=>document.querySelector('[data-buy="'+id+'"]');
    buy("brassKey").click();
    check(!p.brassKeys&&!p.gold&&document.querySelector("#ppTitle").textContent==="Not enough gold","shortfall");
    c.closeModal();p.gold=500;c.openShop();
    buy("ironSword").click();
    const gold=p.gold;
    check(gold<500&&buy("ironSword").disabled&&+document.querySelector("[data-shop-gold]").textContent===gold,"updated balance and stock");
    buy("ironSword").click();
    check(p.gold===gold&&p.weapons.filter(id=>id==="ironSword").length===1,"no duplicate payment");
    buy("armor").click();const first=buy("armor").textContent;buy("armor").click();
    check(p.armor===6&&first!==buy("armor").textContent,"next price changes");
    c.closeModal();check(c.loadRun()&&c.game.player.gold===p.gold&&c.game.player.armor===6,"purchases saved");
    c.closeModal();
  `);

  await scenario("pack filters preserve item identity, equipment and potion rules", `
    p.weapons.push("ironSword");p.witchPotions={strength:1};
    c.openInventory();
    const tab=name=>document.querySelector('[data-filter="'+name+'"]').click();
    const use=()=>document.querySelector("#invAct").click();
    tab("Weapons");document.querySelector('[data-is="1"]').click();use();
    check(p.weapon==="ironSword","equips selected weapon after filtering");
    tab("Equipped");check(document.querySelectorAll("[data-is]").length===1,"one equipped weapon");
    tab("Supplies");
    const initial=p.potions;use();check(p.potions===initial,"full health protected");
    p.hp-=50;use();check(p.potions===initial-1&&p.potionCd>0&&!c.paused,"heals and resumes");
    c.openInventory();use();check(p.potions===initial-1,"cooldown enforced");
    document.querySelector('[aria-label="Strength Potion"]').click();use();
    check(!p.witchPotions.strength&&p.potBuffs.strength.t>0&&!c.paused,"witch tonic consumed");
  `);

  const ascSetup=`
    const one=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
    const ranks=p.classTrees[p.classId],ids=Object.keys(ranks),a=p.ascension;
    p.classMastery=3;p.skillPoints=18;
    for(const id of ids.slice(0,4))ranks[id]=3;
    const record=c.getBossProgress("mycelium-matriarch",10);
    const defeat=()=>{record.defeated=record.rewardClaimed=true;c.updateHUD()};
    const open=()=>{c.openSkillTree();one("[data-view=asc]").click()};
    function choose(key){
      defeat();open();
      const options=p.classId==="ranger"?"windstalker,wildwarden":p.classId==="rogue"?"reaper,phantom":p.classId==="arcanist"?"astralSeeker,chronomancer":"berserker,warden";
      check(all("[data-choose]").map(b=>b.dataset.choose).join()===options,"class-specific options");
      one("[data-choose="+key+"]").click();one("[data-cancel]").click();
      check(!a.specialization,"cancel");
      one("[data-choose="+key+"]").click();one("[data-confirm]").click();
      check(a.specialization===key&&p.skillPoints===18,"free selection");
      check(all(".sk-node").length===6&&all(".sk-node.locked").length===4,"separate paths");
    }
    function maxTree(){
      one(".sk-node.locked").click();check(p.skillPoints===18,"locked");
      for(const b of all(".sk-node")){
        const sel='[data-node="'+b.dataset.node+'"]';
        const first=one(sel);first.focus();const before=p.skillPoints;
        first.click();first.click();check(p.skillPoints===before-1,"stale button");
        one(sel).click();one(sel).click();one(sel).click()
      }
      check(p.skillPoints===0&&c.classTreeSpent(p)===12&&Object.values(a.tree).every(n=>n===3),"independent ranks");
      c.closeModal()
    }
  `;
  await scenario("Vanguard requires the actual guardian, mastery and original tree investment",ascSetup+`
    c.game.floor=15;open();check(one("[data-choose]").disabled,"floor skip");c.closeModal();
    ranks[ids[3]]=2;defeat();check(!a.unlocked,"11 ranks");
    ranks[ids[3]]=3;p.classMastery=2;c.updateHUD();check(!a.unlocked,"mastery");
    p.classMastery=3;c.updateHUD();check(a.unlocked,"eligible");
    c.saveRun(c.game.pity);check(c.loadRun()&&c.game.player.ascension.unlocked,"unselected restore")
  `);
  await scenario("Floor 10 defeat, schema 11 migration, invalid data and permanent oath after refund",ascSetup+`
    c.loadFloor(10);c.closeModal();
    check(!a.unlocked,"entering is insufficient");
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.boss),1e6);c.closeModal();
    check(a.unlocked&&c.loadRun()&&c.game.player.ascension.unlocked,"record survives load");
    const save=JSON.parse(localStorage.abyssalSave);
    save.v=save.schemaVersion=11;delete save.player.ascension;
    localStorage.abyssalSave=JSON.stringify(save);
    check(c.loadRun()&&!c.game.player.ascension.specialization&&c.classTreeSpent()===12,"old run migrates");
    c.closeModal();open();one("[data-choose=warden]").click();one("[data-confirm]").click();
    one(".sk-node").click();c.closeModal();c.game.player.gold=1000;
    c.respecClassTree();c.closeModal();check(c.loadRun(),"restore after respec");
    const player=c.game.player;
    check(c.classTreeSpent()===0&&player.ascension.specialization==="warden"&&player.ascension.tree.warden_reinforced_aegis===1,"oath retained");
    player.ascension.tree={warden_reinforced_aegis:42,warden_guarded_recovery:3,invented:5};
    player.ascension.cd=500;player.ascension.time=99;player.ascension.state={hp:-3,max:200};
    c.ascRestore(player);
    check(player.ascension.cd===34&&!player.ascension.time&&!player.ascension.tree.invented&&player.ascension.tree.warden_reinforced_aegis===3&&!player.ascension.tree.warden_guarded_recovery,"sanitize");
    player.ascension.specialization="invalid";c.ascRestore(player);
    check(!player.ascension.specialization,"invalid path");
    c.newRun();check(!c.game.player.ascension.specialization&&!c.game.player.ascension.cd,"fresh run");
  `);
  await scenario("Base Rage affects only melee and preserves the original skill and ultimate timers",ascSetup+`
    choose("berserker");
    check(!c.ascCast(),"modal blocks activation");
    c.closeModal();
    const w=c.WEAPONS.sword,base=c.weaponDamageFor("sword"),recovery=c.attackRecovery(p,w);
    p.abilityCd=6;p.ultCd=12;
    check(c.ascCast()&&a.time===8&&a.cd===36&&p.abilityCd===6&&p.ultCd===12,"independent cooldowns");
    const target=c.target(21);c.attack();
    check(target.hp===100-Math.round(1.2*base)&&near(p.attackCd,.82*recovery),"base hit and recovery");
    check(c.hurtPlayer(50,"test")===55,"risk");
    c.openSkillTree();c.step(20);check(a.time===8&&a.cd===36,"tree freezes time");c.closeModal();
    c.ascTick(p,8);check(!a.time&&near(c.attackRecovery(p,w),recovery),"recovery restored");
  `);
  await scenario("Rage spends 18 independent ranks, saves timers and cannot stack",ascSetup+`
    choose("berserker");maxTree();
    const speed=c.strideSpeed(p),recovery=c.attackRecovery(p,c.WEAPONS.sword);
    const key=repeat=>window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyU",repeat}));
    key(true);check(!a.cd,"repeat blocked");key(false);
    check(a.time===11&&a.cd===36&&!c.ascCast(),"single activation");
    check(near(c.strideSpeed(p),1.1*speed)&&near(c.attackRecovery(p,c.WEAPONS.sword),recovery*.73),"tempo");
    const enemy=c.target(24);enemy.hp=enemy.maxHp=10000;
    const splash=c.target(-35);splash.hp=splash.maxHp=10000;
    for(let j=0;j<4;j++){p.attackCd=0;c.attack()}
    check(splash.hp<10000&&a.state.hits===0&&a.state.lock===1.5,"shock once");
    const post=splash.hp;
    for(let j=0;j<4;j++){p.attackCd=0;c.attack()}
    check(post===splash.hp,"proc interval");
    for(let i=0;i<4;i++)c.damageEnemy(c.target(26),5000);
    check(a.time===14&&a.state.extra===3,"kill cap");
    c.togglePause();c.step(20);check(a.time===14&&a.cd===36,"frozen");c.togglePause();
    p.weapon="bow";check(near(c.attackRecovery(p,c.WEAPONS.bow),c.WEAPONS.bow.cooldown),"bow unaffected");
    c.saveRun(c.game.pity);check(c.loadRun(),"reload");
    const saved=c.game.player.ascension;
    check(saved.time===14&&saved.cd===36&&saved.state.extra===3&&Object.values(saved.tree).every(n=>n===3),"rage restored");
    c.loadFloor(2);check(!saved.time&&saved.cd===36,"no carryover effect");
    window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyU"}));
  `);
  await scenario("Aegis mitigates, restores a partial barrier, and breaks only once",ascSetup+`
    choose("warden");c.closeModal();
    p.weapon="bow";check(!c.ascCast()&&!a.cd,"melee only");p.weapon="sword";
    check(c.ascCast()&&a.time===7&&a.cd===34&&a.state.hp===120,"base");
    const hp=p.hp;c.hurtPlayer(40,"test");check(p.hp===hp&&a.state.hp===80,"shield");
    const foe=c.target(36);foe.hp=foe.maxHp=1000;
    p.invuln=0;c.hurtPlayer(90,"test");
    check(p.hp===hp-10&&!a.time&&foe.hp===1000-Math.round(c.weaponDamageFor("sword")*1.4)&&foe.stunT===.8,"break and overflow");
    const after=foe.hp;c.ascTick(p,8);check(foe.hp===after,"no second pulse");
    a.cd=0;c.ascCast();p.invuln=0;c.hurtPlayer(20,"test");
    c.saveRun(c.game.pity);c.loadRun();check(c.game.player.ascension.state.hp===100,"partial restore")
  `);
  await scenario("Fortress heals only on qualifying expiry and slows bosses without stunning",ascSetup+`
    choose("warden");maxTree();c.ascCast();
    check(a.time===10&&a.state.hp===180,"fortress");
    const boss=c.makeBoss(14,10,5);boss.x=p.x+95;boss.y=p.y;d.enemies.push(boss);
    const e=c.target(130);e.hp=e.maxHp=5000;
    p.hp=50;a.state.hp=45;c.ascTick(p,10);
    check(p.hp===65&&e.stunT===1.25&&!boss.stunT&&near(boss.ascSlow,.15),"heal and control");
    a.cd=0;c.ascCast();a.state.hp=44;c.ascTick(p,10);check(p.hp===65,"threshold");
    a.cd=0;c.ascCast();p.invuln=0;c.hurtPlayer(10000,"test");check(!a.time&&!c.game.ascWave,"clear on death")
  `);

  await scenario("Nightblade requires the Matriarch, Mastery 3 and 12 original ranks",ascSetup+`
    open();check(one("[data-choose]").disabled,"missing boss");c.closeModal();
    defeat();p.classMastery=2;c.updateHUD();check(!a.unlocked,"missing mastery");
    p.classMastery=3;ranks[ids[3]]=2;c.updateHUD();check(!a.unlocked,"missing rank");
    ranks[ids[3]]=3;choose("reaper");
    p.skillPoints=0;one(".sk-node").click();
    check(Object.values(a.tree).every(n=>n===0),"no points");
    c.closeModal();c.saveRun(c.game.pity);
    check(c.loadRun()&&c.game.player.ascension.specialization==="reaper","oath persisted");
    const save=JSON.parse(localStorage.abyssalSave);
    delete save.player.ascension;localStorage.abyssalSave=JSON.stringify(save);
    check(c.loadRun()&&c.game.player.ascension.unlocked&&!c.game.player.ascension.specialization,"legacy save");
  `,"rogue");
  await scenario("Death Sentence needs a valid target and expires on time or removal",ascSetup+`
    choose("reaper");check(!c.ascCast(),"modal");c.closeModal();
    const far=c.target(451),e=c.target(160);d.grid[10][12]=0;
    check(!c.ascCast()&&!a.cd,"blocked");d.grid[10][12]=1;e.hp=0;
    check(!c.ascCast()&&!a.cd,"range");e.hp=100;
    p.weapon="bow";check(!c.ascCast()&&!a.cd,"requires melee");p.weapon="dagger";
    check(c.ascCast()&&a.time===7&&a.cd===30&&c.game.reaperTarget===e,"base values");
    check(!c.ascCast()&&near(c.damageEnemy(e,20),23)&&c.damageEnemy(far,20)===20,"one target");
    c.ascTick(p,7);check(!c.game.reaperTarget&&c.damageEnemy(e,20)===20,"expiry");
    c.ascTick(p,23);c.ascCast();d.enemies.splice(d.enemies.indexOf(e),1);c.ascTick(p,.1);
    check(!a.time&&!c.game.reaperTarget&&near(a.cd,29.9),"removed without refund");
  `,"rogue");
  await scenario("Reaper applies additive damage at the health threshold and refunds one player kill",ascSetup+`
    choose("reaper");maxTree();const e=c.target(630);e.hp=e.maxHp=1000;
    check(c.ascCast()&&a.time===10&&a.cd===24,"upgraded range and timers");
    check(near(c.damageEnemy(e,100),124),"fatal insight");
    e.hp=300;check(near(c.damageEnemy(e,100),142),"wounded prey inclusive");
    check(c.damageEnemy(e,10,{blast:true})===10&&c.damageEnemy(e,10,{turret:true})===10,"external");
    c.ascTick(p,2);c.damageEnemy(e,500,{dot:true});c.damageEnemy(e,500);
    check(!c.game.reaperTarget&&!a.time&&near(a.cd,11.5),"only one refund");
    const other=c.target(80);c.ascTick(p,12);c.ascCast();c.damageEnemy(other,500,{blast:true});
    check(!a.time&&a.cd===24,"no enemy kill credit");
    c.ascTick(p,24);const prey=c.target(90);c.ascCast();
    a.cd=2;c.damageEnemy(prey,500);check(a.cd===0,"refund clamp");
  `,"rogue");
  await scenario("Reaper marks bosses without executing and never saves a live target",ascSetup+`
    choose("reaper");c.closeModal();
    const boss=c.makeBoss(15,10,5);boss.x=p.x+100;boss.y=p.y;d.enemies=[boss];
    const hp=boss.hp;check(c.ascCast()&&boss.hp===hp&&c.game.reaperTarget===boss,"guardian marked");
    check(near(c.damageEnemy(boss,20),23),"guardian bonus");
    c.saveRun(c.game.pity);check(c.loadRun(),"restore");
    const saved=c.game.player.ascension;
    check(!c.game.reaperTarget&&!saved.time&&saved.cd===30,"no stale target");
  `,"rogue");
  await scenario("Mirror Image consumes one charge per melee or projectile event and leaves hazards alone",ascSetup+`
    choose("phantom");c.closeModal();const e=c.target(17);p.invuln=0;
    check(c.ascCast()&&a.cd===30&&a.time===3&&a.state.charges===2,"base mirror");
    check(c.hurtPlayer(5,"Bleeding")>0&&a.state.charges===2,"bleed");p.invuln=0;
    const fire=kind=>c.advanceProjectile(shot(p.x-20,p.y,{owner:"enemy",kind}),d,p,.03);
    const start=p.hp;fire("dart");check(p.hp<start&&a.state.charges===2,"trap projectile");p.invuln=0;
    const hp=p.hp;e.meleeWindup=.001;c.step(4);
    check(p.hp===hp&&a.state.charges===1,"one distinct melee contact");
    check(fire("boneArrow")&&!a.time&&hp===p.hp,"second attack blocked");
    fire("boneArrow");check(p.hp<hp,"third attack gets through");
  `,"rogue");
  await scenario("Mirror redraws the same sprite once and drops unused charges on expiry",ascSetup+`
    choose("phantom");c.closeModal();p.invuln=0;
    check(c.nightFrames().length===1,"hero only");
    c.ascCast();const frames=c.nightFrames();
    check(frames.length===2&&near(frames[0],.4)&&frames[1]===1,"shared sprite and opacity");
    c.ascTick(p,3);check(!a.time&&!a.state.charges&&c.nightFrames().length===1,"expired");
  `,"rogue");
  await scenario("Phantom retains a charge, refreshes one counter and removes movement on depletion",ascSetup+`
    choose("phantom");maxTree();const speed=c.strideSpeed(p);
    const e=c.target(17),other=c.target(20);e.alert=other.alert=true;
    const block=()=>c.hurtPlayer(30,e.name,e,true);p.invuln=0;
    check(c.ascCast()&&a.cd===24&&a.time===4.5&&near(c.strideSpeed(p),speed*1.15),"fully upgraded");
    Math.random=()=>.12;check(!block()&&a.state.charges===2,"retain");
    Math.random=()=>.99;block();c.ascTick(p,1);block();
    check(!a.time&&near(c.strideSpeed(p),speed)&&c.game.phantomEcho===2,"refresh and remove speed");
    check(c.damageEnemy(e,10,{dot:true})===10&&c.game.phantomEcho===2,"DoT cannot consume");
    const base=c.weaponDamageFor("dagger");c.attack();
    check(near(90-e.hp,base*1.3)&&near(100-other.hp,base)&&!c.game.phantomEcho,"one basic hit");
    c.ascTick(p,24);c.ascCast();block();c.ascTick(p,2);
    check(!c.game.phantomEcho&&a.time===2.5,"echo expires independently");
    c.saveRun(c.game.pity);check(c.loadRun(),"restore");
    const saved=c.game.player.ascension;
    check(!saved.time&&saved.cd===22&&saved.tree.phantom_veilstep===3,"no saved protection");
  `,"rogue");
  for(const key of ["reaper","phantom"])await scenario(key+" clears on descent, death and restart",ascSetup+`
    choose("${key}");c.closeModal();c.target(60);check(c.ascCast(),"cast");
    c.loadFloor(2);c.closeModal();
    check(!a.time&&!c.game.reaperTarget&&a.cd===30,"floor teardown");
    c.ascTick(p,30);c.target(0);check(c.ascCast(),"recast");
    p.invuln=0;c.hurtPlayer(10000,"Spike trap");
    check(!a.time&&!c.game.reaperTarget&&!c.game.phantomEcho,"death");
    c.fight("rogue");check(!c.game.player.ascension.specialization&&!c.game.reaperTarget,"fresh run");
  `,"rogue");

  await scenario("Lethal Focus empowers three basic releases, never the Fan",ascSetup+`
    choose("windstalker");check(!c.ascCast(),"menu");c.closeModal();
    p.weapon="staff";check(!c.ascCast()&&!a.cd,"requires bow");p.weapon="bow";
    const fire=()=>{p.attackCd=0;check(c.attack(),"release");return d.projectiles.at(-1)};
    c.recalcMods(p);const base=fire();d.projectiles=[];
    check(c.ascCast()&&a.time===6&&a.cd===32,"base cast");
    check(c.activateClassAbility(),"signature");c.step(25);
    check(d.projectiles.length===7&&d.projectiles.every(v=>!v.focused&&v.abilityId==="fanOfArrows")&&a.state.charges===3,"fan separate");
    for(let i=0;i<3;i++){
      const v=fire();
      check(v.focused&&v.damage===Math.round(base.damage*1.35)&&v.maxHits===base.maxHits+1&&near(v.mods.bowCritDamage-base.mods.bowCritDamage,.15),"focused arrow");
    }
    check(!a.time&&!fire().focused,"fourth normal");
  `,"ranger");
  await scenario("Windcraft snapshots upgraded shots and shared phantom arrow charges",ascSetup+`
    choose("windstalker");maxTree();
    c.attack();const base=d.projectiles.pop();p.attackCd=0;
    check(c.ascCast()&&a.cd===26,"quickdraw");
    p.weaponEnchants={bow:["phantomArrows"]};Math.random=()=>.01;c.attack();Math.random=()=>.99;
    const v=d.projectiles[0],w=c.WEAPONS.bow;
    check(d.projectiles.length===3&&a.state.charges===2&&d.projectiles.every(x=>x.focused&&x.damageDecay===1),"one charge per event");
    check(v.damage===Math.round(base.damage*1.59)&&near(v.mods.bowCrit-p.mods.bowCrit,.09),"force and crit");
    check(near(v.vx,w.projectile*(1.30+p.mods.projectileSpeed))&&near(v.maxRange,w.reach*(1.24+p.mods.projectileRange)),"speed and range");
    p.weapon="staff";p.attackCd=0;c.attack();c.ascTick(p,2);
    check(a.time===4&&a.state.charges===2&&!d.projectiles.at(-1).focused,"weapon switch");
    c.ascTick(p,4);check(!a.time&&!a.state.charges,"expires");
  `,"ranger");
  await scenario("Briarfall ticks once per second, respects entry and exit and preserves frost",ascSetup+`
    choose("wildwarden");c.closeModal();
    p.weapon="sword";check(!c.ascCast()&&!a.cd,"bow gate");p.weapon="bow";
    const e=c.target(150);e.hp=e.maxHp=2000;
    const tick=c.weaponDamageFor("bow")*.25;
    check(c.ascCast()&&a.cd===34&&a.time===6&&a.state.r===140&&a.state.x===p.x+150&&!c.ascCast(),"one zone");
    let x=e.x;c.moveEntity(e,10,0);check(near(e.x-x,6.5)&&near(c.riftStride(a,{boss:true}),.85),"movement");
    c.ascTick(p,.999);check(e.hp===2000,"no early damage");
    p.weapon="staff";c.ascTick(p,.001);check(near(e.hp,2000-tick),"snapshot");
    const late=c.target(150);c.ascTick(p,1);late.x=p.x;
    late.slowT=10;late._bs=100;late.speed=45;
    c.ascTick(p,4);check(near(e.hp,2000-6*tick)&&near(late.hp,100-tick),"membership");
    check(!a.time&&late.speed===45&&late.slowT===10,"independent frost");
  `,"ranger");
  await scenario("Wildwarden boosts only bow hits inside and caps at nine ticks",ascSetup+`
    choose("wildwarden");maxTree();
    const e=c.target(150);e.hp=e.maxHp=3000;
    check(c.ascCast()&&a.time===9&&a.cd===28&&a.state.r===185,"max field");
    check(near(c.riftStride(a,e),.5)&&near(c.riftStride(a,{boss:true}),.79),"slow caps");
    check(near(c.strike(e,100,"bow"),112)&&c.strike(e,100,"staff")===100,"bow only");
    e.x=p.x+340;check(c.strike(e,100,"bow")===100,"exit");
    e.x=p.x+150;const hp=e.hp;
    for(let i=0;i<540;i++)c.ascTick(p,1/60);
    check(near(hp-e.hp,9*.4*c.weaponDamageFor("bow"))&&!a.time&&c.strike(e,100,"bow")===100,"unamplified ticks and expiry");
  `,"ranger");
  for(const key of ["windstalker","wildwarden"])await scenario(key+" clears on reload and descent",ascSetup+`
    choose("${key}");maxTree();c.ascCast();c.ascTick(p,1);
    c.saveRun(c.game.pity);check(c.loadRun(),"load");
    const hero=c.game.player,s=hero.ascension;
    check(s.specialization==="${key}"&&!s.time&&s.cd===a.cd&&Object.values(s.tree).every(n=>n===3),"persistent choice and cooldown");
    c.ascTick(hero,s.cd);check(c.ascCast(),"recast");c.loadFloor(2);
    check(!s.time&&!s.state.charges&&!s.state.r&&s.cd>0,"descent");
  `,"ranger");
  const mageSetup=ascSetup+`
    const mage=key=>{
      choose(key);
      check(!one("[data-choose=berserker]")&&p.weapon==="staff","magic weapon");
    };
    const shot=(pr,dt)=>c.advanceProjectile(pr,d,p,dt);
  `;
  await scenario("Astral Missile requires targets, splits the volley, and limits steering and lifetime",mageSetup+`
    mage("astralSeeker");c.closeModal();
    const hidden=c.target(110);
    d.grid[10][12]=0;check(!c.ascCast()&&!a.cd,"blocked line of sight");d.grid[10][12]=1;
    hidden.hp=0;
    const distant=c.target(451);
    check(!c.ascCast()&&!a.cd&&!d.projectiles.length,"out of range");
    const far=c.target(300),mid=c.target(240),close=c.target(180);
    p.weapon="sword";check(!c.ascCast()&&!a.cd,"incompatible");
    p.weapon="staff";check(c.ascCast()&&a.cd===32,"base cooldown");
    c.ascTick(p,.249);check(d.projectiles.length===1,"launch spacing");
    c.ascTick(p,.001);c.ascTick(p,.25);
    const [x,y,z]=d.projectiles;
    check(x.target===close&&y.target===mid&&z.target===far&&!c.game.astralVolley,"nearest untargeted");
    close.y=p.y+200;shot(x,.1);
    check(near(x.angle,Math.PI*24/180)&&near(Math.hypot(x.x-p.x,x.y-p.y),28),"steering and velocity");
    d.enemies.splice(d.enemies.indexOf(mid),1);close.hp=0;
    shot(y,.1);check(!y.target,"cannot reach beyond retarget radius");
    const late=c.target(50);
    check(shot(y,3.9)&&!y.target&&late.hp===100,"expires without reacquiring");
    far.hp=0;shot(z,.01);check(z.target===late,"nearest replacement");
    check(shot(z,.25)&&late.hp===100-Math.round(.75*c.weaponDamageFor("staff")),"one direct hit");
    const hp=late.hp;shot(z,.1);check(late.hp===hp,"spent projectile");
  `,"arcanist");
  await scenario("Astral upgrades persist with one direct hit and one nova per missile",mageSetup+`
    mage("astralSeeker");maxTree();
    const lead=c.target(565),other=c.target(565,43);lead.hp=other.hp=1000;
    check(c.ascCast()&&a.cd===26,"extended acquisition and cooldown");
    for(let i=0;i<3;i++)c.ascTick(p,.25);
    check(d.projectiles.length===4&&d.projectiles.every(v=>v.speed===406),"four swift stars");
    const direct=Math.round(c.weaponDamageFor("staff")*1.08);
    shot(d.projectiles[0],2);
    check(lead.hp===1000-direct&&other.hp===1000-Math.round(direct*.6),"additive damage and nova");
    c.saveRun(c.game.pity);check(c.loadRun(),"restore");
    const saved=c.game.player.ascension;
    check(saved.specialization==="astralSeeker"&&saved.tree.astral_echo_array===3&&near(saved.cd,25.25),"stored ranks");
    check(!c.game.astralVolley&&!c.game.dungeon.projectiles.some(v=>v.kind==="astral"),"no ghost shots");
    saved.specialization="warden";c.ascRestore(c.game.player);
    check(!c.game.player.ascension.specialization,"reject cross-class save");
  `,"arcanist");
  await scenario("Three stars focus a lone guardian, then clear on descent",mageSetup+`
    mage("astralSeeker");c.closeModal();
    const boss=c.makeBoss(15,10,5);boss.x=p.x+100;boss.y=p.y;d.enemies=[boss];
    const hp=boss.hp;
    c.ascCast();c.ascTick(p,.25);c.ascTick(p,.25);
    for(const pr of d.projectiles)check(pr.target===boss&&shot(pr,.5),"single boss impact");
    check(near(hp-boss.hp,3*Math.round(c.weaponDamageFor("staff")*.75)),"guardian volley");
    a.cd=0;c.ascCast();c.loadFloor(2);
    check(!c.game.astralVolley&&!c.game.dungeon.projectiles.some(v=>v.kind==="astral"),"teardown");
  `,"arcanist");
  await scenario("Death clears pending stars and a fresh Arcanist has no oath",mageSetup+`
    mage("astralSeeker");c.closeModal();c.target(150);c.ascCast();
    check(c.game.astralVolley&&d.projectiles.length===1,"volley underway");
    p.invuln=0;c.hurtPlayer(10000,"test");
    check(!c.game.astralVolley&&!d.projectiles.length,"death clears missiles");
    c.fight("arcanist");
    const fresh=c.game.player.ascension;
    check(!fresh.specialization&&!fresh.time&&!fresh.cd&&!c.game.astralVolley,"clean new run");
  `,"arcanist");
  await scenario("Time Rift clamps aim, pulses once and preserves independent slows",mageSetup+`
    mage("chronomancer");c.closeModal();
    const pt=c.riftPoint(p,{x:p.x+710,y:p.y});check(near(pt.x,p.x+350),"range");
    d.grid[10][20]=0;const valid=c.riftPoint(p,{x:492,y:252});check(c.canOccupy(valid.x,valid.y,3),"wall");
    const e=c.target(150);e.hp=500;
    check(c.ascCast()&&a.time===6&&a.cd===36&&a.state.r===110&&a.state.x===p.x+150,"base rift");
    const hp=e.hp;check(hp===500-Math.round(.5*c.weaponDamageFor("staff"))&&!c.ascCast(),"one pulse");
    const late=c.target(180);
    check(near(c.riftStride(a,late),.55)&&near(c.riftStride(a,{boss:true}),.8),"base slows");
    late._bs=100;late.speed=48;late.slowT=12;
    check(c.riftStride(a,late)===1,"stronger slow");
    c.ascTick(p,2);check(late.hp===100&&e.hp===hp,"no repeated pulse");
    const x=e.x;c.moveEntity(e,10,0);check(near(e.x,x+5.5),"movement only");
    e.x=p.x;c.moveEntity(e,10,0);check(e.x===p.x+10,"left field");
    c.ascTick(p,4);check(!a.time&&late.slowT===12&&late.speed===48,"own slow removed");
    a.cd=0;c.ascCast();p.invuln=0;c.hurtPlayer(10000,"test");
    check(!a.time&&!a.state.r,"death removes field");
  `,"arcanist");
  await scenario("Fractured Time amplifies player hits only and restores without a pulse",mageSetup+`
    mage("chronomancer");maxTree();
    const e=c.target(150);e.hp=e.maxHp=999;
    check(c.ascCast()&&a.time===9&&a.state.r===155&&a.cd===30,"upgraded rift");
    check(near(c.riftStride(a,e),.4)&&near(c.riftStride(a,{boss:true}),.74),"rank three slows");
    check(e.hp===999-Math.round(c.weaponDamageFor("staff")*1.1),"opening damage");
    check(near(c.damageEnemy(e,100),112)&&c.damageEnemy(e,100,{blast:true})===100,"source gating");
    e.x=p.x-40;check(c.damageEnemy(e,100)===100,"outside");
    e.x=p.x+150;check(near(c.damageEnemy(e,100),112),"reentry");
    c.ascTick(p,2);
    // The test arena replaces the floor grid. Save on known open ground in the original seed.
    a.state.x=(d.start.x+.5)*24;a.state.y=(d.start.y+.5)*24;
    c.saveRun(c.game.pity);check(c.loadRun(),"load");
    const saved=c.game.player.ascension;
    check(saved.time===7&&saved.cd===28&&saved.state.r===155,"duration and cooldown");
    const backup=localStorage.abyssalSave;
    c.loadFloor(2);check(!saved.time&&saved.cd===28,"field removed");
    const blocked=JSON.parse(backup);blocked.player.ascension.state.x=1;
    localStorage.abyssalSave=JSON.stringify(blocked);
    check(c.loadRun()&&!c.game.player.ascension.time&&c.game.player.ascension.cd===28,"no field in wall");
  `,"arcanist");

  await scenario("offline effects use the positional mixer and respect mute and unlock", `
    check(c.probeOfflineAudio().join()==="0,0,2,2","only the unlocked, unmuted impact produced two sources and rapid repeats were suppressed");
  `);

  for (const classId of ["vanguard", "arcanist", "rogue", "ranger"]) {
    await scenario(`${classId} skill paths, independent skills, previews, saves and refunds`, `
      const one=selector=>document.querySelector(selector);
      const all=selector=>[...document.querySelectorAll(selector)];
      const node=id=>one('[data-node="'+id+'"]');
      const notice=()=>one("#skFeedback").textContent;
      const rank=id=>id==="mastery"?p.classMastery:p.skills[id]??p.classTrees[p.classId][id];
      const stats=()=>all("#skStats .sk-stat b").map(el=>el.textContent.split(" → "));
      p.skillPoints=0;
      c.openSkillTree();
      one(".sk-node.waiting").click();
      check(notice()==="Not Enough Skill Points"&&p.skillPoints===0,"zero points");
      c.closeModal();
      p.skillPoints=48;p.gold=1000;
      c.openSkillTree();
      check(all(".sk-node.locked").length===6,"two locked tiers per path");
      for(const b of all(".sk-node.locked")){
        const before=JSON.stringify(p);
        b.click();
        check(notice().includes("Requires")&&notice().includes("Rank 1"),"prerequisite explained");
        check(JSON.stringify(p)===before,"locked click unchanged");
      }
      for(const core of [false,true]){
        if(core)one("[data-view=core]").click();
        const ids=all(".sk-node").map(b=>b.dataset.node);
        check(ids.length===(core?7:9),"complete graph");
        check(new Set(all(".sk-node .sk-medal>svg path").map(path=>path.getAttribute("d"))).size===ids.length,"distinct icons");
        for(const id of ids){
          const before=JSON.stringify(p);
          node(id).focus();
          check(JSON.stringify(p)===before,id+" preview is read-only");
          for(let r=1;r<=3;r++){
            const points=p.skillPoints;
            const forecast=stats().map(values=>values.at(-1));
            check(one(".sk-buy").textContent.includes("1 SP"),id+" available");
            node(id).click();
            check(+one("#skPoints").textContent===points-1&&notice().includes((r-1)+" → "+r),id+" live receipt");
            check(rank(id)===r&&p.skillPoints===points-1,id+" purchase "+r);
            check(node(id).classList.contains("earned")&&one('[data-route="'+id+'"].lit.ignited'),id+" lit path");
            const actual=stats();
            check(actual.length===15&&actual.every(([value],i)=>value===forecast[i]),id+" forecast "+r);
            check(+actual[0][0]===c.weaponDamageFor(p.weapon,p)&&+actual[6][0]===p.maxHp&&+actual[7][0]===p.armor+p.mods.armor,id+" live stats");
            if(!core&&r===1&&ids.indexOf(id)%3<2){
              const child=ids[ids.indexOf(id)+1];
              check(node(child).classList.contains("available"),child+" unlocked by rank one");
            }
          }
          const remaining=p.skillPoints;
          node(id).click();
          check(notice()==="Maximum rank"&&!one(".sk-stat em")&&p.skillPoints===remaining,id+" capped");
        }
      }
      const record=player=>JSON.stringify([player.skillPoints,player.classMastery,player.skills,player.classTrees,player.maxHp,player.armor]);
      const saved=record(p);
      c.closeModal();
      check(c.loadRun()&&record(c.game.player)===saved,"all ranks persisted");
      c.closeModal();c.openSkillTree();
      one("#skReset").click();
      one("#modalActions button.danger").click();
      const q=c.game.player;
      check(q.gold===325&&q.skillPoints===27,"refund for 25 gold per class rank");
      check(Object.values(q.classTrees[q.classId]).every(v=>v===0),"paths cleared");
      check(q.classMastery===3&&Object.values(q.skills).every(v=>v===3),"passives and mastery retained");
      c.closeModal();
      check(c.loadRun()&&record(c.game.player)===record(q),"refund persisted");
      c.closeModal();
    `, classId);
  }

  await scenario("expanded stat details follow active Last Stand and a healing upgrade", `
    p.hp=45;p.skillPoints=2;
    Object.assign(p.classTrees.vanguard,{v_g_iron:1,v_g_vital:1});
    c.recalcMods(p);
    p.hp=45;
    c.openSkillTree();
    const row=()=>document.querySelector('[data-stat="Damage taken"]');
    row().querySelector("summary").click();
    document.querySelector("[data-node=v_g_last]").focus();
    check(row().open&&row().querySelector("b").textContent==="100% → 94%","low-health mitigation preview");
    document.querySelector("[data-node=v_g_last]").click();
    check(p.hp===45&&row().textContent.includes("reduction 6%"),"current mitigation");
    document.querySelector("[data-view=core]").click();
    document.querySelector("[data-node=vitality]").focus();
    check(row().querySelector("b").textContent==="94% → 100%"&&p.hp===45,"preview accounts for leaving low health");
    document.querySelector("[data-node=vitality]").click();
    check(p.hp===59&&row().querySelector("b").textContent==="100%","healing applied");
    c.closeModal();
  `);

  await t.test("skill connections track nodes through zoom, dragging, resizing and Fit", async () => {
    const size = (width, height) => page("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const aligned = () => evaluate(page, `[...document.querySelectorAll(".sk-node")].every(node=>{
      const rail=document.querySelector('[data-route="'+node.dataset.node+'"] .rail');
      const end=rail.getPointAtLength(rail.getTotalLength()).matrixTransform(rail.getScreenCTM());
      const box=node.querySelector(".sk-medal").getBoundingClientRect();
      return Math.hypot(end.x-box.x-box.width/2,end.y-box.y-box.height/2)<1;
    })`);
    try {
      await size(1280, 800);
      await evaluate(page, `combatTest.fight();combatTest.openSkillTree();
        document.querySelector('[data-zoom="1"]').click()`);
      await waitFor(page, 'document.querySelector("#skZoom output").textContent==="125%"');
      assert.ok(await aligned());
      const world = 'document.querySelector("#skWorld").getBoundingClientRect()';
      const { x, y } = await evaluate(page, `(()=>{const r=${world};return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      const mouse = (type, offset) => page("Input.dispatchMouseEvent", { type, button:"left", buttons:type==="mouseReleased"?0:1, x:x+offset, y:y+offset });
      await mouse("mousePressed", 0);
      await mouse("mouseMoved", 35);
      await mouse("mouseReleased", 35);
      assert.ok(await evaluate(page, `${world}.y+${world}.height/2>${y+20}`));
      assert.ok(await aligned());
      await size(920, 680);
      await evaluate(page, `document.querySelector('[data-zoom="0"]').click()`);
      await waitFor(page, 'document.querySelector("#skZoom output").textContent==="100%"');
      assert.ok(await aligned());
      assert.ok(await evaluate(page, `(()=>{
        const view=document.querySelector("#skPort").getBoundingClientRect();
        const map=${world};
        return Math.abs(map.x+map.width/2-view.x-view.width/2)<1 &&
          Math.abs(map.y+map.height/2-view.y-view.height/2)<1 &&
          map.width<=view.width+1 && map.height<=view.height+1;
      })()`));
    } finally {
      await evaluate(page, "combatTest.closeModal()");
      await page("Emulation.clearDeviceMetricsOverride");
    }
  });

  await scenario("switching skill branches and purchasing a rank keeps the selected tree", `
    p.skillPoints=2;
    c.openSkillTree();
    const tab=document.querySelectorAll(".ct-tab")[1];
    const id=tab.dataset.ctBranch;
    tab.click();
    const node=document.querySelector(".sk-node[aria-pressed=true]");
    check(node.dataset.node==="v_g_iron"&&p.skillPoints===2,"branch switched without spending");
    node.click();
    check(p.skillPoints===1&&document.querySelector(".ct-tab.active").dataset.ctBranch===id,"one point spent on the same branch");
    document.querySelector(".sk-node[aria-pressed=true]").dispatchEvent(new MouseEvent("click",{bubbles:true,detail:2}));
    check(p.skillPoints===1,"double click invests once");
    check(document.querySelector("#milestone small").textContent==="Skill upgraded","purchase acknowledgement");
    c.closeModal();
  `);

  await scenario("all class walk frames fit at compact, regular and tall card heights", `
    check(c.previewFrames()===4*4*4*3,"all four classes rendered at every height");
  `);

  await scenario("a moving melee attack draws one trail at the current player position", `
    for(const weapon of ["sword","dagger","greatAxe"]){
      p.weapon=weapon;p.attackCd=0;
      check(c.attack(),weapon+" attack");
      for(let i=0;i<3;i++){
        p.x+=6;p.y+=3;c.step(2);
        const trails=c.swingOrigins();
        check(!d.sweeps?.length&&trails.length===1,weapon+" single swing");
        check(near(trails[0][0],p.x)&&near(trails[0][1],p.y),weapon+" follows the player");
      }
      c.step(60);
      check(c.swingOrigins().length===0,weapon+" no lingering trail");
    }
  `);

  await scenario("level gains appear once near the top and stay in the log", `
    p.xp=100;c.checkLevelUp();
    const banner=document.querySelector("#milestone.appear");
    check(banner.textContent.includes("Level 2")&&banner.getBoundingClientRect().top<innerHeight*.14,"upper banner");
    check(document.querySelector("#log").textContent.includes("LEVEL UP!"),"permanent log entry");
    check(!document.querySelector("#logToasts").textContent.includes("LEVEL UP!"),"no duplicate lower toast");
  `);

  await scenario("basic attack damage, a single buffered follow-up, and expiry", `
    const e=c.target(25);
    const damage=c.weaponDamageFor("sword");
    check(c.attack()&&e.hp===100-damage,"starting sword damage");
    c.step(20);check(!c.attack(),"input buffers during recovery");
    c.step(9);check(e.hp===100-2*damage,"buffered tap released once");
    c.step(30);check(e.hp===100-2*damage,"no repeating attack");
    p.attackCd=.5;c.attack();c.step(36);check(e.hp===100-2*damage,"stale tap expired");
  `);

  await scenario("legendary release uses its own aim and damage, and dash interrupts it", `
    p.weapon="emberbrand";const e=c.target(30);
    const damage=c.weaponDamageFor("emberbrand");
    check(c.attack()&&p.pendingWeaponAttack,"legendary windup");
    p.faceX=0;p.faceY=1;
    c.step(Math.ceil(p.attackAnimDuration*.5*60)+1);
    check(e.hp===100-damage,"damage and aim came from the committed weapon");
    p.faceX=1;p.faceY=0;p.attackCd=0;const hp=e.hp;
    e.dots=[];c.attack();c.dash();c.step(35);
    check(!p.pendingWeaponAttack&&e.hp===hp,"dash canceled unreleased strike");
  `);

  await scenario("weapon swap, death and floor loading clear unreleased actions", `
    p.weapon="emberbrand";const e=c.target(30);c.attack();p.weapon="sword";c.step(30);
    check(e.hp===100&&!p.pendingWeaponAttack,"swap canceled delayed swing");
    check(c.activateClassAbility()&&p.pendingSkill,"skill committed before transition");
    c.loadFloor(2);check(!p.pendingSkill&&!p.pendingWeaponAttack&&!c.game.attackBuffer,"floor clears actions");
    c.closeModal();p.invuln=0;p.hp=1;p.abilityCd=0;c.activateClassAbility();
    c.hurtPlayer(1000,"test");c.step(40);
    check(c.gameOver&&p.hp===0&&!p.pendingSkill&&!localStorage.getItem("abyssalSave"),"death canceled skill and cleared save");
  `);

  await scenario("swept arrows hit before walls, pierce in order, and stop at range", `
    const far=c.target(44),nearby=c.target(20);
    const pr=shot(p.x,p.y,{maxHits:3,damageDecay:.5});
    check(!c.advanceProjectile(pr,d,p,.1),"piercing shot still live");
    check(nearby.hp===80&&far.hp===90,"front target hit first even when inserted last");
    c.advanceProjectile(pr,d,p,.01);check(nearby.hp===80&&far.hp===90,"piercing shot cannot repeat a hit");
    d.enemies=[];d.grid[10][12]=0;
    const front=c.target(32),behind=c.target(48);
    check(c.advanceProjectile(shot(p.x,p.y),d,p,.1)&&front.hp===80&&behind.hp===100,"impact before wall");
    d.enemies=[behind];
    check(c.advanceProjectile(shot(p.x,p.y),d,p,.1)&&behind.hp===100,"wall shields enemy");
    d.enemies=[];d.grid[10][12]=1;
    const edge=c.target(33);
    check(c.advanceProjectile(shot(p.x,p.y,{maxRange:20,life:20/600}),d,p,1/30)&&edge.hp===80,"contact on final flight tick");
  `);

  await scenario("enemy windups give a dodge window and preserve damage and armour", `
    const a=c.target(18),b=c.target(18,4,"goblin");a.attackCd=b.attackCd=0;p.armor=3;
    const hp=p.hp;c.step();
    check(a.meleeWindup>0&&!b.meleeWindup&&p.hp===hp,"only first windup begins");
    const cue=c.meleeCue(a),time=a.meleeWindup;
    a.meleeWindup=0;const idle=c.meleeCue(a);a.meleeWindup=time;
    check(cue.arcs===idle.arcs&&cue.lines>idle.lines,"the windup adds a chevron and no circular arc");
    const ember=c.target(300);
    Object.assign(ember,{elite:true,affix:"ember",eliteAction:"ember",eliteWindup:0});
    const quiet=c.meleeCue(ember);ember.eliteWindup=.4;
    check(c.meleeCue(ember).arcs>quiet.arcs,"the Ember elite still marks the actual area of its explosion");
    ember.eliteWindup=0;
    p.x-=45;c.step(23);check(p.hp===hp,"step out of range before impact");
    p.x+=45;b.attackCd=20;a.attackCd=0;c.step(30);
    check(p.hp===hp-(a.damage-3),"completed strike uses existing armour formula");
  `);

  await scenario("DoT tails, overkill healing and repeated death events", `
    const dying=c.target(24),other=c.target(35);
    c.addDot(dying,"test",10,.2,"#ff0");dying.hp=2;
    c.step(13);
    check(p.kills===1&&d.enemies.includes(other),"DoT expired with its final partial tick");
    check(c.damageEnemy(dying,100)===0&&p.kills===1,"stale target cannot grant another kill");
    const itemCount=d.items.length;
    p.mods.lifesteal=.2;p.hp-=30;
    const hp=p.hp;other.hp=5;
    check(c.strike(other,100,"sword")===5&&p.hp===hp+1,"lifesteal uses HP removed");
    check(p.kills===2&&d.items.length>itemCount&&p.xp>0,"loot and progression follow the kill path");
  `);

  await scenario("critical damage, barrier absorption and simultaneous projectiles", `
    const barrier=c.target(20),other=c.target(20,6);
    barrier.boss=true;barrier.buffs={barrier:{t:3}};barrier.barrier=10;
    p.mods.crit=1;p.mods.lifesteal=.2;p.hp-=30;
    const hp=p.hp;
    check(c.strike(barrier,5,"sword")===0&&barrier.hp===100&&p.hp===hp,"full absorption prevents lifesteal");
    check(c.strike(barrier,10,"sword")===20&&barrier.hp===80&&p.hp===hp+4,"critical doubles base HP damage");
    p.mods.crit=0;
    barrier.hp=10;barrier.boss=false;
    other.hp=10;
    d.projectiles.push(shot(p.x+10,p.y),shot(p.x+10,p.y));
    c.step();
    check(p.kills===2&&d.enemies.length===0&&d.projectiles.length===0,"simultaneous shots resolve against living targets");
  `);

  await scenario("boss rewards are granted once and the Lift Sigil advances the run", `
    c.loadFloor(5);c.closeModal();
    const level=c.game.dungeon,boss=level.enemies.find(e=>e.boss);
    check(boss&&!level.items.some(item=>item.kind==="liftSigil"),"Regent carries the only sigil");
    c.useLiftSigil();
    check(c.game.floor===5&&p.liftSigils===0,"guardian holds the lift");
    const gold=p.gold,points=p.skillPoints;
    c.damageEnemy(boss,1e5);c.damageEnemy(boss,1e5);
    check(p.gold===gold+150&&p.skillPoints>=points+2,"boss pays its reward once");
    check(level.chests.filter(chest=>chest.bossId===boss.bossId).length===1,"one boss reward chest");
    check(c.loadRun()&&!c.game.dungeon.enemies.some(e=>e.boss),"boss defeat persisted");
    c.closeModal();c.useLiftSigil();
    check(c.game.floor===6&&c.game.player.liftSigils===0,"lift consumed sigil and advanced to the next biome");
  `);

  await scenario("every arena awards a single sigil and restores legacy clears", `
    for(const n of [5,10,15,20,25]){
      c.loadFloor(n);c.closeModal();
      const level=c.game.dungeon,boss=level.enemies.find(e=>e.boss);
      check(level.bossCourt.id===boss.bossId&&!level.items.some(i=>i.kind==="liftSigil"),"boss room "+n);
      const player=c.game.player;
      if(n===10){player.liftSigils=1;player.sigilFloor=n}
      c.damageEnemy(boss,1e6);c.closeModal();
      check(player.liftSigils===1&&player.sigilFloor===n,"single award "+n);
      if(n===15){player.liftSigils=0;delete player.sigilFloor;c.saveRun()}
      check(c.loadRun()&&c.game.player.liftSigils===1,"restore sigil "+n);
      c.closeModal();c.useLiftSigil();c.closeModal();
      check(c.game.floor===n+1&&!c.game.player.liftSigils,"consume "+n);
      check(!c.game.dungeon.bossCourt&&c.game.dungeon.items.filter(i=>i.kind==="liftSigil").length===1,"normal pickup "+n)
    }
  `);

  await scenario("Earthshatter respects walls and its cooldown survives a saved run", `
    const nearSide=c.target(20),farSide=c.target(63);
    d.grid[10][12]=0;
    check(c.activateClassAbility(),"cast started");
    check(!c.activateClassAbility()&&nearSide.hp===100,"windup and cooldown");
    c.step(13);
    check(nearSide.hp<100&&farSide.hp===100,"area hit cannot cross solid terrain");
    const cooldown=p.abilityCd;
    c.saveRun(c.game.pity);
    check(c.loadRun()&&near(c.game.player.abilityCd,cooldown),"ability cooldown reloaded");
    check(!c.game.player.pendingSkill,"pending cast did not persist");
  `);

  await scenario("Ranger projectiles keep their firing weapon's critical chance", `
    p.mods.bowCrit=1;
    const e=c.target(60),base=c.weaponDamageFor(p.weapon);
    check(c.attack()&&d.projectiles.length===1,"Ranger fired a regular arrow");
    p.weapon="sword";c.recalcMods(p);c.step(9);
    check(e.hp===100-base*2,"in-flight arrow retained its critical stats");
    p.weapon="bow";c.recalcMods(p);p.attackCd=0;
    check(c.activateClassAbility(),"Fan of Arrows can cast");
    c.step(14);
    check(d.projectiles.filter(pr=>pr.abilityId==="fanOfArrows").length===5,"Fan of Arrows released five distinct arrows");
  `, "ranger");

  await scenario("Arcane Lance pierces and casts can be interrupted", `
    const a=c.target(80),b=c.target(115);
    check(c.activateClassAbility(),"Arcane Lance can cast");
    c.dash();c.step(30);
    check(a.hp===100&&b.hp===100&&d.projectiles.length===0,"dash interrupted Arcane Lance");
    check(p.abilityCd>0,"an interrupted cast retains its cooldown");
    p.x=252;p.abilityCd=0;c.activateClassAbility();c.step(43);
    check(a.hp<100&&b.hp<100&&a.hp<b.hp,"Arcane Lance pierces with diminishing damage");
  `, "arcanist");

  await scenario("Shadowstep stops at the wall and cannot damage the other side", `
    const nearSide=c.target(20),farSide=c.target(58);
    d.grid[10][12]=0;
    check(c.activateClassAbility(),"Shadowstep can cast");
    c.step(6);
    check(p.x>252&&p.x<288&&nearSide.hp<100&&farSide.hp===100,"movement and damage respect the wall");
    check(nearSide.dots.some(effect=>effect.id==="shadowstep_bleed"),"Shadowstep applied its bleed");
  `, "rogue");

  await scenario("awakened ultimate respects vertical aim and cooldown", `
    p.weapon="emberbrand";p.weapons.push("emberbrand");p.weaponUpgrades.emberbrand=3;p.ultAwakened={emberbrand:true};
    p.faceX=0;p.faceY=1;
    const below=c.target(0,65),right=c.target(65);
    check(c.v18ActivateUltimate()&&!c.v18ActivateUltimate(),"ultimate starts and enforces cooldown");
    c.step(55);
    check(below.hp<100&&right.hp===100,"ultimate points straight down");
  `);

  async function storyScenario(name, body) {
    await t.test(name, async () => {
      const result = await evaluate(page, `(async()=>{
        const c=window.combatTest,random=Math.random;
        const check=(ok,message)=>{if(!ok)throw new Error(message)};
        const choose=(label)=>{
          if(c.scene?.kind==="ending")c.scene.nav.skip.click();
          const button=[...document.querySelectorAll("#modalActions button")].find(b=>b.textContent.includes(label));
          check(button,"Missing choice: "+label+" on floor "+c.game.floor+" in "+title());button.click();return button;
        };
        const title=()=>document.querySelector("#modalTitle").textContent;
        const text=()=>document.querySelector("#modalBody").textContent;
        const near=(item)=>{const p=c.game.player;p.x=(item.x+.5)*24;p.y=(item.y+.5)*24};
        const context=(role)=>c.game.dungeon.npcs.find(n=>n.role===role);
        const findItem=(kind)=>c.game.dungeon.items.find(item=>item.kind===kind);
        const talk=(role)=>{const npc=context(role);check(npc,"Missing NPC: "+role);near(npc);c.interactTarget()};
        const clue=(id)=>c.game.dungeon.items.find(item=>item.storyId===id);
        const read=(id)=>{const item=clue(id);check(item,"Missing clue: "+id);near(item);c.interactTarget();check(title()!=="","clue opened");choose("Continue")};
        const descend=()=>{
          const sigil=findItem("liftSigil");
          if(sigil){near(sigil);c.interactTarget()}
          const d=c.game.dungeon;
          near(d.exit);
          for(let attempt=0;attempt<=d.chests.length;attempt++){
            const unopened=d.chests.filter(chest=>!chest.opened);
            c.interactTarget();
            if(!unopened.some(chest=>chest.opened))break;
            c.closeModal();
          }
          choose("Use sigil");if(title()==="Unfinished quests")choose("Descend anyway");
        };
        const remember=(person,id)=>c.game.story.people[person].memories.find(event=>event.id===id);
        const enterFloor=()=>{while(c.scene?.kind==="floor")document.querySelector('[data-cine="next"]').click()};
        const goto=(floor)=>{c.loadFloor(floor);enterFloor()};
        const envoy=(id)=>{
          const npc=c.game.dungeon.npcs.find(n=>n.faction===id&&n.role==="factionEnvoy");
          check(npc,"Missing faction envoy: "+id);near(npc);c.interactTarget();
        };
        const site=(id,index)=>c.game.dungeon.items.find(it=>it.kind==="factionEvidence"&&it.faction===id&&it.index===index);
        const supply=(key)=>c.game.dungeon.items.find(it=>it.kind==="factionSupply"&&it.key===key);
        const readSite=(id,index)=>{
          const item=site(id,index);check(item,"Missing faction evidence: "+id+" "+index);
          near(item);c.interactTarget();choose("Leave");
        };
        const talkTerms=()=>choose("Discuss allegiance");
        const depth=()=>c.game.story.endgame;
        const depthItem=(id)=>c.game.dungeon.items.find(item=>item.depthId===id);
        const readDepth=(id)=>{const item=depthItem(id);check(item,"Missing endgame clue: "+id);near(item);c.interactTarget()};
        const defeatBoss=(id,close=true)=>{
          const boss=c.game.dungeon.enemies.find(e=>e.bossId===id);check(boss,"Missing boss: "+id);
          c.damageEnemy(boss,1e6);if(close)choose("Continue");
        };
        const openVerdict=()=>{c.depthsPostGame();choose("Decide what becomes")};
        Math.random=()=>.427;
        try {
          c.startStory();
          ${body}
          return true;
        } finally {Math.random=random}
      })()`);
      assert.equal(result,true);
    });
  }

  for(const [missing,hint] of [["riverCopy","hidden receipt"],["marginTestified","signed correction"],["dispatchKept","dispatch returned"]]){
    await storyScenario("explains the missing witness requirement after reload · "+missing, `
      enterFloor();goto(4);
      for(const id of ["riverCopy","marginTestified","dispatchKept"])if(id!=="${missing}")c.storyRecord(id,false);
      goto(5);c.saveRun(c.game.pity);check(c.loadRun(),"reload");
      c.whispersVerdict();
      check(text().includes("${hint}"),"missing requirement explained");
      check(!document.querySelector("#modalActions").textContent.includes("two witnesses’ care"),"joint verdict locked");
      choose("Leave the decision");
    `);
  }
  await page("Emulation.setDeviceMetricsOverride",{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await storyScenario("stacks chapter, quest and faction notices and restores the journal silently", `
    enterFloor();goto(6);envoy("free");choose("Accept");choose("Leave");
    const box=document.querySelector("#logToasts");
    check(box.children.length===3&&box.querySelectorAll(".notice-icon").length===3,"three illustrated rows");
    check(box.querySelector(".notice-rep").textContent.includes("The Last Berth"),"commission title");
    check(box.getBoundingClientRect().left<32,"upper left stack");
    const book=document.querySelector("#questBook");
    const run=document.querySelector("#runHud").getBoundingClientRect(),rect=book.getBoundingClientRect();
    check(book.textContent==="Quests"&&rect.width&&rect.left>=run.right&&rect.top===run.top,"Quests beside Adventurer");
    book.click();
    const entries=()=>[...document.querySelectorAll(".active-quests>details")];
    check(entries().some(el=>el.textContent.includes("The Last Berth")),"active commissions");
    const main=entries().find(el=>el.textContent.includes("The Borrowed Dead"));
    check(main&&!main.open,"collapsed by default");
    main.querySelector("summary").click();
    check(main.open&&main.textContent.includes("quarantine roll"),"expand next step");
    main.querySelector("[data-track]").click();check(c.game.player.trackedQuest==="borrowed","pin from Quests");
    document.querySelector("#questAlerts").click();choose("Leave");
    check(!box.querySelector(".notice-quest,.notice-rep,.notice-chapter"),"hide quest rows");
    read("borrowed0");
    check(book.classList.contains("unread")&&!box.querySelector(".notice-quest"),"hidden update");
    book.click();
    check(text().includes("voice spool")&&!book.classList.contains("unread"),"shows current objective independently of alerts");
    document.querySelector("#questAlerts").click();choose("Leave");
    c.saveRun(c.game.pity);check(c.loadRun()&&!box.children.length,"no replay on load");
    c.storyJournal();
    check(text().includes("The Last Berth")&&text().includes("Campaign chapters"),"combined journal");
    check(document.querySelector(".story-journal article").textContent.includes("The Borrowed Dead"),"current objective first");
    choose("Leave");
  `);

  await page("Emulation.clearDeviceMetricsOverride");
  await storyScenario("plays Chapter 1 through world interaction, trade, decisions and the lift", `
    check(title()==="The First Burial"&&c.scene?.kind==="floor","opening at the burial slab");
    enterFloor();
    const {story:s,player:p,dungeon:d}=c.game;
    const price=c.shopPrice({id:"potion",price:20});
    near(context("merchant"));c.interactTarget();
    check(title().includes("Mira"),"talk to the existing merchant in the world");
    choose("Browse supplies");check(title().includes("Travelling Shop"),"the existing store opens from dialogue");choose("Leave shop");
    near(context("merchant"));c.interactTarget();
    const promise=choose("preserve the missing names");promise.click();
    check(s.people.mira.trust===47&&s.history.filter(e=>e.id==="miraPublic").length===1,"a choice changes trust once");
    choose("Leave");
    near(context("archivist"));c.interactTarget();choose("stone knew your name");choose("Leave");
    near(findItem("scroll"));c.interactTarget();
    check(text().includes("called it a lock")&&s.quests.unfiled.step==="report","environmental fragment updates the character quest");
    choose("Continue");
    near(findItem("liftSigil"));c.interactTarget();
    check(p.liftSigils===1&&s.quests.firstSigil.step==="return","the original sigil advances both quests");
    near(context("archivist"));c.interactTarget();
    const gold=p.gold,keys=p.brassKeys;choose("Testify from the fragment");
    check(p.gold===gold+45&&p.brassKeys===keys+1&&s.quests.firstSigil.outcome==="testified","testimony earns the alternate reward");
    choose("Ask who signed");check(text().includes("signature on the other side is yours"),"relationship and fragment unlock the receipt");
    choose("Keep the counterfoil");choose("Leave");
    near(context("merchant"));c.interactTarget();choose("Tell Mira");choose("Leave");
    check(c.shopPrice({id:"potion",price:20})===Math.round(price*.85),"allied Mira offers crew prices");
    const saved=JSON.parse(localStorage.getItem("abyssalSave"));
    check(saved.story.history.some(e=>e.id==="counterfoil"),"decisions write through to the save");
    check(c.loadRun(),"saved Chapter 1 reopens");c.closeModal();
    check(c.game.player.liftSigils===1&&!findItem("liftSigil")&&!findItem("scroll"),"reload keeps discoveries and cannot duplicate pickups");
    c.storyJournal();check(text().includes("The Other Side of the Page")&&text().includes("Confides in you")&&!text().includes("trust: "), "journal reveals only known relationship details");choose("Leave");
    near(c.game.dungeon.exit);c.interactTarget();choose("Use sigil");
    check(c.game.floor===2&&c.game.story.completed.includes(1)&&title()==="Names in Stone","using the lift completes Chapter 1");
    c.cinematicStep(12);
    check(c.scene?.beat===0,"the lift introduction waits for the player");
    document.querySelector('[data-cine="skip"]').click();
    check(text().includes("Mira’s copy")&&text().includes("The Whispers Beneath"),"the earned response appears on the chapter slide");
  `);

  await storyScenario("keeps independent, private and abandoned paths distinct", `
    enterFloor();
    const {story:s,player:p,dungeon:d}=c.game;
    near(context("merchant"));c.interactTarget();choose("protect the living");choose("Leave");
    near(context("archivist"));c.interactTarget();choose("Keep your name");choose("Leave");
    check(s.people.eldrin.trust===27&&s.people.eldrin.respect===42,"privacy earns respect while losing trust");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    near(context("merchant"));c.interactTarget();choose("Tell Mira");choose("Ask how to reach");
    check(text().includes("Two taps")&&s.quests.unfiled.outcome==="redacted","private route unlocks its own conversation");choose("Leave");
    check(c.shopPrice({id:"potion",price:20})===20,"private route does not change trade prices");
    near(findItem("liftSigil"));c.interactTarget();
    near(context("archivist"));c.interactTarget();choose("Refuse to be entered");choose("Leave");
    check(s.quests.firstSigil.status==="abandoned"&&!c.game.questDone,"refusal settles the request without a reward");
    near(d.exit);c.interactTarget();choose("Use sigil");
    document.querySelector('[data-cine="skip"]').click();
    check(text().includes("struck the names"),"the next chapter remembers the private choice");
  `);

  await storyScenario("short route completes Chapter 1 and marks unfinished optional quests", `
    enterFloor();
    near(context("archivist"));c.interactTarget();choose("stone knew your name");choose("Leave");
    near(findItem("liftSigil"));c.interactTarget();
    near(c.game.dungeon.exit);c.interactTarget();choose("Use sigil");
    check(title()==="Unfinished quests"&&text().includes("The First Sigil"),"warning lists only active quests");
    choose("Stay on this floor");check(c.game.floor===1&&c.game.player.liftSigils===1,"cancel preserves the sigil");
    c.interactTarget();choose("Use sigil");choose("Descend anyway");
    check(c.game.floor===2&&c.game.story.quests.firstSigil.status==="failed","unreported optional quest cannot block the descent");
    check(!c.game.story.quests.unfiled&&!text().includes("Mira’s copy"),"unstarted quest creates no obligation");
  `);

  await storyScenario("migrates an earlier save without reissuing rewards or changing generation", `
    enterFloor();
    const g=c.game;
    function layout(d){return JSON.stringify([d.seed,d.grid,d.start,d.exit,d.npcs,d.items,d.enemies.map(e=>[e.kind,e.x,e.y,e.hp])])}
    const before=layout(g.dungeon);
    near(context("archivist"));c.interactTarget();choose("Keep your name");choose("Leave");
    const pity=g.pity;g.pity={...g.floorPityBefore};
    check(layout(c.generateFloor(1))===before,"dialogue choices do not change seeded generation");
    g.pity=pity;g.player.gold=231;g.player.potions=4;
    c.saveRun(g.pity);
    const old=JSON.parse(localStorage.getItem("abyssalSave"));
    delete old.story;old.v=5;old.schemaVersion=5;old.questDone=true;old.lore=[8];old.player.liftSigils=1;old.player.sigilFloor=1;
    localStorage.setItem("abyssalSave",JSON.stringify(old));
    check(c.loadRun(),"version five save loads");
    check(c.game.player.gold===231&&c.game.player.potions===4&&c.game.player.liftSigils===1,"equipment resources remain usable");
    check(c.game.story.quests.firstSigil.outcome==="legacy"&&c.game.story.history.some(e=>e.id==="fragment"),"known progress migrates without invented choices");
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===12,"new schema persisted");
  `);

  await storyScenario("an earlier descent can still claim Eldrin’s original reward", `
    enterFloor();
    c.loadFloor(6);enterFloor();
    c.game.player.liftSigils=1;c.game.player.sigilFloor=6;
    c.saveRun(c.game.pity);
    const old=JSON.parse(localStorage.getItem("abyssalSave"));
    delete old.story;old.v=5;old.schemaVersion=5;
    localStorage.setItem("abyssalSave",JSON.stringify(old));
    check(c.loadRun()&&c.game.story.completed.includes(1),"an old lower-floor save bypasses the new opening");
    c.closeModal();
    const p=c.game.player,gold=p.gold,potions=p.potions;
    near(context("archivist"));c.interactTarget();choose("Show him the sigil");
    check(p.gold===gold+45&&p.potions===potions+1&&c.game.questDone,"unclaimed original quest reward carries over");
    choose("Leave");near(context("archivist"));c.interactTarget();
    check(![...document.querySelectorAll("#modalActions button")].some(b=>b.textContent.includes("Show him the sigil")),"legacy reward remains one-time");
  `);

  await storyScenario("defeats the Void Warden, offers earned endings and persists the selected result", `
    enterFloor();
    near(context("merchant"));c.interactTarget();choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    near(context("merchant"));c.interactTarget();choose("Tell Mira");choose("Leave");
    c.loadFloor(25);enterFloor();
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="void-warden");
    check(boss,"final floor generated the Void Warden");
    c.damageEnemy(boss,1e6);choose("Continue");
    check(c.game.campaignComplete&&c.game.story.completed.includes(6),"defeat completes the campaign milestone");
    near(context("archivist"));c.interactTarget();choose("Decide what becomes");
    const labels=[...document.querySelectorAll("#modalActions button")].map(b=>b.textContent);
    check(labels.includes("Ask Mira to carry the names into daylight")&&!labels.includes("Cut your signature from the binding"),"outcome choices depend on actual evidence");
    choose("Ask Mira to carry");check(title()==="The Living Record"&&c.scene?.id==="ending.endWitness","chosen ending cinematic shown");
    choose("Continue exploring");check(c.loadRun(),"ending survived reload");
    check(c.game.story.history.filter(e=>e.id==="endWitness").length===1,"one selected ending persisted");
  `);

  await storyScenario("Eldrin’s respect route earns the counterfoil and opens the Empty Register ending", `
    enterFloor();
    near(context("archivist"));c.interactTarget();choose("Keep your name");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    near(findItem("liftSigil"));c.interactTarget();
    near(context("archivist"));c.interactTarget();choose("Testify from the fragment");choose("Ask who signed");
    choose("Keep the counterfoil");choose("Leave");
    check(c.game.story.people.eldrin.trust<55&&c.game.story.people.eldrin.respect>=55,"counterfoil accepts an independent witness");
    c.loadFloor(25);enterFloor();
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.bossId==="void-warden"),1e6);choose("Continue");
    near(context("archivist"));c.interactTarget();choose("Decide what becomes");
    check([...document.querySelectorAll("#modalActions button")].some(b=>b.textContent.includes("Leave the final page unread")),"the default ending remains available");
    choose("Cut your signature");check(title()==="The Empty Register","the counterfoil opens the alternate ending");
  `);

  await storyScenario("follows the Chapter 2 investigation and collects a delayed two-witness reward", `
    enterFloor();
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();
    document.querySelector('[data-cine="skip"]').click();
    check(c.game.floor===2&&text().includes("Mira’s copy"),"Chapter 1 decision informs the cinematic");
    enterFloor();
    check(document.querySelector("#objChip").textContent.includes("Inspect the witness stone"),"chapter objective appears in the existing HUD");
    read("witnessStone");
    check(c.game.story.quests.whispers.step==="descend","witness stone moves the main quest forward");
    talk("merchant");choose("return the ferry dispatch");choose("Leave");
    talk("archivist");choose("notes on the second witness");choose("Leave");
    descend();enterFloor();
    const potions=c.game.player.potions;
    read("crewCache");check(c.game.player.potions===potions+2,"Chapter 1 follow-through provided real floor-3 assistance");
    read("dispatch");
    check(c.game.story.quests.lastDispatch.step==="return"&&c.game.story.quests.whispers.step==="compare","discovery advances both the main and personal quests");
    check(c.loadRun(),"floor 3 saved");
    check(!clue("crewCache")&&!clue("dispatch")&&remember("mira","dispatchPromise")?.kind==="promise","claimed cache, clues and typed memories survive reload");
    check(c.game.player.potions===potions+2,"reload cannot award the crew cache twice");
    descend();enterFloor();
    read("testimony");
    const chamber=c.game.dungeon.secretRooms[0];
    if(chamber){
      near({x:chamber.doorX,y:chamber.doorY});c.interactTarget();
      check(chamber.opened,"existing secret-room interaction opens the burial recess");
    }
    read("riverCopy");
    check(c.game.story.quests.unrecorded.status==="completed","hidden guild copy completes the lore quest");
    talk("archivist");check(text().includes("Both statements are in my hand"),"evidence prompts Eldrin’s confession");
    choose("sign a correction");choose("Leave");
    talk("merchant");check(text().includes("My seal is the first one"),"Mira reveals her part in the evacuation");
    choose("Return the original to Mira");choose("Leave");
    descend();enterFloor();
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="bone-regent");
    c.damageEnemy(boss,1e5);choose("Read the King’s final order");
    check(text().includes("after his burial"),"finale reveals why the crew obeyed the dead king");
    choose("two witnesses’ care");choose("Continue exploring");
    check(c.game.story.completed.includes(2)&&c.game.story.quests.whispers.outcome==="witnessed","chapter ends with the earned verdict");
    check(c.game.story.consequences.twinCache==="pending"&&remember("eldrin","rollWitnessed")&&remember("mira","rollWitnessed"),"both witnesses remember and the benefit is delayed");
    descend();enterFloor();
    const keys=c.game.player.brassKeys;read("twinCache");
    check(c.game.player.brassKeys===keys+1&&c.game.story.consequences.twinCache==="claimed","the delayed reward materializes on floor 6");
    check(c.loadRun(),"floor 6 reloads after reward");
    check(!clue("twinCache")&&c.game.player.brassKeys===keys+1,"reward is one-time across reloads");
  `);

  await storyScenario("a threat withdraws a promised cache and blocks cooperation without closing the shop", `
    enterFloor();
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();enterFloor();
    talk("merchant");
    const trust=c.game.story.people.mira.trust;
    choose("Threaten to name");check(text().includes("papers are mine"),"Mira responds to the threat");
    check(remember("mira","dispatchThreat")?.kind==="threat"&&c.game.story.people.mira.trust===trust-16,"threat has its own relationship cost");
    check(c.game.story.quests.lastDispatch.status==="abandoned"&&c.game.story.consequences.crewCache==="withdrawn","Mira withdraws her quest and scheduled aid");
    choose("Browse supplies");check(title().includes("Travelling Shop"),"ordinary shop remains accessible");choose("Leave shop");
    descend();enterFloor();
    check(!clue("crewCache"),"withdrawn supplies never spawn");
    check(c.loadRun(),"reload hostile route");
    talk("merchant");check(text().includes("papers are mine"),"the memory controls the returning conversation after reload");
  `);

  await storyScenario("sacrifice and betrayal leave distinct memories and unlock different outcomes", `
    enterFloor();
    talk("merchant");choose("protect the living");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();enterFloor();
    const potions=c.game.player.potions;
    talk("merchant");choose("Give Mira a healing draught");choose("Leave");
    check(c.game.player.potions===potions-1&&remember("mira","crewGift").kind==="sacrifice"&&c.game.story.quests.lastDispatch.status==="active","sacrifice costs a consumable and opens the personal quest");
    descend();enterFloor();read("dispatch");
    const gold=c.game.player.gold;
    talk("merchant");choose("File it with Eldrin");choose("Leave");
    check(c.game.player.gold===gold+45&&remember("mira","dispatchBetrayed").kind==="betrayal"&&remember("eldrin","dispatchBetrayed"),"betrayal pays and both characters remember");
    check(!clue("crewCache"),"private Chapter 1 route does not produce the public satchel");
    descend();enterFloor();
    read("testimony");
    talk("archivist");choose("notes on the second witness");choose("Keep his name");choose("Leave");
    check(c.game.story.quests.signedMargin.outcome==="covered","personal protection ends the quest without a signed correction");
    descend();enterFloor();
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.bossId==="bone-regent"),1e5);choose("Read the King’s final order");
    check(!Array.from(document.querySelectorAll("#modalActions button")).some(b=>b.textContent.includes("two witnesses’ care")),"betrayal and withheld signature close the joint verdict");
    choose("Seal the names");choose("Continue exploring");
    descend();enterFloor();
    check(!!clue("sealedCache")&&!clue("twinCache"),"the sealed verdict creates different supplies");
  `);

  await storyScenario("migrates a version-6 Chapter 1 ledger into memories without replaying stat changes", `
    enterFloor();
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();enterFloor();
    const saved=JSON.parse(localStorage.getItem("abyssalSave"));
    const trust=saved.story.people.mira.trust;
    saved.v=6;saved.schemaVersion=6;saved.story.version=1;
    delete saved.story.consequences;delete saved.story.quests.whispers;
    for(const person of Object.values(saved.story.people))delete person.memories;
    localStorage.setItem("abyssalSave",JSON.stringify(saved));
    check(c.loadRun(),"version six save loads on floor 2");
    const s=c.game.story;
    check(s.people.mira.trust===trust&&remember("mira","listReturn").kind==="kept-promise","migrated records are indexed without reapplying trust");
    check(s.consequences.crewCache==="pending"&&s.quests.whispers.step==="stone","Chapter 2 and scheduled aid initialize from historical decisions");
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===12,"upgraded save written");
  `);

  await storyScenario("Chapter 2 locations are stable over save and reload", `
    enterFloor();descend();enterFloor();
    const floor=c.game.dungeon;
    const snapshot=()=>JSON.stringify([c.game.dungeon.grid,c.game.dungeon.npcs.map(n=>[n.role,n.x,n.y]),clue("witnessStone")]);
    const before=snapshot();
    const pity=c.game.pity;c.game.pity={...c.game.floorPityBefore};
    const baseline=c.generateFloor(2);c.game.pity=pity;
    check(JSON.stringify(baseline.grid)===JSON.stringify(floor.grid),"story locations do not alter base tiles");
    check(JSON.stringify(baseline.enemies.map(e=>[e.kind,e.x,e.y]))===JSON.stringify(floor.enemies.map(e=>[e.kind,e.x,e.y])),"enemy placement unchanged");
    check(c.loadRun(),"Chapter 2 checkpoint reloads");
    check(snapshot()===before,"story marker and NPC positions reproduce from the same seed");
  `);

  await storyScenario("mandatory story markers and the archivist are placed across distinct Catacomb seeds", `
    enterFloor();
    for(const seed of [19,42,325,822,1352,8001]){
      c.game.runSeed=seed;
      for(const [floor,id] of [[2,"witnessStone"],[3,"dispatch"],[4,"testimony"]]){
        c.loadFloor(floor);enterFloor();
        const item=clue(id),d=c.game.dungeon;
        check(!!item&&d.grid[item.y][item.x]===1&&d.decorSolid.has(item.y*64+item.x)===false,"walkable story marker for seed "+seed+" floor "+floor);
        check(d.npcs.filter(n=>n.role==="archivist").length===(floor===3?0:1),"no duplicate archivist placement");
      }
    }
  `);

  await storyScenario("the public verdict sends supplies ahead and skipping them closes the opportunity", `
    enterFloor();
    c.loadFloor(5);enterFloor();
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.bossId==="bone-regent"),1e5);choose("Read the King’s final order");
    choose("Post the names");choose("Continue exploring");
    descend();enterFloor();
    check(!!clue("reliefCache")&&!clue("sealedCache")&&c.game.story.quests.whispers.outcome==="public","public record earns the ferrymen’s relief");
    descend();enterFloor();
    check(c.game.story.consequences.reliefCache==="missed","leaving the Grotto landing closes its cache");
    check(c.loadRun(),"reload after leaving cache");
    check(c.game.story.consequences.reliefCache==="missed"&&!clue("reliefCache"),"missed opportunity persists");
  `);

  await storyScenario("faction standing thresholds and version-7 story migration", `
    enterFloor();
    const points=[-100,-61,-60,-21,-20,20,21,50,51,75,76,100];
    const ranks=["Hunted","Hunted","Hostile","Hostile","Neutral","Neutral","Accepted","Accepted","Allied","Allied","Honored","Honored"];
    check(points.every((point,i)=>c.factionRank(point)===ranks[i]),"inclusive reputation tiers");
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    const old=JSON.parse(localStorage.getItem("abyssalSave"));
    old.v=7;old.schemaVersion=7;delete old.story.factions;
    localStorage.setItem("abyssalSave",JSON.stringify(old));check(c.loadRun(),"version 7 save opens");
    const f=c.game.story.factions;
    check(f.reputation.free===12&&f.affairs.free.known===false,"existing help sets standing without spoiling the contact");
    c.factionJournal();check(!text().includes("Hollow Covenant")&&!text().includes("Freebound"),"unknown powers stay hidden");
    choose("Leave");check(c.loadRun()&&c.game.story.factions.reputation.free===12,"historical reputation applies once");
  `);

  for(const [id,start,boss,answers] of [
    ["borrowed",6,"mycelium-matriarch",["Release the borrowed","Keep one copy"]],
    ["iron",11,"cinder-colossus",["Renew the oath","Break the inherited"]],
    ["winter",16,"glacial-sovereign",["Publish the testimony","Seal the testimony"]],
    ["witness",21,"void-warden",["Restore the right","Sever the final"]]
  ])for(const [route,label] of answers.entries()){
    await storyScenario(id+" records, choice and save route "+route,`
      enterFloor();
      const id="${id}",start=${start},early=${route},boss="${boss}",quest=()=>c.game.story.quests[id];
      const reload=()=>{check(c.loadRun(),"restore");c.closeModal()};
      if(early){goto(start+4);defeatBoss(boss);check(quest().status==="active","verdict still available")}
      for(let i=0;i<3;i++){
        if(!early)goto(start+i);
        check(quest().step===id+i&&clue(id+i),"next record "+i);
        near(clue(id+i));c.interactTarget();
        if(i<2){choose("Continue");reload()}
      }
      choose("Decide later");reload();near(clue(id+2));c.interactTarget();choose("${label}");choose("Continue");
      const rep=JSON.stringify(c.game.story.factions.reputation);
      reload();
      if(!early){
        check(quest().choice&&quest().step==="boss","choice persisted");
        goto(start+4);defeatBoss(boss);reload()
      }
      check(quest().status==="completed"&&!clue(id+2)&&JSON.stringify(c.game.story.factions.reputation)===rep,"verdict and standing persist");
      check(c.game.story.factions.events["chapter."+id],"single event")
    `)
  }

  await storyScenario("recover missed commissions and carry a paid defection through reload",`
    enterFloor();goto(19);
    const f=c.game.story.factions;
    f.affairs.free.status="missed";f.affairs.free.evidence=[0];
    f.affairs.ashen.status="missed";f.allegiance="wardens";f.reputation.hollow=45;
    Object.assign(f.affairs.hollow,{known:true,status:"resolved",verdict:0,evidence:[0,1]});
    c.game.player.gold=150;c.game.player.brassKeys=1;c.saveRun();check(c.loadRun(),"restore");c.closeModal();
    check(site("free",1)&&!site("free",0)&&c.game.story.factions.affairs.ashen.status==="unmet","late evidence");
    envoy("hollow");talkTerms();choose("Leave your patron");choose("Leave");
    check(c.loadRun(),"restore pending");c.closeModal();
    const state=c.game.story.factions;
    check(state.defection.floor===19&&!state.allegiance&&c.game.player.gold===30,"one charge");
    envoy("hollow");talkTerms();check(!document.querySelector("#modalActions").textContent.includes("Complete your oath"),"cannot switch immediately");c.closeModal();
    goto(20);envoy("hollow");talkTerms();choose("Complete your oath");choose("Leave");
    check(state.allegiance==="hollow"&&c.game.player.gold===30&&!c.game.player.brassKeys,"no second fee")
  `);

  await storyScenario("all five faction commissions can be completed on one independent descent", `
    enterFloor();
    const factions=()=>c.game.story.factions;
    goto(6);talk("merchant");choose("Talk about the Freebound");choose("Accept");choose("Leave");
    goto(7);readSite("free",0);
    goto(8);readSite("free",1);envoy("free");choose("Hear the dispute");choose("Release the common rations");
    check(c.scene?.id==="faction.free"&&document.querySelector(".cine-caption").textContent.includes("shelters opened"),"faction ceremony reflects the actual verdict");
    choose("Leave");
    check(factions().affairs.free.status==="resolved"&&factions().ties["ashen/free"]===22,"Freebound verdict changed a political tie");
    envoy("ashen");choose("Accept");choose("Leave");
    goto(9);readSite("ashen",0);
    goto(10);const guard=c.game.dungeon.enemies.find(enemy=>enemy.factionTrial==="ashen");
    check(guard,"existing encounter carries the quarantine seal");c.damageEnemy(guard,1e5);
    check(factions().affairs.ashen.evidence.length===2,"combat earned one of the Order’s proofs");
    envoy("ashen");choose("Hear the dispute");choose("Keep one sample");choose("Leave");
    goto(11);envoy("wardens");choose("Accept");choose("Leave");
    goto(12);readSite("wardens",0);
    goto(13);readSite("wardens",1);envoy("wardens");choose("Hear the dispute");choose("Hold the existing links");choose("Leave");
    goto(14);envoy("veil");choose("Accept");choose("Leave");
    goto(15);readSite("veil",0);
    goto(17);readSite("veil",1);envoy("veil");choose("Hear the dispute");choose("Give the patients");choose("Leave");
    const potions=c.game.player.witchPotions.resist;
    check(potions===1,"faction reward used the existing witch potion inventory");
    goto(19);envoy("hollow");choose("Accept");choose("Leave");
    c.factionJournal();check(!text().includes("secretly shared records"),"the hidden pact is not shown after both factions are known");choose("Leave");
    goto(20);readSite("hollow",0);
    goto(22);readSite("hollow",1);envoy("hollow");choose("Hear the dispute");choose("Restore the right");choose("Leave");
    check(Object.values(factions().affairs).every(q=>q.status==="resolved")&&!factions().allegiance,"all five quests permit independence");
    check(factions().ties["ashen/hollow"]===-90&&factions().ties["ashen/veil"]===-22,"choices move mutable relations while the old feud remains");
    c.factionJournal();
    check(text().includes("secretly shared records")&&text().includes("Threshold palimpsest"),"the dossier records the discovered pact and its evidence");
    choose("Leave");check(c.loadRun(),"political state saved");
    check(c.game.story.factions.affairs.hollow.status==="resolved"&&c.game.player.witchPotions.resist===potions,"quest and one-time rewards persisted");
  `);

  await storyScenario("oaths, rivalry, covert cooperation and expiring passage change access", `
    enterFloor();
    const f=c.game.story.factions;
    goto(11);envoy("wardens");choose("Accept");choose("Leave");
    goto(12);readSite("wardens",0);
    goto(13);readSite("wardens",1);envoy("wardens");choose("Hear the dispute");choose("Hold the existing links");
    talkTerms();choose("Pledge allegiance");choose("Leave");
    check(f.allegiance==="wardens"&&f.reputation.hollow===-12,"oath imposes a cost with the old rival");
    goto(19);envoy("hollow");
    check(text().includes("patron is our rival"),"rival disables the official commission");
    talkTerms();choose("Arrange private cooperation");
    choose("Accept");choose("Leave");
    check(f.covert==="hollow"&&f.allegiance==="wardens"&&f.affairs.hollow.status==="active","covert alliance opens the commission without switching oaths");
    goto(20);readSite("hollow",0);
    goto(22);readSite("hollow",1);envoy("hollow");choose("Hear the dispute");choose("Entrust the record");
    const former=f.reputation.wardens;
    c.game.player.gold=200;c.game.player.brassKeys=2;
    f.reputation.hollow=45;
    talkTerms();choose("Leave your patron");choose("Leave");
    check(!f.allegiance&&f.defection.to==="hollow"&&f.reputation.wardens===former-25&&f.reputation.hollow===35&&!f.covert,"defection pending");
    check(c.game.player.gold===80&&c.game.player.brassKeys===1,"switch fee");
    goto(23);envoy("hollow");talkTerms();choose("Complete your oath");choose("Leave");
    check(f.allegiance==="hollow"&&!f.defection&&f.reputation.wardens<former-25,"later ceremony");
    goto(24);
    const recess=supply("recess"),chamber=c.game.dungeon.secretRooms[0];
    if(chamber){near({x:chamber.doorX,y:chamber.doorY});c.interactTarget()}
    near(recess);c.interactTarget();
    check(text().includes("deny access"),"loss of Warden patronage closes the protected reward");choose("Leave");
    c.factionJournal();choose("Terms · The Hollow Covenant");choose("Renounce your public oath");choose("Leave");
    const drop=supply("independent");near(drop);c.interactTarget();choose("Leave");
    check(Object.hasOwn(f.events,"recess.independent")&&!supply("recess"),"independence opens the alternative route without claiming the other reward");
    c.game.player.brassKeys++;
    c.factionJournal();choose("Terms · The Hollow Covenant");
    const keys=c.game.player.brassKeys;
    choose("Trade a Brass Key");choose("Leave");
    check(f.truce.id==="hollow"&&f.truce.until===25&&c.game.player.brassKeys===keys-1,"safe-conduct is limited and paid for");
    goto(26);check(f.truce===null,"passage expires after its two floors");
  `);

  await storyScenario("Eldrin can secretly help a friend the Ashen Order considers hostile", `
    enterFloor();
    talk("archivist");choose("stone knew your name");choose("Leave");
    near(findItem("liftSigil"));c.interactTarget();
    talk("archivist");choose("Show him the sigil");choose("Leave");
    goto(14);envoy("veil");choose("Accept");choose("Leave");
    goto(15);readSite("veil",0);goto(17);readSite("veil",1);
    envoy("veil");choose("Hear the dispute");choose("Trade the method");choose("Leave");
    goto(21);talk("archivist");choose("former Ashen Order oath");
    const potions=c.game.player.potions;const f=c.game.story.factions;
    check(f.reputation.ashen<=-21&&text().includes("My own pack"),"personal loyalty changes his response to official hostility");
    choose("privately offered draught");choose("Leave");
    check(c.game.player.potions===potions+1&&f.reputation.ashen<=-21,"private aid is real without overturning the political judgment");
    check(c.loadRun()&&Object.hasOwn(c.game.story.factions.events,"ashen.clerk"),"one-time private help survives reload");
  `);

  await storyScenario("an allied ward absorbs one blow during the Void Warden encounter", `
    enterFloor();
    goto(8);envoy("ashen");choose("Accept");choose("Leave");
    goto(9);readSite("ashen",0);
    goto(10);c.damageEnemy(c.game.dungeon.enemies.find(e=>e.factionTrial==="ashen"),1e5);
    envoy("ashen");choose("Hear the dispute");choose("Destroy the carrier");choose("Leave");
    goto(25);
    const ward=supply("ward");check(ward,"qualified faction carries assistance through later biomes");
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="void-warden");boss.alert=true;
    near(ward);c.interactTarget();
    check(!document.querySelector("#modal.show")&&Object.hasOwn(c.game.story.factions.events,"ward.found"),"the combat ward can be readied without a modal");
    const player=c.game.player;
    const reduced=c.hurtPlayer(35,"Ward test",boss);player.invuln=0;
    check(c.game.cineField?.art==="crest_ashen","the ward displays the crest of the sponsoring faction");
    const plain=c.hurtPlayer(35,"Ward test",boss);
    check(reduced===plain-12&&Object.hasOwn(c.game.story.factions.events,"ward.spent"),"ward mitigates a single hit and is recorded");
    check(c.loadRun()&&Object.hasOwn(c.game.story.factions.events,"ward.spent")&&!supply("ward"),"ward cannot be collected again on reload");
  `);

  await storyScenario("faction overlays preserve seeded tiles, enemy positions and scene placement", `
    enterFloor();goto(9);
    const instance=c.game.dungeon;
    const snapshot=(d)=>JSON.stringify([d.grid,d.enemies.map(e=>[e.kind,e.x,e.y]),d.rng.next()]);
    const pity=c.game.pity;c.game.pity={...c.game.floorPityBefore};
    const baseline=c.generateFloor(9);c.game.pity=pity;
    const coords=[site("ashen",0).x,site("ashen",0).y];
    check(snapshot(instance)===snapshot(baseline),"positions and next RNG draw match the original generator");
    check(c.loadRun(),"reload political overlay");
    check(coords.every((value,i)=>value===[site("ashen",0).x,site("ashen",0).y][i]),"same seed repeats evidence coordinates");
  `);

  await storyScenario("floor slides wait indefinitely, support Back and Skip, and replay without moving the hero", `
    const p=c.game.player,position=[p.x,p.y];
    const control=(key)=>document.querySelector('[data-cine="'+key+'"]');
    const key=(code,repeat=false)=>window.dispatchEvent(new KeyboardEvent("keydown",{code,repeat,bubbles:true,cancelable:true}));
    check(c.scene?.id==="floor.1"&&title()==="The First Burial"&&text().includes("Ancient Catacombs"),"the first slide shows the floor title and biome");
    check(document.querySelector(".reveal-kicker").textContent==="Floor 1"&&control("back").hidden,"floor number and no back button on slide one");
    check(!c.attack(),"world input is paused during the slides");
    c.cinematicStep(.9);
    check(c.camera.zoom>1&&c.scene.beat===0,"world framing eases onto the first slide");
    c.cinematicStep(40);key("KeyQ");key("KeyE");check(c.scene?.beat===0,"time and unrelated gameplay keys leave the slide in place");
    key("Enter");check(c.scene.beat===1&&!control("back").hidden&&text().includes("kings of Vael"),"Enter opens the environmental slide");
    key("Enter",true);check(c.scene.beat===1,"a held key does not advance twice");
    control("next").dispatchEvent(new MouseEvent("click",{bubbles:true,detail:2}));
    check(c.scene.beat===1,"a double-click cannot carry through to the next page");
    control("back").click();check(c.scene.beat===0,"Back returns to the title");
    control("skip").click();
    check(c.scene.beat===2&&text().includes("RETURNED")&&control("next").textContent==="Enter Floor","Skip selects the final objective slide");
    check(p.x===position[0]&&p.y===position[1]&&!c.attack(),"skip does not move the hero or enter the floor");
    key("Space");check(!c.scene&&c.camera.zoom===1&&!document.querySelector("#modal.show"),"Space on Enter Floor begins gameplay");
    const ready=p.attackCd;
    key("Space",true);
    check(p.attackCd===ready&&!c.game.attackBuffer,"holding Space across the transition does not attack");
    window.dispatchEvent(new KeyboardEvent("keyup",{code:"Space",bubbles:true,cancelable:true}));
    check(c.game.story.cinematics.includes("floor.1"),"the completed introduction is written to the save");
    check(c.loadRun()&&!c.scene&&!document.querySelector("#modal.show"),"resume skips the completed introduction");
    c.loadFloor(1);check(!c.scene,"revisiting a viewed floor also goes straight to gameplay");
    c.cinematicArchive();choose("Floor introductions");choose("Floor 1 · The First Burial");
    check(c.scene.replay&&c.camera.zoom===1,"replay leaves the live dungeon camera stable");
    c.cinematicStep(20);check(c.scene.beat===0,"replay waits on its title slide");
    control("skip").click();choose("Back to floor archive");
    check(title()==="Floor introductions"&&c.game.story.cinematics.filter(id=>id==="floor.1").length===1,"replaying adds no duplicate progress");
    choose("Back to scene archive");choose("Leave");
    check(JSON.stringify(c.probeCinematicAudio())==="[0,0,1]","cues respect the audio unlock and mute settings");
  `);

  await storyScenario("version-8 saves open without replaying the opening or losing political data", `
    enterFloor();
    goto(6);envoy("free");choose("Accept");choose("Leave");
    const old=JSON.parse(localStorage.getItem("abyssalSave"));
    old.v=8;old.schemaVersion=8;delete old.story.cinematics;
    localStorage.setItem("abyssalSave",JSON.stringify(old));
    check(c.loadRun()&&!c.scene&&c.game.floor===6,"legacy run resumes at its floor");
    check(c.game.story.cinematics.join()==="floor.6"&&c.game.story.factions.affairs.free.status==="active","migration unlocks only the visited floor introduction");
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===12,"version-12 save written");
  `);

  await page("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  try {
    for(const [width,height] of [[320,640],[480,320],[844,390],[1044,576],[1366,768],[1566,865],[1920,1080]]){
      await page("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<900});
      await storyScenario(`all boss introductions fit without scrolling at ${width}×${height}`, `
        enterFloor();
        for(const id of Object.keys(c.CINE_BOSS)){
          c.showBossReveal(id); // Archive replays have the longer action label.
          const card=c.scene.card, frame=card.getBoundingClientRect();
          const find=selector=>card.querySelector(selector);
          await find(".boss-reveal-art img").decode();
          check(find(".boss-reveal-lore").textContent===c.BOSS_STORY[id].intro,id+" has its complete lore");
          check(card.scrollHeight<=card.clientHeight && card.scrollWidth<=card.clientWidth,id+" scrolls");
          const boxes=[];
          for(const selector of [".reveal-kicker","#modalTitle",".reveal-eyebrow",".cine-caption",".boss-reveal-lore",".boss-reveal-art img","#modalActions .primary"]){
            const r=find(selector).getBoundingClientRect();
            check(r.width>0 && r.height>0 && r.left>=Math.max(frame.left,0) && r.right<=Math.min(frame.right,innerWidth)
              && r.top>=Math.max(frame.top,0) && r.bottom<=Math.min(frame.bottom,innerHeight),id+" clipped "+selector);
            check(boxes.every(b=>r.left>=b.right || r.right<=b.left || r.top>=b.bottom || r.bottom<=b.top),id+" overlap at "+selector);
            boxes.push(r);
          }
          c.closeModal();
        }
      `);
    }
  } finally {
    await page("Emulation.clearDeviceMetricsOverride");
    await page("Emulation.setEmulatedMedia",{features:[]});
  }

  await storyScenario("all five bosses reveal on engagement, then transition in combat and play their defeat scenes", `
    enterFloor();
    const floors=[[5,"bone-regent","The Undead King"],[10,"mycelium-matriarch","The Colony Unbound"],[15,"cinder-colossus","The Furnace Breaks"],[20,"glacial-sovereign","The Winter Crown Shatters"],[25,"void-warden","The Warden’s Final Watch"]];
    const captions=new Set(),effects=new Set();
    for(const [floor,id,phase] of floors){
      goto(floor);const d=c.game.dungeon,boss=d.enemies.find(e=>e.bossId===id);
      check(boss&&!c.scene,"floor briefing did not trigger the encounter");
      boss.hp=boss.maxHp*.99;c.step();
      check(c.scene?.id==="intro."+id&&!boss.alert,"guardian has not begun combat during presentation");
      c.cinematicStep(1.25);effects.add(c.scene.spec.effect);captions.add(document.querySelector(".cine-caption").textContent);
      check(c.camera.zoom===1,"boss panel keeps gameplay scale");
      const titleEl=document.querySelector("#modalTitle"),epithet=document.querySelector(".boss-reveal .reveal-eyebrow")||document.querySelector(".cine-boss .reveal-eyebrow");
      check(titleEl.textContent===boss.name.toUpperCase()&&epithet.textContent.length>8,"cinematic title and epithet match the guardian");
      check(parseFloat(getComputedStyle(titleEl).fontSize)>=31,"boss title is rendered prominently");
      c.cinematicStep(90);c.step(30);
      window.dispatchEvent(new KeyboardEvent("keydown",{code:"Escape",bubbles:true,cancelable:true}));
      document.querySelector("#modal").click();
      check(c.scene?.id==="intro."+id&&document.querySelector("#modal.show")&&!boss.alert,"waiting, Escape, and the backdrop never start combat");
      choose("Continue");
      c.step();check(boss.alert&&!c.scene,"normal awakening behavior resumes once");
      boss.hp=boss.maxHp*.43;c.step();
      check(c.game.cinePhase?.id===id&&!c.scene&&(boss.phase2||boss.summoned),"phase warning keeps the simulation active: "+phase);
      c.cinematicStep(0);
      c.damageEnemy(boss,1e6);
      check(c.scene?.id==="defeat."+id&&d.chests.some(chest=>chest.bossId===id),"original reward chest and new defeat scene both appear");
      c.cinematicStep(.55);check(c.camera.zoom===1,"defeat keeps gameplay scale");
      window.dispatchEvent(new KeyboardEvent("keydown",{code:"Escape",cancelable:true}));
      check(document.querySelector("#modal.show"),"skip preserves the original post-boss action");
      if(id==="bone-regent")check([...document.querySelectorAll("#modalActions button")].some(b=>b.textContent.includes("final order")),"skipping Aldric’s scene retains the verdict");
      choose("Continue");
      check(c.camera.zoom===1&&c.game.story.cinematics.includes("defeat."+id),"defeat resets camera and unlocks replay");
    }
    check(captions.size===5&&effects.size===5,"encounters use distinct captions and visual motifs");
  `);

  await storyScenario("NPCs show the full conversation without a zoom and respond to choices", `
    enterFloor();
    for(const [role,id] of [["archivist","eldrin"],["merchant","mira"]]){
      talk(role);c.cinematicStep(1);
      const panel=document.querySelector(".story-dialogue");
      check(!c.scene&&c.camera.zoom===1&&panel.dataset.mood==="neutral","stationary first meeting");
      check(!document.querySelector(".cine-controls,.cine-full-text,.cine-dialogue-reveal")&&panel.textContent.length>50,"dialogue is immediately readable");
      check(c.game.story.cinematics.includes("meet."+id),"meeting is archived");
      if(role==="archivist")choose("Leave");
    }
    choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");
    check(document.querySelector(".story-dialogue").dataset.mood==="happy","Mira warms after the player keeps their promise");choose("Leave");
    descend();enterFloor();talk("merchant");choose("Threaten to name");
    check(document.querySelector(".story-dialogue").dataset.mood==="angry"&&text().includes("papers are mine"),"a threat changes performance and dialogue");choose("Leave");
  `);

  await storyScenario("the secret chamber reveal preserves movement and unlocks environmental replay", `
    enterFloor();goto(4);
    const chamber=c.game.dungeon.secretRooms[0];
    check(chamber,"fixture generated a hidden chamber");
    near({x:chamber.doorX,y:chamber.doorY});c.interactTarget();
    check(chamber.opened&&c.game.cineField?.spec.title==="A hidden chamber"&&!c.scene,"opening the wall triggers a nonblocking environmental effect");
    c.cinematicStep(0);
    c.cinematicArchive();choose("A hidden chamber");
    check(c.scene?.replay,"the discovered room can be replayed from the archive");
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"Escape",cancelable:true}));choose("Leave");
    check(c.game.story.cinematics.filter(id=>id==="chamber").length===1,"replay does not repeat the room discovery");
  `);

  await storyScenario("completes the late objectives and earns the Hidden Truth through gameplay choices", `
    enterFloor();
    talk("merchant");choose("preserve the missing names");choose("Leave");
    talk("archivist");choose("stone knew your name");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    near(findItem("liftSigil"));c.interactTarget();
    talk("archivist");choose("Testify from the fragment");choose("Ask who signed");choose("Keep the counterfoil");choose("Leave");
    descend();enterFloor();read("witnessStone");
    talk("merchant");choose("return the ferry dispatch");choose("Leave");
    talk("archivist");choose("notes on the second witness");choose("Leave");
    descend();enterFloor();read("dispatch");
    descend();enterFloor();read("testimony");
    const riverRoom=c.game.dungeon.secretRooms[0];
    if(riverRoom){near({x:riverRoom.doorX,y:riverRoom.doorY});c.interactTarget()}
    read("riverCopy");talk("archivist");choose("sign a correction");choose("Leave");
    talk("merchant");choose("Return the original to Mira");choose("Leave");
    descend();enterFloor();defeatBoss("bone-regent",false);
    choose("Read the King’s final order");choose("two witnesses’ care");choose("Continue exploring");

    c.loadFloor(6);
    check(c.scene?.id==="floor.6"&&document.querySelector("#objChip").textContent.includes("Bed Four"),"the later chapters use the normal objective and cinema UI");
    enterFloor();readDepth("wardRegister");choose("Leave");
    talk("merchant");choose("Talk about the Freebound");choose("Accept");choose("Leave");
    goto(7);readSite("free",0);readDepth("lysa");
    const healing=c.game.player.potions;
    choose("Send her with the living witnesses");choose("Continue");
    check(depth().survivor==="safe"&&c.game.player.potions===healing,"the earlier two-witness choice opens a free escort");
    goto(8);readSite("free",1);envoy("free");choose("Hear the dispute");choose("Release the common rations");choose("Leave");
    goto(9);readDepth("patientReply");choose("Leave");
    goto(10);defeatBoss("mycelium-matriarch");
    goto(11);readDepth("casting");choose("Leave");envoy("wardens");choose("Accept");choose("Leave");
    goto(12);readSite("wardens",0);
    goto(13);readDepth("spentLink");choose("Release the name bound into the link");choose("Continue");readSite("wardens",1);
    envoy("wardens");choose("Hear the dispute");choose("Renew the oath");choose("Leave");
    goto(15);defeatBoss("cinder-colossus");
    goto(16);readDepth("winter");choose("Leave");
    goto(18);readDepth("duplicate");choose("Send a copy to the ferry crews");choose("Continue");
    goto(20);defeatBoss("glacial-sovereign");
    goto(21);readDepth("firstBurials");choose("Leave");
    goto(23);readDepth("returnMark");check(c.scene?.id==="depths.returnMark","return signature receives its own scene");choose("Leave");
    goto(24);readDepth("lastDispatch");choose("Leave");
    const ledger=depthItem("ledger"),room=c.game.dungeon.secretRooms[0];
    check(ledger,"evidence uncovers the first ledger's site");
    if(ledger.depthChamber){
      check(ledger.depthChamber===room&&!room.opened,"ledger is protected by the floor's secret chamber");
      near({x:room.doorX,y:room.doorY});c.interactTarget();
      check(room.opened,"the ordinary search mechanic unlocks the first ledger");
    }
    readDepth("ledger");choose("Leave");
    const echo=c.game.dungeon.enemies.find(e=>e.depthsEcho),runes=c.game.player.amethystRunes||0;
    check(echo&&echo.name==="The Unwritten Echo","reading the ledger awakens the optional encounter");
    c.damageEnemy(echo,1e6);choose("Leave");
    check(depth().echo&&c.game.player.relics.includes("witnessThread")&&c.game.player.amethystRunes===runes+2,"secret encounter awards the relic and crafting materials once");
    check(c.game.player.gearBag.some(g=>g.signature==="witnessPlate"),"the secret encounter awards a named chest piece");
    check(c.loadRun(),"the hidden quest is saved");
    check(!c.game.dungeon.enemies.some(e=>e.depthsEcho)&&!depthItem("ledger"),"echo and ledger cannot be farmed after reload");
    goto(25);check(depthItem("refuge"),"the ferry crews send supplies ahead");
    defeatBoss("void-warden");
    check(c.game.story.completed.slice().sort().join() === "1,2,3,4,5,6","all chapters have completed");
    check(c.evaluateDepthsEndings(c.game).includes("endTruth"),"the Hidden Truth is available from earned, independent decisions");
    const previous=c.game.story.factions.allegiance;c.game.story.factions.allegiance="ashen";
    check(!c.evaluateDepthsEndings(c.game).includes("endTruth"),"one-sided allegiance cannot substitute for the independent witness route");
    c.game.story.factions.allegiance=previous;
    openVerdict();choose("Return the record");check(title()==="The Hidden Truth"&&c.scene?.spec.effect==="ice","the secret ending plays its own cinematic");
    choose("Read the epilogue");
    check(text().includes("failed evacuation order")&&text().includes("Lysa testifies")&&text().includes("Political aftermath"),"the resolution reflects the rescued witness and the full political result");
    choose("Leave");goto(26);
    check(depthItem("epilogue")&&c.scene===null,"the world reveal leaves its own actionable cache");
    readDepth("epilogue");choose("Continue");
    check(c.loadRun(),"postgame reload");
    check(!depthItem("epilogue")&&depth().resolution.world==="witnessed","the postgame cache and canonical ending survive");
  `);

  await storyScenario("seals the Door at a permanent cost and preserves completed saves across New Game Plus and a fresh run", `
    enterFloor();goto(25);defeatBoss("void-warden");
    const hp=c.game.player.maxHp,shards=c.game.player.forgeShards;
    check(c.evaluateDepthsEndings(c.game).join()==="endSeal","an unaligned critical path always has one reachable ending");
    openVerdict();choose("Leave the final page unread");
    check(c.game.player.maxHp===hp-12&&c.game.player.forgeShards===shards+4,"Guardian sacrifice and reward are applied once");
    choose("Continue exploring");
    c.collectRelic("witnessThread");c.closeModal();c.saveRun(c.game.pity);
    const completed=localStorage.getItem("abyssalSave");
    c.depthsPostGame();choose("Replay the ending");check(c.scene?.replay,"the endgame record opens the unlocked scene");choose("Leave");
    c.depthsPostGame();choose("Start New Game Plus");choose("Carry Witness Thread");document.querySelector('[data-run-difficulty="veteran"]').click();document.querySelector('[data-run-event="void"]').click();choose("Review expedition");choose("Start Adventure");
    check(c.game.plusRun&&c.game.floor===1&&c.game.player.level===1&&c.game.player.relics.join()==="witnessThread","only the chosen relic carries into a level-one Plus run");
    check(localStorage.getItem("abyssalSave")===completed&&!!localStorage.getItem("abyssalSavePlus"),"starting Plus preserves the standard save byte for byte");
    enterFloor();goto(2);
    const side=c.game.dungeon,oldPity=c.game.pity;c.game.pity={...c.game.floorPityBefore};
    const plain=c.generateFloor(2);c.game.pity=oldPity;
    check(side.enemies[0].maxHp>plain.enemies[0].maxHp&&side.enemies[0].damage>plain.enemies[0].damage,"Plus scales the generated enemies after floor 1");
    check(c.loadRun()&&c.game.plusRun&&depth().plusRelic==="witnessThread"&&c.game.runConfig.difficulty==="veteran"&&c.game.runConfig.events.includes("void"),"Plus choices and carry-over persist on resume");
    goto(4);talk("witch");document.querySelector("[data-dose]").click();choose("I’ll check");choose("Leave");
    check(c.loadRun()&&remember("morgwen","dosePromise")&&c.game.story.quests.dose.step==="bell"&&localStorage.getItem("abyssalSave")===completed,"Plus quest progress remains in its own slot");
    c.game.player.invuln=0;c.hurtPlayer(1e5,"test");
    check(!localStorage.getItem("abyssalSavePlus")&&localStorage.getItem("abyssalSave")===completed,"a Plus death clears only its own active slot");
    choose("Main menu");document.querySelector(".ts-run-slots").click();choose("Standard · The Last Guardian");
    check(depth().ending==="endSeal"&&!c.game.plusRun&&c.game.player.forgeShards===shards+4,"completed Standard save remains playable and is never rewarded twice");
    c.showTitle();c.tsAct("new");c.csStart();choose("Review expedition");choose("Start Adventure");
    const archived=Object.keys(localStorage).find(key=>key.startsWith("abyssalCompleted."));
    check(archived&&JSON.parse(localStorage.getItem(archived)).story.endgame.ending==="endSeal"&&c.game.floor===1,"explicit fresh descent archives the old completed run");
  `);

  await storyScenario("lets an equipped claimant ascend and applies an actual floor-26 consequence", `
    enterFloor();goto(13);readDepth("spentLink");choose("Keep the link intact");choose("Continue");
    goto(23);readDepth("returnMark");choose("Leave");
    goto(25);defeatBoss("void-warden");
    check(!c.evaluateDepthsEndings(c.game).includes("endAscend"),"the intact link alone cannot command the Door");
    c.game.player.weaponUpgrades[c.game.player.weapon]=3;
    c.collectRelic("abyssalIdol");c.closeModal();
    check(c.evaluateDepthsEndings(c.game).includes("endAscend"),"a forged weapon and the Idol offer the independent power route");
    openVerdict();choose("Take the binding");
    check(c.game.player.relics.includes("lastDoorKey")&&c.scene?.spec.effect==="void"&&depth().resolution.positions.wardens===-16,"power changes gear and provokes the Deepwardens");
    choose("Continue exploring");goto(26);
    check(c.game.dungeon.enemies.some(e=>e.elite&&e.name.startsWith("Tribute Envoy")),"the new ruler gets a distinct elite encounter");
    check(depthItem("epilogue"),"the new ruler has a different cache");
  `);

  await storyScenario("fractures the coalition after a genuine betrayal and keeps Mira’s resulting memory", `
    enterFloor();goto(2);read("witnessStone");
    talk("merchant");choose("return the ferry dispatch");choose("Leave");
    goto(3);read("dispatch");talk("merchant");choose("File it with Eldrin");choose("Leave");
    goto(7);readDepth("lysa");choose("Carry her testimony");
    check(document.querySelector(".lysa-pose img").dataset.pose==="sad","farewell expression");
    choose("Continue");
    goto(23);readDepth("returnMark");choose("Leave");
    goto(25);defeatBoss("void-warden");goto(26);openVerdict();choose("Divide the seals");
    check(remember("mira","dispatchBetrayed")&&c.scene?.spec.effect==="embers"&&depth().resolution.world==="fractured","betrayal and the lost witness lead to the Fractured World");
    choose("Read the epilogue");
    check(text().includes("speaks to you in public only")&&text().includes("Bed Four remains empty")&&text().includes("Withdrew support"),"epilogue records the individual fallout and political collapse");
    choose("Leave");check(c.loadRun()&&depth().ending==="endFracture"&&depth().resolution.survivor==="lost","fracture and its character consequences persist");
    goto(27);check(depthItem("epilogue"),"a deferred verdict changes the next unexplored floor");
  `);

  await storyScenario("Warden shifts protect movement, preserve slain sentinels and never repeat rewards", `
    enterFloor();goto(25);
    const find=()=>c.game.dungeon.enemies.find(m=>m.bossId==="void-warden");
    const guards=()=>c.game.dungeon.enemies.filter(m=>m.runSummoner==="void-warden");
    let e=find();const p=c.game.player;
    e.hp*=.99;c.step();check(c.scene?.stage,"animated entrance");
    c.cinematicStep(1);c.cinematicPause();c.cinematicStep(1);check(c.scene.time===1,"pause");
    c.cinematicPause();choose("Continue");
    const tick=ratio=>{e.hp=e.maxHp*ratio;c.updateVoidWarden(e,c.game.player,c.game.dungeon,1/60,true,88)};
    tick(.66);check(e.wardenPhase===1,"66 percent still bound");
    tick(.659);check(guards().length===3&&e.wardShift>0&&p.invuln>0&&!c.paused,"three sentinels and a safe transition");
    const hp=p.hp;c.hurtPlayer(40,"transition");check(p.hp===hp,"protected");
    p.dashCd=0;c.dash();check(p.dash>0,"player can still act");
    tick(.67);check(e.wardenPhase===2,"regeneration never reverses the transition");
    tick(.32);check(e.wardenPhase===2,"32 percent still broken");
    c.damageEnemy(guards()[0],1e6);c.saveRun(c.game.pity);
    check(c.loadRun(),"reload");e=find();c.step();
    check(!c.scene&&e.wardenPhase===2&&guards().length===2,"no replay or respawn");
    tick(.319);check(e.wardenPhase===3&&guards().length===2,"final form, no second summon");
    c.damageEnemy(e,1e6);check(c.scene?.stage&&text().includes(c.BOSS_STORY[e.bossId].defeat),"animated release with full story");
    c.cinematicStep(3);check(c.wardenPose(e)[1]===c.wardenSheet().m.death.length-1,"final resting pose");
    const rewards=()=>[c.game.player.skillPoints,c.game.player.gold,c.game.player.emberCores,c.game.dungeon.chests.filter(a=>a.bossId===e.bossId).length].join();
    const after=rewards();choose("Continue");c.cinematicReplay("defeat.void-warden");
    check(c.scene?.stage&&c.scene.replay,"replay uses the same stage");
    c.cinematicStep(3);c.closeModal();check(c.loadRun()&&!find()&&rewards()===after,"replay and reload grant nothing twice");
  `);

  await storyScenario("telegraphs all three Warden phases and supports in-fight anchor counterplay", `
    enterFloor();goto(25);
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="void-warden"),p=c.game.player,d=c.game.dungeon;
    check(["memory","iron","name"].every(id=>depthItem("anchor."+id)),"the existing Warden floor has three interactable anchors");
    boss.alert=true;c.updateVoidWarden(boss,p,d,.03,true,94);
    boss.wardRecover=0;c.updateVoidWarden(boss,p,d,.03,true,94);
    check(boss.wardenPhase===1&&boss.wardCast.kind==="charge","opening phase visibly locks a charge");
    const charge=boss.wardCast;
    c.cinematicStep(0);
    const aim=charge.aim;
    p.x+=70;p.y-=35;c.updateVoidWarden(boss,p,d,.1,true,108);
    check(boss.wardCast.aim===aim&&boss.wardCast.left<charge.duration,"the player can move out of the locked windup");
    c.resolveWardenCast(boss,p,d,charge);
    check(boss.wardCharge&&boss.wardCharge.left<.5,"the charge releases in its telegraphed direction");
    boss.hp=boss.maxHp*.61;c.updateVoidWarden(boss,p,d,.03,true,94);
    check(boss.wardenPhase===2&&c.game.cinePhase.id==="void-warden"&&boss.summoned,"66% transition swaps patterns and summons once");
    const anchor=depthItem("anchor.memory");near(anchor);
    boss.wardRecover=0;c.updateVoidWarden(boss,p,d,.03,true,94);
    check(boss.wardCast.anchor==="memory","phase two winds up a pulse at the nearest active anchor");
    c.interactTarget();
    check(depth().anchors.includes("memory")&&!boss.wardCast,"interacting cancels that pulse immediately");
    boss.hp=boss.maxHp*.27;c.updateVoidWarden(boss,p,d,.03,true,94);
    check(boss.wardenPhase===3&&c.game.cinePhase.title.includes("FINAL INJUNCTION"),"last phase has its own transition");
    boss.wardRecover=0;c.updateVoidWarden(boss,p,d,.03,true,94);
    const cast=boss.wardCast;check(cast.kind==="ring"&&cast.inner<cast.outer,"last phase has both close and distant safe spaces");
    p.x=boss.x;p.y=boss.y;p.invuln=0;
    const hp=p.hp;c.resolveWardenCast(boss,p,d,cast);
    check(p.hp===hp,"staying within the inside safe zone avoids damage");
    const vulnerable=arenaPoint(wardenBand(cast));
    if(vulnerable){
      p.x=vulnerable.x;p.y=vulnerable.y;p.invuln=0;
      c.resolveWardenCast(boss,p,d,cast);
      check(p.hp<hp,"standing in the marked band takes damage");
    }
    function wardenBand(zone){
      const distance=(zone.inner+zone.outer)/2;
      return [0,Math.PI/2,Math.PI,Math.PI*1.5].map(a=>({x:zone.x+Math.cos(a)*distance,y:zone.y+Math.sin(a)*distance}));
    }
    function arenaPoint(points){
      return points.find(point=>c.lineOfSight(cast.x/24,cast.y/24,point.x/24,point.y/24)&&d.grid[Math.floor(point.y/24)]?.[Math.floor(point.x/24)]);
    }
    check(c.loadRun()&&depth().anchors.includes("memory"),"quieted anchor survives reload");
    c.game.player.liftSigils=1;c.useLiftSigil();check(c.game.floor===25,"arriving at the Lift cannot skip the Warden");
  `);

  await storyScenario("Orin tempers a qualified item once at the ordinary upgrade cap", `
    enterFloor();goto(11);readDepth("casting");choose("Leave");goto(12);
    const p=c.game.player;
    p.weaponUpgrades[p.weapon]=2;p.emberCores=4;p.amethystRunes=4;
    talk("blacksmith");choose("Read the first casting ledger");choose("Temper");
    check(p.weaponUpgrades[p.weapon]===3&&p.emberCores===2&&p.amethystRunes===2&&depth().tempered,"alternate material recipe uses the normal plus-three cap");
    check(!document.querySelector("#modalActions").textContent.includes("casting ledger"),"the alternate recipe can only be used once");
    choose("Leave the forge");check(c.loadRun()&&depth().tempered,"forge choice and equipment rank persist");
  `);

  await storyScenario("places the hidden ledger and arena anchors reproducibly across eight different dungeon seeds", `
    enterFloor();
    const seeds=[1,177,711,65537,0x1234abcd,0xabcdef12,0xfedcba98,0xffffffff];
    let hidden=0;
    for(const seed of seeds){
      c.game.runSeed=seed;
      depth().discoveries=["duplicate"];
      goto(24);
      const ledger=depthItem("ledger"),loc=[ledger.x,ledger.y];
      if(ledger.depthChamber)hidden++;
      check(c.loadRun(),"reopens the saved floor with its original loot state");
      check(loc.join()===[depthItem("ledger").x,depthItem("ledger").y].join(),"ledger placement remains deterministic for "+seed);
      goto(25);
      const arena=c.game.dungeon,warden=arena.enemies.find(e=>e.bossId==="void-warden");
      const anchors=arena.items.filter(item=>item.depthId?.startsWith("anchor."));
      check(anchors.length===3&&new Set(anchors.map(it=>it.x+","+it.y)).size===3,"three distinct anchors on seed "+seed);
      check(anchors.every(it=>Math.hypot((it.x+.5)*24-warden.x,(it.y+.5)*24-warden.y)<=7.1*24),"the anchors are placed within reach of the arena on seed "+seed);
    }
    check(hidden>=6,"most tested seeds preserve the chamber as a hidden gate for the ledger");
  `);

  await storyScenario("migrates a completed version-9 ending without changing health, rewards, or its outcome", `
    enterFloor();goto(25);defeatBoss("void-warden");
    openVerdict();choose("Leave the final page unread");choose("Continue exploring");
    const key="abyssalSave",old=JSON.parse(localStorage.getItem(key));
    old.schemaVersion=9;old.v=9;delete old.story.endgame;delete old.plusRun;
    localStorage.setItem(key,JSON.stringify(old));
    check(c.loadRun(),"version-9 completed descent opens");
    check(depth().ending==="endSeal"&&c.game.player.maxHp===old.player.maxHp&&c.game.player.forgeShards===old.player.forgeShards,"migration preserves the old result without playing it again");
    c.depthsPostGame();choose("Read character epilogues");
    check(text().includes("Political aftermath")&&c.scene?.id==="epilogue.endSeal","older run can read its ending-specific epilogue");
  `);

  await t.test("every embedded art entry decodes as a bounded transparent PNG", async () => {
    const decoded = await evaluate(page, "(async()=>{return await combatTest.decodeArt()})()");
    assert.equal(decoded.invalid.length,0,decoded.invalid.join(", "));
    assert.ok(decoded.count>=100);
    assert.ok(decoded.bytes<320_000,"art fits the standalone HTML budget");
    assert.ok(decoded.pixels<500_000,"decoded art stays within a modest canvas texture budget");
  });

  await storyScenario("draws the right faces, props and faction artwork through the game UI", `
    const art=(key,root=document)=>root.querySelector('[data-art="'+key+'"]');
    const visibleArt=async(key,root=document)=>{
      const img=art(key,root);
      check(img,"missing "+key);await img.decode();
      check(img.naturalWidth>0&&img.getBoundingClientRect().width>0,"visible decoded art "+key);
      return img.src;
    };
    check(document.querySelector(".arrival-scene").dataset.scene==="1","burial illustration");enterFloor();
    const modal=document.querySelector("#modal");
    talk("merchant");const neutral=await visibleArt("portrait_mira_neutral",modal);
    choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");
    const happy=await visibleArt("portrait_mira_happy",modal);
    check(happy!==neutral,"portrait expression uses different source pixels");choose("Leave");
    talk("archivist");await visibleArt("portrait_eldrin_neutral",modal);choose("Leave");
    c.storyJournal();await visibleArt("badge_trust",modal);choose("Leave");

    const locations=[[6,"free"],[8,"ashen"],[11,"wardens"],[14,"veil"],[19,"hollow"]];
    for(const [floor,id] of locations){
      goto(floor);
      near(c.game.dungeon.npcs.find(n=>n.faction===id&&n.role==="factionEnvoy"));
      const artOnCanvas=await c.drawArtFrame();
      check(artOnCanvas.includes("envoy_"+id)&&artOnCanvas.includes("crest_"+id),"envoy and correct crest render on floor "+floor);
      envoy(id);await visibleArt("portrait_"+id+"_neutral",modal);await visibleArt("crest_"+id,modal);choose("Leave");
    }
    c.factionJournal();
    for(const [,id] of locations)await visibleArt("crest_"+id,modal);
    choose("Leave");
  `);

  await storyScenario("Lysa animates at Bed Four and keeps the same rescue interaction", `
    enterFloor();goto(7);
    const item=depthItem("lysa"),before=JSON.stringify(item);
    near(item);
    const idle=await c.wardFrame(0),blink=await c.wardFrame(1.55);
    check(idle[1]===0&&blink[1]===0&&blink[0]!==idle[0],"idle cycle blinks");
    for(let i=0;i<8;i++){
      const right=await c.wardFrame(3+i/8),left=await c.wardFrame(7+i/8);
      check(right[0]===i&&left[0]===i&&right[1]===1&&left[1]===1&&!right[2]&&left[2],"walk cell "+i);
    }
    check(JSON.stringify(item)===before,"animation keeps the same interaction point");
    readDepth("lysa");
    const sprite=document.querySelector(".lysa-pose img");
    await sprite.decode();
    check(sprite.dataset.pose==="worried"&&sprite.getAnimations().length===1,"speaking pose");
    check(sprite.naturalWidth===256&&sprite.naturalHeight===220,"five complete rows of eight poses");
    const sample=document.createElement("canvas"),g=sample.getContext("2d",{willReadFrequently:true});
    sample.width=32;sample.height=44;
    for(let row=0;row<5;row++){
      const poses=new Set();
      for(let i=0;i<8;i++){
        g.clearRect(0,0,32,44);
        g.drawImage(sprite,i*32,row*44,32,44,0,0,32,44);
        const pixels=g.getImageData(0,0,32,44).data;
        const ink=y=>pixels.slice(y*128,(y+1)*128).some(v=>v);
        check(ink(5)&&ink(24)&&ink(40)&&!ink(0)&&!ink(43),"head, body and feet fit in each frame");
        poses.add(sample.toDataURL());
      }
      check(poses.size>=4,"distinct drawings on row "+row);
    }
    const potions=c.game.player.potions;
    choose("Give her a healing draught");
    check(document.querySelector(".lysa-pose img").dataset.pose==="happy","rescue expression");
    choose("Continue");
    check(c.game.player.potions===potions-1&&!depthItem("lysa")&&depth().survivor==="safe","rescued once");
    check(!await c.wardFrame(0),"no duplicate actor after departure");
  `);

  await storyScenario("renders boss, relic, ending and New Game Plus assets at their production entry points", `
    const art=(key)=>document.querySelector('[data-art="'+key+'"]');
    enterFloor();
    c.game.story.endgame.discoveries.push("duplicate");
    goto(24);
    const chamber=depthItem("ledger").depthChamber;
    if(chamber){near({x:chamber.doorX,y:chamber.doorY});c.interactTarget()}
    if(chamber){
      check(chamber.opened,"the ledger room opens at its entrance, seed "+c.game.runSeed+" "+text().slice(0,60));
      const keys=await c.drawArtFrame();
      check(keys.includes("secret_open"),"the opened recess renders its carved doorway: "+keys.join());
    }
    readDepth("ledger");
    check(art("ledger"),"the ledger appears as art in the discovery cinematic");choose("Leave");
    const echo=c.game.dungeon.enemies.find(e=>e.depthsEcho);
    near({x:echo.x/24-.5,y:echo.y/24-.5});
    check((await c.drawArtFrame()).includes("unwritten_echo"),"the encounter renders its own silhouette on canvas");
    c.damageEnemy(echo,1e6);check(art("r_witnessThread")&&art("witnessPlate"),"the acquired relic and plate render in the reward scene");choose("Leave");
    c.openInventory();
    check([...document.querySelectorAll("#invRoot img")].some(img=>img.src===c.artSource("r_witnessThread")),"the Witness Thread uses the inventory art");
    c.closeModal();

    goto(25);
    near(depthItem("anchor.memory"));
    check((await c.drawArtFrame()).includes("anchor_memory"),"the unspent Memory anchor has an in-world model");
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="void-warden");
    boss.hp*=.99;c.step();check(c.scene?.id==="intro.void-warden"&&document.querySelector(".boss-reveal-art img[src^=data]"),"the Warden's awakening displays his illustration");
    choose("Continue");boss.alert=true;boss.wardRecover=0;
    const d=c.game.dungeon,p=c.game.player; c.updateVoidWarden(boss,p,d,.03,true,90);
    check((await c.drawArtFrame()).includes("fx_charge"),"the charge marker renders");
    const sigil=depthItem("anchor.memory");near(sigil);c.interactTarget();
    const artOnCanvas=await c.drawArtFrame();
    check(artOnCanvas.includes("anchor_quiet")&&artOnCanvas.includes("fx_fracture"),"the quieted anchor has distinct art and feedback");
    defeatBoss("void-warden");openVerdict();
    check(art("badge_endSeal")&&art("panel_verdict"),"choices and decision scene use their respective art");
    choose("Leave the final page unread");check(art("panel_endSeal"),"the recorded ending has its own plate");
    choose("Continue exploring");c.depthsPostGame();choose("Start New Game Plus");
    check(art("panel_plus"),"New Game Plus has a separate entrance plate");choose("Leave");
  `);

  await storyScenario("shows the correct slides on every campaign floor and continues into postgame", `
    const milestones=new Set([1,2,5,6,10,11,15,16,20,21,25]);
    const names=new Set(),paintings=new Set(),lines=new Set();
    const sample=document.createElement("canvas");sample.width=sample.height=32;
    const g=sample.getContext("2d");
    for(let floor=1;floor<=27;floor++){
      if(floor!==1)c.loadFloor(floor);
      const scene=c.scene;
      check(scene?.id==="floor."+floor&&document.querySelector(".reveal-kicker").textContent==="Floor "+floor,"arrival title opens for floor "+floor);
      check(scene.spec.shots.length===(milestones.has(floor)?3:2),"objectives get a third slide only where appropriate");
      const art=document.querySelectorAll(".floor-reveal-art :is(svg,img)");
      check(art.length===1&&art[0].matches(".arrival-scene img"),"one illustration per floor");
      const img=art[0],frame=img.parentElement;
      await img.decode();
      const bounds=frame.getBoundingClientRect();
      check(+frame.dataset.scene===floor&&bounds.width>0&&bounds.height>0,"visible scene "+floor);
      check(img.naturalWidth===1254&&img.naturalHeight===1254,"full resolution atlas");
      const x=-parseFloat(img.style.left)/306*img.naturalWidth,y=-parseFloat(img.style.top)/306*img.naturalHeight;
      check(Math.floor(x/418)===(floor-1)%3&&Math.floor(y/418)===Math.floor((floor-1)%9/3),"correct cell");
      g.drawImage(img,x,y,409,409,0,0,32,32);
      paintings.add(sample.toDataURL());
      const opening=document.querySelector(".cine-caption").textContent;
      check(opening.length>25&&document.querySelector(".arrival-pages span").textContent.startsWith("1 /"),"opening and progress");
      if(floor<=25){
        names.add(title());lines.add(opening);
      }
      document.querySelector('[data-cine="next"]').click();
      check(text().trim().length>90&&c.scene===scene,"the environmental passage is readable and holds play");
      c.cinematicStep(25);check(scene.beat===1,"environmental slides also wait indefinitely");
      enterFloor();
      check(!document.querySelector("#modal.show")&&c.game.story.cinematics.includes("floor."+floor),"Enter Floor records the visit and unblocks gameplay");
    }
    check(names.size===25&&lines.size===25&&paintings.size===27,"distinct campaign scenes and two postgame illustrations");
    c.loadFloor(12);check(!c.scene,"returning to a previously viewed earlier floor does not interrupt gameplay");
  `);

  await storyScenario("all six archived endings play distinct local paintings with the original prose and no new rewards", `
    enterFloor();
    const ids=Object.keys(c.DEPTHS_ENDINGS);
    c.game.story.cinematics=ids.map(id=>"ending."+id);
    const state=()=>JSON.stringify([c.game.story,c.game.player,localStorage.getItem("abyssalSave")]);
    const before=state(),paths=new Set(),plates=new Set();
    const key=code=>window.dispatchEvent(new KeyboardEvent("keydown",{code,bubbles:true,cancelable:true}));
    for(const id of ids){
      c.cinematicArchive();choose(c.STORY_ENDINGS[id].name);
      const s=c.scene;
      check(s?.id==="ending."+id&&s.replay&&s.kind==="ending","archive replays "+id);
      const image=s.art.querySelector("img");
      await image.decode();
      check(s.ready&&image.src===c.ENDING_PLATES[id]&&image.src.startsWith("data:image/webp;base64,")&&image.naturalWidth===1672&&image.naturalHeight===941,id+" offline illustration");
      plates.add(image.src);
      const shots=s.spec.shots;
      check(shots.length>=3&&shots.length<=5&&shots.every(shot=>shot.caption&&shot.duration>=4.8),"paced passages");
      check(shots.map(shot=>shot.caption).join(" ")===c.DEPTHS_ENDINGS[id].scene+" "+c.STORY_ENDINGS[id].text,id+" original words");
      check(!document.querySelector("#modalActions").getClientRects().length,"no ending choices behind the painting");
      const opacity=()=>Number(s.caption.style.opacity);
      c.cinematicTick(1);check(opacity()>0&&opacity()<1,"fade in");
      const start=s.art.style.transform;
      c.cinematicTick(2);paths.add(s.art.style.transform);
      check(start!==s.art.style.transform&&c.camera.zoom===1&&opacity()===1,"painting moves and the caption holds");
      key("KeyP");const paused=s.art.style.transform;c.cinematicTick(30);
      check(s.paused&&s.time===3&&paused===s.art.style.transform,"P freezes the clock");
      key("ArrowRight");check(s.beat===1&&opacity()===1&&s.caption.textContent===shots[1].caption,"read ahead while paused");
      key("ArrowLeft");check(s.beat===0,"read back");
      s.nav.pause.click();check(!s.paused,"resume with button");
      c.cinematicTick(shots[0].duration-s.elapsed-.3);
      check(opacity()>0&&opacity()<1,"fade out");
      c.cinematicTick(.4);check(s.beat===1&&opacity()<.1,"automatic page change");
      if(id==="endWitness")key("Escape");
      else if(id==="endAscend")s.nav.skip.click();
      else c.cinematicTick(s.spec.duration);
      check(!c.scene&&!s.root.isConnected&&!document.querySelector(".cine-ending")&&text().includes(c.STORY_ENDINGS[id].text),"restore original ending");
      check(document.querySelector("#modalActions button").getClientRects().length,"ending actions restored");
      choose("Leave");
      check(state()===before,id+" replay does not modify progression or save data");
    }
    check(plates.size===6&&paths.size===6,"unique art and camera paths");
  `);

  await page("Emulation.setEmulatedMedia", {features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  try {
    for(const [width,height] of [[320,640],[390,844],[844,390],[1366,768],[1920,1080]]){
      await page("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<900});
      await storyScenario(`reduced-motion ending fits ${width}×${height} and retains navigation`, `
        enterFloor();
        c.game.story.cinematics.push("ending.endAscend");c.cinematicArchive();choose("The Abyssal Ascendant");
        const s=c.scene, image=s.art.querySelector("img");
        await image.decode();c.cinematicTick(2);
        const fits=element=>{
          const r=element.getBoundingClientRect();
          return r.width>0&&r.height>0&&r.left>=-.5&&r.top>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5;
        };
        check(fits(image)&&getComputedStyle(s.art).transform==="none"&&!s.fx.canvas.getClientRects().length,"full static artwork and no particles");
        check([...s.root.querySelectorAll("button,h2")].every(fits),"visible title and controls");
        s.nav.pause.click();
        for(const shot of s.spec.shots){
          check(s.caption.textContent===shot.caption&&fits(s.caption)&&s.caption.style.opacity==="1","readable text");
          s.nav.next.click();
        }
        s.nav.skip.click();check(!c.scene,"return from reduced motion");choose("Leave");
      `);
    }
  } finally {
    await page("Emulation.clearDeviceMetricsOverride");
    await page("Emulation.setEmulatedMedia",{features:[]});
  }

  await storyScenario("treasure and major revelations wait for an explicit choice", `
    enterFloor();c.collectRelic("witnessThread");
    const panel=document.querySelector("#modal .reveal-loot");
    check(panel&&text().includes("Witness Thread"),"legendary loot uses the larger readable reveal");
    c.cinematicStep(30);check(panel.closest("#modal").classList.contains("show"),"treasure reveal remains open");
    choose("Continue");
    goto(25);defeatBoss("void-warden");openVerdict();
    c.cinematicStep(20);check(c.scene?.id==="depths.verdict"&&c.scene.beat===0,"time cannot make the final decision");
    choose("Leave the final page unread");
    const scene=c.scene;
    await scene.art.querySelector("img").decode();
    check(scene.ready&&scene.beat===0,"the painting loads before its clock starts");
    const reward=c.game.player.forgeShards;
    c.cinematicStep(scene.spec.duration+1);
    check(!c.scene&&text().includes("Last Guardian")&&c.game.player.forgeShards===reward,"playback ends on the full passage without granting a second reward");
    check(document.querySelector("#modalActions").innerText.includes("Read the epilogue"),"ending choices are visible");
    choose("Continue exploring");
    check(!c.scene&&c.game.story.cinematics.includes("ending.endSeal"),"manual exit leaves exploration and archive access available");
  `);

  const wardRoute = `
    enterFloor();goto(4);talk("witch");
    const witch=()=>document.querySelector("[data-dose]").click();
    witch();choose(audit?"bring back":"I’ll check");choose("Leave");
    check(remember("morgwen",audit?"doseAudit":"dosePromise"),"Morgwen records the agreement");
    c.storyJournal();document.querySelector('[data-track="dose"]').click();choose("Leave");
    check(c.game.player.trackedQuest==="dose","pin the ward investigation");
    goto(6);read("bell");goto(7);read("slate");
    check(c.loadRun()&&c.game.story.quests.dose.step==="interview"&&!clue("slate"),"investigation survives reload");
    goto(8);talk("witch");witch();choose(audit?"Enter the spoken":"Send up");
    check(text().includes("slate")&&remember("morgwen",audit?"doseCopy":"doseAsk"),"choice changes the interview");
    choose("Leave");goto(9);read("phial");goto(10);
    near(clue("case"));c.interactTarget();check(text().includes("Matriarch"),"the colony is still speaking");c.closeModal();
    defeatBoss("mycelium-matriarch");
    near(clue("case"));c.interactTarget();
    check(text().includes("naming"),"the living patient sets a limit");
    const available=c.evaluateDepthsEndings(c.game).join(),stock=c.game.player.witchPotions?.resist||0;
    choose(verdict);
    check(text().includes(account),"Senn has a distinct account");
    choose("Continue");
    check(!c.game.player.trackedQuest&&c.loadRun()&&!clue("case"),"resolution persists and clears pin");
    check(c.game.player.witchPotions.resist===stock+1&&c.game.story.quests.dose.status==="completed","one alchemy reward");
    check(available===c.evaluateDepthsEndings(c.game).join(),"verdict requirements unchanged");
    goto(12);talk("witch");witch();check(text().includes(account),"Morgwen remembers the account");
    choose("Back to the cauldron");check(document.querySelector("[data-witch-buy]"),"shop preserved");choose("Leave the cauldron");
    check(c.game.player.witchPotions.resist===stock+1,"no repeated gift");
  `;
  const postRoute = `
    for(let n=11;n<=24;n++){goto(n);if(context("workshop"))break}
    check(context("workshop"),"seed includes a real workshop");
    const bench=()=>{talk("workshop");c.openTW();document.querySelector('[data-a="watch"]').click()};
    bench();choose("Promise");choose("Go outside");
    const post=()=>{const d=c.game.dungeon;d.enemies=[];d.traps=[];Object.assign(c.game.player,d.crossing.mid);c.game.player.invuln=100};
    post();window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyY"}));check(text().includes("coat"),"the old post");choose("Set the cutoff");
    check(c.loadRun()&&c.game.story.quests.line.step==="deploy","reload restores passage");
    post();
    const d=c.game.dungeon,p=c.game.player,shards=p.forgeShards;
    if(owned)c.wsState().turrets.rivet={level:2,mods:["spanner",null,null]};
    p.faceX=0;p.faceY=1;
    document.querySelector("#lineBar button").click();document.querySelector('#wsBay [data-a="dep"]').click();c.wsToggleBay();
    check(d.wsTurrets.length===1&&d.wsTurrets[0].loan===!owned,"bay deploys loan or owned design");
    const ring=()=>{c.lineInspect();choose("Ring the bell")};
    const defend=()=>{
      for(let i=0;i<730&&d.crossing?.wave;i++){
        c.step();
        if(!lose)for(const e of [...d.enemies])if(e.runner&&e.hp<e.maxHp)c.damageEnemy(e,999);
      }
    };
    ring();c.step(5);check(d.crossing.time>0&&d.enemies.some(e=>e.runner),"timed crossing starts");
    if(lose)c.wsRecall(d.wsTurrets[0]);
    defend();
    if(!lose){
      check(d.wsTurrets[0].shots>0&&c.game.story.quests.line.step==="rules","real turret fire and second decision");
      c.lineInspect();choose(override?"Override":"Keep the cutoff");ring();c.step(2);
      const e=d.enemies.find(e=>e.runner),m=d.crossing;
      e.x=m.x+m.dx*30;e.y=m.y+m.dy*30;
      const hp=e.hp;
      c.wsDeal(d.wsTurrets[0],c.wsState().turrets.rivet||{level:1,mods:[]},e,6);
      check((e.hp<hp)===override,"cutoff applies to shots already in flight");c.damageEnemy(e,999);
      defend();
    }
    check(!d.crossing&&!d.enemies.some(e=>e.runner),"encounter cleaned up");
    check(c.game.story.quests.line.outcome===(lose?"lost":override?"silent":"heard"),"defence affects Pell");
    choose("Leave");
    check(c.loadRun()&&c.game.player.forgeShards===shards+(lose?0:2),"single payout after reload");
    if(owned)check(c.wsState().turrets.rivet.level===2&&c.wsState().turrets.rivet.mods[0]==="spanner","upgrade and module preserved");
    else check(!c.wsState().turrets.rivet,"loan returned");
    bench();check(text().includes(lose?"retreat":override?"rely":"ink"),"Rikket remembers");choose("Leave");
    check(c.game.player.forgeShards===shards+(lose?0:2),"no duplicate salvage");
    const ids=c.game.story.history.map(e=>e.id);check(new Set(ids).size===ids.length,"unique records");
  `;
  await storyScenario("the written dose and a protected watch coexist with the main campaign", `
    const audit=false,verdict="Follow the slate",account="first verse",owned=true,override=false,lose=false;
    ${wardRoute}
    check(remember("morgwen","doseKept")&&c.game.story.people.morgwen.trust>=55,"kept promise");
    ${postRoute}
    check(remember("rikket","lineKept")&&remember("rikket","lineHeard")&&remember("morgwen","doseWritten"),"both histories survive");
    goto(25);defeatBoss("void-warden");openVerdict();choose("Leave the final page unread");choose("Read the epilogue");
    check(text().includes("Pell")&&text().includes("Senn"),"shared epilogue acknowledges both characters");choose("Leave");
  `);
  await storyScenario("preserve the sample despite accepting a copied answer", `
    const audit=true,verdict="Keep the sample",account="finish in chalk";
    ${wardRoute}
    check(remember("morgwen","doseKept")&&remember("morgwen","doseSaved")&&c.game.story.people.morgwen.resentment>=12,"mixed memories survive");
  `);
  await storyScenario("ignoring Senn’s limit breaks the promise", `
    const audit=false,verdict="Trust the recorded",account="quiet back";
    ${wardRoute}
    check(remember("morgwen","doseBroken")&&c.game.story.people.morgwen.resentment>=15,"broken promise");
  `);
  await storyScenario("loan nest and unrestricted fire can lose Pell’s cooperation", `
    enterFloor();const owned=false,override=true,lose=false;
    ${postRoute}
    check(remember("rikket","lineBroken")&&remember("rikket","lineRisk"),"breach remembered");
  `);
  await storyScenario("the workshop keeps a checkpoint across interrupted crossings and a missed watch", `
    enterFloor();
    for(let n=11;n<=24;n++){goto(n);if(context("workshop"))break}
    talk("workshop");c.openTW();document.querySelector('[data-a="watch"]').click();choose("Take the watch");choose("Go outside");
    const station=()=>{
      const d=c.game.dungeon;d.enemies=[];d.traps=[];Object.assign(c.game.player,d.crossing.mid);
      return d;
    };
    const deploy=()=>{c.wsToggleBay();document.querySelector('#wsBay [data-a="dep"]').click();c.wsToggleBay()};
    const d=station();c.lineInspect();choose("Set the cutoff");deploy();
    c.lineInspect();choose("Ring the bell");c.step(50);
    c.saveRun(c.game.pity);
    check(c.loadRun()&&c.game.story.quests.line.step==="deploy"&&!c.game.dungeon.enemies.some(e=>e.runner),"first bell repeats without stale enemies");
    const reset=station();deploy();c.lineInspect();choose("Ring the bell");
    for(let i=0;i<730;i++){c.step();for(const e of [...reset.enemies])if(e.runner)c.damageEnemy(e,999)}
    c.lineInspect();choose("Override");c.lineInspect();choose("Ring the bell");c.step(12);c.saveRun(c.game.pity);
    check(c.loadRun()&&c.game.story.quests.line.step==="hold"&&remember("rikket","lineOpen")&&remember("rikket","lineFirst"),"first cart and control choice survive");
    c.storyBeforeDescent();check(c.game.story.quests.line.outcome==="left"&&remember("rikket","lineLeft"),"unfinished watch recorded");
  `);
  await storyScenario("losing the passage gives no salvage", `
    enterFloor();const owned=false,override=false,lose=true;
    ${postRoute}
  `);
  await storyScenario("unfinished stories migrate without fabricated choices and distinguish missed opportunities", `
    enterFloor();goto(4);talk("witch");document.querySelector("[data-dose]").click();choose("Refuse the errand");
    check(c.loadRun()&&c.game.story.quests.dose.status==="abandoned","explicit refusal");
    const key="abyssalSave",old=JSON.parse(localStorage.getItem(key));
    delete old.story.people.morgwen;delete old.story.people.rikket;delete old.story.quests.dose;
    old.story.history=old.story.history.filter(e=>e.id!=="doseDecline");old.floor=18;
    localStorage.setItem(key,JSON.stringify(old));
    check(c.loadRun()&&!c.game.story.quests.line&&!c.game.story.quests.dose&&!c.game.story.people.rikket.met,"late legacy save has no invented outcome");
    c.startStory();enterFloor();goto(4);talk("witch");document.querySelector("[data-dose]").click();choose("I’ll check");choose("Leave");
    goto(6);c.storyBeforeDescent();check(c.game.story.quests.dose.status==="failed","missed ledger");
  `);

  await storyScenario("Morgwen’s shop keeps one portrait and a right-hand cauldron, and purchases still work", `
    enterFloor();goto(4);talk("witch");
    check(title().includes("Morgwen"),"the real witch interaction opens her shop");
    const hero=document.querySelector(".wt-hero"),portrait=hero.querySelector(".wt-portrait img");
    const details=hero.querySelector(".wt-details"),brew=hero.querySelector(".wt-cauldron");
    await portrait.decode();
    const left=portrait.getBoundingClientRect(),copy=details.getBoundingClientRect(),right=brew.getBoundingClientRect();
    check(!hero.querySelector(".wt-sprite")&&hero.querySelectorAll(".wt-cauldron").length===1,"the duplicate witch is gone and there is one cauldron");
    check(portrait.naturalWidth>0&&left.right<copy.left&&copy.right<right.left&&right.right<hero.getBoundingClientRect().right,"portrait, shop text, and cauldron line up across the desktop header");
    check(right.height<=187&&getComputedStyle(brew).backgroundImage.includes("data:image"),"the cauldron is visible at its original proportions");
    c.game.player.gold=10000;
    choose("Leave the cauldron");talk("witch");
    const staff=[...document.querySelectorAll('button[data-witch-kind="staff"]')].find(b=>!b.disabled);
    check(staff,"there is an affordable staff");const staffId=staff.dataset.witchBuy;staff.click();
    check(c.game.player.weapons.includes(staffId)&&text().includes("Bought"),"staff purchase works with the existing inventory");
    document.querySelector('[data-witch-tab="potions"]').click();
    const potion=[...document.querySelectorAll('button[data-witch-kind="potion"]')].find(b=>!b.disabled);
    check(potion,"potions can be selected");
    const id=potion.dataset.witchBuy,before=c.game.player.gold;potion.click();
    check(c.game.player.witchPotions[id]===1&&c.game.player.gold<before&&document.querySelector('[data-witch-tab="potions"]').getAttribute("aria-selected")==="true","potion purchase consumes gold, updates stock, and stays on the potion tab");
  `);

  await storyScenario("the live boss encounter gates exploration through keyboard, menu, and chest entry points", `
    enterFloor();goto(25);
    const key=(code)=>{
      window.dispatchEvent(new KeyboardEvent("keydown",{code,bubbles:true,cancelable:true}));
      window.dispatchEvent(new KeyboardEvent("keyup",{code,bubbles:true,cancelable:true}));
    };
    const log=()=>document.querySelector("#log").textContent;
    const showing=()=>!!document.querySelector("#modal.show");
    key("KeyK");check(title().includes("Skill Trees")&&!c.isBossFightActive(),"a guardian floor permits preparation before engagement");
    choose("Close skill tree");
    const d=c.game.dungeon,p=c.game.player,boss=d.enemies.find(e=>e.boss);
    const merchant=context("merchant");
    p.x=boss.x;p.y=boss.y;c.step();
    check(c.scene?.id==="intro.void-warden"&&boss.hp===boss.maxHp,"meeting an undamaged boss opens its real reveal");
    choose("Continue");
    check(c.isBossFightActive()&&!boss.alert,"the encounter is locked immediately after Continue, before the next simulation step");
    const countSkills=()=>[...document.querySelectorAll("#log p")].filter(p=>p.textContent==="Skill Tree is locked during a boss fight.").length;
    key("KeyK");document.querySelector("#skillMenuBtn").click();
    check(!showing()&&countSkills()===1,"keyboard and menu respect the lock without spamming duplicate notices");
    near(merchant);key("KeyE");
    check(!showing()&&log().includes("Cannot talk during a boss fight."),"the existing NPC interaction gives feedback");
    const chest={x:d.exit.x,y:d.exit.y,tier:0,locked:true,trapped:true,trapDiscovered:true,trapType:"fire",opened:false};
    d.chests.push(chest);d.npcs=[];
    p.brassKeys=3;p.trapDetector=true;near(chest);key("KeyE");c.tryOpenChest(chest);c.openChest(chest);
    check(!showing()&&!chest.opened&&!chest.trapDisarmed&&!chest.trapTriggered&&p.brassKeys===3&&log().includes("Chests are locked"),"all chest entry points block before spending keys or affecting a trap");
    key("KeyI");check(!showing()&&log().includes("Inventory is locked"),"equipment menus cannot pause the fight");
    p.liftSigils=1;c.useLiftSigil();check(c.game.floor===25&&p.liftSigils===1,"the active fight keeps the Lift sealed");
    p.hp=p.maxHp-20;p.potions=2;c.drinkPotion();c.dash();
    check(p.hp>p.maxHp-20&&p.potions===1&&p.dash>0,"potions and dash remain usable");
    c.damageEnemy(boss,1e6);choose("Continue");
    check(!c.isBossFightActive(),"defeat releases the lock before the player leaves the floor");
    key("KeyK");check(title().includes("Skill Trees"),"skill tree works immediately after defeat");choose("Close skill tree");
    d.npcs=[merchant];talk("merchant");check(title().includes("Mira"),"NPC interaction works after defeat");choose("Leave");
    const reward=d.chests.find(chest=>chest.bossId==="void-warden");
    check(reward&&!reward.opened,"the original boss chest is available");c.tryOpenChest(reward);c.closeModal();
    check(reward.opened,"the boss reward remains claimable");
    c.useLiftSigil();enterFloor();check(c.game.floor===26&&!c.isBossFightActive(),"the Lift and next floor work after the boss");
  `);

  await storyScenario("ranged engagement reapplies the boss lock after reload and death clears it", `
    enterFloor();goto(5);
    let boss=c.game.dungeon.enemies.find(e=>e.boss);
    c.damageEnemy(boss,2);
    check(c.isBossFightActive()&&!boss.alert,"a hit on a dormant guardian locks immediately");
    c.step();choose("Continue");c.step();
    check(boss.alert&&c.isBossFightActive(),"the guardian engages after the reveal");
    c.saveRun(c.game.pity);check(c.loadRun()&&!c.isBossFightActive(),"a saved run resumes at the floor entrance with a dormant boss");
    c.openSkillTree();check(title().includes("Skill Trees"),"reloading the floor restores preparation");choose("Close skill tree");
    boss=c.game.dungeon.enemies.find(e=>e.boss);c.damageEnemy(boss,2);c.step();
    check(c.isBossFightActive()&&boss.alert&&!c.scene,"the previously viewed boss re-engages without the cinematic");
    c.game.player.invuln=0;c.hurtPlayer(1e6,"Test");
    check(c.gameOver&&!c.isBossFightActive()&&title()==="You have fallen","death releases the encounter lock");
    choose("Main menu");c.startStory();enterFloor();
    c.openSkillTree();check(title().includes("Skill Trees"),"a new descent has no old encounter lock");
  `);

  await page("Emulation.setDeviceMetricsOverride", { width: 390, height: 760, deviceScaleFactor: 2, mobile: true });
  await page("Emulation.setEmulatedMedia", { features: [{name:"prefers-reduced-motion",value:"reduce"}] });
  await storyScenario("the Warden's still presentation retains the ring, anchor cue, death pose and audio gates", `
    enterFloor();goto(25);check(c.probeWardenAudio(),"muted and locked paths are silent");
    const d=c.game.dungeon,e=d.enemies.find(m=>m.bossId==="void-warden"),p=c.game.player;
    e.hp*=.99;c.step();c.cinematicStep(.8);
    check(c.scene.stage.style.opacity==="0"&&c.camera.zoom===1,"static introduction");
    choose("Continue");near(depthItem("anchor.memory"));
    e.hp=e.maxHp*.31;c.step();c.cinematicStep(.1);
    check(c.wardenPose(e)[0]==="phase3"&&c.wardenPose(e)[1]===Math.round(.6*(c.wardenSheet().m.phase3.length-1)),"static transformation");
    e.wardRecover=0;c.updateVoidWarden(e,p,d,.02,true,90);
    check(c.wardenPose(e)[0].startsWith("ring_")&&c.wardenPose(e)[1]===c.BOSS_SPRITE_SHEETS[e.bossId].wind-1,"ring pose and warning retained");
    check((await c.drawArtFrame()).includes("fx_ring"),"ring sign remains visible");
    c.damageEnemy(e,1e6);c.cinematicStep(.2);
    check(c.wardenPose(e)[1]===c.wardenSheet().m.death.length-1&&c.scene.stage.style.opacity==="1","kneeling at the closed Door");
    choose("Continue");
  `);

  await storyScenario("mobile layout and reduced-motion cinematics keep choices accessible", `
    const skip=document.querySelector('[data-cine="skip"]');
    c.cinematicStep(.5);
    check(skip.getBoundingClientRect().height>=44&&c.camera.zoom===1,"touch target and static framing under reduced motion");
    const panel=document.querySelector(".arrival-scene").getBoundingClientRect();
    check(panel.left>=0&&panel.right<=innerWidth&&panel.height>0,"chapter illustration fits the mobile cinematic");
    skip.click();check(c.scene?.beat===2,"skip jumps to the last slide and leaves the game paused");enterFloor();
    near(context("merchant"));
    const action=document.querySelector('.mobile-controls [data-action="interact"]');
    check(action&&action.getBoundingClientRect().width>0,"mobile interact button is visible");
    action.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true}));
    check(title().includes("Mira"),"mobile control opened the existing interaction path");
    const portrait=document.querySelector(".art-portrait");await portrait.decode();
    check(portrait.getBoundingClientRect().width>0&&portrait.getBoundingClientRect().right<innerWidth,"the portrait fits mobile dialogue");
    check(getComputedStyle(document.querySelector("#logToasts")).visibility==="hidden","gameplay toasts stay behind mobile dialogue choices");
    const card=document.querySelector("#modal .modal-card").getBoundingClientRect();
    check(card.left>=0&&card.right<=innerWidth&&card.height<=innerHeight,"dialogue fits the viewport");
    choose("protect the living");check(c.game.story.quests.unfiled.status==="active","mobile choice committed");
    choose("Leave");descend();enterFloor();
    near(clue("witnessStone"));action.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true}));
    check(title()==="Witness stone","mobile interaction reads the new environmental clue");
    choose("Continue");talk("archivist");choose("notes on the second witness");
    const actions=document.querySelector("#modalActions").getBoundingClientRect();
    check(actions.width<=innerWidth&&c.game.story.quests.signedMargin.status==="active","Chapter 2 choices fit and commit on mobile");
    choose("Leave");goto(6);envoy("free");choose("Accept");choose("Leave");
    c.factionJournal();
    const dossier=document.querySelector(".faction-card").getBoundingClientRect();
    check(dossier.right<=innerWidth&&!!document.querySelector(".faction-card meter"),"mobile faction journal fits with its reputation meter");
    choose("Leave");goto(7);near(depthItem("lysa"));
    check((await c.wardFrame(3.5)).join()==="0,0,false","reduced motion holds Lysa at rest");
    readDepth("lysa");
    check(document.querySelector(".lysa-pose img").getAnimations().length===0,"static speaking pose");
    choose("Leave");goto(10);
    const boss=c.game.dungeon.enemies.find(e=>e.boss);
    boss.hp*=.99;c.step();c.cinematicStep(20);
    const mobileTitle=document.querySelector("#modalTitle"),guard=document.querySelector("#modalActions .primary");
    check(c.scene?.kind==="intro"&&c.camera.zoom===1&&getComputedStyle(document.querySelector(".boss-reveal-art")).animationName==="none","boss uses static framing in reduced motion");
    check(mobileTitle.getBoundingClientRect().right<=innerWidth&&guard.getBoundingClientRect().height>=44,"the long boss title and Continue control fit a mobile screen");
    choose("Continue");c.step();check(boss.alert,"mobile Continue starts combat");
  `);

  await storyScenario("Morgwen’s cauldron and the mobile interact lock stay usable on a narrow screen", `
    enterFloor();goto(4);talk("witch");
    const hero=document.querySelector(".wt-hero"),p=hero.querySelector(".wt-portrait img"),brew=hero.querySelector(".wt-cauldron");
    await p.decode();
    const left=p.getBoundingClientRect(),right=brew.getBoundingClientRect(),details=hero.querySelector(".wt-details").getBoundingClientRect();
    check(left.right<right.left&&right.right<=innerWidth&&details.top>=right.bottom&&left.width>0,"mobile keeps both artworks above the full-width copy");
    check(hero.scrollWidth<=hero.clientWidth&&getComputedStyle(brew).animationName==="none","the shop fits under reduced motion");
    const counters=[...hero.querySelectorAll(".fg-res > div")];
    check(counters.every(counter=>counter.getBoundingClientRect().top===counters[0].getBoundingClientRect().top),"shop stats fit on one row on the small screen");
    const tabs=document.querySelectorAll("[data-witch-tab]");
    check([...tabs].every(button=>button.getBoundingClientRect().height>=44),"mobile shop controls have full touch targets");
    choose("Leave the cauldron");goto(25);
    const boss=c.game.dungeon.enemies.find(e=>e.boss);boss.hp*=.99;c.step();choose("Continue");
    near(context("merchant"));
    const interact=document.querySelector('.mobile-controls [data-action="interact"]');
    interact.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true}));
    check(!document.querySelector("#modal.show")&&document.querySelector("#logToasts").textContent.includes("Cannot talk"),"mobile interaction is blocked with the same toast");
    defeatBoss("void-warden");
    interact.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true}));
    check(title().includes("Mira")&&document.querySelector("#modal.show"),"mobile NPC interaction works again");
  `);

  await page("Emulation.setDeviceMetricsOverride", { width: 760, height: 390, deviceScaleFactor: 2, mobile: true });
  await storyScenario("keeps Continue reachable in landscape boss reveals", `
    enterFloor();goto(20);
    const boss=c.game.dungeon.enemies.find(e=>e.boss);
    boss.hp*=.99;c.step();
    const card=document.querySelector("#modal .modal-card");
    const action=document.querySelector("#modalActions .primary");
    const bounds=action.getBoundingClientRect();
    check(bounds.height>=44&&bounds.top>=card.getBoundingClientRect().top&&bounds.bottom<=innerHeight,
      "the confirmation stays in reach in a short viewport");
    choose("Continue");c.step();check(boss.alert,"the landscape reveal can be dismissed");
  `);

  await storyScenario("scales enemy damage and health on all five difficulties and restores a wounded boss", `
    enterFloor();
    const profiles={story:[.75,.65,.85,.75],adventurer:[1,1,1,1],veteran:[1.35,1.3,1.4,1.35],
      nightmare:[1.75,1.65,1.9,1.7],abyssal:[2.25,2,2.5,2]};
    const seed=0xe178a11;
    c.newRun(c.buildRunConfig({},seed));enterFloor();
    const base=c.runExampleEnemy();goto(5);const baseBoss=c.game.dungeon.enemies.find(e=>e.boss);
    for(const [difficulty,[hp,damage,bossHp,bossDamage]] of Object.entries(profiles)){
      c.newRun(c.buildRunConfig({difficulty},seed));enterFloor();const enemy=c.runExampleEnemy();
      check(enemy.hp===Math.round(base.hp*hp)&&enemy.damage===Math.round(base.damage*damage),"Incorrect enemy scaling: "+difficulty);
      goto(5);const boss=c.game.dungeon.enemies.find(e=>e.boss);
      check(boss.hp===Math.round(baseBoss.hp*bossHp)&&boss.damage===Math.round(baseBoss.damage*bossDamage),"Incorrect boss scaling: "+difficulty);
      check(Object.isFrozen(c.game.runConfig.rules),"effective stats are immutable");
    }
    const boss=c.game.dungeon.enemies.find(e=>e.boss),max=boss.maxHp;
    c.damageEnemy(boss,50);const injured=boss.hp;c.saveRun();
    check(c.loadRun(),"custom save loads");
    const restored=c.game.dungeon.enemies.find(e=>e.boss);
    check(restored.hp===injured&&restored.maxHp===max,"boss HP is preserved without applying scaling again");
  `);

  await storyScenario("plays all eight individual events and pays each expedition reward once", `
    const seed=0xe178a11, start=(event,floor)=>{
      c.newRun(c.buildRunConfig({events:[event]},seed));enterFloor();if(floor!==1)goto(floor);
      return c.game.dungeon;
    };
    const use=(d,kind)=>{const site=d.runSites.find(s=>s.type===kind);check(site,"missing "+kind);near(site);c.interactTarget();return site};
    let d=start("crimson",14),e=d.enemies.find(x=>x.runSpecial==="bloodChampion");
    check(c.runRule("enemyHp")===2&&c.runRule("bossDamage")===1.5&&e?.runCrimson,"Crimson scaling and champion");
    e.hp=e.maxHp*.25;c.runEnemyStep(e,c.game.player,d,.02);
    check(e.runFrenzy>0,"champion frenzies at low health");c.damageEnemy(e,1e6);
    check(c.game.player.relics.includes("runBloodHeart"),"Crimson relic");check(c.loadRun(),"Crimson reload");
    check(!c.game.dungeon.enemies.some(x=>x.runSpecial==="bloodChampion"),"defeated Champion stays defeated");
    d=start("void",14);const warning=d.runSites.find(s=>s.type==="anomaly");near(warning);c.runUpdate(c.game.player,d,4);
    check(d.enemies.some(x=>x.runSpecial==="anomalyEcho"),"anomaly releases a Wraith");use(d,"anomaly");
    check(c.game.player.relics.includes("runVoidGlass"),"Void anomaly reward");
    d=start("frost",7);const rime=d.enemies.find(x=>x.runFrost),hp=rime.hp;
    c.damageEnemy(rime,10);check(Math.abs(hp-rime.hp-8.3)<1e-6,"rime armour reduces ordinary damage");
    c.damageEnemy(rime,10,{fire:true});check(!rime.runFrost,"fire melts rime armour");
    use(d,"cache");use(d,"cache");check(c.game.player.relics.includes("runRimeBand"),"frozen cache can be opened");
    d=start("golden",13);const coffer=d.chests.find(x=>x.runCoffer);near(coffer);c.interactTarget();
    check(title()==="Cursed coffer","coffer gives a warning");choose("Open cursed coffer");
    e=d.enemies.find(x=>x.mimicChestId===coffer.chestId);check(e,"deep coffer awakens a mimic");c.damageEnemy(e,1e6);c.closeModal();
    check(c.runRule("gold")===1.75&&c.game.player.relics.includes("runGildedMalison"),"Golden Plague currency and relic");
    d=start("darkness",1);check(c.runVision()===6,"Darkness restricts sight");use(d,"shrine");check(c.runVision()===11,"shrines restore sight");
    c.runUpdate(c.game.player,d,41);check(c.runVision()===6,"the light expires through gameplay time");
    d=start("soul",4);const soulEnemy=d.enemies.find(x=>x.elite);c.damageEnemy(soulEnemy,1e6);
    const soul=Object.values(c.game.runProgress.remnants)[0];
    check(soul?.remaining>0,"combat leaves a temporary soul");
    c.game.player.x=soul.x;c.game.player.y=soul.y;c.interactTarget();check(c.game.runProgress.souls===1,"collect a soul through Interact");
    c.game.runProgress.souls=8;use(d,"altar");check(c.game.player.relics.includes("runSoulVessel")&&c.game.runProgress.souls===0,"crafting consumes eight souls");
    d=start("hunter",3);
    for(const floor of [3,8,13,18,23]){
      if(floor!==3)goto(floor);d=c.game.dungeon;
      const target=d.enemies.find(x=>x.runSpecial==="hunter");check(target,"missing Hunter on floor "+floor);
      c.damageEnemy(target,1e6);const mark=Object.values(c.game.runProgress.remnants).find(x=>x.floor===floor&&x.mark);
      c.game.player.x=mark.x;c.game.player.y=mark.y;c.interactTarget();
    }
    goto(24);e=c.game.dungeon.enemies.find(x=>x.runSpecial==="huntmaster");check(e,"marks unlock the Huntmaster");
    c.damageEnemy(e,1e6);
    check(c.game.player.gearBag.some(x=>x.signature==="huntMantle")&&c.game.runProgress.awards.includes("runHunter"),"hunter equipment and achievement");
    d=start("ancient",16);check(d.enemies.some(x=>x.runSpecial==="engineGuard"),"Ancient guardian");
    use(d,"engine");
    check(c.game.runProgress.timers.ward>0&&c.game.player.relics.includes("runEngineSeal"),"Ancient ward and equipment reward");
  `);

  await storyScenario("keeps all four synergies deterministic and preserves event state across reload", `
    const seed=0xe178a11,start=(events,floor,modifiers=[])=>{
      c.newRun(c.buildRunConfig({difficulty:"veteran",events,modifiers},seed));enterFloor();if(floor!==1)goto(floor);
      return c.game.dungeon;
    };
    let d=start(["soul","crimson"],14);
    const elite=d.enemies.find(e=>e.elite&&e.runSpecial!=="bloodChampion");c.damageEnemy(elite,1e6);
    const crimson=Object.values(c.game.runProgress.remnants)[0];check(crimson.crimson,"Crimson souls replace ordinary souls");
    check(c.loadRun()&&c.game.runProgress.remnants[crimson.id].crimson,"unclaimed souls persist without a new activation");
    check(!c.game.dungeon.enemies.some(e=>e.forgeEntityId===elite.forgeEntityId),"defeated enemies cannot be farmed after a reload");
    const loot=c.game.dungeon.items.find(it=>it.kind==="gold"&&it.runLootId?.includes(elite.forgeEntityId));
    check(loot,"uncollected gold survives the reload");near(loot);c.collectItems();
    check(c.loadRun()&&!c.game.dungeon.items.some(it=>it.runLootId===loot.runLootId),"collected expedition loot cannot be claimed twice");
    d=start(["darkness","void"],14);
    const anomaly=d.runSites.find(x=>x.type==="anomaly"),layout=JSON.stringify(c.game.runProgress.layouts[14]);
    check(anomaly.hidden&&c.loadRun()&&JSON.stringify(c.game.runProgress.layouts[14])===layout,"hidden anomaly placement survives reload");
    near(anomaly);const cores=c.game.player.emberCores||0;c.interactTarget();
    check(c.game.player.emberCores===cores+3,"hidden anomalies grant extra materials");
    check(c.loadRun()&&!c.game.dungeon.runSites.some(x=>x.type==="anomaly"),"sealed anomaly cannot be farmed");
    d=start(["ancient","frost"],16);const engine=d.runSites.find(x=>x.type==="engine");
    check(engine.frozen,"ancient mechanism is frozen");c.runSiteAction(engine,"fire");
    check(engine.iceHits===2&&!c.game.runProgress.timers.ward,"fire thaws before activation");
    near(engine);c.interactTarget();check(c.game.runProgress.timers.ward>0,"thawed mechanism works");
    d=start(["golden","crimson"],10);
    const coffer=d.chests.find(x=>x.runCoffer),sentry=d.enemies.find(x=>x.runSpecial==="cofferSentry");
    check(coffer&&sentry?.elite&&Math.hypot((coffer.x+.5)*24-sentry.x,(coffer.y+.5)*24-sentry.y)<120,"cursed coffer has a nearby Crimson sentry");
    const signature=JSON.stringify([coffer.x,coffer.y,sentry.x,sentry.y,sentry.hp,d.seed]);
    d=start(["crimson","golden"],10);
    const second=d.chests.find(x=>x.runCoffer),guard=d.enemies.find(x=>x.runSpecial==="cofferSentry");
    check(JSON.stringify([second.x,second.y,guard.x,guard.y,guard.hp,d.seed])===signature,"same layout regardless of selection order");
  `);

  await storyScenario("applies challenge modifiers, boss hazards and earned run history", `
    const seed=0xa8ff22, modifiers=["boss","noChance","scarce","elite","glass","relic"];
    c.newRun(c.buildRunConfig({difficulty:"nightmare",events:["crimson"],modifiers},seed));enterFloor();
    const p=c.game.player;check(p.potions<=1,"starting potions reflect scarcity");
    c.collectRelic("emberSigil");c.closeModal();
    check(Math.abs(p.mods.dmg-.156)<1e-8&&Math.abs(p.mods.taken-.06)<1e-8,"Relic Curse boosts bonuses and introduces a drawback");
    const one=c.runExampleEnemy();one.x=p.x+24;one.y=p.y;one.hp=one.maxHp=100;c.game.dungeon.enemies.push(one);
    check(c.damageEnemy(one,20)===27,"Glass Cannon increases dealt damage");
    p.invuln=0;check(c.hurtPlayer(20,"test")===33,"Glass Cannon increases incoming damage");
    goto(25);const e=c.game.dungeon.enemies.find(x=>x.boss);e.alert=true;p.x=e.x;p.y=e.y;
    c.runBossPressure(e,p,c.game.dungeon,8);
    const state=Object.values(c.game.runProgress.timers).find(x=>x?.hit);
    check(state?.hit?.name==="Abyssal echo"&&state.hit.left>.8,"Boss Rush telegraphs an extra attack");
    p.invuln=0;const hp=p.hp;p.x+=state.hit.radius+32;c.runBossPressure(e,p,c.game.dungeon,1);
    check(p.hp===hp&&!state.hit,"moving away avoids the locked strike");
    c.damageEnemy(e,1e6);const progress=c.game.runProgress,record=c.runHistory().find(row=>row.id===progress.id);
    check(record.status==="completed"&&record.difficulty==="nightmare"&&record.events.includes("crimson")&&record.modifiers.length===6,"completion and choices recorded");
    check(record.awards.includes("runNightmare")&&record.awards.includes("runNoChance")&&record.awards.includes("runCrimson")&&record.bosses===1,"earned achievements and boss recorded");
    c.newRun(c.buildRunConfig({modifiers:["noChance"]},seed));enterFloor();
    c.equipRevival();c.game.player.invuln=0;c.hurtPlayer(1000,"fatal test");
    check(c.gameOver&&c.runHistory()[0].status==="fallen","No Second Chance defeats revival and saves the result");
    c.newRun(c.buildRunConfig({},seed));enterFloor();c.equipRevival();c.game.player.invuln=0;c.hurtPlayer(1000,"fatal test");
    check(!c.gameOver&&c.game.player.hp===1&&!c.runCustom(),"fresh standard run restores baseline revival behavior");
  `);

  await page("Emulation.setDeviceMetricsOverride", { width: 390, height: 720, deviceScaleFactor: 2, mobile: true });
  await storyScenario("configures an advanced seeded expedition through the mobile UI", `
    enterFloor();c.showTitle();c.tsAct("new");c.csStart();
    const click=selector=>{const b=document.querySelector(selector);check(b,"Missing "+selector);b.click()};
    click('[data-run-difficulty="veteran"]');click('[data-run-inspect="crimson"]');
    check(text().includes("Bloodmoon Heart"),"inspect before activation");
    click('[data-run-event="crimson"]');click('[data-run-event="soul"]');click('[data-run-event="golden"]');
    check(document.querySelector("#runEventCount").textContent==="2 / 2 active","standard cap enforced");
    click("#runAdvanced");click('[data-run-event="golden"]');
    check(document.querySelector("#runEventCount").textContent==="3 / 3 active","advanced cap enforced");
    click("#runAdvanced");
    check(document.querySelector("#runAdvanced").checked&&text().includes("Deactivate an event"),"third event is not silently removed");
    const input=document.querySelector("#runSeedInput");
    input.value="xyz";input.dispatchEvent(new Event("input"));click("#runConfigureReview");
    check(document.querySelector("#runSeedError").textContent.includes("hexadecimal"),"invalid seeds stay in the planner");
    input.value="BADA55";input.dispatchEvent(new Event("input"));click("#runConfigureReview");
    check(text().includes("Bloodmoon Heart")&&text().includes("Crimson souls"),"summary shows rewards and synergy");
    choose("Back");check(document.querySelector("#runSeedInput").value==="BADA55","Back preserves the draft");
    const card=document.querySelector(".run-modal-card"),button=document.querySelector("#runConfigureReview");
    button.scrollIntoView({block:"nearest"});const b=button.getBoundingClientRect();
    check(card.scrollWidth<=card.clientWidth+1&&b.height>=44&&b.bottom<=innerHeight,"mobile controls fit and remain reachable");
    click("#runConfigureReview");click("#runConfigureStart");
    check(c.game.runSeed===0xBADA55&&c.game.runConfig.events.length===3&&c.game.runConfig.difficulty==="veteran","confirmed config drives floor one");
    enterFloor();
    check(getComputedStyle(document.querySelector("#runHud")).display!=="none"&&document.querySelector("#runHud").textContent.includes("Crimson Moon"),"HUD shows the active event");
  `);

  const errors = events.filter(event => event.method === "Runtime.exceptionThrown");
  assert.deepEqual(errors.map(event => event.params.exceptionDetails.exception?.description), []);
});
