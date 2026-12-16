// Predatuh's Leoniduh Edituh: the Garage mods tab's 3D side (ES module, imported by ple/app.js the first time it's needed).
//
// It reads the Save Garage 3D assets (manifest format save-garage-web3d/1 at the address GET /api/models3d names, made
// from the game's own files) once, and from them:
//   - a CATALOGUE of every mod part of every car the assets have, by slot: rims, tyres, bumpers, exhausts, truck beds…
//     ({slots: {slotHash: {name, parts: [{part, model, modelName, pieces}]}}, byPart: {part: [{model, slot}]}})
//   - a car in the SHOWROOM (viewer3d.js) as its record has it, with the player's swaps on top. A part of the car's own
//     model goes on the way garage3d.js fits it; a part of ANOTHER model is drawn from that model's files, where that
//     model has it: a body part (a bumper) stays where it sits on its own car, as the game puts it (that is how the
//     Sandking bumper floats on the Riata), and a wheel (rims, tyres) is moved onto this car's hubs.
// Nothing here reads or writes a save.

import * as G3 from '../garage3d.js';
import {Viewer, Showroom, lowEnd} from '../viewer3d.js';
import {rigWheels} from './fitrig.js';

let CAT = null, LOADING = null;
// each rim's share of its tire's height (ple/rimsizes.json r, measured from the 3D models): how the rig sizes a rim
// from another car on this car's tire, as the game does
let RIMS = null;
const rimsLoad = () => (RIMS ||= fetch('ple/rimsizes.json').then(r => r.json()).then(j => j?.rim || {}).catch(() => ({})));

const HEX = /^[0-9a-f]{8}$/;
const SLOT_LABEL = {bumper_f: 'Front bumper', bumper_r: 'Rear bumper', spoiler: 'Spoiler', bonnet: 'Hood', exhaust: 'Exhaust',
  skirts: 'Side skirts', splitter: 'Splitter', skirt_splitter: 'Side splitter', grill: 'Grille', roof: 'Roof',
  roof_attachments: 'Roof rack', roof_scoops: 'Roof scoop', roof_spoiler: 'Roof spoiler', aerials: 'Aerials', intakes: 'Intakes',
  body_kit: 'Body kit', bonnet_catches: 'Hood catches', chassis: 'Chassis', rims: 'Rims', rims_front: 'Front rims',
  rims_rear: 'Rear rims', tyres: 'Tyres', tyres_rear: 'Rear tyres', livery: 'Livery', wing_l: 'Left fender', wing_r: 'Right fender',
  wings: 'Fenders', diffuser: 'Diffuser', wing_mirrors: 'Mirrors', truckbed: 'Truck bed', bullbars: 'Bull bar',
  skidplate: 'Skid plate', towing: 'Towing', towing_front: 'Front towing', lights_roof: 'Roof lights', lights_front: 'Front lights',
  lights_truckbed: 'Bed lights', lights_rims: 'Rim lights', sidesteps: 'Side steps', sidestep_l: 'Left side step',
  sidestep_r: 'Right side step', snorkel: 'Snorkel', snorkel_body: 'Snorkel body', spare_wheels: 'Spare wheel',
  mudflaps_f: 'Front mud flaps', mudflaps_r: 'Rear mud flaps', arch_covers: 'Arch covers', calipers: 'Brake calipers',
  calipers_front: 'Front calipers', calipers_rear: 'Rear calipers', brakediscs: 'Brake discs', brakediscs_rear: 'Rear brake discs',
  windows: 'Windows', interior: 'Interior', seats: 'Seats', seat_lf: 'Driver seat', seat_rf: 'Passenger seat', steering: 'Steering wheel',
  engine: 'Engine', induction: 'Induction', fuel_tank: 'Fuel tank', boot: 'Trunk', doors: 'Doors', doors_front: 'Front doors',
  doors_rear: 'Rear doors', headlights: 'Headlights', plate_base: 'Plate', badges: 'Badges', sticker: 'Stickers', curbfeelers: 'Curb feelers',
  cargo: 'Cargo', utility: 'Utility', searchlight: 'Searchlight', sirens_ext: 'Sirens', sirens_roof: 'Roof sirens', kits: 'Kits',
  plaques: 'Plaques', dirt: 'Dirt', flag: 'Flag', sign_mesh: 'Sign', bodyshell: 'Bodyshell', doorcard: 'Door cards',
  interior_boot: 'Trunk interior', turret: 'Turret'};
