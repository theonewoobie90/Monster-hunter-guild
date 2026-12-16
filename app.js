import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const $ = (id) => document.getElementById(id);
const configKey = "mhg-supabase-config";
let supabase, session, profile, characters = [], selectedCharacter = null, authMode = "signin", currentView = "hunters", catalogue = [], quests = [];

function toast(message) { const el=$("toast"); el.textContent=message; el.classList.remove("hidden"); setTimeout(()=>el.classList.add("hidden"),3200); }
function show(id, yes=true){$(id).classList.toggle("hidden",!yes)}
function escapeHtml(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function rankFromXp(xp){return 1+Math.floor(Math.max(0,xp||0)/100);}
function config(){try{return JSON.parse(localStorage.getItem(configKey)||"{}")}catch{return {}}}
function connect(url,key){supabase=createClient(url,key);supabase.auth.onAuthStateChange((_event,s)=>{session=s;queueMicrotask(()=>s?loadApp():showAuth())});supabase.auth.getSession().then(({data})=>{session=data.session;session?loadApp():showAuth()});}
function showAuth(){show("auth-view",true);show("app-view",false);show("signout",false);}
async function loadApp(){
  show("auth-view",false);show("app-view",true);show("signout",true);
  $("member-email").textContent=session.user.email;
  const {data:p,error:pe}=await supabase.from("profiles").select("*").eq("id",session.user.id).single();
  if(pe){toast("Could not load profile: "+pe.message);return} profile=p;
  const isAdmin=profile.role==="admin";$("role-pill").textContent=isAdmin?"GUILD ADMIN":"PLAYER";
  document.querySelectorAll(".admin-only").forEach(e=>e.classList.toggle("hidden",!isAdmin));
  await loadCharacters();await loadQuests();
  if(isAdmin) await loadAdmin();
}
async function loadCharacters(){
  const {data,error}=await supabase.from("characters").select("*").order("created_at");
  if(error){toast(error.message);return}characters=data||[];
  if(!selectedCharacter||!characters.some(c=>c.id===selectedCharacter.id))selectedCharacter=characters[0]||null;
  renderCharacters();
}
function renderCharacters(){
  const list=$("character-list");
  if(!characters.length){list.innerHTML='<div class="panel"><h3>No hunters yet</h3><p class="muted">Create your first hunter to begin your Guild record.</p></div>';show("character-sheet",false);return}
  list.innerHTML=characters.map(c=>`<div class="character-card"><div><h3>${escapeHtml(c.name)}</h3><p>HR ${rankFromXp(c.hr_xp)} · ${c.hr_xp} HR points</p></div><button class="button small-button ${selectedCharacter?.id===c.id?'primary':''}" data-select="${c.id}">${selectedCharacter?.id===c.id?'Selected':'Open hunter'}</button></div>`).join("");
  list.querySelectorAll("[data-select]").forEach(b=>b.onclick=()=>{selectedCharacter=characters.find(c=>c.id===b.dataset.select);renderCharacters();renderSheet();});
  renderSheet();
}
async function renderSheet(){
  if(!selectedCharacter){show("character-sheet",false);return}
  show("character-sheet",true);const c=selectedCharacter;
  $("character-sheet").innerHTML=`<div class="sheet">
    <div class="sheet-top"><div><div class="eyebrow">ACTIVE HUNTER</div><h2>${escapeHtml(c.name)}</h2></div><div class="hr-box">HR <strong>${rankFromXp(c.hr_xp)}</strong></div></div>
    <div class="meter"><div class="meter-head health"><span>HEALTH</span><strong id="hp-value">${c.health}/200</strong></div><input id="hp-slider" type="range" min="0" max="200" value="${c.health}" style="width:100%;accent-color:var(--green)"></div>
    <div class="meter"><div class="meter-head stamina"><span>STAMINA</span><strong id="st-value">${c.stamina}/200</strong></div><input id="st-slider" class="stamina-range" type="range" min="0" max="200" value="${c.stamina}" style="width:100%"></div>
    <div class="sheet-grid">
      <div class="sheet-block"><h3>Equipment</h3><div id="equipment-slots"></div></div>
      <div class="sheet-block"><h3>Gear effects</h3><div id="equipped-effects" class="muted small">Equip items to view their skills.</div></div>
      <div class="sheet-block"><h3>Defense & resistances</h3><div id="defense-stats" class="muted small">Select equipment to calculate defenses.</div></div>
      <div class="sheet-block"><h3>Abnormal status</h3><div class="muted small">Poison · Paralysis · Sleep · Stun · Blast · Bleed · Effluvia<br><br>Status resistance fields are ready for the next database expansion.</div></div>
    </div>
    <div class="action-row"><button id="rename-character" class="button small-button">Rename</button><button id="delete-character" class="button small-button">Delete hunter</button></div>
  </div>`;
  const hp=$("hp-slider"),st=$("st-slider");
  hp.oninput=()=>{$("hp-value").textContent=hp.value+"/200";};st.oninput=()=>{$("st-value").textContent=st.value+"/200";};
  let saveTimer;const saveStats=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{const {error}=await supabase.from("characters").update({health:+hp.value,stamina:+st.value}).eq("id",c.id);if(error)toast(error.message);else{c.health=+hp.value;c.stamina=+st.value}},450)};
  hp.onchange=saveStats;st.onchange=saveStats;
  $("rename-character").onclick=async()=>{const name=prompt("New hunter name",c.name);if(!name?.trim())return;const {error}=await supabase.from("characters").update({name:name.trim()}).eq("id",c.id);if(error)toast(error.message);else{c.name=name.trim();renderCharacters();}};
  $("delete-character").onclick=async()=>{if(!confirm(`Delete ${c.name}? This cannot be undone.`))return;const {error}=await supabase.from("characters").delete().eq("id",c.id);if(error)toast(error.message);else{selectedCharacter=null;await loadCharacters();toast("Hunter deleted.")}};
  await loadCharacterEquipment();
}
async function loadCharacterEquipment(){
  const c=selectedCharacter;if(!c)return;
  const {data:items,error}=await supabase.rpc("get_unlocked_items",{p_character_id:c.id});
  if(error){$("equipment-slots").innerHTML='<p class="muted small">Equipment catalogue setup required.</p>';return}
  const {data:equipped}=await supabase.from("character_equipment").select("slot,item_id,items(id,name,slot,defense,res_fire,res_water,res_thunder,res_ice,res_dragon,description,item_skills(level,skills(id,name,description,max_level,level_effects)))").eq("character_id",c.id);
  const owned=await readRows("owned_gear",c.id); const sockets=await readRows("socketed_gems",c.id,"*,gems(gem_skills(level,skills(*)))");
  const bySlot=Object.fromEntries((equipped||[]).map(x=>[x.slot,x]));
  const slots=["Head","Chest","Hands","Legs","Feet","Weapon"];
  $("equipment-slots").innerHTML=slots.map(slot=>{const current=bySlot[slot]?.item_id||"";const options=(items||[]).filter(i=>i.slot===slot&&owned.some(g=>g.item_id===i.id)).map(i=>`<option value="${i.id}" ${current===i.id?'selected':''}>${escapeHtml(i.name)}</option>`).join("");return `<label class="equipment-row"><span>${slot}</span><select data-slot="${slot}"><option value="">Empty</option>${options}</select></label>`}).join("");
  $("equipment-slots").querySelectorAll("select").forEach(sel=>sel.onchange=async()=>{const slot=sel.dataset.slot;await action('equip_owned',{p_character:c.id,p_slot:slot,p_item:sel.value||null});await loadCharacterEquipment()});
  const chosen=(equipped||[]).map(x=>x.items).filter(Boolean); for(const i of chosen){i.defense+=owned.find(g=>g.item_id===i.id)?.bonus_defense||0;i.item_skills=[...(i.item_skills||[]),...sockets.filter(g=>g.item_id===i.id).flatMap(g=>g.gems?.gem_skills||[])];}const totals=new Map();
  for(const item of chosen) for(const link of item.item_skills||[]){const skill=link.skills;if(!skill)continue;const old=totals.get(skill.id);totals.set(skill.id,{...skill,total:(old?.total||0)+link.level});}
  $("equipped-effects").innerHTML=totals.size?[...totals.values()].map(s=>{const lv=Math.min(s.total,s.max_level);return `<details><summary><strong>${escapeHtml(s.name)} · Lv. ${lv}/${s.max_level}</strong>${lv===s.max_level?' · MAX':''}</summary><p>${escapeHtml(s.description)}</p><p>${escapeHtml(s.level_effects?.[lv]||'')}</p>${s.total>lv?`<p>${s.total-lv} excess levels (inactive)</p>`:''}</details>`}).join(""):"No gear effects on equipped items.";
  const sum=key=>chosen.reduce((n,i)=>n+(i[key]||0),0);
  $("defense-stats").innerHTML=`<p><strong>Armor: ${sum("defense")}</strong></p><p>Fire ${signed(sum("res_fire"))} · Water ${signed(sum("res_water"))}<br>Thunder ${signed(sum("res_thunder"))} · Ice ${signed(sum("res_ice"))}<br>Dragon ${signed(sum("res_dragon"))}</p>`;
}
function signed(n){return n>0?"+"+n:String(n)}
async function loadQuests(){
  const {data,error}=await supabase.from("quests").select("*").eq("active",true).order("created_at",{ascending:false});
  if(error){toast(error.message);return}quests=data||[];
  $("quest-list").innerHTML=quests.length?quests.map(q=>`<div class="quest-card"><h3>${escapeHtml(q.title)}</h3><p class="muted small">${escapeHtml(q.description||"")}</p><div class="item-meta">Reward: ${q.hr_points} HR points</div><button class="button small-button primary" data-quest="${q.id}" ${characters.length?'':'disabled'}>Submit completed quest</button></div>`).join(""):'<p class="muted">No quests are published yet.</p>';
  $("quest-list").querySelectorAll("[data-quest]").forEach(b=>b.onclick=()=>submitQuest(b.dataset.quest));
  const {data:subs}=await supabase.from("quest_completions").select("id,status,created_at,quests(title,hr_points)").order("created_at",{ascending:false});
  $("my-submissions").innerHTML=(subs||[]).length?(subs||[]).map(s=>`<div class="character-card"><div><strong>${escapeHtml(s.quests?.title||"Quest")}</strong><p>${s.quests?.hr_points||0} points · ${new Date(s.created_at).toLocaleDateString()}</p></div><span class="pill">${escapeHtml(s.status)}</span></div>`).join(""):'<p class="muted small">No submissions yet.</p>';
}
async function submitQuest(questId){if(!selectedCharacter){toast("Create or select a hunter first.");return}const {error}=await supabase.from("quest_completions").insert({character_id:selectedCharacter.id,quest_id:questId});if(error)toast(error.message);else{toast("Quest submitted for Guild approval.");await loadQuests()}}
async function loadCatalogue(){
  if(!selectedCharacter){$("catalog-list").innerHTML='<p class="muted">Create a hunter first.</p>';return}
  const {data,error}=await supabase.rpc("get_unlocked_items",{p_character_id:selectedCharacter.id});
  if(error){$("catalog-list").innerHTML=`<p class="muted">${escapeHtml(error.message)}</p>`;return}
  catalogue=data||[];renderCatalogue();
}
function renderCatalogue(){const q=$("catalog-search").value.toLowerCase(),type=$("catalog-type").value;const rows=catalogue.filter(i=>(!type||i.slot===type)&&(`${i.name} ${i.description||""}`).toLowerCase().includes(q));$("catalog-list").innerHTML=rows.length?rows.map(i=>`<article class="item-card"><div class="item-meta">${escapeHtml(i.slot)} · Rarity ${i.rarity} · HR ${i.unlock_hr}+</div><h3>${escapeHtml(i.name)}</h3><p>${escapeHtml(i.description||"")}</p><p>Defense ${i.defense} · Fire ${signed(i.res_fire)} · Water ${signed(i.res_water)} · Thunder ${signed(i.res_thunder)} · Ice ${signed(i.res_ice)} · Dragon ${signed(i.res_dragon)}</p><button class="button small-button" data-equip="${i.id}" data-slot="${i.slot}">Equip</button></article>`).join(""):'<p class="muted">No unlocked equipment matches your search.</p>';$("catalog-list").querySelectorAll("[data-equip]").forEach(b=>b.onclick=async()=>{await action('equip_owned',{p_character:selectedCharacter.id,p_slot:b.dataset.slot,p_item:b.dataset.equip});});}
async function loadAdmin(){
  await loadSkills(); await loadSmithAdmin();
  const {data:pending}=await supabase.from("quest_completions").select("id,character_id,quest_id,created_at,characters(name),quests(title,hr_points)").eq("status","pending").order("created_at");
  $("pending-list").innerHTML=(pending||[]).length?(pending||[]).map(p=>`<div class="character-card"><div><strong>${escapeHtml(p.characters?.name||"Hunter")} — ${escapeHtml(p.quests?.title||"Quest")}</strong><p>${p.quests?.hr_points||0} HR points</p></div><button class="button small-button primary" data-approve="${p.id}">Approve</button></div>`).join(""):'<p class="muted small">No pending approvals.</p>';
  $("pending-list").querySelectorAll("[data-approve]").forEach(b=>b.onclick=async()=>{const {error}=await supabase.from("quest_completions").update({status:"approved",approved_at:new Date().toISOString()}).eq("id",b.dataset.approve);if(error)toast(error.message);else{toast("Quest approved; HR points awarded.");await loadAdmin();await loadCharacters();await loadQuests()}});
  const {data:items}=await supabase.from("items").select("*,item_skills(skill_id,level)").order("created_at",{ascending:false});
  $("admin-items").innerHTML=(items||[]).map(i=>`<div class="character-card"><div><strong>${escapeHtml(i.name)}</strong><p>${i.slot} · HR ${i.unlock_hr}+ · ${i.active?'Active':'Hidden'}</p></div><button class="button small-button" data-edit-item="${i.id}">Edit</button><button class="button small-button" data-toggle="${i.id}" data-active="${i.active}">${i.active?'Hide':'Publish'}</button></div>`).join("")||'<p class="muted small">No equipment created yet.</p>';
  $("admin-items").querySelectorAll("[data-edit-item]").forEach(b=>b.onclick=()=>editItem(items.find(i=>i.id===b.dataset.editItem)));
  $("admin-items").querySelectorAll("[data-toggle]").forEach(b=>b.onclick=async()=>{const {error}=await supabase.from("items").update({active:b.dataset.active!=="true"}).eq("id",b.dataset.toggle);if(error)toast(error.message);else loadAdmin()});
}
let skillCatalogue=[], editingSkill=null, editingItem=null;
function levelFields(values={}){const n=Number($("skill-max").value);const previous=Object.fromEntries([...$("skill-levels").querySelectorAll('textarea')].map(x=>[x.dataset.level,x.value]));$("skill-levels").innerHTML='';if(!Number.isSafeInteger(n)||n<1||n>1000)return;for(let i=1;i<=n;i++){const label=document.createElement('label');label.textContent='Level '+i+' effect';const input=document.createElement('textarea');input.dataset.level=i;input.value=values[i]??previous[i]??'';label.append(input);$("skill-levels").append(label);}}
function clearSkill(){editingSkill=null;$("skill-form").reset();$("skill-levels").innerHTML='';levelFields();}
async function loadSkills(){const {data,error}=await supabase.from('skills').select('*').order('name');if(error){toast(error.message);return;}skillCatalogue=data||[];$("skill-list").innerHTML=skillCatalogue.map(s=>`<div class="character-card"><span>${escapeHtml(s.name)} · Max ${s.max_level}</span><button type="button" class="button" data-skill="${s.id}">Edit</button><button type="button" class="button" data-remove="${s.id}">Delete</button></div>`).join('');$("skill-list").querySelectorAll('[data-skill]').forEach(b=>b.onclick=()=>{const s=skillCatalogue.find(x=>x.id===b.dataset.skill);editingSkill=s.id;$("skill-name").value=s.name;$("skill-description").value=s.description;$("skill-max").value=s.max_level;$("skill-levels").innerHTML='';levelFields(s.level_effects);$("skill-form").scrollIntoView();});$("skill-list").querySelectorAll('[data-remove]').forEach(b=>b.onclick=async()=>{const {count,error}=await supabase.from('item_skills').select('*',{count:'exact',head:true}).eq('skill_id',b.dataset.remove);if(error||count){toast(error?.message||'Remove this skill from equipment before deleting.');return;}if(!confirm('Delete this skill?'))return;const r=await supabase.from('skills').delete().eq('id',b.dataset.remove);if(r.error)toast(r.error.message);else{clearSkill();await loadSkills();}});}
function addEffect(id='',level=1){const row=document.createElement('div');row.className='two-col';row.innerHTML=`<label>Skill<select required><option value="">Select skill</option>${skillCatalogue.map(s=>`<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}</select></label><label>Level<input type="number" min="1" required value="${Number(level)}"></label><button type="button" class="button">Remove</button>`;const sel=row.querySelector('select'),input=row.querySelector('input');sel.value=id;const update=()=>{input.max=skillCatalogue.find(s=>s.id===sel.value)?.max_level||1;};sel.onchange=update;update();row.querySelector('button').onclick=()=>row.remove();$("item-effects").append(row);}
function clearItem(){editingItem=null;$("gem-slots").value="";$("item-form").reset();$("item-effects").innerHTML='';$("item-heading").textContent='Create equipment';}
function editItem(i){clearItem();editingItem=i.id;$("gem-slots").value=(i.gem_slots||[]).join(",");$("item-heading").textContent='Edit equipment';for(const [id,key] of Object.entries({'item-name':'name','item-slot':'slot','item-hr':'unlock_hr','item-rarity':'rarity','item-defense':'defense','res-fire':'res_fire','res-water':'res_water','res-thunder':'res_thunder','res-ice':'res_ice','res-dragon':'res_dragon','item-description':'description'}))$(id).value=i[key];for(const s of i.item_skills||[])addEffect(s.skill_id,s.level);$("item-form").scrollIntoView();}
$("skill-max").oninput=()=>levelFields();$("skill-cancel").onclick=clearSkill;$("item-cancel").onclick=clearItem;$("add-effect").onclick=()=>addEffect();levelFields();
$("skill-form").onsubmit=async e=>{e.preventDefault();const max=Number($("skill-max").value),name=$("skill-name").value.trim();if(!name||!Number.isSafeInteger(max)||max<1||max>1000){toast('Enter a name and maximum level from 1 to 1000.');return;}const record={name,max_level:max,description:$("skill-description").value.trim(),level_effects:Object.fromEntries([...$("skill-levels").querySelectorAll('textarea')].map(x=>[x.dataset.level,x.value]))};const r=editingSkill?await supabase.from('skills').update(record).eq('id',editingSkill):await supabase.from('skills').insert(record);if(r.error){toast(r.error.message);return;}clearSkill();await loadSkills();toast('Skill saved.');};
async function createItem(e){e.preventDefault();const name=$("item-name").value.trim();const item={name,slot:$("item-slot").value,unlock_hr:+$("item-hr").value,rarity:+$("item-rarity").value,defense:+$("item-defense").value,res_fire:+$("res-fire").value,res_water:+$("res-water").value,res_thunder:+$("res-thunder").value,res_ice:+$("res-ice").value,res_dragon:+$("res-dragon").value,description:$("item-description").value.trim(),active:true};const effects=[...$("item-effects").children].map(row=>({skill_id:row.querySelector('select').value,level:Number(row.querySelector('input').value)}));if(new Set(effects.map(x=>x.skill_id)).size!==effects.length){toast('Choose each skill only once per item.');return;}const slots=parseSlots();if(!slots)return;const {data:saved,error}=await supabase.rpc('save_guild_item',{p_item:item,p_skills:effects,p_id:editingItem});if(!error){const r=await supabase.from('items').update({gem_slots:slots}).eq('id',saved);if(r.error){toast(r.error.message);return;}}if(error){toast(error.message);return;}clearItem();toast('Equipment saved.');await loadAdmin();}
async function createQuest(e){e.preventDefault();const {error}=await supabase.from("quests").insert({title:$("quest-title").value.trim(),description:$("quest-description").value.trim(),hr_points:+$("quest-points").value,active:true});if(error)toast(error.message);else{e.target.reset();toast("Quest published.");await loadQuests()}}
function setView(view){currentView=view;document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));show("view-"+view,true);document.querySelectorAll(".main-tab").forEach(b=>b.classList.toggle("active",b.dataset.view===view));if(view==="hunters")renderSheet();if(view==="catalog")loadCatalogue();if(view==="smithy")loadSmithy();if(view==="admin"&&profile.role==="admin")loadAdmin()}
function init(){
  const cfg=config();
  if(!cfg.url||!cfg.key){show("setup-notice",true);return}
  connect(cfg.url,cfg.key);
}
$("save-config").onclick=()=>{const url=$("supabase-url").value.trim(),key=$("supabase-key").value.trim();if(!url||!key){toast("Enter both Supabase values.");return}localStorage.setItem(configKey,JSON.stringify({url,key}));show("setup-notice",false);connect(url,key)};
document.querySelectorAll("[data-auth]").forEach(b=>b.onclick=()=>{authMode=b.dataset.auth;document.querySelectorAll("[data-auth]").forEach(x=>x.classList.toggle("active",x===b));$("auth-submit").textContent=authMode==="signin"?"Sign in":"Create account";$("auth-message").textContent=authMode==="signin"?"Welcome back, hunter.":"New hunters can register for free."});
$("auth-form").onsubmit=async e=>{e.preventDefault();const email=$("email").value,password=$("password").value;const r=authMode==="signup"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});if(r.error){$("auth-message").textContent=r.error.message;return}if(authMode==="signup"&&!r.data.session){$("auth-message").textContent="Check your email to confirm your account, then sign in.";return}toast(authMode==="signup"?"Account created. Welcome to the Guild!":"Signed in.")};
$("signout").onclick=async()=>{await supabase.auth.signOut();toast("Signed out.")};
$("new-character").onclick=async()=>{const name=prompt("Name your hunter:");if(!name?.trim())return;const {error}=await supabase.from("characters").insert({name:name.trim(),health:200,stamina:200,hr_xp:0});if(error)toast(error.message);else{toast("Hunter created.");await loadCharacters()}};
document.querySelectorAll(".main-tab").forEach(b=>b.onclick=()=>setView(b.dataset.view));
$("item-form").onsubmit=createItem;$("quest-form").onsubmit=createQuest;
$("catalog-search").oninput=renderCatalogue;$("catalog-type").onchange=renderCatalogue;
if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});

function parseSlots(){const v=$("gem-slots").value.trim();const a=v?v.split(',').map(x=>Number(x.trim())):[];if(a.some(x=>!Number.isInteger(x)||x<1||x>4)){toast('Use comma-separated slot levels 1–4.');return null;}return a;}
async function readRows(table,id,fields='*'){let q=supabase.from(table).select(fields);if(id)q=q.eq('character_id',id);const r=await q;if(r.error)throw Error(r.error.message);return r.data||[];}
async function action(name,args){const r=await supabase.rpc(name,args);toast(r.error?r.error.message:'Saved.');return !r.error;}
const esc=escapeHtml;
const opt=(rows)=>rows.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('');
const num=(id)=>Number($(id).value);
function recipeFields(rows,id,values={}){$(id).innerHTML=rows.map(m=>`<label>${esc(m.name)}<input type="number" min="0" step="1" value="${values[m.id]||0}" data-material="${m.id}"></label>`).join('');}
function recipeValues(id){return Object.fromEntries([...$(id).querySelectorAll('input')].filter(x=>Number(x.value)>0).map(x=>[x.dataset.material,Number(x.value)]));}
let mats=[],gems=[],adminGear=[],gemEdit=null,matEdit=null;
async function loadSmithAdmin(){try{[mats,gems,adminGear]=await Promise.all([readRows('materials'),readRows('gems',null,'*,gem_skills(*)'),readRows('items')]);$('recipe-item').innerHTML=opt(adminGear);$('material-edit').innerHTML='<option value="">New material</option>'+opt(mats);$('gem-edit').innerHTML='<option value="">New gem</option>'+opt(gems);recipeFields(mats,'recipe-materials');recipeFields(mats,'gem-materials');$('gem-skill-fields').innerHTML=skillCatalogue.map(x=>`<label>${esc(x.name)}<input type="number" min="0" max="${x.max_level}" value="0" data-skill="${x.id}"></label>`).join('');}catch(e){toast(e.message);}}
$('material-edit').onchange=()=>{const m=mats.find(x=>x.id===$('material-edit').value);matEdit=m?.id||null;$('mat-name').value=m?.name||'';$('mat-category').value=m?.category||'';$('mat-description').value=m?.description||'';$('mat-rarity').value=m?.rarity||1;};
$('material-form').onsubmit=async e=>{e.preventDefault();const v={name:$('mat-name').value.trim(),category:$('mat-category').value,description:$('mat-description').value,rarity:num('mat-rarity')};const r=await (matEdit?supabase.from('materials').update(v).eq('id',matEdit):supabase.from('materials').insert(v));toast(r.error?.message||'Material saved');if(!r.error){matEdit=null;e.target.reset();await loadSmithAdmin();}};
$('recipe-load').onclick=async()=>{const r=await supabase.from('smithy_recipes').select('*').eq('item_id',$('recipe-item').value).eq('level',num('recipe-level')).maybeSingle();if(r.error)return toast(r.error.message);$('recipe-zenny').value=r.data?.zenny||0;$('recipe-defense').value=r.data?.defense_gain||0;recipeFields(mats,'recipe-materials',r.data?.materials);};
$('recipe-form').onsubmit=async e=>{e.preventDefault();const r=await supabase.from('smithy_recipes').upsert({item_id:$('recipe-item').value,level:num('recipe-level'),zenny:num('recipe-zenny'),defense_gain:num('recipe-defense'),materials:recipeValues('recipe-materials')});toast(r.error?.message||'Recipe saved');};
$('gem-edit').onchange=()=>{const g=gems.find(x=>x.id===$('gem-edit').value);gemEdit=g?.id||null;for(const [id,key,def] of [['gem-name','name',''],['gem-description','description',''],['gem-rarity','rarity',1],['gem-level','slot_level',1],['gem-zenny','zenny',0]])$(id).value=g?.[key]??def;recipeFields(mats,'gem-materials',g?.materials);for(const x of $('gem-skill-fields').querySelectorAll('input'))x.value=g?.gem_skills.find(s=>s.skill_id===x.dataset.skill)?.level||0;};
$('gem-form').onsubmit=async e=>{e.preventDefault();const v={name:$('gem-name').value.trim(),description:$('gem-description').value,rarity:num('gem-rarity'),slot_level:num('gem-level'),zenny:num('gem-zenny'),materials:recipeValues('gem-materials')};const skills=[...$('gem-skill-fields').querySelectorAll('input')].filter(x=>+x.value>0).map(x=>({skill_id:x.dataset.skill,level:+x.value}));if(await action('save_gem',{p_gem:v,p_skills:skills,p_id:gemEdit})){gemEdit=null;e.target.reset();await loadSmithAdmin();}};
async function loadSmithy(){const c=selectedCharacter;if(!c){$('smith-content').textContent='Create a hunter first.';return;}try{const [materials,stock,wallet,owned,recipes,items,gemList,gemStock,sockets]=await Promise.all([readRows('materials'),readRows('hunter_materials',c.id),readRows('hunter_wallets',c.id),readRows('owned_gear',c.id),readRows('smithy_recipes'),readRows('items'),readRows('gems'),readRows('hunter_gems',c.id),readRows('socketed_gems',c.id)]);const z=wallet[0]?.zenny||0;const qty=id=>stock.find(x=>x.material_id===id)?.quantity||0;const cost=r=>`${r.zenny} Zenny · `+Object.entries(r.materials||{}).map(([id,n])=>`${esc(materials.find(m=>m.id===id)?.name||'Unknown material')} ${qty(id)}/${n}`).join(' · ');const afford=r=>z>=r.zenny&&Object.entries(r.materials||{}).every(([id,n])=>qty(id)>=n);$('smith-content').innerHTML=`<h3>${esc(c.name)} — Inventory</h3><p>Zenny: ${z}</p><label>Adjust stock<select id="stock-kind"><option value="">Zenny</option>${opt(materials)}</select></label><label>Amount (+ or −)<input id="stock-delta" type="number" step="1" value="1"></label><button class="button" id="stock-save">Apply</button><p>${materials.map(m=>`${esc(m.name)} ×${qty(m.id)}`).join('<br>')}</p><h3>Forge / upgrade equipment</h3>`+items.filter(i=>i.active&&i.unlock_hr<=rankFromXp(c.hr_xp)).map(i=>{const g=owned.find(x=>x.item_id===i.id),r=recipes.find(x=>x.item_id===i.id&&x.level===(g?.level||0)+1);return `<div class="panel"><strong>${esc(i.name)}</strong><p>${g?`Owned · Lv. ${g.level} · Defense ${i.defense+g.bonus_defense}`:'Not owned'}</p>${r?`<p>${cost(r)}</p><button class="button" data-forge="${i.id}" data-level="${r.level}" ${afford(r)?'':'disabled'}>${g?'Upgrade':'Forge'}</button>`:'<p>No next recipe</p>'}${g?(i.gem_slots||[]).map((lv,j)=>{const cur=sockets.find(x=>x.item_id===i.id&&x.position===j+1)?.gem_id;return `<label>Gem slot ${j+1} · Lv. ${lv}<select data-socket="${i.id}" data-position="${j+1}"><option value="">Empty</option>${gemList.filter(x=>x.slot_level<=lv&&(x.id===cur||gemStock.some(y=>y.gem_id===x.id&&y.quantity>0))).map(x=>`<option value="${x.id}" ${x.id===cur?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>`}).join(''):''}</div>`}).join('')+'<h3>Decorations</h3>'+gemList.map(g=>`<div class="panel"><strong>${esc(g.name)} · Slot ${g.slot_level}</strong><p>${esc(g.description)} · Available ${gemStock.find(x=>x.gem_id===g.id)?.quantity||0}</p><p>${cost(g)}</p><button class="button" data-gem="${g.id}" ${afford(g)?'':'disabled'}>Forge gem</button></div>`).join('');const run=async(name,args)=>{await action(name,{p_character:c.id,...args});await loadSmithy();};$('stock-save').onclick=()=>run('adjust_hunter_stock',{p_material:$('stock-kind').value||null,p_delta:num('stock-delta')});$('smith-content').querySelectorAll('[data-forge]').forEach(b=>b.onclick=()=>run('smithy_action',{p_item:b.dataset.forge,p_level:+b.dataset.level}));$('smith-content').querySelectorAll('[data-gem]').forEach(b=>b.onclick=()=>run('forge_gem',{p_gem:b.dataset.gem}));$('smith-content').querySelectorAll('[data-socket]').forEach(b=>b.onchange=()=>run('socket_gem',{p_item:b.dataset.socket,p_position:+b.dataset.position,p_gem:b.value||null}));}catch(e){$('smith-content').textContent=e.message;}}
init();
