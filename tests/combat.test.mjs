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
  get game(){return game},
  get gameOver(){return gameOver},
  openInventory,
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
  depthsPostGame, evaluateDepthsEndings, collectRelic, updateVoidWarden, resolveWardenCast, lineOfSight, showTitle, tsAct, csStart,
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
  target(dx,dy=0,kind="skeleton"){
    const p=game.player,d=game.dungeon,e=makeEnemy(kind,0,0,1,d.rng);
    e.x=p.x+dx;e.y=p.y+dy;e.hp=e.maxHp=100;e.speed=0;e.attackCd=20;
    d.enemies.push(e);return e;
  },
  step(n=1){for(let i=0;i<n;i++)update(FRAME_STEP)},
  attack, dash, activateClassAbility, v18ActivateUltimate, addDot, hurtPlayer, damageEnemy,
  advanceProjectile, weaponDamageFor, strike, recalcMods, saveRun, loadRun, closeModal, loadFloor, collectItems, pickUpItem, useLiftSigil,
};
`;

it("boots the game and verifies combat and narrative in Chromium", { timeout: 60000 }, async t => {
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
  await evaluate(page, 'document.querySelector("#csStart").click()');
  await waitFor(page, 'document.querySelector("#floorLabel").textContent.includes("Floor 1") && document.querySelector("#modalTitle").textContent.includes("The Name on the Stone")');
  await evaluate(page, 'document.querySelector("#modalActions button").click()');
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
    const sigil=level.items.find(item=>item.kind==="liftSigil");
    check(boss&&sigil,"floor five contains its guardian and Lift Sigil");
    c.pickUpItem(sigil);c.closeModal();c.useLiftSigil();
    check(c.game.floor===5&&p.liftSigils===1,"guardian holds the lift");
    const gold=p.gold,points=p.skillPoints;
    c.damageEnemy(boss,1e5);c.damageEnemy(boss,1e5);
    check(p.gold===gold+150&&p.skillPoints>=points+2,"boss pays its reward once");
    check(level.chests.filter(chest=>chest.bossId===boss.bossId).length===1,"one boss reward chest");
    check(c.loadRun()&&!c.game.dungeon.enemies.some(e=>e.boss),"boss defeat persisted");
    c.closeModal();c.useLiftSigil();
    check(c.game.floor===6&&c.game.player.liftSigils===0,"lift consumed sigil and advanced to the next biome");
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
          choose("Use sigil");
        };
        const remember=(person,id)=>c.game.story.people[person].memories.find(event=>event.id===id);
        const goto=(floor)=>{c.loadFloor(floor);choose("Continue")};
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

  await storyScenario("plays Chapter 1 through world interaction, trade, decisions and the lift", `
    check(title().includes("The Name on the Stone")&&text().includes("RETURNED"),"opening at the burial slab");
    choose("Get up");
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
    check(c.game.floor===2&&c.game.story.completed.includes(1)&&title().includes("The Whispers Beneath"),"using the lift completes Chapter 1");
    check(text().includes("Mira’s copy"),"Chapter 2 reacts to the public list");
    c.cinematicStep(1.05);
    check(document.querySelector(".cine-caption").textContent.includes("Mira’s copy"),"the same decision changes the timed caption");
  `);

  await storyScenario("keeps independent, private and abandoned paths distinct", `
    choose("Get up");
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
    check(text().includes("struck the names"),"the next chapter remembers the private choice");
  `);

  await storyScenario("short route completes Chapter 1 and marks unfinished optional quests", `
    choose("Get up");
    near(context("archivist"));c.interactTarget();choose("stone knew your name");choose("Leave");
    near(findItem("liftSigil"));c.interactTarget();
    near(c.game.dungeon.exit);c.interactTarget();choose("Use sigil");
    check(c.game.floor===2&&c.game.story.quests.firstSigil.status==="failed","unreported optional quest cannot block the descent");
    check(!c.game.story.quests.unfiled&&!text().includes("Mira’s copy"),"unstarted quest creates no obligation");
  `);

  await storyScenario("migrates an earlier save without reissuing rewards or changing generation", `
    choose("Get up");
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
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===10,"new schema persisted");
  `);

  await storyScenario("an earlier descent can still claim Eldrin’s original reward", `
    choose("Get up");
    c.loadFloor(6);choose("Continue");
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
    choose("Get up");
    near(context("merchant"));c.interactTarget();choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    near(context("merchant"));c.interactTarget();choose("Tell Mira");choose("Leave");
    c.loadFloor(25);choose("Continue");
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
    choose("Get up");
    near(context("archivist"));c.interactTarget();choose("Keep your name");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    near(findItem("liftSigil"));c.interactTarget();
    near(context("archivist"));c.interactTarget();choose("Testify from the fragment");choose("Ask who signed");
    choose("Keep the counterfoil");choose("Leave");
    check(c.game.story.people.eldrin.trust<55&&c.game.story.people.eldrin.respect>=55,"counterfoil accepts an independent witness");
    c.loadFloor(25);choose("Continue");
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.bossId==="void-warden"),1e6);choose("Continue");
    near(context("archivist"));c.interactTarget();choose("Decide what becomes");
    check([...document.querySelectorAll("#modalActions button")].some(b=>b.textContent.includes("Leave the final page unread")),"the default ending remains available");
    choose("Cut your signature");check(title()==="The Empty Register","the counterfoil opens the alternate ending");
  `);

  await storyScenario("follows the Chapter 2 investigation and collects a delayed two-witness reward", `
    choose("Get up");
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();
    check(c.game.floor===2&&text().includes("Mira’s copy"),"Chapter 1 decision informs the cinematic");
    choose("Enter the Catacombs");
    check(document.querySelector("#objChip").textContent.includes("Inspect the witness stone"),"chapter objective appears in the existing HUD");
    read("witnessStone");
    check(c.game.story.quests.whispers.step==="descend","witness stone moves the main quest forward");
    talk("merchant");choose("return the ferry dispatch");choose("Leave");
    talk("archivist");choose("notes on the second witness");choose("Leave");
    descend();choose("Continue");
    const potions=c.game.player.potions;
    read("crewCache");check(c.game.player.potions===potions+2,"Chapter 1 follow-through provided real floor-3 assistance");
    read("dispatch");
    check(c.game.story.quests.lastDispatch.step==="return"&&c.game.story.quests.whispers.step==="compare","discovery advances both the main and personal quests");
    check(c.loadRun(),"floor 3 saved");choose("Continue");
    check(!clue("crewCache")&&!clue("dispatch")&&remember("mira","dispatchPromise")?.kind==="promise","claimed cache, clues and typed memories survive reload");
    check(c.game.player.potions===potions+2,"reload cannot award the crew cache twice");
    descend();choose("Continue");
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
    descend();choose("Continue");
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="bone-regent");
    c.damageEnemy(boss,1e5);choose("Read the King’s final order");
    check(text().includes("after his burial"),"finale reveals why the crew obeyed the dead king");
    choose("two witnesses’ care");choose("Continue exploring");
    check(c.game.story.completed.includes(2)&&c.game.story.quests.whispers.outcome==="witnessed","chapter ends with the earned verdict");
    check(c.game.story.consequences.twinCache==="pending"&&remember("eldrin","rollWitnessed")&&remember("mira","rollWitnessed"),"both witnesses remember and the benefit is delayed");
    descend();choose("Continue");
    const keys=c.game.player.brassKeys;read("twinCache");
    check(c.game.player.brassKeys===keys+1&&c.game.story.consequences.twinCache==="claimed","the delayed reward materializes on floor 6");
    check(c.loadRun(),"floor 6 reloads after reward");choose("Continue");
    check(!clue("twinCache")&&c.game.player.brassKeys===keys+1,"reward is one-time across reloads");
  `);

  await storyScenario("a threat withdraws a promised cache and blocks cooperation without closing the shop", `
    choose("Get up");
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();choose("Enter the Catacombs");
    talk("merchant");
    const trust=c.game.story.people.mira.trust;
    choose("Threaten to name");check(text().includes("papers are mine"),"Mira responds to the threat");
    check(remember("mira","dispatchThreat")?.kind==="threat"&&c.game.story.people.mira.trust===trust-16,"threat has its own relationship cost");
    check(c.game.story.quests.lastDispatch.status==="abandoned"&&c.game.story.consequences.crewCache==="withdrawn","Mira withdraws her quest and scheduled aid");
    choose("Browse supplies");check(title().includes("Travelling Shop"),"ordinary shop remains accessible");choose("Leave shop");
    descend();choose("Continue");
    check(!clue("crewCache"),"withdrawn supplies never spawn");
    check(c.loadRun(),"reload hostile route");choose("Continue");
    talk("merchant");check(text().includes("papers are mine"),"the memory controls the returning conversation after reload");
  `);

  await storyScenario("sacrifice and betrayal leave distinct memories and unlock different outcomes", `
    choose("Get up");
    talk("merchant");choose("protect the living");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();choose("Enter the Catacombs");
    const potions=c.game.player.potions;
    talk("merchant");choose("Give Mira a healing draught");choose("Leave");
    check(c.game.player.potions===potions-1&&remember("mira","crewGift").kind==="sacrifice"&&c.game.story.quests.lastDispatch.status==="active","sacrifice costs a consumable and opens the personal quest");
    descend();choose("Continue");read("dispatch");
    const gold=c.game.player.gold;
    talk("merchant");choose("File it with Eldrin");choose("Leave");
    check(c.game.player.gold===gold+45&&remember("mira","dispatchBetrayed").kind==="betrayal"&&remember("eldrin","dispatchBetrayed"),"betrayal pays and both characters remember");
    check(!clue("crewCache"),"private Chapter 1 route does not produce the public satchel");
    descend();choose("Continue");
    read("testimony");
    talk("archivist");choose("notes on the second witness");choose("Keep his name");choose("Leave");
    check(c.game.story.quests.signedMargin.outcome==="covered","personal protection ends the quest without a signed correction");
    descend();choose("Continue");
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.bossId==="bone-regent"),1e5);choose("Read the King’s final order");
    check(!Array.from(document.querySelectorAll("#modalActions button")).some(b=>b.textContent.includes("two witnesses’ care")),"betrayal and withheld signature close the joint verdict");
    choose("Seal the names");choose("Continue exploring");
    descend();choose("Continue");
    check(!!clue("sealedCache")&&!clue("twinCache"),"the sealed verdict creates different supplies");
  `);

  await storyScenario("migrates a version-6 Chapter 1 ledger into memories without replaying stat changes", `
    choose("Get up");
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    descend();choose("Enter the Catacombs");
    const saved=JSON.parse(localStorage.getItem("abyssalSave"));
    const trust=saved.story.people.mira.trust;
    saved.v=6;saved.schemaVersion=6;saved.story.version=1;
    delete saved.story.consequences;delete saved.story.quests.whispers;
    for(const person of Object.values(saved.story.people))delete person.memories;
    localStorage.setItem("abyssalSave",JSON.stringify(saved));
    check(c.loadRun(),"version six save loads on floor 2");choose("Continue");
    const s=c.game.story;
    check(s.people.mira.trust===trust&&remember("mira","listReturn").kind==="kept-promise","migrated records are indexed without reapplying trust");
    check(s.consequences.crewCache==="pending"&&s.quests.whispers.step==="stone","Chapter 2 and scheduled aid initialize from historical decisions");
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===10,"upgraded save written");
  `);

  await storyScenario("Chapter 2 locations are stable over save and reload", `
    choose("Get up");descend();choose("Enter the Catacombs");
    const floor=c.game.dungeon;
    const snapshot=()=>JSON.stringify([c.game.dungeon.grid,c.game.dungeon.npcs.map(n=>[n.role,n.x,n.y]),clue("witnessStone")]);
    const before=snapshot();
    const pity=c.game.pity;c.game.pity={...c.game.floorPityBefore};
    const baseline=c.generateFloor(2);c.game.pity=pity;
    check(JSON.stringify(baseline.grid)===JSON.stringify(floor.grid),"story locations do not alter base tiles");
    check(JSON.stringify(baseline.enemies.map(e=>[e.kind,e.x,e.y]))===JSON.stringify(floor.enemies.map(e=>[e.kind,e.x,e.y])),"enemy placement unchanged");
    check(c.loadRun(),"Chapter 2 checkpoint reloads");choose("Continue");
    check(snapshot()===before,"story marker and NPC positions reproduce from the same seed");
  `);

  await storyScenario("mandatory story markers and the archivist are placed across distinct Catacomb seeds", `
    choose("Get up");
    for(const seed of [19,42,325,822,1352,8001]){
      c.game.runSeed=seed;
      for(const [floor,id] of [[2,"witnessStone"],[3,"dispatch"],[4,"testimony"]]){
        c.loadFloor(floor);choose("Continue");
        const item=clue(id),d=c.game.dungeon;
        check(!!item&&d.grid[item.y][item.x]===1&&d.decorSolid.has(item.y*64+item.x)===false,"walkable story marker for seed "+seed+" floor "+floor);
        check(d.npcs.filter(n=>n.role==="archivist").length===(floor===3?0:1),"no duplicate archivist placement");
      }
    }
  `);

  await storyScenario("the public verdict sends supplies ahead and skipping them closes the opportunity", `
    choose("Get up");
    c.loadFloor(5);choose("Continue");
    c.damageEnemy(c.game.dungeon.enemies.find(e=>e.bossId==="bone-regent"),1e5);choose("Read the King’s final order");
    choose("Post the names");choose("Continue exploring");
    descend();choose("Continue");
    check(!!clue("reliefCache")&&!clue("sealedCache")&&c.game.story.quests.whispers.outcome==="public","public record earns the ferrymen’s relief");
    descend();choose("Continue");
    check(c.game.story.consequences.reliefCache==="missed","leaving the Grotto landing closes its cache");
    check(c.loadRun(),"reload after leaving cache");choose("Continue");
    check(c.game.story.consequences.reliefCache==="missed"&&!clue("reliefCache"),"missed opportunity persists");
  `);

  await storyScenario("faction standing thresholds and version-7 story migration", `
    choose("Get up");
    const points=[-100,-61,-60,-21,-20,20,21,50,51,75,76,100];
    const ranks=["Hunted","Hunted","Hostile","Hostile","Neutral","Neutral","Accepted","Accepted","Allied","Allied","Honored","Honored"];
    check(points.every((point,i)=>c.factionRank(point)===ranks[i]),"inclusive reputation tiers");
    talk("merchant");choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    const old=JSON.parse(localStorage.getItem("abyssalSave"));
    old.v=7;old.schemaVersion=7;delete old.story.factions;
    localStorage.setItem("abyssalSave",JSON.stringify(old));check(c.loadRun(),"version 7 save opens");choose("Continue");
    const f=c.game.story.factions;
    check(f.reputation.free===12&&f.affairs.free.known===false,"existing help sets standing without spoiling the contact");
    c.factionJournal();check(!text().includes("Hollow Covenant")&&!text().includes("Freebound"),"unknown powers stay hidden");
    choose("Leave");check(c.loadRun()&&c.game.story.factions.reputation.free===12,"historical reputation applies once");
  `);

  await storyScenario("all five faction commissions can be completed on one independent descent", `
    choose("Get up");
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
    choose("Get up");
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
    talkTerms();choose("Leave your patron");choose("Leave");
    check(f.allegiance==="hollow"&&f.reputation.wardens<former&&f.covert===null,"changing patron costs the former relationship");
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
    choose("Get up");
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
    choose("Get up");
    goto(8);envoy("ashen");choose("Accept");choose("Leave");
    goto(9);readSite("ashen",0);
    goto(10);c.damageEnemy(c.game.dungeon.enemies.find(e=>e.factionTrial==="ashen"),1e5);
    envoy("ashen");choose("Hear the dispute");choose("Destroy the carrier");choose("Leave");
    goto(25);
    const ward=supply("ward");check(ward,"qualified faction carries assistance through later biomes");
    near(ward);c.interactTarget();choose("Leave");
    const boss=c.game.dungeon.enemies.find(e=>e.bossId==="void-warden");boss.alert=true;
    const player=c.game.player;
    const reduced=c.hurtPlayer(35,"Ward test",boss);player.invuln=0;
    check(c.game.cineField?.art==="crest_ashen","the ward displays the crest of the sponsoring faction");
    const plain=c.hurtPlayer(35,"Ward test",boss);
    check(reduced===plain-12&&Object.hasOwn(c.game.story.factions.events,"ward.spent"),"ward mitigates a single hit and is recorded");
    check(c.loadRun()&&Object.hasOwn(c.game.story.factions.events,"ward.spent")&&!supply("ward"),"ward cannot be collected again on reload");
  `);

  await storyScenario("faction overlays preserve seeded tiles, enemy positions and scene placement", `
    choose("Get up");goto(9);
    const instance=c.game.dungeon;
    const snapshot=(d)=>JSON.stringify([d.grid,d.enemies.map(e=>[e.kind,e.x,e.y]),d.rng.next()]);
    const pity=c.game.pity;c.game.pity={...c.game.floorPityBefore};
    const baseline=c.generateFloor(9);c.game.pity=pity;
    const coords=[site("ashen",0).x,site("ashen",0).y];
    check(snapshot(instance)===snapshot(baseline),"positions and next RNG draw match the original generator");
    check(c.loadRun(),"reload political overlay");choose("Continue");
    check(coords.every((value,i)=>value===[site("ashen",0).x,site("ashen",0).y][i]),"same seed repeats evidence coordinates");
  `);

  await storyScenario("opening advances, pauses and skips without moving the hero, then replays from the save", `
    const p=c.game.player,position=[p.x,p.y];
    const control=(key)=>document.querySelector('[data-cine="'+key+'"]');
    check(c.scene?.id==="opening"&&title().includes("The Name on the Stone"),"new run opens the in-engine sequence");
    c.cinematicStep(.55);
    check(c.camera.zoom>1&&c.scene.beat===0,"world camera dollies in during the first beat");
    control("pause").click();const time=c.scene.time;
    c.cinematicStep(.6);check(c.scene.paused&&c.scene.time===time,"paused sequence freezes the timeline");
    control("pause").click();c.cinematicStep(1);
    check(c.scene.beat===1&&text().includes("living voice"),"timed captions advance after resume");
    control("skip").click();
    check(!c.scene&&c.camera.zoom===1&&p.x===position[0]&&p.y===position[1],"skip immediately restores camera and simulation coordinates");
    check(c.game.story.cinematics.includes("opening")&&document.querySelector("#modal.show"),"skip unlocks replay and leaves the chapter action available");
    choose("Get up");
    check(c.loadRun()&&!c.scene&&c.game.story.cinematics.includes("opening"),"watched flag survived reload");
    choose("Continue");c.cinematicArchive();choose("The First Burial");
    check(c.scene.replay&&c.camera.zoom===1,"archive playback keeps the live floor camera stable");
    c.cinematicStep(5);
    check(!c.scene&&c.game.story.cinematics.filter(id=>id==="opening").length===1,"natural completion does not duplicate unlocks");
    choose("Leave");
    check(JSON.stringify(c.probeCinematicAudio())==="[0,0,1]","cues respect the audio unlock and mute settings");
  `);

  await storyScenario("version-8 saves open without replaying the opening or losing political data", `
    choose("Get up");
    goto(6);envoy("free");choose("Accept");choose("Leave");
    const old=JSON.parse(localStorage.getItem("abyssalSave"));
    old.v=8;old.schemaVersion=8;delete old.story.cinematics;
    localStorage.setItem("abyssalSave",JSON.stringify(old));
    check(c.loadRun()&&!c.scene&&c.game.floor===6,"legacy run resumes at its floor");
    check(c.game.story.cinematics.length===0&&c.game.story.factions.affairs.free.status==="active","migration only initializes the scene archive");
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===10,"version-10 save written");
  `);

  await storyScenario("all five bosses reveal on engagement, then transition in combat and play their defeat scenes", `
    choose("Get up");
    const floors=[[5,"bone-regent","The Undead King"],[10,"mycelium-matriarch","The Colony Unbound"],[15,"cinder-colossus","The Furnace Breaks"],[20,"glacial-sovereign","The Winter Crown Shatters"],[25,"void-warden","The Warden’s Final Watch"]];
    const captions=new Set(),effects=new Set();
    for(const [floor,id,phase] of floors){
      goto(floor);const d=c.game.dungeon,boss=d.enemies.find(e=>e.bossId===id);
      check(boss&&!c.scene,"floor briefing did not trigger the encounter");
      boss.hp=boss.maxHp*.99;c.step();
      check(c.scene?.id==="intro."+id&&!boss.alert,"guardian has not begun combat during presentation");
      c.cinematicStep(.45);effects.add(c.scene.spec.effect);captions.add(document.querySelector(".cine-caption").textContent);
      check(c.camera.zoom>1,"boss cinematic zoom reached the world renderer");
      window.dispatchEvent(new KeyboardEvent("keydown",{code:"Escape",bubbles:true,cancelable:true}));
      check(!c.scene&&document.querySelector("#modal.show"),"keyboard skip preserves the encounter action");
      choose("Face the guardian");
      c.step();check(boss.alert&&!c.scene,"normal awakening behavior resumes once");
      boss.hp=boss.maxHp*.43;c.step();
      check(c.game.cinePhase?.id===id&&!c.scene&&(boss.phase2||boss.summoned),"phase warning keeps the simulation active: "+phase);
      c.cinematicStep(0);
      c.damageEnemy(boss,1e6);
      check(c.scene?.id==="defeat."+id&&d.chests.some(chest=>chest.bossId===id),"original reward chest and new defeat scene both appear");
      c.cinematicStep(.55);
      document.querySelector('[data-cine="skip"]').click();
      check(document.querySelector("#modal.show"),"skip preserves the original post-boss action");
      if(id==="bone-regent")check([...document.querySelectorAll("#modalActions button")].some(b=>b.textContent.includes("final order")),"skipping Aldric’s scene retains the verdict");
      choose("Continue");
      check(c.camera.zoom===1&&c.game.story.cinematics.includes("defeat."+id),"defeat resets camera and unlocks replay");
    }
    check(captions.size===5&&effects.size===5,"encounters use distinct captions and visual motifs");
  `);

  await storyScenario("portrait emotions follow choices and one-tap full text stays available", `
    choose("Get up");
    talk("merchant");
    check(c.scene?.id==="meet.mira"&&document.querySelector(".story-dialogue").dataset.mood==="neutral","first meeting has neutral staging");
    const full=document.querySelector(".cine-full-text");check(full,"dialogue offers full text");full.click();
    check(!document.querySelector(".cine-dialogue-reveal"),"one tap cancels the text reveal");
    choose("preserve the missing names");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");
    check(document.querySelector(".story-dialogue").dataset.mood==="happy","Mira warms after the player keeps their promise");choose("Leave");
    descend();choose("Enter the Catacombs");talk("merchant");choose("Threaten to name");
    check(document.querySelector(".story-dialogue").dataset.mood==="angry"&&text().includes("papers are mine"),"a threat changes performance and dialogue");choose("Leave");
  `);

  await storyScenario("the secret chamber reveal preserves movement and unlocks environmental replay", `
    choose("Get up");goto(4);
    const chamber=c.game.dungeon.secretRooms[0];
    check(chamber,"fixture generated a hidden chamber");
    near({x:chamber.doorX,y:chamber.doorY});c.interactTarget();
    check(chamber.opened&&c.game.cineField?.spec.title==="A hidden chamber"&&!c.scene,"opening the wall triggers a nonblocking environmental effect");
    c.cinematicStep(0);
    c.cinematicArchive();choose("A hidden chamber");
    check(c.scene?.replay,"the discovered room can be replayed from the archive");
    document.querySelector('[data-cine="skip"]').click();choose("Leave");
    check(c.game.story.cinematics.filter(id=>id==="chamber").length===1,"replay does not repeat the room discovery");
  `);

  await storyScenario("completes the late objectives and earns the Hidden Truth through gameplay choices", `
    choose("Get up");
    talk("merchant");choose("preserve the missing names");choose("Leave");
    talk("archivist");choose("stone knew your name");choose("Leave");
    near(findItem("scroll"));c.interactTarget();choose("Continue");
    talk("merchant");choose("Tell Mira");choose("Leave");
    near(findItem("liftSigil"));c.interactTarget();
    talk("archivist");choose("Testify from the fragment");choose("Ask who signed");choose("Keep the counterfoil");choose("Leave");
    descend();choose("Enter the Catacombs");read("witnessStone");
    talk("merchant");choose("return the ferry dispatch");choose("Leave");
    talk("archivist");choose("notes on the second witness");choose("Leave");
    descend();choose("Continue");read("dispatch");
    descend();choose("Continue");read("testimony");
    const riverRoom=c.game.dungeon.secretRooms[0];
    if(riverRoom){near({x:riverRoom.doorX,y:riverRoom.doorY});c.interactTarget()}
    read("riverCopy");talk("archivist");choose("sign a correction");choose("Leave");
    talk("merchant");choose("Return the original to Mira");choose("Leave");
    descend();choose("Continue");defeatBoss("bone-regent",false);
    choose("Read the King’s final order");choose("two witnesses’ care");choose("Continue exploring");

    c.loadFloor(6);
    check(c.scene?.id==="depths.chapter3"&&document.querySelector("#objChip").textContent.includes("Bed Four"),"the later chapters use the normal objective and cinema UI");
    choose("Continue");readDepth("wardRegister");choose("Leave");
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
    check(c.loadRun(),"the hidden quest is saved");choose("Continue");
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
    check(c.loadRun(),"postgame reload");choose("Continue");
    check(!depthItem("epilogue")&&depth().resolution.world==="witnessed","the postgame cache and canonical ending survive");
  `);

  await storyScenario("seals the Door at a permanent cost and preserves completed saves across New Game Plus and a fresh run", `
    choose("Get up");goto(25);defeatBoss("void-warden");
    const hp=c.game.player.maxHp,shards=c.game.player.forgeShards;
    check(c.evaluateDepthsEndings(c.game).join()==="endSeal","an unaligned critical path always has one reachable ending");
    openVerdict();choose("Leave the final page unread");
    check(c.game.player.maxHp===hp-12&&c.game.player.forgeShards===shards+4,"Guardian sacrifice and reward are applied once");
    choose("Continue exploring");
    c.collectRelic("witnessThread");c.closeModal();c.saveRun(c.game.pity);
    const completed=localStorage.getItem("abyssalSave");
    c.depthsPostGame();choose("Replay the ending");check(c.scene?.replay,"the endgame record opens the unlocked scene");choose("Leave");
    c.depthsPostGame();choose("Start New Game Plus");choose("Carry Witness Thread");
    check(c.game.plusRun&&c.game.floor===1&&c.game.player.level===1&&c.game.player.relics.join()==="witnessThread","only the chosen relic carries into a level-one Plus run");
    check(localStorage.getItem("abyssalSave")===completed&&!!localStorage.getItem("abyssalSavePlus"),"starting Plus preserves the standard save byte for byte");
    choose("Get up");goto(2);
    const side=c.game.dungeon,oldPity=c.game.pity;c.game.pity={...c.game.floorPityBefore};
    const plain=c.generateFloor(2);c.game.pity=oldPity;
    check(side.enemies[0].maxHp>plain.enemies[0].maxHp&&side.enemies[0].damage>plain.enemies[0].damage,"Plus scales the generated enemies after floor 1");
    check(c.loadRun()&&c.game.plusRun&&depth().plusRelic==="witnessThread","Plus identity and carry-over persist on resume");
    choose("Continue");c.game.player.invuln=0;c.hurtPlayer(1e5,"test");
    check(!localStorage.getItem("abyssalSavePlus")&&localStorage.getItem("abyssalSave")===completed,"a Plus death clears only its own active slot");
    choose("Main menu");document.querySelector(".ts-run-slots").click();choose("Standard · The Last Guardian");
    check(depth().ending==="endSeal"&&!c.game.plusRun&&c.game.player.forgeShards===shards+4,"completed Standard save remains playable and is never rewarded twice");
    choose("Continue");c.showTitle();c.tsAct("new");c.csStart();
    const archived=Object.keys(localStorage).find(key=>key.startsWith("abyssalCompleted."));
    check(archived&&JSON.parse(localStorage.getItem(archived)).story.endgame.ending==="endSeal"&&c.game.floor===1,"explicit fresh descent archives the old completed run");
  `);

  await storyScenario("lets an equipped claimant ascend and applies an actual floor-26 consequence", `
    choose("Get up");goto(13);readDepth("spentLink");choose("Keep the link intact");choose("Continue");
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
    choose("Get up");goto(2);read("witnessStone");
    talk("merchant");choose("return the ferry dispatch");choose("Leave");
    goto(3);read("dispatch");talk("merchant");choose("File it with Eldrin");choose("Leave");
    goto(7);readDepth("lysa");choose("Carry her testimony");choose("Continue");
    goto(23);readDepth("returnMark");choose("Leave");
    goto(25);defeatBoss("void-warden");goto(26);openVerdict();choose("Divide the seals");
    check(remember("mira","dispatchBetrayed")&&c.scene?.spec.effect==="embers"&&depth().resolution.world==="fractured","betrayal and the lost witness lead to the Fractured World");
    choose("Read the epilogue");
    check(text().includes("speaks to you in public only")&&text().includes("Bed Four remains empty")&&text().includes("Withdrew support"),"epilogue records the individual fallout and political collapse");
    choose("Leave");check(c.loadRun()&&depth().ending==="endFracture"&&depth().resolution.survivor==="lost","fracture and its character consequences persist");
    choose("Continue");goto(27);check(depthItem("epilogue"),"a deferred verdict changes the next unexplored floor");
  `);

  await storyScenario("telegraphs all three Warden phases and supports in-fight anchor counterplay", `
    choose("Get up");goto(25);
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
    choose("Continue");
    c.game.player.liftSigils=1;c.useLiftSigil();check(c.game.floor===25,"arriving at the Lift cannot skip the Warden");
  `);

  await storyScenario("Orin tempers a qualified item once at the ordinary upgrade cap", `
    choose("Get up");goto(11);readDepth("casting");choose("Leave");goto(12);
    const p=c.game.player;
    p.weaponUpgrades[p.weapon]=2;p.emberCores=4;p.amethystRunes=4;
    talk("blacksmith");choose("Read the first casting ledger");choose("Temper");
    check(p.weaponUpgrades[p.weapon]===3&&p.emberCores===2&&p.amethystRunes===2&&depth().tempered,"alternate material recipe uses the normal plus-three cap");
    check(!document.querySelector("#modalActions").textContent.includes("casting ledger"),"the alternate recipe can only be used once");
    choose("Leave the forge");check(c.loadRun()&&depth().tempered,"forge choice and equipment rank persist");
  `);

  await storyScenario("places the hidden ledger and arena anchors reproducibly across eight different dungeon seeds", `
    choose("Get up");
    const seeds=[1,177,711,65537,0x1234abcd,0xabcdef12,0xfedcba98,0xffffffff];
    let hidden=0;
    for(const seed of seeds){
      c.game.runSeed=seed;
      depth().discoveries=["duplicate"];
      goto(24);
      const ledger=depthItem("ledger"),loc=[ledger.x,ledger.y];
      if(ledger.depthChamber)hidden++;
      check(c.loadRun(),"reopens the saved floor with its original loot state");choose("Continue");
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
    choose("Get up");goto(25);defeatBoss("void-warden");
    openVerdict();choose("Leave the final page unread");choose("Continue exploring");
    const key="abyssalSave",old=JSON.parse(localStorage.getItem(key));
    old.schemaVersion=9;old.v=9;delete old.story.endgame;delete old.plusRun;
    localStorage.setItem(key,JSON.stringify(old));
    check(c.loadRun(),"version-9 completed descent opens");
    check(depth().ending==="endSeal"&&c.game.player.maxHp===old.player.maxHp&&c.game.player.forgeShards===old.player.forgeShards,"migration preserves the old result without playing it again");
    choose("Continue");c.depthsPostGame();choose("Read character epilogues");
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
    await visibleArt("panel_chapter1");choose("Get up");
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
    choose("Leave");goto(7);
    near(depthItem("lysa"));
    check((await c.drawArtFrame()).includes("lysa"),"the ward renders a patient bed");
    readDepth("lysa");await visibleArt("portrait_lysa_worried",modal);
    choose("Give her a healing draught");await visibleArt("portrait_lysa_happy",modal);choose("Continue");
  `);

  await storyScenario("renders boss, relic, ending and New Game Plus assets at their production entry points", `
    const art=(key)=>document.querySelector('[data-art="'+key+'"]');
    choose("Get up");
    c.game.story.endgame.discoveries.push("duplicate");
    goto(24);
    const chamber=depthItem("ledger").depthChamber;
    if(chamber){near({x:chamber.doorX,y:chamber.doorY});c.interactTarget()}
    if(chamber)check((await c.drawArtFrame()).includes("secret_open"),"the opened recess renders its carved doorway");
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
    boss.hp*=.99;c.step();check(c.scene?.id==="intro.void-warden"&&art("panel_void-warden"),"the Warden's awakening has its own panel");
    choose("Face the guardian");boss.alert=true;boss.wardRecover=0;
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

  await page("Emulation.setDeviceMetricsOverride", { width: 390, height: 760, deviceScaleFactor: 2, mobile: true });
  await page("Emulation.setEmulatedMedia", { features: [{name:"prefers-reduced-motion",value:"reduce"}] });
  await storyScenario("mobile layout and reduced-motion cinematics keep choices accessible", `
    const skip=document.querySelector('[data-cine="skip"]');
    c.cinematicStep(.5);
    check(skip.getBoundingClientRect().height>=44&&c.camera.zoom===1,"touch target and static framing under reduced motion");
    const plate=document.querySelector(".art-cine-panel");
    await plate.decode();
    check(plate.getBoundingClientRect().right<innerWidth&&plate.naturalWidth===180,"chapter art fits the mobile cinematic");
    skip.click();choose("Get up");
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
    choose("Leave");descend();choose("Enter the Catacombs");
    near(clue("witnessStone"));action.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true}));
    check(title()==="Witness stone","mobile interaction reads the new environmental clue");
    choose("Continue");talk("archivist");choose("notes on the second witness");
    const actions=document.querySelector("#modalActions").getBoundingClientRect();
    check(actions.width<=innerWidth&&c.game.story.quests.signedMargin.status==="active","Chapter 2 choices fit and commit on mobile");
    choose("Leave");goto(6);envoy("free");choose("Accept");choose("Leave");
    c.factionJournal();
    const dossier=document.querySelector(".faction-card").getBoundingClientRect();
    check(dossier.right<=innerWidth&&!!document.querySelector(".faction-card meter"),"mobile faction journal fits with its reputation meter");
  `);

  const errors = events.filter(event => event.method === "Runtime.exceptionThrown");
  assert.deepEqual(errors.map(event => event.params.exceptionDetails.exception?.description), []);
});
