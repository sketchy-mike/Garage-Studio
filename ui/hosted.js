'use strict';
const out=document.getElementById('results');
const MAX=128*1024*1024;
let generation=0;
let queueBlocked=false;
function updateDecryptButtons(){for(const b of document.querySelectorAll('[data-decrypt]'))b.disabled=queueBlocked||b.dataset.busy==='1'||b.dataset.valid!=='1';}
function line(parent,tag,value){const el=document.createElement(tag);el.textContent=value;parent.append(el);return el}
async function inspect(file,decoded=false){
 if(file.size>MAX)throw Error('ZIP exceeds 128 MiB limit.');
 const b=new Uint8Array(await file.arrayBuffer()), d=new DataView(b.buffer);
 const u16=p=>d.getUint16(p,true),u32=p=>d.getUint32(p,true);
 let e=b.length-22;
 while(e>=Math.max(0,b.length-65557)&&!(u32(e)===0x06054b50&&e+22+u16(e+20)===b.length))e--;
 if(e<0||e<Math.max(0,b.length-65557))throw Error('Invalid ZIP directory.');
 const count=u16(e+10);let p=u32(e+16),total=0;
 if(u16(e+4)||u16(e+6)||u16(e+8)!==count||count>64||p+u32(e+12)>e)throw Error('Unsupported ZIP layout.');
 const entries=new Map(), decoder=new TextDecoder();
 for(let i=0;i<count;i++){
  if(p+46>e||u32(p)!==0x02014b50)throw Error('Invalid ZIP entry.');
  const flags=u16(p+8),method=u16(p+10),compressed=u32(p+20),size=u32(p+24),n=u16(p+28),x=u16(p+30),c=u16(p+32),offset=u32(p+42);
  if(p+46+n+x+c>e)throw Error('Truncated ZIP directory.');
  const name=decoder.decode(b.subarray(p+46,p+46+n));p+=46+n+x+c;
  if(!(decoded?name.length<=512&&name.replace(/\/$/,'').split('/').every(part=>/^[A-Za-z0-9_.() -]+$/.test(part)&&part!=='.'&&part!=='..'): /^[A-Za-z0-9_.() -]+$/.test(name)&&name!=='.'&&name!=='..')||entries.has(name)||flags&1||![0,8].includes(method))throw Error('Unsupported or duplicate ZIP entry.');
  total+=size;if(total>MAX||offset+30>e||u32(offset)!==0x04034b50)throw Error('Invalid or oversized ZIP.');
  const start=offset+30+u16(offset+26)+u16(offset+28);
  if(start+compressed>e)throw Error('Truncated ZIP data.');
  entries.set(name,{start,compressed,size,method});
 }
 async function read(name){
  const a=entries.get(name);if(!a)throw Error('Missing '+name);
  const raw=b.subarray(a.start,a.start+a.compressed);
  if(a.method===0){if(raw.length!==a.size)throw Error('Size mismatch');return raw}
  const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const result=new Uint8Array(a.size);let pos=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(pos+value.length>a.size)throw Error('Inflated size exceeds declared size');result.set(value,pos);pos+=value.length}}finally{await reader.cancel()}
  if(pos!==a.size)throw Error('Inflated size mismatch');return result;
 }
 const metadata=async n=>{if(!entries.has(n))return {};if(entries.get(n).size>65536)throw Error('Metadata too large');const v=JSON.parse(decoder.decode(await read(n)));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid metadata');return v};
 if(decoded)return {entries:Array.from(entries,([name,a])=>({name,size:a.size})),read};
 const hashes=await metadata('hashes.json'),sizes=await metadata('sizes.json');
 const rows=[];
 for(const [name,a] of entries){
  if(!name.startsWith('sdimg_'))continue;
  const expected=Object.hasOwn(hashes,name)?hashes[name]:null;
  const sizeOK=!Object.hasOwn(sizes,name)||sizes[name]===a.size;
  let status='No SHA-256 metadata';
  if(expected!==null){const digest=await crypto.subtle.digest('SHA-256',await read(name));const actual=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');status=actual===expected&&sizeOK?'Verified':'Integrity mismatch'}
  else if(!sizeOK)status='Size mismatch';
  rows.push({name,size:a.size,status,story:/^sdimg_SAVEDATASARC\d{4}$/.test(name)});
 }
 return {rows,read,hashes,missing:[...new Set([...Object.keys(hashes),...Object.keys(sizes)])].filter(n=>!entries.has(n))};
}
document.getElementById('files').addEventListener('change',async e=>{
 const run=++generation,files=Array.from(e.target.files);out.replaceChildren();
 for(const f of files){
  const panel=document.createElement('div');out.append(panel);line(panel,'h3',f.name);
  if(!/\.zip$/i.test(f.name)){line(panel,'p',(f.size/1048576).toFixed(2)+' MiB — selected only');continue}
  const status=line(panel,'p','Inspecting ZIP and checking hashes…');
  try{const {rows,missing,read,hashes}=await inspect(f);if(run!==generation)return;status.textContent=rows.filter(r=>r.story).length+' story save images found. '+rows.filter(r=>r.status==='Verified').length+' files verified against supplied metadata.';
   const list=document.createElement('ul');panel.append(list);for(const r of rows)line(list,'li',r.name+' · '+(r.size/1048576).toFixed(2)+' MiB · '+r.status);
   if(missing.length)line(panel,'p','Missing metadata-listed files: '+missing.join(', '));
   if(rows.some(r=>r.story)){const label=line(panel,'label','Select story save for future editing: ');const select=document.createElement('select');label.append(select);for(const r of rows.filter(r=>r.story)){const opt=line(select,'option',r.name+' — '+r.status);opt.value=r.name;opt.disabled=r.status!=='Verified'}const btn=line(panel,'button','Decrypt selected save');btn.dataset.decrypt='1';btn.dataset.valid=rows.some(r=>r.story&&r.status==='Verified')?'1':'0';updateDecryptButtons();const msg=line(panel,'p','');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function statusRequest(){const res=await fetch('/api/hosted/decrypt',{cache:'no-store',signal:AbortSignal.timeout(25000)});if(!res.ok)throw Error('HTTP '+res.status);return res.json()}
btn.addEventListener('click',async()=>{
 if(!confirm('Send the selected encrypted save to the private Render server and GarlicSaves for decryption?'))return;
 if(queueBlocked)return;
 btn.dataset.busy='1';updateDecryptButtons();
 try{
 const before=await statusRequest();
 if(before.status==='running')throw Error('A job is already running. Do not submit another save.');
 const id=crypto.randomUUID().replaceAll('-',''),name=select.value,data=await read(name);
 msg.textContent='Uploading selected save…';
 let accepted=false;
 try{const response=await fetch('/api/hosted/decrypt',{method:'POST',headers:{'X-Garage-Studio':'1','X-Job-ID':id,'X-Save-Name':name,'X-Save-SHA256':hashes[name],'Content-Type':'application/octet-stream'},body:data,signal:AbortSignal.timeout(90000)});if(!response.ok){msg.textContent='Upload rejected: HTTP '+response.status;return}accepted=true}catch(e){msg.textContent='Upload response lost. Checking existing job; not resubmitting.'}
 const deadline=Date.now()+35*60000;let misses=0;
 while(Date.now()<deadline){
 await sleep(Math.min(30000,5000*(misses+1)));
 let job;try{job=await statusRequest();misses=0}catch(e){misses++;msg.textContent='Connection interrupted. Reconnecting ('+misses+')…';continue}
 if(job.boot!==before.boot)throw Error('Server restarted. Job status lost; reconnect GarlicSaves. No automatic resubmission.');
 if(job.id!==id){if(!accepted)throw Error('Upload not confirmed. No automatic resubmission.');throw Error('Job no longer available.')}
 if(job.status==='running'){msg.textContent=job.phase==='limited'?'GarlicSaves rate limit: waiting before retry ('+Math.max(0,Math.ceil((job.retryAt||0)-Date.now()/1000))+' s)…':'Decryption: '+(job.phase||'processing')+'…';continue}
 if(job.status==='done'){msg.textContent='Decryption successful. Temporary files removed.';for(const f of job.files)line(panel,'p',f.name+' · '+f.size+' bytes');return}
 throw Error(job.error||job.status)
 }
 throw Error('Monitoring timed out. Check server logs before retrying.');
 }catch(e){msg.textContent='Decryption: '+e.message}finally{btn.dataset.busy='0';updateDecryptButtons()}
})}
   line(panel,'p','ZIP inspection is local. Decryption requires explicit approval; no save edits are enabled.');
  }catch(err){status.textContent='Cannot inspect ZIP: '+err.message}
 }
});
const authButton=document.getElementById('garlic-signin'),authStatus=document.getElementById('garlic-status');
let authorizationTab=null;
async function auth(post=false){
 try{
 const r=await fetch('/api/hosted/auth',{method:post?'POST':'GET',headers:post?{'X-Garage-Studio':'1'}:{},cache:'no-store'});
 if(!r.ok)throw Error('HTTP '+r.status);
 const a=await r.json();authStatus.replaceChildren();
 authButton.disabled=['starting','waiting','connected'].includes(a.status);
 if(a.status==='waiting'){line(authStatus,'p','Enter this code on GarlicSaves: '+a.code);const link=line(authStatus,'a','Open GarlicSaves');link.href=a.link;link.target='_blank';link.rel='noopener noreferrer';if(authorizationTab&&!authorizationTab.closed){const u=new URL(a.link);if(u.protocol==='https:'&&u.hostname==='garlicsaves.com'&&!u.username&&!u.password){authorizationTab.location.replace(u.href);authorizationTab=null}}}
 else {if(!['starting','waiting'].includes(a.status)&&authorizationTab){if(!authorizationTab.closed)authorizationTab.close();authorizationTab=null;}line(authStatus,'p',({idle:'Not connected',starting:'Requesting device code…',connected:'GarlicSaves connected for this server session.',error:'Sign-in failed or expired. Try again.',retry_later:'Wait 30 seconds before retrying.'})[a.status]||a.status);}
 }catch(e){authStatus.textContent='Connection unavailable: '+e.message;authButton.disabled=false}
}
authButton.addEventListener('click',()=>{authorizationTab=window.open('about:blank','_blank');if(authorizationTab){authorizationTab.opener=null;authorizationTab.document.title='GarlicSaves authorization';authorizationTab.document.body.textContent='Preparing GarlicSaves authorization. Please wait…';}auth(true)});auth();setInterval(()=>auth(),5000);

document.getElementById('decoded-files').addEventListener('change',async e=>{const out=document.getElementById('decoded-results');out.replaceChildren();const f=e.target.files[0];if(!f)return;const status=line(out,'p','Inspecting decrypted ZIP locally…');try{const {entries}=await inspect(f,true);status.textContent=entries.length+' ZIP entries found. Contents are not yet validated as GTA VI save data.';const list=document.createElement('ul');out.append(list);for(const entry of entries)line(list,'li',entry.name+' · '+entry.size+' bytes');}catch(err){status.textContent='Cannot inspect decrypted ZIP: '+err.message}});

let checkingQueue=false;
async function checkQueue(){if(checkingQueue||document.hidden)return;checkingQueue=true;const panel=document.getElementById('queue-status');try{const r=await fetch('/api/hosted/stats',{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Unavailable');const a=await r.json();queueBlocked=a.ok&&(a.closed===true||a.cooldown===true||a.workers===0);panel.replaceChildren();line(panel,'strong',!a.ok?'Queue status unavailable':a.workers===0?'No workers online':queueBlocked?'Free queue closed':a.closed===false?'Free queue open':'Queue status unknown');if(a.ok){line(panel,'p','Queued jobs: '+(a.queued??'Unknown')+' · Workers online: '+(a.workers??'Unknown'));if(a.freeQueued!=null)line(panel,'p','Free jobs waiting: '+a.freeQueued);if(queueBlocked&&a.reopenIn!=null)line(panel,'p','Estimated reopening: '+(a.reopenIn>(a.age||0)?(a.reopenIn-(a.age||0))+' seconds from now':'Unknown'));line(panel,'small','Last checked: '+new Date(Date.now()-(a.age||0)*1000).toLocaleTimeString());}}catch(e){queueBlocked=false;panel.textContent='Queue status unavailable. Check the official stats page.'}finally{checkingQueue=false;updateDecryptButtons()}}
checkQueue();setInterval(checkQueue,30000);document.addEventListener('visibilitychange',checkQueue);
