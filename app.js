(function(){
'use strict';
/* ---------- Grundlagen ---------- */
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const pad = n => String(n).padStart(2, '0');
const num = v => { if(v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const fmt = n => n == null ? '' : (Math.round(n*100)/100).toLocaleString('de-DE', {useGrouping:false});
const iso = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const noon = s => new Date(s+'T12:00:00');
const ago = s => Math.round((noon(iso(new Date())) - noon(s))/864e5);
const agoT = n => n <= 0 ? 'heute' : n === 1 ? 'gestern' : 'vor '+n+' Tagen';
const dShort = s => noon(s).toLocaleDateString('de-DE', {day:'numeric', month:'short'});
const dLong = s => noon(s).toLocaleDateString('de-DE', {weekday:'long', day:'numeric', month:'long'});
const clk = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s/60)+':'+pad(s%60); };
const slug = s => String(s).toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'uebung';
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const plural = (n, a, b) => n+' '+(n === 1 ? a : b);
const ls = {
  get(k, d){ try{ const v = localStorage.getItem('tl2.'+k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ v == null ? localStorage.removeItem('tl2.'+k) : localStorage.setItem('tl2.'+k, JSON.stringify(v)); }catch(e){} }
};
const I = {
  down:'<path d="M6 9l6 6 6-6"/>', plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  home:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>', hist:'<path d="M5 20V11M12 20V4M19 20v-6"/>', ars:'<path d="M4 7h16M4 12h16M4 17h10"/>',
  swap:'<path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>', check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>', up:'<path d="M6 15l6-6 6 6"/>'
};
const ic = n => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">'+I[n]+'</svg>';

const MUS = {brust:'Brust', ruecken:'Rücken', schulter_s:'Schulter seitlich', schulter_v:'Schulter vorn', schulter_h:'Schulter hinten', bizeps:'Bizeps', trizeps:'Trizeps', quad:'Quadrizeps', beinbeuger:'Beinbeuger', po:'Po', adduktoren:'Adduktoren', waden:'Waden', bauch:'Bauch'};
let GYMS = [{id:'gym1', short:'Gym 1'}, {id:'gym2', short:'Gym 2'}]; /* kommt aus den eigenen Daten */
const MOODS = {normal:'Normal', stress:'Stressig', muede:'Müde', topfit:'Topfit'};
const FEEL = {leicht:'Leicht', passt:'Passt', hart:'Hart'};
const STALE = 3*36e5;

const S = {plan:null, ars:null, raw:[], review:null, here:false,
  view:'tab', tab:'heute', day:null, gym:ls.get('gym', null), mood:null, short:false, note:'',
  draft:ls.get('draft', null), edit:null, doneS:null, seg:'einheiten', range:14, aday:null, sheet:null, dirty:false};
{ const t = ls.get('today', null); if(t && t.d === iso(new Date())){ S.mood = t.mood; S.note = t.note || ''; S.short = !!t.short; } }
const keepToday = () => ls.set('today', {d:iso(new Date()), mood:S.mood, note:S.note, short:S.short});

let actx = null, wake = null, toastT = null;
const pop = on => { const t = $('toast'); try{ t.hidePopover(); }catch(e){} t.hidden = !on; if(on) try{ t.showPopover(); }catch(e){} };
function toast(m){ $('toast').textContent = m; pop(true); clearTimeout(toastT); toastT = setTimeout(() => pop(false), 3200); }
pop(false);

/* ---------- Speicher: alles liegt auf dem Gerät. docs[pfad] = {b: Inhalt oder null, t: Zeit der Änderung} ---------- */
let docs = ls.get('docs', {}), changes = 0;
const okDoc = (p, d) => /^(config|sessions|reviews)\/[\w-]+$/.test(p) && d && typeof d === 'object' && typeof d.t === 'number' && (d.b === null || (typeof d.b === 'object' && !Array.isArray(d.b)))
  && (!d.b || (p === 'config/plan' ? Array.isArray(d.b.days) && d.b.days.length > 0 && d.b.days.every(x => x && x.id && Array.isArray(x.exercises)) : p === 'config/arsenal' ? !!d.b.ex && typeof d.b.ex === 'object' : p.startsWith('sessions/') ? Array.isArray(d.b.entries) && !!d.b.id : true));
function persist(){ try{ localStorage.setItem('tl2.docs', JSON.stringify(docs)); return true; }catch(e){ toast('Der Speicher auf diesem Gerät ist voll. Sichere deine Daten jetzt als Datei.'); return false; } }
function load(){
  const v = p => docs[p] ? docs[p].b : null;
  S.plan = v('config/plan'); S.review = v('reviews/latest');
  if(S.plan && Array.isArray(S.plan.gyms) && S.plan.gyms.length) GYMS = S.plan.gyms;
  S.ars = v('config/arsenal') || (S.plan ? deriveArs() : null); if(S.ars && !S.ars.alias) S.ars.alias = {};
  S.raw = Object.keys(docs).filter(p => p.startsWith('sessions/') && docs[p].b).map(p => docs[p].b); cache = null;
}
function put(path, body){ docs[path] = {b:body ? clone(body) : null, t:Math.max(Date.now(), docs[path] ? docs[path].t+1 : 0)}; changes++; persist(); load(); sched(800); }
/* Das Neuere gewinnt, Stück für Stück. So geht beim Zusammenführen nichts verloren. */
function merge(from){ let n = 0; for(const p in from) if(okDoc(p, from[p]) && (!docs[p] || from[p].t > docs[p].t)){ docs[p] = from[p]; n++; } if(n){ changes++; persist(); load(); } return n; }

/* ---------- Sicherung in ein privates GitHub-Repository ---------- */
const API = 'https://api.github.com/repos/', REPO = 'trainingslog-daten', FILE = 'daten.json';
const OWNER = location.hostname.endsWith('.github.io') ? location.hostname.slice(0, -10) : 'test';
let key = ls.get('key', null), sync = {state:key ? 'wait' : 'none', at:ls.get('syncAt', null)}, syncing = false, again = false, syncT = null;
const gh = (url, o) => fetch(API+OWNER+'/'+REPO+url, Object.assign({cache:'no-store', signal:AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined}, o, {headers:Object.assign({Authorization:'Bearer '+key, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28'}, (o||{}).headers)}));
const b64 = s => { const u = new TextEncoder().encode(s); let r = ''; for(let i = 0; i < u.length; i += 8192) r += String.fromCharCode.apply(null, u.subarray(i, i+8192)); return btoa(r); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const fail = code => Object.assign(new Error(code), {code});
function check(r){ if(r.status === 401) throw fail('auth'); if(r.status === 403 || r.status === 429) throw fail(r.headers.get('x-ratelimit-remaining') === '0' || r.status === 429 ? 'limit' : 'access'); if(!r.ok) throw fail(r.status === 404 ? 'access' : 'server'); return r; }
async function pull(){
  const r = await gh('/contents/'+FILE); if(r.status === 404) return {docs:{}, sha:null};
  const j = await check(r).json(); let t = j.encoding === 'base64' ? unb64(j.content) : await check(await gh('/contents/'+FILE, {headers:{Accept:'application/vnd.github.raw+json'}})).text(), d;
  try{ d = JSON.parse(t); }catch(e){ throw fail('broken'); }
  if(!d || typeof d.docs !== 'object' || !d.docs) throw fail('broken'); /* nie überschreiben, was wir nicht verstehen */
  return {docs:d.docs, sha:j.sha};
}
/* Das Wochen-Review liegt in einer eigenen Datei. Fehlt sie oder ist sie kaputt, läuft alles andere normal weiter. */
async function pullReview(){
  try{
    const r = await gh('/contents/review.json', {headers:{Accept:'application/vnd.github.raw+json'}}); if(!r.ok) return {};
    const b = await r.json(), t = Date.parse(b.generatedAt); if(!(t < Date.now()+864e5) || !Array.isArray(b.targets)) return {};
    b.targets = b.targets.filter(x => x && typeof x === 'object'); return {'reviews/latest':{b, t}};
  }catch(e){ return {}; }
}
const sched = ms => { if(key){ clearTimeout(syncT); syncT = setTimeout(doSync, ms); } };
async function doSync(){
  if(!key) return; if(syncing){ again = true; return; } syncing = true; again = false; clearTimeout(syncT); let next = 0;
  try{
    for(let n = 0; ; n++){
      if(n > 5) throw fail('server');
      const r = await pull(); if(merge(r.docs)) onData(); if(!n && merge(await pullReview())) onData();
      if(!Object.keys(docs).some(p => !r.docs[p] || r.docs[p].t < docs[p].t)) break;
      const was = changes, all = Object.assign({}, r.docs, docs), body = {message:'Training gesichert', content:b64(JSON.stringify({v:1, docs:all}))}; if(r.sha) body.sha = r.sha;
      const w = await gh('/contents/'+FILE, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
      if(w.status === 409 || w.status === 422){ await new Promise(z => setTimeout(z, 600*(n+1))); continue; }
      check(w); if(was === changes) break;
    }
    setSync('ok');
  }catch(e){ const c = e && e.code; setSync(typeof c === 'string' ? c : 'offline'); if(!['auth','access','broken'].includes(sync.state)) next = 30000; }
  syncing = false; if(again) sched(300); else if(next) sched(next);
}
function setSync(st){ if(!key) return; const was = sync.state; sync.state = st; if(st === 'ok'){ sync.at = Date.now(); ls.set('syncAt', sync.at); } if(S.sheet === backSheet){ if(!$('key') || !$('key').value) resheet(); S.dirty = true; } else if(was !== st && S.view === 'tab') onData(); }
const dirty = () => Object.values(docs).some(d => d.t > (sync.at || 0));
window.addEventListener('online', () => sched(200));

/* ---------- Daten lesen ---------- */
let cache = null;
const canon = id => (S.ars && S.ars.alias && S.ars.alias[id]) || id;
function done(){
  if(cache) return cache;
  cache = S.raw.filter(s => s.status === 'done' && Array.isArray(s.entries)).map(s => Object.assign({}, s, {gym:s.gym || GYMS[0].id, entries:s.entries.filter(e => e.sets && e.sets.length).map(e => Object.assign({}, e, {exId:canon(e.exId)}))}))
    .sort((a, b) => (b.startedAt||0) - (a.startedAt||0));
  return cache;
}
const ex = (id, name) => { id = canon(id); const a = S.ars && S.ars.ex[id]; return a ? Object.assign({id, m:[], s:[]}, a) : {id, name:name || id, m:[], s:[], day:null}; };
const muscles = e => (e.m||[]).map(k => MUS[k]).filter(Boolean).join(' und ') || 'Muskel noch nicht zugeordnet';
const gymN = id => (GYMS.find(g => g.id === id) || {short:id}).short;
const dayOf = id => S.plan.days.find(d => d.id === id);
const range = r => { const m = String(r||'').match(/(\d+)\D+(\d+)/); return m ? [+m[1], +m[2]] : [5, 10]; };
function past(id, gym, n){
  const out = [];
  for(const s of done()){ if(gym && s.gym !== gym) continue; const e = s.entries.find(e => e.exId === id); if(e){ out.push({sets:e.sets, date:s.date, ts:s.startedAt, gym:s.gym, feel:e.feel}); if(out.length >= n) break; } }
  return out;
}
const setT = (s, bw) => (bw ? (num(s.kg) ? '+'+fmt(num(s.kg))+' kg' : 'Körper') : fmt(num(s.kg))+' kg')+' × '+(num(s.reps) ?? 0);
function setsT(sets, bw){
  const same = sets.every(s => num(s.kg) === num(sets[0].kg));
  if(same && sets.length > 1) return (bw ? (num(sets[0].kg) ? '+'+fmt(num(sets[0].kg))+' kg' : 'Körper') : fmt(num(sets[0].kg))+' kg')+' × '+sets.map(s => num(s.reps) ?? 0).join(', ');
  return sets.map(s => setT(s, bw)).join(', ');
}
const isBw = (id, e) => !!((e && e.bw) || ex(id).bw);
const score = (s, bw) => bw ? (num(s.kg)||0)*100+(num(s.reps)||0) : (num(s.kg)||0)*(1+(num(s.reps)||0)/30);
const best = (sets, bw) => sets.reduce((a, s) => score(s, bw) > score(a, bw) ? s : a, sets[0]);
function isPR(s, e){
  const bw = isBw(e.exId, e), v = score(best(e.sets, bw), bw); let had = false;
  for(const o of done()){ if((o.startedAt||0) >= s.startedAt || o.gym !== s.gym) continue; const p = o.entries.find(x => x.exId === e.exId); if(p){ had = true; if(score(best(p.sets, bw), bw) >= v - .01) return false; } }
  return had;
}
const nSets = s => s.entries.reduce((a, e) => a+e.sets.length, 0);
const mins = s => { const m = Math.round(((s.finishedAt||0)-(s.startedAt||0))/6e4); return m > 0 && m <= 240 ? m : null; };

/* Ziel für heute: erst Wiederholungen hoch, dann Gewicht. Getrennt pro Gym. */
function step(id, gym, kg){
  const known = [...new Set(past(id, gym, 50).flatMap(p => p.sets.map(s => num(s.kg))))].filter(k => k > kg && k <= kg*1.12).sort((a, b) => a-b);
  return known[0] || kg + (kg < 10 && kg > 0 ? 1 : 2.5);
}
function target(id, gym, reps, mood){
  const [lo, hi] = range(reps), h = past(id, gym, 1)[0], bw = ex(id).bw;
  if(!h){ const o = past(id, null, 1)[0]; return {kg:bw ? 0 : null, reps:null, why:o ? 'In '+gymN(gym)+' neu. In '+gymN(o.gym)+' zuletzt '+setsT(o.sets, bw) : 'Erstes Mal. Taste dich an ein Gewicht heran.', last:null}; }
  const kg = Math.max(...h.sets.map(s => num(s.kg)||0)), top = h.sets.filter(s => (num(s.kg)||0) === kg), first = num(top[0].reps)||lo;
  const gap = ago(h.date), last = {text:setsT(h.sets, bw), date:h.date}, r = (k, n, why) => ({kg:k, reps:Math.max(1, n), why, last});
  if(gap > 21) return bw ? r(kg, Math.max(lo, first-2), 'Länger her, steig locker ein.') : r(Math.max(2.5, Math.round(kg*.9/2.5)*2.5), Math.min(hi, first), 'Länger her, steig leichter ein.');
  if(mood === 'stress' || mood === 'muede') return r(kg, Math.min(hi, first), 'Heute einfach halten.');
  const rv = S.review && (S.review.targets||[]).find(t => canon(t.exId) === id && (!t.gym || t.gym === gym));
  if(rv && num(rv.kg) != null && (bw || num(rv.kg) > 0) && num(rv.reps) > 0 && Date.parse(S.review.generatedAt) > (h.ts||0) && Math.abs(rv.kg-kg) <= (bw ? 5 : kg*.15)) return r(num(rv.kg), num(rv.reps), 'Aus deinem Wochen-Review.');
  const full = top.length > 1 && top.length === h.sets.length && top.every(s => num(s.reps) >= hi);
  if(full || (h.feel === 'leicht' && first >= hi-1)) return r(step(id, gym, kg), Math.max(lo, hi-3), 'Zeit für mehr Gewicht.');
  if(h.feel === 'hart') return r(kg, Math.min(hi, first), 'War zuletzt hart, also halten.');
  if(first >= hi) return r(kg, hi, 'Bring alle Sätze auf '+hi+', dann kommt mehr Gewicht.');
  return r(kg, first+1, 'Eine Wiederholung mehr als zuletzt.');
}

/* Gewohnte Einheit. Was es in diesem Gym noch nie gab, wird durch deine Übung für denselben Muskel ersetzt. */
function unit(dayId, gym){
  const d = dayOf(dayId), here = done().some(s => s.dayId === dayId && s.gym === gym), used = new Set(d.exercises.map(e => canon(e.id)));
  return d.exercises.map(p => {
    const id = canon(p.id), e = ex(id, p.name), o = {slot:p.id, id, sets:p.sets||2, reps:p.reps||'5–10', optional:!!p.optional, inst:null};
    if(here && e.m.length && !past(id, gym, 1).length){
      const c = Object.keys(S.ars.ex).filter(k => !used.has(k) && (ex(k).m||[])[0] === e.m[0] && past(k, gym, 1).length)
        .map(k => ({k, f:(ex(k).s||[]).filter(x => (e.s||[]).includes(x)).length, t:past(k, gym, 1)[0].ts})).sort((a, b) => b.f-a.f || b.t-a.t)[0];
      if(c){ used.add(c.k); o.id = c.k; o.inst = e.name; }
    }
    return o;
  });
}
const today = (dayId, gym) => unit(dayId, gym).filter(u => !(S.short && u.optional));
const minutes = us => Math.round(us.reduce((a, u) => a+1.5+u.sets*(.75+(S.plan.restSec||180)/60), 0)/5)*5;
const since = id => { const l = done().find(s => s.dayId === id); return l ? ago(l.date) : 999; };
function recommend(){
  const ds = S.plan.days, l = done()[0], i = l ? ds.findIndex(d => d.id === l.dayId) : -1;
  const o = ds.map((_, k) => ds[(i+1+k+ds.length) % ds.length]);
  return o.reduce((a, d) => since(d.id) > since(a.id) ? d : a, o[0]).id;
}
function perMuscle(days){
  const r = {}; Object.keys(MUS).forEach(k => r[k] = 0);
  done().filter(s => ago(s.date) < days).forEach(s => s.entries.forEach(e => { const x = ex(e.exId); (x.m||[]).forEach(k => r[k] += e.sets.length); (x.s||[]).forEach(k => r[k] += e.sets.length/2); }));
  return r;
}
const curGym = () => { if(GYMS.some(g => g.id === S.gym)) return S.gym; const l = done()[0]; return l ? l.gym : GYMS[0].id; };

/* ---------- Scheibe ---------- */
function plate(total, ok, o){
  o = o || {}; const n = Math.max(1, total), R = 84, C = 2*Math.PI*R, gap = n > 1 ? Math.min(12, C/n*.3) : 0, len = C/n-gap;
  let s = '';
  for(let i = 0; i < n; i++) s += '<circle class="sg" cx="100" cy="100" r="'+R+'" fill="none" stroke="'+(o.seg||'var(--on)')+'" stroke-width="'+(o.w||12)+'" stroke-dasharray="'+len.toFixed(2)+' '+(C-len).toFixed(2)+'" stroke-dashoffset="'+(-i*C/n).toFixed(2)+'" opacity="'+(i < ok ? 1 : .26)+'"/>';
  return '<svg class="'+(o.cls||'p')+'" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="100" fill="'+(o.disc||'var(--c2)')+'"/><g transform="rotate(-90 100 100)">'+s+'</g>'+
    '<circle cx="100" cy="100" r="58" fill="none" stroke="var(--c)" stroke-width="'+(o.cls ? 3 : 0)+'"/>'+
    (o.mid || '<circle cx="100" cy="100" r="'+(o.hub||17)+'" fill="'+(o.hole||'var(--c)')+'"/>')+'</svg>';
}

/* ---------- Ansichten ---------- */
function setDay(id){ document.body.dataset.day = id || 'push'; }
/* Statusleiste in der Farbe des Tages, sonst wie der Hintergrund */
function paint(hero){ const c = getComputedStyle(document.body); document.querySelector('meta[name=theme-color]').content = hero ? c.getPropertyValue('--c').trim() : c.backgroundColor; }
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), app = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function welcomeH(){
  const first = ios && !app() && !S.here;
  return '<section class="hero welc">'+plate(12, 0, {cls:'plate', w:11})+'<h1 class="disp">Trainings&shy;log</h1>'+(first
    ? '<p class="when" style="max-width:100%">Leg das Log erst auf deinen Home-Bildschirm: unten auf Teilen tippen, dann „Zum Home-Bildschirm“. Öffne es danach über das neue Symbol und richte es dort ein.</p><button class="btn full" data-a="here">Trotzdem hier einrichten</button>'
    : '<p class="when" style="max-width:100%">Verbinde das Log mit deinem GitHub. Dann sind deine Trainings da und werden nach jeder Einheit gesichert.</p><button class="btn go" data-a="back">Mit GitHub verbinden</button><button class="btn full" data-a="import">Sicherung aus Datei laden</button>')+'</section>';
}
/* Nur neu zeichnen, wenn sich etwas geändert hat. Sonst flackert es, und ein Tipp geht ins Leere. */
let shown = null;
function draw(hero, h){ if(h !== shown){ $('app').innerHTML = shown = h; } paint(hero); }
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function reveal(el, box, smooth){
  if(!el || !box) return; const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), up = b.top+8, low = b.bottom-12;
  const by = a.bottom > low ? Math.min(a.bottom-low, a.top-up) : a.top < up ? a.top-up : 0; if(Math.abs(by) > 1) box.scrollTo({top:box.scrollTop+by, behavior:smooth && !calm.matches ? 'smooth' : 'auto'});
}
/* how: 'top' = neue Übung, 'act' = zum aktiven Satz rollen, sonst bleibt alles stehen */
function drawWork(how){
  const y = $('wb') ? $('wb').scrollTop : 0, x = $('strip') ? $('strip').scrollLeft : null; shown = null;
  $('app').innerHTML = workH(); paint(false); tick(); const b = $('wb'), s = $('strip'), on = s.querySelector('[aria-current=true]');
  if(how !== 'top') b.scrollTop = y; else reveal($('act'), b);
  if(on){ const l = on.offsetLeft-s.offsetLeft-s.clientWidth/2+on.clientWidth/2; if(x == null) s.scrollLeft = l; else { s.scrollLeft = x; if(how) s.scrollTo({left:l, behavior:calm.matches ? 'auto' : 'smooth'}); } }
  if(how === 'act') $('act') ? reveal($('act'), b, true) : b.scrollTo({top:b.scrollHeight, behavior:calm.matches ? 'auto' : 'smooth'});
  if(how) setTimeout(() => { if(b.isConnected && Date.now() > busy) reveal($('act'), b); }, 550); /* falls das Rollen unterwegs abbricht */
}
function render(how){
  if(!S.plan){ setDay('push'); draw(true, welcomeH()); return; }
  if(!S.day) S.day = recommend();
  if(S.view === 'work' && S.draft){ setDay(S.draft.dayId); drawWork(how); return; }
  if(S.view === 'done' && S.doneS){ setDay(S.doneS.dayId); draw(true, doneH()); return; }
  S.view = 'tab';
  setDay(S.tab === 'heute' ? S.day : S.tab === 'arsenal' ? (S.aday || S.day) : (S.draft ? S.draft.dayId : S.day));
  draw(S.tab === 'heute', '<div class="page">'+(S.tab === 'verlauf' ? histH() : S.tab === 'arsenal' ? arsH() : homeH())+'</div>'+tabsH());
}
function go(v, t){ S.view = v; if(t) S.tab = t; render('top'); window.scrollTo(0, 0); }
function tabsH(){
  const d = S.draft, t = [['heute','Heute','home'], ['verlauf','Verlauf','hist'], ['arsenal','Übungen','ars']];
  let m = ''; if(d){ const n = d.entries.reduce((a, e) => a+e.sets.length, 0), k = d.entries.reduce((a, e) => a+e.sets.filter(s => s.done).length, 0);
    m = '<button class="mini" data-a="resume" data-day="'+esc(d.dayId)+'" >'+plate(n, k)+'<span style="flex:1">'+esc(d.dayName)+' läuft, '+k+' von '+n+' Sätzen</span><span>Weiter</span></button>'; }
  return '<nav class="tabs" aria-label="Bereiche">'+m+'<div>'+t.map(([k, l, i]) => '<button class="tb" data-a="tab" data-v="'+k+'"'+(S.tab === k ? ' aria-current="page"' : '')+'>'+ic(i)+l+'</button>').join('')+'</div></nav>';
}
const SYNC = {auth:'Dein GitHub-Schlüssel gilt nicht mehr. Leg einen neuen an.', access:'Der Schlüssel darf nicht auf '+REPO+' zugreifen.', broken:'Die Datei auf GitHub ist beschädigt. Sie wird nicht überschrieben.', limit:'GitHub bremst gerade. Es geht später von selbst weiter.', server:'GitHub antwortet gerade nicht. Es geht später von selbst weiter.', offline:'Kein Netz. Gesichert wird, sobald du wieder online bist.'};
const syncH = () => ['auth','access','broken'].includes(sync.state) ? '<button class="sync" style="width:100%" data-a="back">Deine Trainings werden gerade nicht gesichert. Antippen und beheben</button>' : key && sync.state !== 'ok' && sync.state !== 'wait' && dirty() ? '<p class="sync">Noch nicht gesichert. Deine Einträge liegen auf diesem Gerät, der Rest geht von selbst.</p>' : '';

function hint(us, gym){
  const old = us.map(u => ({u, h:past(u.id, gym, 1)[0]})).filter(x => x.h && ago(x.h.date) > 21)[0];
  if(S.mood === 'stress') return 'Dann halte heute einfach deine Gewichte. Die kurze Version reicht völlig.';
  if(S.mood === 'muede') return 'Gewichte halten und bei jedem Satz zwei Wiederholungen übrig lassen.';
  if(S.mood === 'topfit') return 'Guter Tag für den letzten Satz: Geh da so weit, wie die Technik sauber bleibt.';
  return old ? ex(old.u.id).name+' ist '+ago(old.h.date)+' Tage her. Steig da leichter ein.' : 'Alles im Rhythmus. Nimm die Ziele unten als Richtwert.';
}
function homeH(){
  const gym = curGym(), us = today(S.day, gym), all = unit(S.day, gym), d = dayOf(S.day), n = us.reduce((a, u) => a+u.sets, 0), sn = since(S.day), did = done().filter(s => s.date === iso(new Date()));
  const when = did.length ? 'Heute erledigt: '+did.map(s => s.dayName).join(', ')+'.' : sn === 999 ? 'Noch nie gemacht.' : 'Zuletzt '+agoT(sn)+'.';
  let h = '<section class="hero">'+plate(n, 0, {cls:'plate', w:11})+
    '<div class="row sp"><span class="date">'+esc(new Date().toLocaleDateString('de-DE', {weekday:'long', day:'numeric', month:'long'}))+'</span><button class="gym" data-a="gym" aria-label="Gym wechseln, jetzt '+esc(gymN(gym))+'">'+esc(gymN(gym))+ic('swap')+'</button></div>'+
    '<h1 class="disp">'+esc(d.name)+'</h1><p class="when">'+esc(when)+'</p>'+
    '<div class="days" role="group" aria-label="Tag wählen">'+S.plan.days.map(x => '<button data-a="day" data-v="'+esc(x.id)+'" aria-pressed="'+(x.id === S.day)+'">'+esc(x.name)+'</button>').join('')+'</div>'+
    (S.draft ? '<button class="btn go" data-a="resume">'+esc(S.draft.dayName)+' fortsetzen</button>' : '<button class="btn go" data-a="start">'+esc(d.name)+' starten</button>')+'</section>'+syncH();
  h += '<div class="pad stack l" style="padding-top:20px"><section class="coach stack"><h2>Wie geht’s dir heute?</h2><div class="moods">'+Object.entries(MOODS).map(([k, l]) => '<button class="chip" data-a="mood" data-v="'+k+'" aria-pressed="'+(S.mood === k)+'">'+l+'</button>').join('')+'</div>'+
    (S.mood ? '<p class="say">'+esc(hint(us, gym))+'</p>' : '')+
    '<button class="btn s" style="background:var(--bg);justify-self:start" data-a="coach">Claude fragen</button></section>';
  h += '<section><div class="row sp"><h2>'+plural(us.length, 'Übung', 'Übungen')+', etwa '+minutes(us)+' min</h2>'+(all.some(u => u.optional) ? '<button class="txt" data-a="short" aria-pressed="'+S.short+'">'+(S.short ? 'Länger' : 'Kürzer')+'</button>' : '')+'</div><ul class="list">'+
    us.map(u => { const e = ex(u.id), t = target(u.id, gym, u.reps, S.mood); return '<li><button class="li" data-a="exinfo" data-id="'+esc(u.id)+'"><span class="g"><span class="t">'+esc(e.name)+'</span><span class="d">'+esc(muscles(e))+(u.inst ? ', statt '+esc(u.inst) : '')+'</span></span><span class="v num">'+(t.kg == null ? 'Neu' : e.bw && !t.kg ? (t.reps ? t.reps+' Wdh.' : 'Körper') : fmt(t.kg)+' kg')+'<small>'+u.sets+' Sätze</small></span></button></li>'; }).join('')+'</ul></section></div>';
  return h;
}

/* ---------- Training ---------- */
function mkEntry(slot, id, sets, reps, gym, mood){
  const e = ex(id), g = target(id, gym, reps, mood), [lo] = range(reps);
  return {slot, exId:id, name:e.name, bw:!!e.bw, target:{sets, reps}, goal:{kg:g.kg, reps:g.reps, why:g.why, last:g.last},
    sets:Array.from({length:sets}, (_, i) => ({kg:g.kg, reps:g.reps == null ? null : Math.max(i ? Math.min(lo, g.reps) : 1, g.reps-(i ? 1 : 0)), done:false}))};
}
function start(){
  const gym = curGym(), d = dayOf(S.day), now = Date.now();
  S.draft = {id:uid(), dayId:d.id, dayName:d.name, gym, status:'active', date:iso(new Date()), startedAt:now, lastAt:now, mood:S.mood || 'normal', cur:0, entries:today(S.day, gym).map(u => mkEntry(u.slot, u.id, u.sets, u.reps, gym, S.mood))};
  if(S.note) S.draft.note = S.note;
  S.edit = null; audio(); awake(); save(); go('work');
}
function save(){ if(S.draft){ S.draft.savedAt = Date.now(); ls.set('draft', S.draft); } }
const cur = () => S.draft.entries[Math.min(S.draft.cur, S.draft.entries.length-1)];
const activeI = e => S.edit != null && e.sets[S.edit] ? S.edit : e.sets.findIndex(s => !s.done);
const nextOpen = () => { const d = S.draft, n = d.entries.length; for(let k = 1; k <= n; k++){ const i = (d.cur+k) % n; if(i !== d.cur && d.entries[i].sets.some(s => !s.done)) return i; } return -1; };

function stripH(){
  const d = S.draft;
  return d.entries.map((e, i) => { const n = e.sets.length, k = e.sets.filter(s => s.done).length, on = i === d.cur, full = k === n;
    return '<button data-a="jump" data-i="'+i+'" aria-current="'+on+'" aria-label="'+esc(e.name)+', '+k+' von '+n+' Sätzen">'+plate(n, k, {w:22, disc:'var(--sf2)', seg:'var(--ct)', mid:full ? '<path d="M66 102l24 24 46-50" fill="none" stroke="var(--ct)" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>' : '<circle cx="100" cy="100" r="20" fill="var(--bg)"/>'})+'<span lang="de">'+esc(e.name)+'</span></button>'; }).join('')+
    '<button data-a="add"><span style="display:grid;place-items:center;width:46px;height:46px;border-radius:50%;border:2px dashed var(--line)">'+ic('plus')+'</span><span>Dazu</span></button>';
}
function stepH(f, v, u, l){
  return '<div class="stp"><button data-h="'+f+'" data-v="-1" aria-label="'+l+' weniger">'+ic('minus')+'</button><label><input id="in-'+f+'" data-in="'+f+'" inputmode="'+(f === 'kg' ? 'decimal' : 'numeric')+'" autocomplete="off" value="'+esc(fmt(v))+'" placeholder="0" aria-label="'+l+'"><span class="u">'+u+'</span></label><button data-h="'+f+'" data-v="1" aria-label="'+l+' mehr">'+ic('plus')+'</button></div>';
}
function workH(){
  const d = S.draft; if(d.cur >= d.entries.length) d.cur = Math.max(0, d.entries.length-1);
  const e = cur(), a = e ? activeI(e) : -1, x = e ? ex(e.exId, e.name) : null;
  let h = '<div class="wk"><header class="wh"><button class="ic" data-a="mini" aria-label="Training klein machen">'+ic('down')+'</button><div class="c">'+esc(d.dayName)+' in '+esc(gymN(d.gym))+'<br><span class="mute num" id="el"></span></div><button class="txt" style="padding:0 10px" data-a="finish">Beenden</button></header><div class="strip" id="strip">'+stripH()+'</div><div class="wb" id="wb">';
  if(!e) return h+'<p class="pad mute" style="padding-top:30px">Keine Übung mehr übrig. Hol dir oben eine dazu.</p></div></div>';
  const g = e.goal || {};
  h += '<section class="exh"><h1 class="disp" lang="de">'+esc(e.name)+'</h1><div class="row sp" style="margin-top:4px"><span class="mute">'+esc(muscles(x))+'</span><button class="btn s" data-a="swap">'+ic('swap')+'Tauschen</button></div>'+
    '<div class="goal"><p class="strong">'+(g.kg == null || g.reps == null ? 'Noch kein Ziel' : 'Ziel: '+esc(setT(g, e.bw)))+'</p><p class="mute sm">'+esc(g.why||'')+(g.last ? '<br>Am '+esc(dShort(g.last.date))+' waren es '+esc(g.last.text) : '')+'</p></div></section><section class="sets">';
  e.sets.forEach((s, i) => {
    if(i === a) h += '<div class="act" id="act"><p class="h">Satz '+(i+1)+(s.done ? ' ändern<button class="txt" data-a="undo">Zurücknehmen</button>' : ' von '+e.sets.length)+'</p>'+stepH('kg', s.kg, e.bw ? 'kg Zusatzgewicht' : 'kg', 'Gewicht')+stepH('reps', s.reps, 'Wiederholungen', 'Wiederholungen')+'</div>';
    else h += '<button class="set '+(s.done ? 'ok' : 'next')+'" data-a="pick" data-i="'+i+'"'+(s.done ? '' : ' disabled')+'><b>'+(i+1)+'</b><span class="v num">'+(s.kg == null || s.reps == null ? 'Offen' : esc(setT(s, e.bw)))+'</span>'+(s.done ? '<span class="e">Ändern</span>' : '')+'</button>';
  });
  h += '<div class="row" style="gap:20px"><button class="txt" data-a="setadd">Satz dazu</button>'+(e.sets.length > 1 && !e.sets[e.sets.length-1].done ? '<button class="txt" data-a="setrm">Satz weniger</button>' : '')+(e.sets.some(s => s.done) ? '' : '<button class="txt" style="color:var(--mute);margin-left:auto" data-a="skip">Weglassen</button>')+'</div>';
  if(a < 0) h += '<div class="stack" style="padding-top:10px"><h2>Wie schwer war’s?</h2><div class="chips">'+Object.entries(FEEL).map(([k, l]) => '<button class="chip" data-a="feel" data-v="'+k+'" aria-pressed="'+(e.feel === k)+'">'+l+'</button>').join('')+'</div></div>';
  h += '</section></div><div class="dock"><div><div class="rest" id="rest" hidden></div>';
  if(a >= 0) h += '<button class="btn main full" data-a="ok">'+(e.sets[a].done ? 'Änderung sichern' : 'Satz '+(a+1)+' fertig')+'</button>';
  else { const n = nextOpen(); h += n < 0 ? '<button class="btn main full" data-a="finish">Training beenden</button>' : '<button class="btn main full" data-a="jump" data-i="'+n+'">Weiter: '+esc(d.entries[n].name)+'</button>'; }
  return h+'</div></div>';
}

let lock = 0; /* kurz nach „Satz fertig“ zählt kein zweiter Tipp an derselben Stelle */
function okSet(){
  const d = S.draft, e = cur(), i = activeI(e), s = e.sets[i]; if(!s) return;
  if(!(num(s.reps) > 0)){ toast('Trag erst die Wiederholungen ein.'); $('in-reps')?.focus(); return; }
  if(!e.bw && !(num(s.kg) > 0)){ toast('Trag erst das Gewicht ein.'); $('in-kg')?.focus(); return; }
  const was = s.done; s.kg = num(s.kg)||0; s.reps = Math.round(num(s.reps)); s.done = true; delete s.touched;
  if(!was){ s.at = Date.now(); d.lastAt = s.at; e.sets.slice(i+1).forEach(n => { if(!n.done && !n.touched){ n.kg = s.kg; if(n.reps == null) n.reps = Math.max(1, s.reps-1); } }); if(d.entries.some(x => x.sets.some(n => !n.done))) restStart(S.plan.restSec || 180); else d.rest = null; }
  S.edit = null; lock = Date.now(); document.activeElement && document.activeElement.blur && document.activeElement.blur(); save(); render('act');
}
function bump(f, dir){
  const e = cur(), s = e.sets[activeI(e)]; if(!s) return;
  if(f === 'reps') s.reps = num(s.reps) ? Math.min(99, Math.max(1, num(s.reps)+dir)) : range((e.target||{}).reps)[0];
  else { const k = num(s.kg)||0, kn = [...new Set(past(e.exId, S.draft.gym, 50).flatMap(p => p.sets.map(x => num(x.kg)||0)))], st = k < 10 && k+dir > 0 && !e.bw && k > 0 ? 1 : 2.5;
    const near = kn.filter(x => dir > 0 ? x > k && x < k+st : x < k && x > k-st).sort((a, b) => dir*(a-b))[0];
    s.kg = Math.max(0, near ?? Math.round((k+dir*st)*100)/100); }
  s.touched = true; const el = $('in-'+f); if(el) el.value = fmt(s[f]); save();
}

/* ---------- Pause ---------- */
function restStart(sec){ S.draft.rest = {end:Date.now()+sec*1000, total:sec, rung:false}; }
const put1 = (el, t) => { if(el.textContent !== t) el.textContent = t; };
function tick(){
  const d = S.draft; if(!d || S.view !== 'work') return;
  const el = $('el'); if(el){ const m = Math.floor((Date.now()-d.startedAt)/6e4); put1(el, m < 1 ? 'Gerade gestartet' : m+' min'); }
  const r = $('rest'), t = d.rest; if(!r) return;
  if(!t){ r.hidden = true; return; }
  const left = (t.end-Date.now())/1000;
  if(left < -90){ d.rest = null; r.hidden = true; return; }
  if(left <= 0 && !t.rung){ t.rung = true; if(left > -5) beep(); ls.set('draft', d); }
  const over = left <= 0, mode = over ? 'o' : 'r';
  if(r.dataset.m !== mode || r.hidden){ r.hidden = false; r.dataset.m = mode; r.className = 'rest'+(over ? ' over' : '');
    r.innerHTML = over ? '<span class="clk disp">Pause vorbei</span><button data-a="restoff" aria-label="Hinweis schließen">'+ic('x')+'</button>' : '<span class="clk disp num"></span><span class="bar"><i></i></span><button data-a="rest" data-v="-15" aria-label="15 Sekunden weniger">−15</button><button data-a="rest" data-v="15" aria-label="15 Sekunden mehr">+15</button><button data-a="restoff" aria-label="Pause überspringen">'+ic('x')+'</button>'; }
  if(!over){ put1(r.querySelector('.clk'), clk(left)); r.querySelector('.bar i').style.transform = 'scaleX('+Math.max(0, Math.min(1, left/t.total))+')'; }
}
setInterval(tick, 250);
function audio(){ try{ actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if(actx.state !== 'running') actx.resume(); }catch(e){} }
function beep(){ try{ navigator.vibrate && navigator.vibrate([180, 90, 180]); }catch(e){} if(!actx) return;
  [0, .25, .5].forEach(t => { try{ const o = actx.createOscillator(), g = actx.createGain(), at = actx.currentTime+t; o.frequency.value = 784; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.3, at+.02); g.gain.exponentialRampToValueAtTime(.0001, at+.18); o.connect(g); g.connect(actx.destination); o.start(at); o.stop(at+.2); }catch(e){} }); }
async function awake(){ try{ if('wakeLock' in navigator && !wake){ wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => wake = null); } }catch(e){} }

/* ---------- Beenden ---------- */
function askFinish(){
  const d = S.draft, all = d.entries.flatMap(e => e.sets), ok = all.filter(s => s.done).length, open = all.length-ok, typed = all.filter(s => !s.done && s.touched && num(s.reps) > 0 && num(s.kg) != null).length;
  if(!ok && !typed) return sheet(() => head('Noch kein Satz fertig')+'<div class="stack"><p class="mute">Wenn du jetzt beendest, wird dieses Training verworfen.</p><button class="btn full" data-a="close">Weiter trainieren</button><button class="btn full bad" data-a="discard">Verwerfen</button></div>');
  if(!open) return finish();
  sheet(() => head('Training beenden?')+'<div class="stack"><p class="mute">'+plural(open, 'Satz ist', 'Sätze sind')+' noch offen und '+(open === 1 ? 'wird' : 'werden')+' weggelassen.'+(typed ? ' '+plural(typed, 'davon hast du schon geändert, aber nicht abgehakt.', 'davon hast du schon geändert, aber nicht abgehakt.') : '')+'</p>'+
    (typed ? '<button class="btn main full" data-a="finishtyped">'+(typed === 1 ? 'Diesen Satz' : 'Diese Sätze')+' mitzählen und beenden</button>' : '')+
    (ok ? '<button class="btn full '+(typed ? '' : 'main')+'" data-a="finishyes">Beenden</button>' : '')+'<button class="btn full" data-a="close">Weiter trainieren</button><button class="btn full bad" data-a="discardask">Training verwerfen</button></div>');
}
function finish(auto, typed){
  const d = S.draft, now = Date.now(); if(!d) return;
  if(typed) d.entries.forEach(e => e.sets.forEach(s => { if(!s.done && s.touched && num(s.reps) > 0 && num(s.kg) != null){ s.done = true; s.at = now; d.lastAt = now; } }));
  const entries = d.entries.map(e => { const o = {exId:e.exId, name:e.name, slot:e.slot || e.exId, target:e.target || {sets:e.sets.length, reps:''}, sets:e.sets.filter(s => s.done).map(s => { const r = {kg:num(s.kg)||0, reps:num(s.reps)||0}; if(s.at) r.at = s.at; return r; })}; if(e.bw) o.bw = true; if(e.feel) o.feel = e.feel; return o; }).filter(e => e.sets.length);
  const last = d.lastAt || d.startedAt;
  if(!entries.length) return discard();
  const b = {id:d.id, dayId:d.dayId, dayName:d.dayName, gym:d.gym, status:'done', date:d.date, startedAt:d.startedAt, finishedAt:now-last > 18e5 ? last : now, entries};
  if(d.mood) b.mood = d.mood; if(d.note) b.note = d.note; if(auto) b.auto = true;
  end(); put('sessions/'+b.id, b); S.day = null;
  if(auto){ toast(b.dayName+' vom '+dShort(b.date)+' wurde automatisch beendet.'); if(S.view !== 'tab') S.view = 'tab'; render(); }
  else { S.doneS = b; go('done'); }
}
function end(){ S.draft = null; S.edit = null; ls.set('draft', null); closeSheet(); try{ wake && wake.release(); }catch(e){} }
function discard(){ end(); go('tab', 'heute'); }
function stale(){ const d = S.draft; if(d && Date.now()-(d.lastAt || d.startedAt) > STALE) finish(true); }

function doneH(){
  const s = S.doneS, m = mins(s), prs = s.entries.filter(e => isPR(s, e)), n = nSets(s);
  return '<section class="hero" style="min-height:58vh;display:flex;flex-direction:column;justify-content:flex-end">'+plate(n, n, {cls:'plate spin', w:11})+'<h1 class="disp" style="font-size:clamp(46px,15vw,84px)">'+esc(s.dayName)+' geschafft</h1><p class="when" style="max-width:100%">'+(m ? m+' Minuten' : 'Gespeichert')+(prs.length ? ', '+plural(prs.length, 'Bestwert', 'Bestwerte') : '')+'</p></section>'+
    '<div class="pad stack l" style="padding-top:20px;padding-bottom:calc(40px + var(--sb))"><ul class="list">'+s.entries.map(e => '<li class="li"><span class="g"><span class="t">'+esc(ex(e.exId, e.name).name)+'</span><span class="d num">'+esc(setsT(e.sets, isBw(e.exId, e)))+'</span></span>'+(prs.includes(e) ? '<span class="pr">Bestwert</span>' : '')+'</li>').join('')+'</ul>'+
    '<div class="stack"><button class="btn full" data-a="aftercoach">Was sagt Claude dazu?</button><button class="btn main full" data-a="closedone">Fertig</button></div></div>';
}

/* ---------- Claude ---------- */
const RULES = 'Sei mein Trainingscoach. Unten stehen Daten aus meinem Trainingslog. Sprich mich mit du an, auf Deutsch, locker und direkt wie ein kluger Kumpel. Schreib höchstens 60 Wörter als normalen Text in 2 bis 4 Sätzen, ohne Überschrift, Listen, Sternchen oder Emojis.\n'+
  'Regeln:\n- Geh zuerst auf meine Stimmung und meine Notiz ein. War die Woche stressig oder bin ich müde, dann vergleiche nichts mit letztem Mal, mach mir kein schlechtes Gewissen und sag, was heute reicht.\n- Ich trainiere Push, Pull, Beine und will dabei bleiben. Bau die Einheit nicht um. Du darfst höchstens eine Übung zum Tauschen aus meinem Arsenal nennen oder weniger Sätze vorschlagen.\n- Nenne nur Zahlen, die in den Daten stehen. Gewichte aus verschiedenen Gyms sind nicht vergleichbar.\n- Such dir das Eine oder die zwei Dinge, die heute wirklich zählen.\n- Keine Ernährungstipps. Erwähne ich Schmerzen oder eine Verletzung, rate mir, die Stelle nicht zu belasten und es ärztlich abklären zu lassen.\n\nDaten als JSON:\n';
function facts(dayId, gym){
  const u = today(dayId, gym), pm = perMuscle(14), d = dayOf(dayId);
  return {heute:iso(new Date()), tag:d.name, gym:gymN(gym), stimmung:MOODS[S.mood||'normal'], notiz:S.note.slice(0, 400), kurze_version:S.short,
    einheit:u.map(x => { const e = ex(x.id), t = target(x.id, gym, x.reps, S.mood); return {uebung:e.name, muskel:muscles(e), saetze:x.sets, kuerzbar:x.optional, ziel:t.kg == null ? null : setT({kg:t.kg, reps:t.reps}, e.bw), zuletzt_hier:past(x.id, gym, 3).map(p => ({datum:p.date, saetze:setsT(p.sets, e.bw), gefuehl:p.feel||null}))}; }),
    arsenal_zum_tauschen:Object.keys(S.ars.ex).filter(k => ex(k).day === dayId && !u.some(x => x.id === k)).map(k => ex(k).name+' ('+muscles(ex(k))+')'),
    letzte_einheiten:done().slice(0, 6).map(s => ({datum:s.date, tag:s.dayName, gym:gymN(s.gym), saetze:nSets(s)})),
    saetze_pro_muskel_14_tage:Object.fromEntries(Object.entries(pm).map(([k, v]) => [MUS[k], v]))};
}
/* Eine eigene Webseite darf Claude nicht direkt fragen. Darum geht der fertige Text ans Teilen-Menü. */
async function tell(text){
  if(navigator.share && ios){ try{ await navigator.share({text}); closeSheet(); return; }catch(e){ if(e && e.name === 'AbortError') return; } }
  try{ await navigator.clipboard.writeText(text); closeSheet(); toast('Kopiert. Füg den Text jetzt in Claude ein.'); }catch(e){ toast('Teilen und Kopieren klappt in diesem Browser nicht.'); }
}
function coachSheet(){
  return head('Claude fragen')+'<div class="stack"><div class="moods">'+Object.entries(MOODS).map(([k, l]) => '<button class="chip" data-a="mood" data-v="'+k+'" aria-pressed="'+(S.mood === k)+'">'+l+'</button>').join('')+'</div>'+
    '<label class="fld" for="note">Willst du noch was dazu sagen?<textarea class="in" id="note" maxlength="400" placeholder="Zum Beispiel: schlecht geschlafen, nur 40 Minuten Zeit">'+esc(S.note)+'</textarea></label>'+
    '<p class="mute sm">'+(ios ? 'Wähl im nächsten Schritt die Claude-App.' : 'Der Text wird kopiert, du fügst ihn in Claude ein.')+' Mit dabei sind die Einheit von heute und deine letzten Trainings.</p>'+
    '<button class="btn main full" data-a="coachgo">An Claude schicken</button></div>';
}
const coachGo = () => tell(RULES+JSON.stringify(facts(S.day, curGym())));
function afterGo(){
  const s = S.doneS;
  const f = {training:{tag:s.dayName, gym:gymN(s.gym), stimmung:MOODS[s.mood||'normal'], notiz:s.note||'', minuten:mins(s), uebungen:s.entries.map(e => ({uebung:ex(e.exId, e.name).name, muskel:muscles(ex(e.exId)), saetze:setsT(e.sets, isBw(e.exId, e)), gefuehl:e.feel||null, bestwert:isPR(s, e), davor_hier:past(e.exId, s.gym, 4).filter(p => p.ts < s.startedAt).map(p => ({datum:p.date, saetze:setsT(p.sets, isBw(e.exId, e))}))}))}};
  return tell(RULES.replace('Such dir das Eine oder die zwei Dinge, die heute wirklich zählen.', 'Das Training ist gerade fertig. Sag, was gut war, und nenne genau eine Sache fürs nächste Mal.')+JSON.stringify(f));
}

/* ---------- Sicherung ---------- */
const TOKEN = 'https://github.com/settings/personal-access-tokens/new?name=Trainingslog&description=Sichert+mein+Trainingslog&expires_in=365&contents=write';
const agoM = t => { const m = Math.round((Date.now()-t)/6e4); return m < 1 ? 'gerade eben' : m < 60 ? 'vor '+m+' min' : m < 1440 ? 'vor '+plural(Math.round(m/60), 'Stunde', 'Stunden') : agoT(ago(iso(new Date(t)))); };
const syncT1 = () => !key ? 'Nicht verbunden. Deine Trainings liegen nur auf diesem Gerät.' : sync.state === 'wait' ? 'Wird gerade geprüft.' : SYNC[sync.state] || (sync.at ? 'Zuletzt gesichert '+agoM(sync.at)+'.' : 'Verbunden.');
function backSheet(){
  const need = !key || sync.state === 'auth' || sync.state === 'access';
  return head('Sicherung')+'<div class="stack l"><p>'+esc(syncT1())+'</p>'+(need
    ? '<ol class="steps"><li>Erstell auf GitHub einen Schlüssel. Wähl dort bei „Repository access“ die Option „Only select repositories“ und dann nur <b>'+REPO+'</b>.<br><a class="btn s" href="'+TOKEN+'" target="_blank" rel="noopener">Schlüssel erstellen</a></li><li><label class="fld" for="key">Schlüssel hier einfügen<input class="in" id="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></label></li></ol><p class="mute sm">Der Schlüssel bleibt auf diesem Gerät und öffnet nur dieses eine Repository.</p><button class="btn main full" id="cgo" data-a="connect">Verbinden</button>'
    : '<button class="btn main full" data-a="syncnow">Jetzt sichern</button>')+
    '<div class="stack">'+(S.plan ? '<button class="btn full" data-a="export">Als Datei sichern</button>' : '')+'<button class="btn full" data-a="import">Sicherung aus Datei laden</button>'+(key ? '<button class="btn full bad" data-a="unlink">Verbindung trennen</button>' : '')+'</div></div>';
}
async function connect(){
  const v = $('key').value.trim(), b = $('cgo'); if(!v) return toast('Füg zuerst den Schlüssel ein.');
  if(!/^[\w-]{20,255}$/.test(v)) return toast('Das sieht nicht nach einem GitHub-Schlüssel aus.');
  const old = key; key = v; b.disabled = true; b.textContent = 'Wird geprüft';
  try{
    const r = await check(await gh('')).json(); if(r.private !== true) throw fail('public');
    ls.set('key', key); sync.state = 'wait'; sync.at = null; await doSync();
    if(sync.state === 'ok'){ S.dirty = true; if(S.plan){ closeSheet(); toast('Verbunden. Deine Trainings sind da.'); } else { resheet(); toast('Verbunden. Dort liegen noch keine Trainings.'); } } else { resheet(); toast(SYNC[sync.state] || 'Das hat nicht geklappt.'); }
  }catch(e){
    key = old; b.disabled = false; b.textContent = 'Verbinden';
    toast({auth:'GitHub kennt diesen Schlüssel nicht.', access:'Der Schlüssel darf nicht auf '+REPO+' zugreifen.', public:REPO+' ist öffentlich. Stell es auf GitHub erst auf privat.', limit:SYNC.limit, server:SYNC.server}[e && e.code] || 'Kein Netz. Versuch es gleich nochmal.');
  }
}
async function exportF(){
  const name = 'trainingslog-'+iso(new Date())+'.json', f = new File([JSON.stringify({v:1, docs})], name, {type:'application/json'});
  if(ios && navigator.canShare && navigator.canShare({files:[f]})){ try{ await navigator.share({files:[f]}); return; }catch(e){ if(e && e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('file').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if(!f) return; let d;
  try{ d = JSON.parse(await f.text()); }catch(e){} if(!d || typeof d.docs !== 'object' || !d.docs) return toast('Das ist keine Sicherung vom Trainingslog.');
  const n = merge(d.docs); closeSheet(); render(); sched(200); toast(n ? 'Geladen. '+plural(done().length, 'Einheit', 'Einheiten')+' im Log.' : 'Alles davon ist schon da.');
});

/* ---------- Verlauf ---------- */
const segH = (a, opts, v) => '<div class="seg">'+opts.map(([k, l]) => '<button data-a="'+a+'" data-v="'+esc(k)+'" aria-pressed="'+(String(k) === String(v))+'">'+esc(l)+'</button>').join('')+'</div>';
function histH(){
  let h = '<div class="pad"><h1 class="disp ptitle">Verlauf</h1></div>'+syncH()+'<div class="pad stack l">'+segH('seg', [['einheiten','Einheiten'], ['uebungen','Übungen'], ['muskeln','Muskeln']], S.seg);
  const ds = done();
  if(!ds.length) return h+'<p class="mute">Hier steht dein erstes Training, sobald du es beendet hast.</p></div>';
  if(S.seg === 'einheiten'){
    const t = new Date(), mo = new Date(t); mo.setDate(t.getDate()-((t.getDay()+6)%7)-21); const by = {}; ds.forEach(s => by[s.date] = by[s.date] || s.dayId);
    h += '<section><div class="cal" role="img" aria-label="Deine Trainingstage der letzten vier Wochen">'+['Mo','Di','Mi','Do','Fr','Sa','So'].map(x => '<span class="wd">'+x+'</span>').join('');
    for(let i = 0; i < 28; i++){ const d = new Date(mo); d.setDate(mo.getDate()+i); const k = iso(d); h += '<span class="num '+(by[k] ? 'tr ' : '')+(k === iso(t) ? 'now' : '')+'"'+(by[k] ? ' data-day="'+esc(by[k])+'"' : '')+'>'+d.getDate()+'</span>'; }
    h += '</div></section><ul class="list">'+ds.slice(0, S.more ? 500 : 15).map(s => { const m = mins(s); return '<li data-day="'+esc(s.dayId)+'"><button class="li" data-a="sess" data-id="'+esc(s.id)+'"><span style="width:38px;height:38px;flex:none">'+plate(nSets(s), nSets(s), {w:18})+'</span><span class="g"><span class="t">'+esc(s.dayName)+' in '+esc(gymN(s.gym))+'</span><span class="d">'+esc(noon(s.date).toLocaleDateString('de-DE', {weekday:'short', day:'numeric', month:'long'}))+'</span></span><span class="v num">'+plural(nSets(s), 'Satz', 'Sätze')+(m ? '<small>'+m+' min</small>' : '')+'</span></button></li>'; }).join('')+'</ul>'+(ds.length > 15 && !S.more ? '<button class="btn full" data-a="more">Ältere zeigen</button>' : '');
  } else if(S.seg === 'uebungen'){
    const seen = new Map(); ds.forEach(s => s.entries.forEach(e => { if(!seen.has(e.exId)) seen.set(e.exId, {e, s}); }));
    h += '<ul class="list">'+[...seen].map(([id, {e, s}]) => { const x = ex(id, e.name), bw = isBw(id, e); return '<li><button class="li" data-a="exinfo" data-id="'+esc(id)+'"><span class="g"><span class="t">'+esc(x.name)+'</span><span class="d">'+esc(muscles(x))+'</span></span><span class="v num">'+esc(setT(best(e.sets, bw), bw))+'<small>'+esc(dShort(s.date))+'</small></span></button></li>'; }).join('')+'</ul>';
  } else {
    const pm = perMuscle(S.range), mx = Math.max(1, ...Object.values(pm));
    h += '<section class="stack">'+segH('range', [[7,'7 Tage'], [14,'14 Tage'], [28,'28 Tage']], S.range)+'<div style="padding-top:8px">'+Object.keys(MUS).sort((a, b) => pm[b]-pm[a]).map(k => { const day = ['quad','beinbeuger','po','adduktoren','waden','bauch'].includes(k) ? 'beine' : ['ruecken','bizeps','schulter_h'].includes(k) ? 'pull' : 'push'; return '<div class="mb" data-day="'+day+'"><span>'+MUS[k]+'</span><span><i style="width:'+(pm[k]/mx*100).toFixed(1)+'%"></i></span><b class="num">'+fmt(pm[k])+'</b></div>'; }).join('')+'</div><p class="mute sm">Sätze pro Muskel. Hilft ein Muskel nur mit, zählt der Satz halb.</p></section>';
  }
  return h+'</div>';
}
function chart(pts){
  const W = 340, H = 170, l = 40, r = 14, t = 16, b = 30, v = pts.map(p => p.v); let lo = Math.min(...v), hi = Math.max(...v); if(hi-lo < 2){ lo--; hi++; }
  const X = i => l+i*(W-l-r)/(pts.length-1), Y = n => t+(hi-n)*(H-t-b)/(hi-lo);
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Verlauf von '+fmt(Math.round(v[0]))+' auf '+fmt(Math.round(v[v.length-1]))+'">'+[hi, lo].map(n => '<line x1="'+l+'" x2="'+(W-r)+'" y1="'+Y(n)+'" y2="'+Y(n)+'" stroke="var(--line)"/><text x="'+(l-8)+'" y="'+(Y(n)+4)+'" text-anchor="end">'+Math.round(n)+'</text>').join('')+
    '<path d="'+pts.map((p, i) => (i ? 'L' : 'M')+X(i).toFixed(1)+' '+Y(p.v).toFixed(1)).join('')+'" fill="none" stroke="var(--c)" stroke-width="3" stroke-linejoin="round"/>'+pts.map((p, i) => '<circle cx="'+X(i).toFixed(1)+'" cy="'+Y(p.v).toFixed(1)+'" r="'+(i === pts.length-1 ? 6 : 4)+'" fill="var(--c)"/>').join('')+
    '<text x="'+l+'" y="'+(H-6)+'">'+esc(dShort(pts[0].date))+'</text><text x="'+(W-r)+'" y="'+(H-6)+'" text-anchor="end">'+esc(dShort(pts[pts.length-1].date))+'</text></svg>';
}
function exSheet(id){
  let g = curGym(); if(!past(id, g, 1).length){ const p = past(id, null, 1)[0]; if(p) g = p.gym; }
  const st = {g}; return function f(){
    const e = ex(id), hs = past(id, st.g, 40), bw = e.bw, pts = hs.slice().reverse().map(p => { const s = best(p.sets, bw); return {date:p.date, v:bw && !num(s.kg) ? num(s.reps) : score(s, false)}; });
    f.gym = v => st.g = v;
    return head(e.name)+'<div class="stack" data-day="'+esc(e.day||S.day)+'"><p class="mute">'+esc(muscles(e))+((e.s||[]).length ? ', dazu '+esc(e.s.map(k => MUS[k]).join(', ')) : '')+'</p>'+segH('exgym', GYMS.map(x => [x.id, x.short]), st.g)+
      (pts.length > 1 ? chart(pts)+'<p class="mute sm">'+(bw ? 'Wiederholungen im besten Satz.' : 'Geschätztes Maximum für eine Wiederholung in kg.')+'</p>' : '')+
      (hs.length ? '<ul class="list">'+hs.slice(0, 12).map(p => '<li class="li"><span class="g"><span class="t num">'+esc(setsT(p.sets, bw))+'</span></span><span class="v"><small>'+esc(dShort(p.date))+(p.feel ? ', '+FEEL[p.feel].toLowerCase() : '')+'</small></span></li>').join('')+'</ul>' : '<p class="mute">In '+esc(gymN(st.g))+' noch nie gemacht.</p>')+
      '<button class="btn full" data-a="exedit" data-id="'+esc(id)+'">Übung bearbeiten</button></div>'; };
}

/* ---------- Einheit ansehen und bearbeiten ---------- */
function sessSheet(){
  const s = S.es, bw = e => isBw(e.exId, e);
  if(!S.esEdit) return head(s.dayName+' in '+gymN(s.gym))+'<div class="stack" data-day="'+esc(s.dayId)+'"><p class="mute">'+esc(dLong(s.date))+(mins(s) ? ', '+mins(s)+' Minuten' : '')+'</p><ul class="list">'+s.entries.map(e => '<li class="li"><span class="g"><span class="t">'+esc(ex(e.exId, e.name).name)+'</span><span class="d num">'+esc(setsT(e.sets, bw(e)))+(e.feel ? ', '+FEEL[e.feel].toLowerCase() : '')+'</span></span>'+(isPR(s, e) ? '<span class="pr">Bestwert</span>' : '')+'</li>').join('')+'</ul><button class="btn full" data-a="esedit">Bearbeiten</button><button class="btn full bad" data-a="esdel">Einheit löschen</button></div>';
  return head('Einheit bearbeiten')+'<div class="stack l" data-day="'+esc(s.dayId)+'"><div class="stack"><label class="fld" for="es-date">Datum<input class="in" type="date" id="es-date" data-es="date" value="'+esc(s.date)+'" max="'+iso(new Date())+'"></label>'+segH('esgym', GYMS.map(g => [g.id, g.short]), s.gym)+'</div>'+
    s.entries.map((e, i) => '<div class="stack" style="gap:8px"><div class="row sp"><h2>'+esc(ex(e.exId, e.name).name)+'</h2><button class="txt" style="color:var(--bad)" data-a="esexrm" data-i="'+i+'">Entfernen</button></div>'+e.sets.map((t, j) => '<div class="es"><b>'+(j+1)+'</b><input class="in num" inputmode="decimal" id="es-k-'+i+'-'+j+'" data-es="kg" data-i="'+i+'" data-j="'+j+'" value="'+esc(fmt(num(t.kg)))+'" aria-label="Satz '+(j+1)+' Gewicht in kg"><span class="mute">kg ×</span><input class="in num" inputmode="numeric" id="es-r-'+i+'-'+j+'" data-es="reps" data-i="'+i+'" data-j="'+j+'" value="'+esc(fmt(num(t.reps)))+'" aria-label="Satz '+(j+1)+' Wiederholungen"><button class="ic" data-a="essetrm" data-i="'+i+'" data-j="'+j+'" aria-label="Satz '+(j+1)+' entfernen">'+ic('x')+'</button></div>').join('')+'<button class="txt" style="justify-self:start" data-a="essetadd" data-i="'+i+'">Satz dazu</button></div>').join('')+
    '<button class="btn main full" data-a="essave">Speichern</button></div>';
}
function esSave(){
  const s = S.es; let bad = false;
  s.entries.forEach(e => e.sets.forEach(t => { t.kg = num(t.kg); t.reps = num(t.reps); if(t.kg == null || t.kg < 0 || !(t.reps > 0)) bad = true; }));
  if(bad) return toast('Ein Satz hat noch kein Gewicht oder keine Wiederholungen.');
  if(!/^\d{4}-\d\d-\d\d$/.test(s.date) || s.date > iso(new Date())) return toast('Das Datum passt noch nicht.');
  s.entries = s.entries.filter(e => e.sets.length); if(!s.entries.length) return toast('Eine Einheit braucht mindestens einen Satz.');
  if(s.date !== S.esDate){ const d = Math.round((noon(s.date)-noon(S.esDate))/864e5)*864e5; s.startedAt += d; if(s.finishedAt) s.finishedAt += d; s.entries.forEach(e => e.sets.forEach(t => { if(t.at) t.at += d; })); }
  put('sessions/'+s.id, s); closeSheet(); render(); toast('Gespeichert');
}

/* ---------- Übungen ---------- */
function arsH(){
  const id = S.aday || S.day, d = dayOf(id), plan = d.exercises.map(p => canon(p.id)), rest = Object.keys(S.ars.ex).filter(k => ex(k).day === id && !plan.includes(k));
  const g = {}; rest.forEach(k => { const m = (ex(k).m||[])[0] || ''; (g[m] = g[m] || []).push(k); });
  const where = k => { const w = GYMS.filter(x => past(k, x.id, 1).length).map(x => x.short); return w.length ? 'Gemacht in '+w.join(' und ') : 'Noch nie gemacht'; };
  return '<div class="pad"><h1 class="disp ptitle">Übungen</h1></div>'+syncH()+'<div class="pad stack l">'+segH('aday', S.plan.days.map(x => [x.id, x.name]), id)+
    '<section><h2>Deine Einheit</h2><ul class="list">'+d.exercises.map((p, i) => { const e = ex(p.id, p.name); return '<li><button class="li" data-a="exedit" data-id="'+esc(canon(p.id))+'"><span class="g"><span class="t">'+esc(e.name)+'</span><span class="d">'+esc(muscles(e))+(p.optional ? ', entfällt in der kurzen Version' : '')+'</span></span><span class="v num">'+p.sets+' Sätze<small>'+esc(p.reps||'')+'</small></span></button></li>'; }).join('')+'</ul></section>'+
    '<section class="stack"><h2>Zum Tauschen</h2>'+(rest.length ? Object.keys(MUS).concat('').filter(m => g[m]).map(m => '<div><p class="mute sm strong">'+esc(MUS[m] || 'Ohne Muskel')+'</p><ul class="list">'+g[m].map(k => '<li><button class="li" data-a="exedit" data-id="'+esc(k)+'"><span class="g"><span class="t">'+esc(ex(k).name)+'</span><span class="d">'+esc(where(k))+'</span></span></button></li>').join('')+'</ul></div>').join('') : '<p class="mute">Noch nichts zum Tauschen.</p>')+
    '<button class="btn full" data-a="exnew">'+ic('plus')+'Neue Übung</button></section>'+
    '<section class="stack"><h2>Pause zwischen den Sätzen</h2>'+segH('restsec', [90,120,150,180].map(v => [v, clk(v)+' min']), S.plan.restSec||180)+'</section><section><h2>Sicherung</h2><button class="li" data-a="back"><span class="g"><span class="d">'+esc(syncT1())+'</span></span><span class="txt" style="display:flex;align-items:center">'+(key ? 'Öffnen' : 'Verbinden')+'</span></button></section></div>';
}
function form(id, opt){
  opt = opt || {}; const e = id ? ex(id) : null, day = e ? e.day || S.day : opt.day || S.aday || S.day;
  const p = id && S.plan.days.flatMap(d => d.exercises).find(x => canon(x.id) === id);
  S.f = {id, name:e ? e.name : '', m:e ? (e.m||[])[0] || '' : opt.m || '', s:e ? (e.s||[]).slice() : [], day, bw:!!(e && e.bw), inp:!!p, sets:p ? p.sets : 2, reps:p ? p.reps : '5–10', optional:!!(p && p.optional), then:opt.then || null};
  sheet(formH);
}
function formH(){
  const f = S.f; return head(f.id ? 'Übung bearbeiten' : 'Neue Übung')+'<div class="stack l"><div class="stack"><label class="fld" for="f-name">Name<input class="in" id="f-name" data-f="name" maxlength="60" value="'+esc(f.name)+'" autocomplete="off"></label>'+
    '<label class="fld" for="f-m">Trainiert vor allem<select class="in" id="f-m" data-f="m"><option value="">Bitte wählen</option>'+Object.entries(MUS).map(([k, l]) => '<option value="'+k+'"'+(f.m === k ? ' selected' : '')+'>'+l+'</option>').join('')+'</select></label></div>'+
    '<div class="stack"><p class="strong sm">Hilft mit</p><div class="chips">'+Object.entries(MUS).filter(([k]) => k !== f.m).map(([k, l]) => '<button class="chip" data-a="fsec" data-v="'+k+'" aria-pressed="'+f.s.includes(k)+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="stack"><p class="strong sm">Gehört zu</p>'+segH('fday', S.plan.days.map(d => [d.id, d.name]), f.day)+'<label class="sw">Mit Körpergewicht<input type="checkbox" id="f-bw" data-f="bw"'+(f.bw ? ' checked' : '')+'></label>'+
    (f.then ? '' : '<label class="sw">In meiner festen Einheit<input type="checkbox" id="f-inp" data-f="inp"'+(f.inp ? ' checked' : '')+'></label>'+(f.inp ? '<div class="sw"><span>Sätze</span><span class="cnt"><button data-a="fsets" data-v="-1" aria-label="Ein Satz weniger">'+ic('minus')+'</button><b class="num">'+f.sets+'</b><button data-a="fsets" data-v="1" aria-label="Ein Satz mehr">'+ic('plus')+'</button></span></div><label class="sw">Entfällt in der kurzen Version<input type="checkbox" id="f-optional" data-f="optional"'+(f.optional ? ' checked' : '')+'></label>'+(f.id ? '<div class="sw"><span>Reihenfolge</span><span class="cnt"><button data-a="fmove" data-v="-1" aria-label="Weiter nach vorn">'+ic('up')+'</button><button data-a="fmove" data-v="1" aria-label="Weiter nach hinten">'+ic('down')+'</button></span></div>' : '') : ''))+'</div>'+
    '<div class="stack"><button class="btn main full" data-a="fsave">'+(f.then ? 'Speichern und nehmen' : 'Speichern')+'</button>'+(f.id && !f.then ? '<button class="btn full bad" data-a="fdel">Aus dem Arsenal nehmen</button>' : '')+'</div></div>';
}
function formSave(){
  const f = S.f, name = f.name.trim(); if(!name){ toast('Gib der Übung einen Namen.'); $('f-name')?.focus(); return; }
  if(!f.m){ toast('Wähl den Hauptmuskel aus.'); $('f-m')?.focus(); return; }
  let id = f.id; if(!id){ id = canon(slug(name)); const same = Object.keys(S.ars.ex).find(k => ex(k).name.toLowerCase() === name.toLowerCase()); if(same) id = same; if(S.ars.ex[id] && ex(id).name.toLowerCase() !== name.toLowerCase()) id = id+'-'+uid().slice(-3); }
  const a = clone(S.ars), o = {name, m:[f.m], s:f.s.filter(k => k !== f.m), day:f.day}; if(f.bw) o.bw = true; a.ex[id] = o; S.ars = a; cache = null; put('config/arsenal', a);
  if(!f.then){
    const p = clone(S.plan); let old = null;
    p.days.forEach(d => { const i = d.exercises.findIndex(x => canon(x.id) === id); if(i >= 0){ old = d.exercises[i]; if(!f.inp || d.id !== f.day) d.exercises.splice(i, 1); } });
    if(f.inp){ const d = p.days.find(x => x.id === f.day), n = Object.assign({}, old || {}, {id:old ? old.id : id, name, sets:f.sets, reps:f.reps || '5–10', optional:f.optional}); if(f.bw) n.bw = true; else delete n.bw; const i = d.exercises.findIndex(x => canon(x.id) === id); if(i >= 0) d.exercises[i] = n; else d.exercises.push(n); }
    if(JSON.stringify(p) !== JSON.stringify(S.plan)){ S.plan = p; put('config/plan', p); }
    closeSheet(); render(); toast('Gespeichert');
  } else { const t = f.then; closeSheet(); t(id); }
}

/* Tauschen und dazunehmen */
function pickList(ids, gym, note){
  return '<ul class="list">'+ids.map(k => { const e = ex(k), p = past(k, gym, 1)[0], inn = S.draft.entries.findIndex(x => x.exId === k); return '<li><button class="li" data-a="take" data-id="'+esc(k)+'"><span class="g"><span class="t">'+esc(e.name)+'</span><span class="d">'+(inn >= 0 ? 'Heute schon dabei' : esc(note ? muscles(e) : p ? 'Zuletzt '+agoT(ago(p.date)) : 'In '+gymN(gym)+' noch nie'))+'</span></span><span class="v num">'+(p ? esc(setT(best(p.sets, e.bw), e.bw)) : '')+'</span></button></li>'; }).join('')+'</ul>';
}
function pickSheet(mode){
  return function(){
    const d = S.draft, e = mode === 'swap' ? cur() : null, me = e && ex(e.exId), m = me && (me.m||[])[0], all = Object.keys(S.ars.ex).filter(k => ex(k).day === d.dayId && !(e && k === e.exId));
    const rec = (a, b) => ((past(b, d.gym, 1)[0]||{}).ts||0)-((past(a, d.gym, 1)[0]||{}).ts||0);
    const same = m ? all.filter(k => (ex(k).m||[])[0] === m).sort(rec) : [], other = all.filter(k => !same.includes(k)).sort((a, b) => Object.keys(MUS).indexOf(ex(a).m[0])-Object.keys(MUS).indexOf(ex(b).m[0]) || rec(a, b));
    return head(mode === 'swap' ? 'Tauschen' : 'Übung dazunehmen')+'<div class="stack">'+(mode === 'swap' ? '<p class="mute">Gilt nur für heute. Dein Plan bleibt gleich.</p>'+(same.length ? '<h2>'+esc(MUS[m])+'</h2>'+pickList(same, d.gym) : '')+'<details'+(same.length ? '' : ' open')+'><summary>Andere Muskeln für '+esc(d.dayName)+'</summary>'+pickList(other, d.gym, true)+'</details>' : pickList(other, d.gym, true))+
      '<button class="btn full" data-a="newhere">'+ic('plus')+'Neue Übung anlegen</button></div>'; };
}
function take(id, mode){
  const d = S.draft, inn = d.entries.findIndex(x => x.exId === id);
  if(inn >= 0){ d.cur = inn; S.edit = null; closeSheet(); save(); render('top'); return; }
  if(mode === 'swap'){
    const e = cur(), k = e.sets.filter(s => s.done).length, open = e.sets.length-k, n = mkEntry(e.slot || e.exId, id, Math.max(1, k ? open : e.sets.length), (e.target||{}).reps || '5–10', d.gym, d.mood);
    if(k){ e.sets = e.sets.filter(s => s.done); n.slot = id; d.entries.splice(d.cur+1, 0, n); d.cur++; } else d.entries[d.cur] = n;
  } else { d.entries.push(mkEntry(id, id, 2, '5–10', d.gym, d.mood)); d.cur = d.entries.length-1; }
  S.edit = null; closeSheet(); save(); render('top');
}

/* ---------- Blatt ---------- */
const head = t => '<div class="shh"><h2 id="sht">'+esc(t)+'</h2><button class="ic" data-a="close" aria-label="Schließen">'+ic('x')+'</button></div>';
function sheet(fn){ S.sheet = fn; const d = $('sheet'); d.innerHTML = '<div class="sh">'+fn()+'</div>'; if(!d.open) d.showModal(); d.scrollTop = 0; }
function resheet(){ if(!S.sheet) return; const d = $('sheet'), y = d.scrollTop, op = !!d.querySelector('details[open]'); d.firstChild.innerHTML = S.sheet(); if(op) d.querySelector('details')?.setAttribute('open', ''); d.scrollTop = y; }
function shut(){ if($('sheet').open) return; S.sheet = null; if(S.dirty){ S.dirty = false; render(); } }
function closeSheet(){ const d = $('sheet'); if(d.open){ d.close(); shut(); } }
$('sheet').addEventListener('close', shut);
$('sheet').addEventListener('click', e => { if(e.target === $('sheet')) closeSheet(); });
const confirmS = (t, p, a, l) => sheet(() => head(t)+'<div class="stack"><p class="mute">'+esc(p)+'</p><button class="btn full bad" data-a="'+a+'">'+esc(l)+'</button><button class="btn full" data-a="close">Behalten</button></div>');

/* ---------- Aktionen ---------- */
let pickMode = 'swap';
const A = {
  tab:v => go('tab', v), day(v){ S.day = v; render(); }, gym(){ const i = GYMS.findIndex(g => g.id === curGym()); S.gym = GYMS[(i+1)%GYMS.length].id; ls.set('gym', S.gym); render(); },
  mood(v){ const was = S.mood; S.mood = was === v ? null : v; if(S.mood === 'stress') S.short = true; else if(was === 'stress') S.short = false; keepToday(); if($('sheet').open){ S.dirty = true; resheet(); } else render(); },
  short(){ S.short = !S.short; keepToday(); render(); }, start, resume(){ delete S.draft.mini; save(); awake(); go('work'); }, mini(){ S.draft.mini = true; save(); S.day = S.draft.dayId; go('tab', 'heute'); },
  coach(){ sheet(coachSheet); }, coachgo:coachGo, aftercoach:afterGo,
  here(){ S.here = true; render(); }, back(){ sheet(backSheet); }, connect, export:exportF, import(){ $('file').click(); }, async syncnow(_, b){ b.disabled = true; b.textContent = 'Wird gesichert'; await doSync(); toast(sync.state === 'ok' ? 'Gesichert' : SYNC[sync.state] || 'Läuft schon.'); if(S.sheet === backSheet) resheet(); },
  unlink(){ confirmS('Verbindung trennen?', 'Deine Trainings bleiben auf diesem Gerät und auf GitHub. Neue werden nicht mehr gesichert.', 'unlinkyes', 'Trennen'); }, unlinkyes(){ key = null; ls.set('key', null); ls.set('syncAt', null); clearTimeout(syncT); sync = {state:'none', at:null}; closeSheet(); render(); },
  jump(_, b){ S.draft.cur = +b.dataset.i; S.edit = null; save(); render('top'); }, pick(_, b){ S.edit = +b.dataset.i; render('act'); }, ok:okSet,
  undo(){ const s = cur().sets[S.edit]; if(s){ s.done = false; s.touched = true; delete s.at; } S.edit = null; save(); render('act'); },
  setadd(){ const e = cur(), l = e.sets[e.sets.length-1]; e.sets.push({kg:l ? num(l.kg) : null, reps:l ? num(l.reps) : null, done:false}); S.edit = null; save(); render('act'); },
  setrm(){ const e = cur(); if(e.sets.length > 1){ e.sets.pop(); S.edit = null; save(); render(); } },
  skip(){ const d = S.draft, n = cur().name; d.entries.splice(d.cur, 1); if(d.cur >= d.entries.length) d.cur = Math.max(0, d.entries.length-1); S.edit = null; save(); render('top'); toast(n+' heute weggelassen'); },
  feel(v){ const e = cur(); e.feel = e.feel === v ? undefined : v; save(); render(); },
  rest(v){ const t = S.draft.rest; if(t){ t.end += +v*1000; t.total = Math.max(15, t.total + +v); ls.set('draft', S.draft); tick(); } }, restoff(){ S.draft.rest = null; ls.set('draft', S.draft); tick(); },
  swap(){ pickMode = 'swap'; sheet(pickSheet('swap')); }, add(){ pickMode = 'add'; sheet(pickSheet('add')); }, take(_, b){ take(b.dataset.id, pickMode); },
  newhere(){ const m = pickMode; form(null, {day:S.draft.dayId, m:m === 'swap' ? (ex(cur().exId).m||[])[0] : '', then:id => take(id, m)}); },
  finish:askFinish, finishyes(){ finish(); }, finishtyped(){ finish(false, true); }, discard, discardask(){ confirmS('Training verwerfen?', 'Alle Sätze von heute gehen verloren.', 'discard', 'Verwerfen'); },
  closedone(){ S.doneS = null; go('tab', 'heute'); }, close:closeSheet,
  seg(v){ S.seg = v; render(); }, range(v){ S.range = +v; render(); }, more(){ S.more = true; render(); }, aday(v){ S.aday = v; render(); },
  exinfo(_, b){ sheet(exSheet(b.dataset.id)); }, exgym(v){ S.sheet.gym(v); resheet(); }, exedit(_, b){ form(b.dataset.id); }, exnew(){ form(null); },
  sess(_, b){ const s = done().find(x => x.id === b.dataset.id); if(!s) return; S.es = clone(s); S.esDate = s.date; S.esEdit = false; sheet(sessSheet); }, esedit(){ S.esEdit = true; sheet(sessSheet); }, esgym(v){ S.es.gym = v; resheet(); },
  esexrm(_, b){ S.es.entries.splice(+b.dataset.i, 1); resheet(); }, essetrm(_, b){ const e = S.es.entries[+b.dataset.i]; e.sets.splice(+b.dataset.j, 1); if(!e.sets.length) S.es.entries.splice(+b.dataset.i, 1); resheet(); }, essetadd(_, b){ const e = S.es.entries[+b.dataset.i], l = e.sets[e.sets.length-1]; e.sets.push({kg:l.kg, reps:l.reps}); resheet(); }, essave:esSave,
  esdel(){ confirmS('Einheit löschen?', S.es.dayName+' vom '+dShort(S.es.date)+' ist danach weg und lässt sich nicht zurückholen.', 'esdelyes', 'Endgültig löschen'); }, esdelyes(){ put('sessions/'+S.es.id, null); closeSheet(); render(); toast('Gelöscht'); },
  restsec(v){ const p = clone(S.plan); p.restSec = +v; S.plan = p; put('config/plan', p); render(); },
  fsec(v){ const s = S.f.s, i = s.indexOf(v); i < 0 ? s.push(v) : s.splice(i, 1); resheet(); }, fday(v){ S.f.day = v; resheet(); }, fsets(v){ S.f.sets = Math.min(8, Math.max(1, S.f.sets + +v)); resheet(); }, fsave:formSave,
  fmove(v){ const p = clone(S.plan), d = p.days.find(x => x.exercises.some(y => canon(y.id) === S.f.id)); if(!d) return toast('Speicher die Übung zuerst.'); const a = d.exercises, i = a.findIndex(y => canon(y.id) === S.f.id), j = i + +v; if(j < 0 || j >= a.length) return toast(j < 0 ? 'Steht schon ganz vorn.' : 'Steht schon ganz hinten.'); [a[i], a[j]] = [a[j], a[i]]; S.plan = p; put('config/plan', p); S.dirty = true; toast('Jetzt an Stelle '+(j+1)); },
  fdel(){ confirmS('Aus dem Arsenal nehmen?', S.f.name+' verschwindet aus der Auswahl. Dein Verlauf bleibt erhalten.', 'fdelyes', 'Herausnehmen'); },
  fdelyes(){ const id = S.f.id, a = clone(S.ars), p = clone(S.plan); if(a.ex[id]) a.ex[id].day = null; p.days.forEach(d => d.exercises = d.exercises.filter(x => canon(x.id) !== id)); S.ars = a; put('config/arsenal', a); if(JSON.stringify(p) !== JSON.stringify(S.plan)){ S.plan = p; put('config/plan', p); } closeSheet(); render(); toast('Herausgenommen'); }
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if(!b || b.disabled) return; if(Date.now()-lock < 450 && b.closest('.dock') && b.matches('.main')) return; if(S.draft) audio(); const f = A[b.dataset.a]; if(f) f(b.dataset.v, b); });

/* Plus und Minus: tippen oder halten. Gezählt wird beim Loslassen, darum verstellt Scrollen nichts. */
let hold = null, held = false; const stopHold = () => { clearTimeout(hold); hold = null; };
document.addEventListener('pointerdown', ev => {
  const b = ev.target.closest('[data-h]'); stopHold(); held = false; if(!b || ev.button) return; ev.preventDefault();
  let t = 260; const rep = () => { held = true; bump(b.dataset.h, +b.dataset.v); t = Math.max(70, t*.8); hold = setTimeout(rep, t); }; hold = setTimeout(rep, 420);
});
document.addEventListener('click', ev => { const b = ev.target.closest('[data-h]'); if(!b) return; if(held && ev.detail){ held = false; return; } bump(b.dataset.h, +b.dataset.v); });
['pointerup','pointercancel','blur'].forEach(n => window.addEventListener(n, stopHold)); document.addEventListener('contextmenu', ev => { if(ev.target.closest('button')) ev.preventDefault(); });
document.addEventListener('touchstart', () => {}, {passive:true}); /* erst damit zeigt das iPhone gedrückte Knöpfe an */
document.addEventListener('keydown', ev => {
  if(ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.in){ ev.preventDefault(); ev.target.dataset.in === 'kg' ? $('in-reps')?.focus() : ev.target.blur(); }
});
document.addEventListener('focusin', ev => { if(ev.target.matches('[data-in],.es input')) setTimeout(() => { try{ ev.target.select(); }catch(e){} }, 0); });
document.addEventListener('input', ev => {
  const t = ev.target, x = t.dataset;
  if(x.in && S.draft){ const s = cur().sets[activeI(cur())]; if(s){ let v = num(t.value); if(v != null) v = x.in === 'reps' ? Math.min(99, Math.max(0, Math.round(v))) : Math.min(999, Math.max(0, v)); if(s.done && (x.in === 'reps' || !cur().bw) ? v > 0 : true) s[x.in] = s.done ? v || 0 : v; s.touched = true; save(); } }
  else if(x.es){ if(x.es === 'date') S.es.date = t.value; else S.es.entries[+x.i].sets[+x.j][x.es] = t.value; }
  else if(x.f){ S.f[x.f] = t.type === 'checkbox' ? t.checked : t.value; if(x.f === 'inp' || x.f === 'm') resheet(); }
  else if(t.id === 'note'){ S.note = t.value; keepToday(); }
});
document.addEventListener('focusout', ev => { const k = ev.target.dataset && ev.target.dataset.in; if(k && S.draft && ev.target.isConnected){ const s = cur().sets[activeI(cur())]; if(s) ev.target.value = fmt(s[k]); } });
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible'){ stale(); if(S.draft && S.view === 'work') awake(); sched(300); tick(); if(S.view === 'tab' && S.plan && S.onDay !== iso(new Date())){ S.onDay = iso(new Date()); S.day = null; onData(); } } else { save(); if(key && dirty()) doSync(); } });
window.addEventListener('pagehide', () => { if(S.draft) ls.set('draft', S.draft); });
setInterval(stale, 60000);

/* ---------- Tastatur: Auf dem iPhone liegt sie über der Seite, statt sie kleiner zu machen ---------- */
const vv = window.visualViewport, root = document.documentElement; let kb = false;
function fit(){
  const open = vv.scale < 1.05 && root.clientHeight-vv.height > 120 && /^(INPUT|TEXTAREA)$/.test((document.activeElement||{}).tagName||'');
  if(open){ root.style.setProperty('--vh', vv.height+'px'); root.style.setProperty('--vt', Math.max(0, vv.offsetTop)+'px'); }
  if(open !== kb){ kb = open; root.classList.toggle('kb', open); if(!open && S.view === 'work') window.scrollTo(0, 0); if(open) seeInput(); }
}
function seeInput(){ const el = document.activeElement; if(!el) return; if($('sheet').open) reveal(el.closest('.fld,.es') || el, $('sheet')); else if($('wb')) reveal($('act'), $('wb')); }
if(vv){ vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); document.addEventListener('focusout', () => setTimeout(fit, 60)); document.addEventListener('focusin', () => setTimeout(() => { fit(); if(kb) seeInput(); }, 60)); }
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => paint(S.view === 'done' || (S.view === 'tab' && S.tab === 'heute')));

/* ---------- Start ---------- */
let busy = 0, waitT = null; const mark = ms => () => { busy = Math.max(busy, Date.now()+ms); };
document.addEventListener('pointerdown', mark(700)); document.addEventListener('pointerup', mark(350)); window.addEventListener('scroll', mark(250), {passive:true});
function onData(){ clearTimeout(waitT); if(S.view === 'work') return; if(Date.now() < busy){ waitT = setTimeout(onData, busy-Date.now()+20); return; } if($('sheet').open || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))){ S.dirty = true; return; } render(); }
function deriveArs(){ const o = {v:1, ex:{}, alias:{}}; (S.plan ? S.plan.days : []).forEach(d => d.exercises.forEach(e => { o.ex[e.id] = {name:e.name, m:[], s:[], day:d.id}; if(e.bw) o.ex[e.id].bw = true; (e.alts||[]).forEach(a => { o.ex[a.id] = {name:a.name, m:[], s:[], day:d.id}; if(a.bw) o.ex[a.id].bw = true; }); })); return o; }
async function boot(){
  /* Kurz auf die Schrift warten, sonst springt der Text nach dem Start */
  try{ await Promise.race([Promise.all(['400 16px Archivo', '800 60px Archivo'].map(f => document.fonts.load(f))), new Promise(z => setTimeout(z, 350))]); }catch(e){}
  S.onDay = iso(new Date()); load(); stale(); if(S.draft && S.plan && !S.draft.mini){ S.view = 'work'; awake(); } render('top'); sched(100);
  try{ navigator.storage && navigator.storage.persist && navigator.storage.persist(); }catch(e){}
  if('serviceWorker' in navigator){
    const sw = navigator.serviceWorker, had = !!sw.controller; let fresh = false;
    /* Neue Version ist da: laden, sobald gerade nichts läuft */
    const swapV = () => { if(!fresh) return; if(S.draft || $('sheet').open || S.view === 'done' || Date.now() < busy) return void setTimeout(swapV, 3000); fresh = false; location.reload(); };
    sw.addEventListener('controllerchange', () => { if(had && !fresh){ fresh = true; swapV(); } });
    sw.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') r.update().catch(() => {}); })).catch(e => console.warn('Offline-Start nicht verfügbar', e));
  }
}
boot();
})();
