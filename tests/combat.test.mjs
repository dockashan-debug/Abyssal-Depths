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
  interactTarget, generateFloor, storyJournal, factionJournal, factionRank, shopPrice,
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
      const result = await evaluate(page, `(()=>{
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
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===8,"new schema persisted");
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
    choose("Ask Mira to carry");check(title()==="The Living Record","chosen ending shown");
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
    check(JSON.parse(localStorage.getItem("abyssalSave")).schemaVersion===8,"upgraded save written");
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
    goto(8);readSite("free",1);envoy("free");choose("Hear the dispute");choose("Release the common rations");choose("Leave");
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

  await page("Emulation.setDeviceMetricsOverride", { width: 390, height: 760, deviceScaleFactor: 2, mobile: true });
  await storyScenario("mobile interaction opens dialogue with choices inside the viewport", `
    choose("Get up");
    near(context("merchant"));
    const action=document.querySelector('.mobile-controls [data-action="interact"]');
    check(action&&action.getBoundingClientRect().width>0,"mobile interact button is visible");
    action.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true}));
    check(title().includes("Mira"),"mobile control opened the existing interaction path");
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
