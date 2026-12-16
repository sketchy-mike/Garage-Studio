// Garage Studio adapter for the inherited GPLv3 Save Garage / Leoniduh Edituh renderer.
import {catalogue,Mod3D,resetCatalogue} from './ple/modshop.js';
import {closestConfig} from './garage3d.js';
import {Vector3} from 'three';
let viewer,cat,lastModel='',timer,serial=0,latest,base='',local=null,queue=Promise.resolve(),urls=[];
const $=id=>document.getElementById(id);
const status=t=>$('preview-status').textContent=t;
const stock=fetch('/studio/stock-words.json').then(r=>r.ok?r.json():{}).then(j=>j.models||{}).catch(()=>({}));
const DEFAULT_ASSETS='https://savegarage.dev/assets3d/';
let automatic=true;
async function assetIndex(){
  if(!automatic)return {assets:{base}};
  // Use the inherited engine's grant/configuration when running with the backend.
  // Static deployments have no engine; the server decides whether public access is allowed.
  let response;
  try{response=await fetch('/api/models3d',{cache:'no-store',signal:AbortSignal.timeout(10000)})}catch(e){throw new Error('Asset service unavailable: '+e.message)}
  if(response.status===404||response.status===405||response.status===503)return {assets:{base:DEFAULT_ASSETS}};
  if(!response.ok)throw new Error('Asset service HTTP '+response.status);
  if(!(response.headers.get('content-type')||'').includes('json'))return {assets:{base:DEFAULT_ASSETS}};
  const index=await response.json();
  if(!index?.assets?.base)throw new Error('3D assets are disabled by the engine');
  return index;
}
function diagnostic(stage, message=''){
  const info=viewer?.view?.renderer?.info;
  const event={stage,model:latest?.model||'',parts:Object.values(latest?.parts||{}).map(String),geometries:info?.memory?.geometries,textures:info?.memory?.textures,programs:info?.programs?.length,heap:performance.memory?.usedJSHeapSize,message:String(message).replace(/https?:\/\/\S+/g,'[URL]').slice(0,300)};
  try{window.pywebview?.api?.studio_diagnostic(event)?.catch(()=>{})}catch{}
}
window.addEventListener('pywebviewready',()=>diagnostic('desktop-ready'));
window.addEventListener('error',e=>diagnostic('javascript-error',e.message));
window.addEventListener('unhandledrejection',e=>diagnostic('promise-error',e.reason?.message||'rejected'));
document.addEventListener('webglcontextlost',()=>diagnostic('webgl-context-lost'),true);
setInterval(()=>diagnostic('heartbeat'),5000);
const shared=/^(rims(?:_front|_rear)?|tyres(?:_rear)?)$/;
function camera(mode){
  if(!viewer||!lastModel)return;
  const v=viewer.view;if(!v.home)return;
  const t=v.home.target.clone(),d=v.home.position.distanceTo(t);
  const dirs={overview:[-.62,.28,-1],front:[0,.15,-1],rear:[0,.15,1],side:[1,.08,0],wheel:[1,.05,-.12],interior:[1,.65,-.4],top:[0,1,.01]};
  v.setSpin(false,true);
  if(mode==='wheel'){t.y-=d*.09;t.z-=d*.16}
  v.controls.target.copy(t);
  v.camera.position.copy(t).addScaledVector(new Vector3(...(dirs[mode]||dirs.overview)).normalize(),d*(mode==='wheel'?.42:mode==='interior'?.65:1));
  v.controls.update();v.render();
}
function clear(){viewer?.dispose();viewer=null;lastModel='';$('preview-canvas').replaceChildren()}
function schedule(delay=0){
  const id=++serial;clearTimeout(timer);viewer?.ctl?.abort();
  timer=setTimeout(()=>{queue=queue.catch(()=>{}).then(()=>draw(id))},delay);
}
async function draw(id){
  if(id!==serial)return;
  const state=latest;
  if(!state?.model){clear();status('Select a vehicle.');return}
  if(!automatic&&!base){status('Import a local asset folder or connect an authorized library.');return}
  try{
    diagnostic('load-start');
    status('Loading vehicle…');
    cat=await catalogue(assetIndex,local);
    const native=await stock;
    if(id!==serial)return;
    const vehicle=cat.garage[state.model];
    if(!vehicle)throw Error('No 3D model available for this vehicle');
    if(!viewer){viewer=new Mod3D($('preview-canvas'));viewer.setSpin(false)}
    const swaps={},missing=[];
    for(const [slot,part] of Object.entries(state.parts||{})){
      const hash=/^[0-9a-f]{8}$/.test(slot)?slot:cat.slotByName[slot]?.hash||vehicle.mods[part]?.slot;
      const name=cat.names[hash]||slot;
      const matches=(cat.byPart[part]||[]).filter(x=>x.slot===hash&&x.pieces);
      if(hash&&(vehicle.mods[part]?.slot===hash&&(vehicle.mods[part].pieces.length||vehicle.decals[part])||matches.some(x=>x.model===state.model||shared.test(name))))swaps[hash]=part;
      else missing.push(part);
    }
    const fit={};
    for(const [ax,k] of [['front','f'],['rear','r']]){
      const n=(f,d=0)=>Number(state.tune?.[f+'_'+ax]??d);
      fit[k]={ride:n('height'),camber:n('camber'),spacing:n('spacing'),rimSteps:n('rim',7)-7,grow:1+.04*n('wheel')};
    }
    const words=native[state.model]||[];
    const cfg=words.length?closestConfig(vehicle,words):Object.keys(vehicle.configs).find(k=>!vehicle.configs[k].emergency);
    const changed=lastModel!==state.model;
    const a=await viewer.show({model:state.model,words:[],config:cfg},swaps,{fit,keepView:!changed,onProgress:(got,total)=>{if(id===serial)status(total?'Loading '+Math.min(100,Math.round(100*got/total))+'%':'Loading geometry…')}});
    if(id!==serial)return;
    lastModel=state.model;viewer.setSpin(false);diagnostic('load-complete');
    if(changed||state.focus){$('preview-camera').value=changed?'overview':state.camera||'overview';camera($('preview-camera').value)}
    status((missing.length+(a.missing?.length||0))+' selections without preview geometry. '+(words.length?'Native stock matched. ':'Default manifest configuration. ')+'Width, kits, finishes and performance may not be visualized.');
  }catch(e){diagnostic('load-error',e.message);if(id===serial&&e.name!=='AbortError'){clear();status('3D unavailable: '+e.message+'. Import a local asset folder or retry the hosted library.')}}
}
async function source(next,files=null,auto=false){
  ++serial;clearTimeout(timer);viewer?.ctl?.abort();
  await queue.catch(()=>{});
  clear();resetCatalogue();cat=null;
  for(const u of urls)URL.revokeObjectURL(u);urls=[];
  base=next;local=files;automatic=auto;schedule();
}
window.addEventListener('garage-preview',e=>{latest=e.detail;schedule(200)});
$('preview-connect').onclick=async()=>{
  try{
    const value=$('preview-base').value.trim();
    if(!value||value===DEFAULT_ASSETS){try{sessionStorage.removeItem('garage-preview-base')}catch{};await source('',null,true);return}
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Use an authorized HTTPS asset folder');
    if(!u.pathname.endsWith('/'))u.pathname+='/';
    try{sessionStorage.setItem('garage-preview-base',u.href)}catch{}
    await source(u.href);
  }catch(e){status(e.message)}
};
$('preview-folder').onchange=async e=>{
  try{
    const files=[...e.target.files],manifest=files.find(f=>f.name==='manifest.json'&&f.webkitRelativePath.split('/').length===2);
    if(!manifest)throw Error('Choose the asset root folder containing manifest.json');
    const j=JSON.parse(await manifest.text());
    if(!String(j.format||'').startsWith('save-garage-web3d/'))throw Error('Unsupported manifest format');
    const map=new Map(files.map(f=>[f.webkitRelativePath.split('/').slice(1).join('/'),f]));
    const objects=new Map();
    const resolve=path=>{
      if(!objects.has(path)){const u=URL.createObjectURL(map.get(path)||new Blob([]));objects.set(path,u);urls.push(u)}
      return objects.get(path);
    };
    try{sessionStorage.removeItem('garage-preview-base')}catch{}
    await source(new URL('/__garage_local_assets__/',location.href).href,{manifest:j,resolve});
  }catch(e){status(e.message)}
};
$('preview-camera').onchange=e=>camera(e.target.value);
$('preview-in').onclick=()=>viewer?.zoom(.8);
$('preview-out').onclick=()=>viewer?.zoom(1.25);
$('preview-reset').onclick=()=>viewer?.reset();
try{const saved=sessionStorage.getItem('garage-preview-base');if(saved&&saved!==DEFAULT_ASSETS){$('preview-base').value=saved;base=saved;automatic=false}else $('preview-base').value=DEFAULT_ASSETS}catch{}
window.dispatchEvent(new Event('garage-preview-ready'));
