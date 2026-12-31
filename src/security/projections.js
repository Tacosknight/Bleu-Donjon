'use strict';
const { pointsOn } = require('../rules/sceneImages');
const {distance,lineOfSight,visionRadius} = require('../rules/tactical');
const {settingsOf} = require('../rules/settings');
const { hasVitals } = require('../rules/forms');
const Spoils = require('../rules/spoils');
const Shops = require('../rules/shops');
const {eyesOf,heroAt,heroesOf,isConcealed} = require('../rules/party');
const {memberIdOf} = require('../rules/members');
const {lastingFor} = require('../rules/lastingSpells');
const {bossFor,tokenOf} = require('../rules/bosses');
const {chargeFor} = require('../rules/strikes');
const {deviceFor} = require('../rules/devices');
const {lootFor} = require('../rules/loot');
const Puzzles = require('../rules/puzzles');
const {openlyConcentrating} = require('../rules/concentration');
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o && Object.hasOwn(o,k)).map(k=>[k,o[k]]));
const tokenKeys=['id','type','slot','name','x','y','size','color','image','imageUrl','hp','maxHp','conditions','hasTorch','torchRadius','visionRadius','locked','icon'];
const wallKeys=['id','x1','y1','x2','y2','wallType','blocksLight','blocksMovement','isOpen','isLocked'];
const trapKeys=['id','name','x','y','r','label','type','subType','revealed','triggered','disarmed'];
const zoneKeys=['id','x','y','w','h','r','shape','type','subType','color','label'];
function isLit(point,map) {
  const lights=[...(map.lights||[]).filter(l=>l.enabled!==false),...(map.tokens||[]).filter(t=>t.hasTorch).map(t=>({x:t.x,y:t.y,radius:t.torchRadius}))];
  return lights.some(l=>distance(l,point)<=(l.radius||400) && lineOfSight(l,point,map.walls||[]));
}
function visible(room,viewer,object) {
  // Vision désactivée : le MJ montre toute la carte, hors éléments cachés.
  if(!settingsOf(room).vision) return Number.isFinite(object?.x) && Number.isFinite(object?.y);
  const map=room.map||{};
  if(!Number.isFinite(object?.x) || !Number.isFinite(object?.y)) return false;
  let lit; // coûteux : calculé une fois, si un des héros en a besoin
  return eyesOf(room,viewer).some(t=>{
    const radius=visionRadius(t,heroAt(room,t.slot),map);
    if(distance(t,object)<=radius) return lineOfSight(t,object,map.walls||[]);
    // La nuit, ce qu'éclaire un brasero ou la torche d'un allié se voit de loin.
    return map.lightingMode==='night' && radius>0 && lineOfSight(t,object,map.walls||[]) && (lit??=isLit(object,map));
  });
}
/** Une zone se voit dès qu'on en voit un coin ou le centre. */
const zonePoints=z=>z.shape==='circle' || !z.w ? [z] : [[0,0],[1,0],[0,1],[1,1],[.5,.5]].map(([i,j])=>({x:z.x+z.w*i,y:z.y+(z.h||0)*j}));
/** Qui regarde, pour les témoins d'un lancer : un participant, ou « spectateur ». */
const witnessKey=(room,viewer)=>viewer?.role==='player' ? memberIdOf(room.id,viewer.identityId) : 'spectateur';
/** Un sort posé sur la carte, réduit à ce que ce participant peut en savoir. */
function spellSeen(room,viewer,spell,tokens=projectMap(room,viewer).tokens) {
  const mine=viewer?.role==='player' && spell.by?.slot!==undefined && heroesOf(room,viewer.identityId).some(c=>c.slot===spell.by.slot);
  return lastingFor(spell,{mine,tokens,witness:spell.seenBy.includes(witnessKey(room,viewer)),sees:p=>visible(room,viewer,p),near:eyesOf(room,viewer).map(t=>({x:t.x,y:t.y}))});
}
/** Participants qui voient ce pion maintenant. */
function witnessesOf(room,tokenId) {
  const viewers=[{role:'observer'},...Object.entries(room.access?.members||{}).filter(([,m])=>m.role==='player').map(([identityId])=>({role:'player',identityId}))];
  return viewers.filter(v=>projectMap(room,v).tokens.some(t=>t.id===tokenId)).map(v=>witnessKey(room,v));
}
function projectMap(room,viewer) {
  const map=room?.map||{};
  if(viewer?.role==='mj'||viewer?.role==='gm') return structuredClone(map);
  const out=pick(map,['id','name','backgroundUrl','lightingMode','fogEnabled','activeSceneId','grid','background','start','showWalls','weather']);
  const settings=settingsOf(room);
  if(!settings.vision) out.fogEnabled=false;
  // Un joueur voit toujours ses héros ; un spectateur, seulement ceux que rien ne cache.
  const mine=new Set(viewer?.role==='observer'||viewer?.role==='screen' ? [] : eyesOf(room,viewer));
  // Pion réservé à certains joueurs : ni les autres, ni un spectateur, ni l'écran de table ne le reçoivent.
  const me=viewer?.role==='player' ? memberIdOf(room.id,viewer.identityId) : null;
  const allowed=t=>!Array.isArray(t.visibleTo) || t.visibleTo.includes(me);
  const concentrating=openlyConcentrating(room);
  out.tokens=(map.tokens||[]).filter(t=>mine.has(t) || (allowed(t) && !isConcealed(t) && visible(room,viewer,t))).map(t=>{
    const safe=pick(t,tokenKeys);
    const shown=settings.monsterHp || t.type==='player';
    // Une forme secrète se fait passer pour un pion ordinaire : ses PV à la place des vrais, et rien d'autre.
    if(t.form?.secret) { delete safe.hp; delete safe.maxHp; if(hasVitals(t.form)) Object.assign(safe,pick(t.form,['hp','maxHp'])); }
    else if(t.form) safe.form=shown ? pick(t.form,['hp','maxHp']) : {};
    if(!shown) { delete safe.hp; delete safe.maxHp; }
    if(concentrating.has(t.id)) safe.concentrating=true;
    if(Shops.isOpen(t)) safe.shop=Shops.shopFor(t.shop);
    if(Spoils.isOpen(t)) safe.spoils=Spoils.lootFor(t.spoils.loot);
    if (Array.isArray(safe.conditions)) safe.conditions=safe.conditions.map(c=>typeof c === 'string' ? c : pick(c,['id','name','icon','color','desc','duration']));
    return safe;
  });
  // Ouverte à toute la table : on y entre même sans voir le marchand.
  if(viewer?.role==='player') out.shops=Shops.everywhere(map);
  // Qu'une porte se crochète se voit en l'essayant ; sa difficulté n'est dite qu'à ce moment.
  out.walls=(map.walls||[]).map(w=>({...pick(w,wallKeys),...(w.isLocked && w.lockLevel && {canPick:true})}));
  out.traps=(map.traps||[]).filter(t=>t.revealed && visible(room,viewer,t)).map(t=>pick(t,trapKeys));
  // Un déclencheur ne se devine pas : ni sa zone s'il n'est que cela, ni ses effets (zoneKeys) sinon.
  out.zones=(map.zones||[]).filter(z=>!z.hidden && z.type!=='trigger' && zonePoints(z).some(p=>visible(room,viewer,p))).map(z=>pick(z,zoneKeys));
  // Le nom d'un fichier en dirait trop : seul le MJ le lit.
  const near=(map.images||[]).length ? eyesOf(room,viewer).map(t=>({x:t.x,y:t.y})) : [];
  out.images=(map.images||[]).filter(i=>!i.hidden && pointsOn(i,near).some(p=>visible(room,viewer,p))).map(i=>pick(i,['id','imageUrl','x','y','w','h','rotation']));
  out.spells=(map.spells||[]).map(s=>spellSeen(room,viewer,s,out.tokens)).filter(Boolean);
  out.bosses=(map.bosses||[]).map(b=>bossFor(b,tokenOf(map,b),{tokens:out.tokens,sees:p=>visible(room,viewer,p)})).filter(Boolean);
  out.charges=(map.charges||[]).map(c=>chargeFor(c,{tokens:out.tokens,sees:p=>visible(room,viewer,p)})).filter(Boolean);
  const eyes=viewer?.role==='player' ? eyesOf(room,viewer) : [], heroes=viewer?.role==='player' ? heroesOf(room,viewer.identityId) : [], sees=p=>visible(room,viewer,p);
  out.props=(map.props||[]).filter(p=>!p.hidden && Puzzles.pointsOf(p).some(sees)).map(p=>{
    const prop=pick(p,['id','x','y','name','type','imageUrl','description','icon','size','stateLabel','interactionRadius','isDocRevealed']);
    if(p.isDocRevealed) prop.revealedDoc=p.revealedDoc;
    if(p.lock?.locked) prop.canPick=true;
    if(p.look) prop.look=pick(p.look,['kind','w','h','turn']);
    if(p.device) prop.device=deviceFor(room,p);
    if(p.device?.on && p.loot) prop.loot=lootFor(p.loot);
    if(p.piece) prop.piece=Puzzles.pieceFor(room,p,{eyes,heroes,sees});
    return prop;
  });
  // Une créature que le joueur ne voit pas ne doit révéler ni son nom, ni sa présence dans l'ordre.
  const turnKeys=['id','type','tokenId','slot','name','icon','color','roll','round','startX','startY','timestamp'];
  const seen=e=>e.type!=='monster' || out.tokens.some(t=>t.id===e.tokenId);
  const order=(map.turnSystem?.turnOrder||[]).filter(seen);
  const turn=map.currentTurn;
  const position=turn ? order.findIndex(e=>(e.id??e.slot)===(turn.id??turn.slot)) : -1;
  out.currentTurn=!turn ? null : seen(turn)
    ? {...pick(turn,[...turnKeys,'used']),orderIndex:Math.max(0,position),totalPlayers:order.length}
    : {type:'monster',slot:null,name:'Adversaire',icon:'',color:'#a8a29e',round:turn.round,timestamp:turn.timestamp};
  if(map.turnSystem) out.turnSystem={...pick(map.turnSystem,['round','active']),reactions:Object.fromEntries(Object.entries(map.turnSystem.reactions||{}).map(([slot,{round}])=>[slot,{round}])),currentIndex:position,turnOrder:order.map(e=>pick(e,turnKeys))};
  out.lights=(map.lights||[]).filter(l=>!l.hidden).map(l=>pick(l,['id','x','y','radius','color','type','label','enabled']));
  out.fog={tiles:{...map.fog?.tiles}};
  out.drawings=(map.drawings||[]).filter(d=>!d.hidden).map(d=>{
    const drawing=pick(d,['id','author','color','width','createdAt']);
    drawing.mine=Boolean(d.ownerId && d.ownerId===viewer?.identityId);
    drawing.points=(d.points||[]).map(p=>pick(p,['x','y']));
    return drawing;
  });
  out.teleporters=[];
  return out;
}
// Unknown payload fields are dropped; adapters must suppress an event when null is returned.
function projectPayload(payload,viewer,room) {
  if(viewer?.role==='mj'||viewer?.role==='gm') return structuredClone(payload);
  if(!payload || typeof payload!=='object' || Array.isArray(payload)) return null;
  const map=projectMap(room,viewer), out=pick(payload,['success','error','roomId','x','y','hasTorch','torchRadius','action']);
  if(payload.map) out.map=map;
  if(payload.tokenId) { if(!map.tokens.some(t=>t.id===payload.tokenId)) return null; out.tokenId=payload.tokenId; }
  if(payload.token) { const t=map.tokens.find(t=>t.id===payload.token.id); if(!t) return null; out.token=t; }
  if(payload.trapId) { if(!map.traps.some(t=>t.id===payload.trapId)) return null; out.trapId=payload.trapId; }
  if(payload.trap) { const t=map.traps.find(t=>t.id===payload.trap.id); if(!t) return null; out.trap=t; }
  return Object.keys(out).length ? out : null;
}
module.exports={projectMap,projectPayload,visible,spellSeen,witnessesOf};