export const slotLabel = name => SLOT_LABEL[name] || (name ? name.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Unnamed slot');
// slots worth offering on any car (bolt-on looks); the rest show when the car's own model has them
// slots whose parts many models share (a Riata's rims are listed under the Mesa): not another car's part on a car
export const SHARED = new Set(['rims', 'rims_front', 'rims_rear', 'tyres', 'tyres_rear', 'calipers', 'calipers_front', 'calipers_rear',
  'brakediscs', 'brakediscs_rear', 'plate_base', 'livery', 'chassis', 'steering', 'lights_rims']);
export const COMMON = ['rims', 'tyres', 'bumper_f', 'bumper_r', 'bullbars', 'skidplate', 'exhaust', 'roof_attachments', 'lights_roof',
  'spoiler', 'bonnet', 'grill', 'skirts', 'sidesteps', 'truckbed', 'towing', 'snorkel', 'spare_wheels', 'mudflaps_f', 'mudflaps_r',
  'calipers', 'livery', 'windows'];

// the catalogue: fetched once; {base, garage (garage3d.readGarage), slots, slotByName, byPart, models}
export function resetCatalogue() { CAT = null; LOADING = null; }
export async function catalogue(api, local = null) {
  if (CAT) return CAT;
  return (LOADING ||= (async () => {
    const idx = await api('/api/models3d');
    const base = idx?.assets?.base;
    if (!base) throw Object.assign(new Error('3D is off'), {code: 'off'});
    let j;
    if (local) j = local.manifest;
    else {
      const manifestURL = new URL('manifest.json', base).href;
      const safeURL = new URL(manifestURL).origin + '/…/manifest.json';
      let r;
      try {
        r = await fetch(manifestURL, {credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', cache: 'no-cache', signal: AbortSignal.timeout(60000)});
      } catch (e) {
        throw new Error('Manifest request failed at ' + safeURL + ' (' + e.name + ': ' + e.message + '). Browser may hide CORS, network or server errors.');
      }
      if (!r.ok) throw Object.assign(new Error('Manifest HTTP ' + r.status + ' at ' + safeURL), {code: 'fetch'});
      j = await r.json();
    }
    const garage = G3.readGarage(j, base);
    if (!Object.keys(garage).length) throw new Error('No vehicles in asset manifest');
    if (local) {
      const walk = obj => { if (!obj || typeof obj !== 'object') return;
        if (typeof obj.url === 'string' && obj.url.startsWith(base)) { obj.url = local.resolve(obj.url.slice(base.length)); return; }
        for (const value of Object.values(obj)) walk(value);
      };
      walk(garage);
    }
    const names = {};
    for (const [h, n] of Object.entries(j.mod_slots || {})) if (HEX.test(h) && typeof n === 'string') names[h] = n;
    const slots = {}, byPart = {}, models = {};
    for (const [mh, v] of Object.entries(garage)) {
      models[mh] = v.name || mh;
      for (const [part, m] of Object.entries(v.mods)) {
        const name = names[m.slot];
        if (!name) continue;                                  // a slot the assets don't name: not offered
        const pieces = m.pieces.length || (v.decals[part] ? 1 : 0);
        (slots[m.slot] ||= {hash: m.slot, name, label: slotLabel(name), parts: []}).parts.push({part, model: mh, modelName: v.name || mh, pieces});
        (byPart[part] ||= []).push({model: mh, slot: m.slot, pieces});
      }
    }
    for (const s of Object.values(slots)) s.parts.sort((a, b) => a.modelName.localeCompare(b.modelName) || a.part.localeCompare(b.part));
    const slotByName = {};
    for (const s of Object.values(slots)) slotByName[s.name] = s;
    CAT = {base, garage, slots, slotByName, byPart, models, names};
    return CAT;
  })().catch(e => { LOADING = null; throw e; }));
}
export const ready = () => CAT;

// what a part is, for the lists: [{slotName, slotLabel, modelName, model}] (every model whose mods table has it)
export function partInfo(part) {
  if (!CAT) return [];
  return (CAT.byPart[part] || []).map(x => ({model: x.model, modelName: CAT.models[x.model], slotName: CAT.names[x.slot], slotLabel: slotLabel(CAT.names[x.slot]), pieces: x.pieces}));
}

// a part of another model to draw on this car: that model's files for it ({files, slot}) or null when it has none
function foreignFiles(part, tier, prefer) {
  const homes = (CAT.byPart[part] || []).filter(x => x.pieces);
  const home = homes.find(x => x.model === prefer) || homes[0];
  if (!home) return null;
  const v = CAT.garage[home.model], W = v.tiers.web;
  const keys = v.mods[part]?.pieces?.length ? v.mods[part].pieces : Object.entries(W.pieces).filter(([, p]) => p.part === part).map(([k]) => k);
  const files = [];
  for (const k of keys) {
    const p = (tier === 'hd' && v.tiers.hd?.pieces[k]) || W.pieces[k];
    if (!p) continue;
    // kind: what the rig (fitrig.js) makes of a wheel piece: a rim or a tire by the slot it's picked in
    const sl = String(CAT.names?.[home.slot] || ''), kind = p.role === 'brake' ? 'brake' : /^rims/.test(sl) ? 'rim' : /^tyres/.test(sl) ? 'tire' : 'wheel';
    files.push({src: tier === 'hd' && p.hd ? p.hd : p.src, siren: false, role: p.role === 'wheel' || p.role === 'brake' ? 'wheel' : 'part', foreign: home.model, wheel: p.role === 'wheel', kind, part});
  }
  if (v.decals[part]) files.push({src: v.decals[part].src, siren: false, role: 'decal', foreign: home.model});
  return files.length ? {files, slot: home.slot, model: home.model} : null;
}

// what to show for a car: its record's words with the swaps on top. car: {model, words: [hex]}; swaps: {slotHash: part
// | null} (null: nothing in that slot). {files, hidden, paint, cfg, missing: [part], foreign: [{part, model}]} or null
// when the assets don't have the model.
export function assembleCar(car, swaps = {}, tier = 'web') {
  const v = CAT?.garage?.[car.model];
  if (!v) return null;
  const words = (car.words || []).filter(w => HEX.test(w));
  const cfg = car.config != null && v.configs[String(car.config)] ? String(car.config) : G3.closestConfig(v, words);
  const c = v.configs[cfg];
  const own = G3.modsFromWords(v, cfg, words), extra = [], missing = [], foreign = [];
  const cfgParts = new Set([...(c?.parts || []), ...(c?.implied || [])]);
  // the record's own words of another model (a part copied from another car): drawn too, next to what's there
  // (body parts only: wheels, tyres, brakes and plates are shared between models and the configuration has its own)
  const recForeign = words.filter(w => !v.mods[w] && !cfgParts.has(w) && (CAT.byPart[w] || []).some(x => !SHARED.has(CAT.names[x.slot])));
  const emptied = new Set();
  for (const [sl, p] of Object.entries(swaps)) {
    if (!HEX.test(sl)) continue;
    if (p === null) { emptied.add(sl); continue; }
    if (v.mods[p]) own[sl] = p;
    else { extra.push(p); emptied.add(sl); }
  }
  const swapSlots = new Set(Object.keys(swaps));
  const out = G3.assemble(v, cfg, tier, {mods: own});
  if (!out) return null;
  // a slot emptied (a swap to another model's part, or "nothing"): this model's piece in it comes off
  if (emptied.size) {
    const drop = new Set(), now = G3.fitted(v, cfg, own), W = v.tiers.web;
    for (const sl of emptied) {
      const fit = now[sl];
      if (!fit) continue;
      const keys = v.mods[fit]?.pieces?.length ? v.mods[fit].pieces : Object.entries(W.pieces).filter(([, x]) => x.part === fit).map(([k]) => k);
      for (const k of keys) { const x = W.pieces[k]; if (x) { drop.add(x.src.url); if (x.hd) drop.add(x.hd.url); } }
    }
    out.files = out.files.filter(f => !drop.has(f.src.url));
  }
  for (const p of [...recForeign.filter(w => !swapSlots.has((CAT.byPart[w] || [])[0]?.slot)), ...extra]) {
    const f = foreignFiles(p, tier);
    if (f) { out.files.push(...f.files); foreign.push({part: p, model: f.model}); } else missing.push(p);
  }
  return {...out, cfg, missing: [...out.missing, ...missing], foreign};
}

// THE SHOWROOM
export class Mod3D {
  constructor(host) {
    this.host = host;
    this.view = new Showroom(host, {quality: lowEnd() ? 'web' : 'hd'});
    this.tier = 'web';                 // the web tier: a car of swapped parts is many small files either way
    this.ctl = null;
    this.key = '';
  }
  // show a car (assembleCar's answer for it); onProgress(got, total)
  // fit (the Tuning page's numbers, app.js m3Fit): {f: {ride, camber, spacing, rimSteps, grow}, r: {…}}
  async show(car, swaps, {onProgress, keepView = false, fit = null} = {}) {
    const a = assembleCar(car, swaps, this.tier);
    if (!a) throw Object.assign(new Error('no model'), {code: 'no_model'});
    this.ctl?.abort();
    const ctl = this.ctl = new AbortController();
    const shares = await rimsLoad();
    const files = a.files.map(f => ({src: f.src, siren: f.siren, role: f.role}));
    const root = await this.view.loadAssembly({files, hidden: a.hidden, paint: a.paint}, {onProgress, signal: ctl.signal, keepView});
    const kids = root.children, ownWheels = [], moving = [], parts = [];
    a.files.forEach((f, i) => {
      if (f.role === 'wheel' && !f.foreign) ownWheels.push(kids[i]); else if (f.foreign && f.wheel) moving.push(kids[i]);
      if (f.role !== 'wheel' || f.ref || !kids[i]) return;
      const kind = f.kind || (f.piece === 'brake' ? 'brake' : 'wheel');
      parts.push({obj: kids[i], kind, foreign: !!f.foreign, share: kind === 'rim' ? shares[f.part]?.r : undefined});
    });
    // a part that floats is shown, as the game shows it (viewer3d.js would hide a piece away from the body)
    for (const k of kids) k.visible = true;
    // THE FITMENT RIG (Dec 14): every wheel on this car's hubs, another car's rims sized to this car's tire, and the
    // Tuning page's ride height, camber and offset on them. If it can't (no hubs found), the old snap
    let rig = null;
    try { rig = parts.length ? rigWheels(root, parts, {fit: fit || {}}) : null; } catch (e) { console.warn('fitment rig', e); rig = null; }
    if (!rig) { for (const p of parts) p.obj.visible = true; if (moving.length && ownWheels.length) snapWheels(ownWheels, moving); }
    a.rig = rig ? Object.fromEntries(Object.entries(rig.corners).map(([c, K]) => [c, {rimIn: K.rimInches || null, tireIn: K.tireInches}])) : null;
    this.view.stage?.();
    if (rig && !keepView) this.view.frame?.();      // framed on the car as the rig left it (lifted, squatted)
    this.view.render?.();
    return a;
  }
  reset() { this.view.reset?.(); }
  zoom(f) { this.view.zoom?.(f); }
  setSpin(on) { this.view.setSpin?.(on, true); }
  dispose() { this.ctl?.abort(); this.view.dispose?.(); }
}

// the wheel centres of a group of wheel objects: [{x, y, z}] of each mesh's box centre, world space
function centres(objs) {
  const out = [];
  for (const o of objs) o.traverse(m => {
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox?.();
    const b = m.geometry.boundingBox?.clone();
    if (!b) return;
    b.applyMatrix4(m.matrixWorld);
    out.push({m, c: b.getCenter(b.min.clone())});
  });
  return out;
}
// each mesh of the moving wheels goes to this car's wheel on the same corner: by the node's name (the export names
// them wheel_lf, wheel_rf, wheel_lr, wheel_rr), else by side and end
const CORNER = /wheel_(lf|rf|lr|rr|lm\d?|rm\d?)/;
function snapWheels(own, moving) {
  for (const o of [...own, ...moving]) o.updateMatrixWorld(true);
  const T = centres(own);
  if (!T.length) return;
  const midX = T.reduce((a, x) => a + x.c.x, 0) / T.length, midZ = T.reduce((a, x) => a + x.c.z, 0) / T.length;
  const geo = c => (c.x < midX ? 'l' : 'r') + (c.z < midZ ? 'r' : 'f');        // a corner by position, as lf/rr
  const cornerOf = (m, c, mx, mz) => { const n = CORNER.exec(m.name || '') || CORNER.exec(m.parent?.name || ''); return n ? n[1] : (c.x < mx ? 'l' : 'r') + (c.z < mz ? 'r' : 'f'); };
  const byCorner = {};
  for (const {m, c} of T) (byCorner[cornerOf(m, c, midX, midZ)] ||= []).push(c);
  const avg = list => list.reduce((a, c) => ({x: a.x + c.x / list.length, y: a.y + c.y / list.length, z: a.z + c.z / list.length}), {x: 0, y: 0, z: 0});
  for (const o of moving) {
    const ms = centres([o]);
    const mx = ms.reduce((a, x) => a + x.c.x, 0) / (ms.length || 1), mz = ms.reduce((a, x) => a + x.c.z, 0) / (ms.length || 1);
    for (const {m, c} of ms) {
      const k = cornerOf(m, c, mx, mz), list = byCorner[k] || byCorner[geo(c)];
      if (!list) continue;
      const t = avg(list);
      const inv = m.parent.matrixWorld.clone().invert();
      const p0 = m.position.clone().applyMatrix4(m.parent.matrixWorld);
      p0.x += t.x - c.x; p0.y += t.y - c.y; p0.z += t.z - c.z;
      m.position.copy(p0.applyMatrix4(inv));
      m.updateMatrixWorld(true);
    }
  }
}

// ---- PART PICTURES (Predatuh): a small picture of each part in the Garage mods lists, so a part can be found without
// clicking through them. Drawn here from the part's own 3D model (the same files the showroom loads), one at a time and
// only for the boxes on screen, then kept in this browser (IndexedDB) so each is drawn once. A rim or a tyre shows one
// wheel from the side; a livery (stickers only) shows the whole car wearing it; any other part shows its own pieces,
// from the front or the back of the car depending on where the part goes. Nothing is fetched but the assets' files.
const PIC_V = 1, PIC_PX = 168;
const WHEEL_SLOTS = new Set(['rims', 'rims_front', 'rims_rear', 'tyres', 'tyres_rear', 'lights_rims']);
const REAR = /(_r$|rear|spoiler|exhaust|diffuser|boot|towing|truckbed|mudflaps_r|lights_truckbed|spare_wheels)/;
const PMEM = new Map();                       // key -> data URL ('' = no picture)
let PHOST = null, PV = null, PSHOW = null, PQ = [], PBUSY = false, PDB = null, PIO = null;
const picKey = (model, part) => `${PIC_V}:${model}:${part}`;
function idb() {
  return PDB ||= new Promise(res => {
    try { const r = indexedDB.open('ple-part-pictures', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }
    catch { res(null); }
  });
}
async function idbGet(k) {
  const db = await idb(); if (!db) return null;
  return new Promise(res => { try { const q = db.transaction('p').objectStore('p').get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); } catch { res(null); } });
}
async function idbPut(k, v) { const db = await idb(); if (db) try { db.transaction('p', 'readwrite').objectStore('p').put(v, k); } catch { /* full: drawn again next time */ } }
function picHost() {
  if (!PHOST) {
    PHOST = document.createElement('div');
    PHOST.setAttribute('aria-hidden', 'true');
    PHOST.style.cssText = `position:fixed;left:-${PIC_PX * 4}px;top:0;width:${PIC_PX}px;height:${PIC_PX}px;pointer-events:none;opacity:0`;
    document.body.append(PHOST);
  }
  return PHOST;
}
// the model a part is drawn from: the one asked for when it has the part's pieces, else any model that has them
export function picModel(part, prefer) {
  const homes = (CAT?.byPart[part] || []).filter(x => x.pieces);
  return (homes.find(x => x.model === prefer) || homes[0])?.model || null;
}
const shot = v => { v.render(); return v.renderer.domElement.toDataURL('image/webp', 0.85); };
async function drawPart(model, part) {
  const v = CAT.garage[model];
  if (!v) return '';
  const W = v.tiers.web, slot = CAT.names[v.mods[part]?.slot] || '';
  const keys = v.mods[part]?.pieces?.length ? v.mods[part].pieces : Object.entries(W.pieces).filter(([, p]) => p.part === part).map(([k]) => k);
  if (!keys.length || slot === 'livery') {
    if (!v.decals[part] && !keys.length) return '';
    // a livery (stickers, sometimes with a few small pieces): the whole car wearing it
    if (!PSHOW) { PSHOW = new Showroom(picHost(), {quality: 'web'}); PSHOW.renderer.setPixelRatio(1); PSHOW.resize(); }
    const n = Object.keys(v.configs).find(k => v.configs[k].slots[v.mods[part].slot]) ?? Object.keys(v.configs)[0];
    const a = G3.assemble(v, n, 'web', {mods: {[v.mods[part].slot]: part}});
    if (!a?.files.length) return '';
    PSHOW.renderer.domElement.style.display = '';
    if (PV) PV.renderer.domElement.style.display = 'none';
    await PSHOW.loadAssembly({files: a.files.map(f => ({src: f.src, siren: f.siren, role: f.role})), hidden: a.hidden, paint: a.paint});
    PSHOW.setSpin?.(false);
    return shot(PSHOW);
  }
  if (!PV) { PV = new Viewer(picHost(), {quality: 'web', floor: false}); PV.renderer.setPixelRatio(1); PV.resize(); }
  PV.renderer.domElement.style.display = '';
  if (PSHOW) PSHOW.renderer.domElement.style.display = 'none';
  const objs = [];
  for (const k of keys.slice(0, 8)) { const p = W.pieces[k]; if (p) objs.push(await PV.open(p.src)); }
  PV.clear();
  for (const o of objs) PV.root.add(o);
  PV.root.updateMatrixWorld(true);
  if (WHEEL_SLOTS.has(slot)) {
    // one wheel, the right front where the file names it (wheel_rf), else the one furthest right and forward
    const meshes = [];
    PV.root.traverse(o => { if (o.isMesh) meshes.push(o); });
    const named = o => { for (let p = o; p && p !== PV.root; p = p.parent) { const m = /wheel_(lf|rf|lr|rr|lm\d?|rm\d?)/.exec(p.name || ''); if (m) return m[1]; } return null; };
    let keep = meshes.filter(o => named(o) === 'rf');
    if (!keep.length) {
      const c = o => { o.geometry.computeBoundingBox(); return o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).getCenter(o.position.clone()); };
      const cs = meshes.map(o => [o, c(o)]);
      if (cs.length > 1) {
        const mx = cs.reduce((a, [, p]) => a + p.x, 0) / cs.length, mz = cs.reduce((a, [, p]) => a + p.z, 0) / cs.length;
        keep = cs.filter(([, p]) => p.x >= mx && p.z <= mz).map(([o]) => o);
      }
    }
    if (keep.length && keep.length < meshes.length) for (const o of meshes) if (!keep.includes(o)) o.parent?.remove(o);
    PV.view.set(1, 0.12, -0.32).normalize();
  } else if (REAR.test(slot)) PV.view.set(0.6, 0.3, 1).normalize();
  else PV.view.set(-0.6, 0.3, -1).normalize();
  PV.frame();
  return shot(PV);
}
// A WHOLE BUILD'S PICTURE (Predatuh, the Ready modded cards): the car as its record's words have it (assembleCar), in
// the showroom from the front three-quarter, drawn once and kept in this browser like the part pictures. car: {model,
// words}; id: a name for the cache (the build's id and its parts).
// a record's wheels of another model (a rim or tyre the car's own model doesn't list): as swaps, so they're drawn on
// this car's hubs the way the Garage mods showroom draws them (assembleCar leaves shared wheel slots to the configuration)
export function wheelSwaps(car) {
  const v = CAT?.garage?.[car.model], out = {};
  if (!v) return out;
  for (const w of car.words || []) {
    if (!HEX.test(w) || v.mods[w]) continue;
    const h = (CAT.byPart[w] || []).find(x => x.pieces && ['rims', 'tyres'].includes(CAT.names[x.slot]));
    if (h && !(h.slot in out)) out[h.slot] = w;
  }
  return out;
}
export function closestCfg(model, words) { const v = CAT?.garage?.[model]; return v ? G3.closestConfig(v, (words || []).filter(w => HEX.test(w))) : null; }
const CARQ = [];
let CARBUSY = false, CSHOW = null;
export function carPicture(car, id) {
  return new Promise(res => { CARQ.push({car, id, res}); carPump(); });
}
async function carPump() {
  if (CARBUSY) return;
  CARBUSY = true;
  while (CARQ.length) {
    const {car, id, res} = CARQ.shift(), key = `${PIC_V}:car:${id}`;
    if (PMEM.has(key)) { res(PMEM.get(key)); continue; }
    const kept = await idbGet(key);
    if (kept) { PMEM.set(key, kept); res(kept); continue; }
    let url = '';
    try {
      const a = assembleCar(car, wheelSwaps(car), 'web');
      if (a?.files.length) {
        if (!CSHOW) {
          const h = document.createElement('div');
          h.setAttribute('aria-hidden', 'true');
          h.style.cssText = 'position:fixed;left:-2000px;top:0;width:480px;height:270px;pointer-events:none;opacity:0';
          document.body.append(h);
          CSHOW = new Showroom(h, {quality: 'web'}); CSHOW.renderer.setPixelRatio(1); CSHOW.resize();
        }
        const root = await CSHOW.loadAssembly({files: a.files.map(f => ({src: f.src, siren: f.siren, role: f.role})), hidden: a.hidden, paint: a.paint});
        const kids = root?.children || [], own = [], moving = [];
        a.files.forEach((f, i) => { if (f.role === 'wheel' && !f.foreign) own.push(kids[i]); else if (f.foreign && f.wheel) moving.push(kids[i]); });
        if (moving.length && own.length) snapWheels(own, moving);
        for (const k of kids) k.visible = true;
        CSHOW.setSpin?.(false);
        CSHOW.zoom?.(1.12);
        url = shot(CSHOW);
      }
    } catch { url = ''; }
    PMEM.set(key, url);
    if (url) idbPut(key, url);
    res(url);
    await new Promise(r => setTimeout(r, 0));
  }
  CARBUSY = false;
}
// fill every box showing this key
function paint(key, url) {
  for (const el of document.querySelectorAll(`[data-pic-key="${key}"]`)) {
    el.classList.remove('wait');
    if (url) { el.style.backgroundImage = `url("${url}")`; el.classList.add('has'); } else el.classList.add('none');
  }
}
async function pump() {
  if (PBUSY) return;
  PBUSY = true;
  while (PQ.length) {
    const {key, model, part} = PQ.pop();                     // newest first: what's on screen now
    if (PMEM.has(key)) { paint(key, PMEM.get(key)); continue; }
    let url = '';
    try { url = await drawPart(model, part); } catch { url = ''; }
    PMEM.set(key, url);
    if (url) idbPut(key, url);
    paint(key, url);
    await new Promise(r => setTimeout(r, 0));               // let the page breathe between pictures
  }
  PBUSY = false;
}
async function want(el) {
  const [model, part] = (el.dataset.pic || '').split(':');
  if (!CAT || !HEX.test(model || '') || !HEX.test(part || '')) return;
  const key = picKey(model, part);
  el.dataset.picKey = key;
  if (PMEM.has(key)) { paint(key, PMEM.get(key)); return; }
  el.classList.add('wait');
  const kept = await idbGet(key);
  if (kept) { PMEM.set(key, kept); paint(key, kept); return; }
  if (!PQ.some(j => j.key === key)) PQ.push({key, model, part});
  pump();
}
// the page was drawn again: picture boxes ([data-pic="model:part"]) get their picture when they come into view
export function observePics(root = document) {
  if (!CAT) return;
  PIO ||= new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { PIO.unobserve(e.target); want(e.target); } }, {rootMargin: '120px'});
  for (const el of root.querySelectorAll('[data-pic]:not([data-pic-seen])')) {
    el.dataset.picSeen = '1';
    const [model, part] = (el.dataset.pic || '').split(':'), key = picKey(model, part);
    if (PMEM.has(key)) { el.dataset.picKey = key; const u = PMEM.get(key); if (u) { el.style.backgroundImage = `url("${u}")`; el.classList.add('has'); } else el.classList.add('none'); continue; }
    PIO.observe(el);
  }
}
