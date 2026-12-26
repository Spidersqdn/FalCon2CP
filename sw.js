// Offline cache: app files + map tiles (OSM tiles and PMTiles byte ranges) viewed while online.
// Bump APP when sw.js changes. App files are always revalidated with the server, so index.html changes
// reach installed (home-screen) apps without a bump; the page also checks for a new version on resume.
const APP='app-v19',TILES='tiles';
const SHELL=['./','index.html','config.js','lib/leaflet.js','lib/leaflet.css','lib/pmtiles.js','lib/jszip.min.js','lib/html2canvas.min.js','lib/jspdf.umd.min.js','icon.svg','icons/slide-bg.jpg','icon-192.png','icon-512.png','manifest.webmanifest','lib/fonts/sarabun-400-thai.woff2','lib/fonts/sarabun-400-latin.woff2','lib/fonts/sarabun-700-thai.woff2','lib/fonts/sarabun-700-latin.woff2'];
// The "keep maps offline" setting is also stored in the app cache: the browser stops an idle worker and restarts it
// with fresh variables, which used to turn caching back on after the user had switched it off.
let offline=true,offP=null;
const OFFKEY='__offline',offGet=()=>offP||(offP=caches.open(APP).then(c=>c.match(OFFKEY)).then(r=>r?r.text():'1').then(t=>offline=t!=='0').catch(()=>offline));
self.addEventListener('install',e=>{e.waitUntil(caches.open(APP).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==APP&&n!==TILES).map(n=>caches.delete(n)))).then(()=>self.clients.claim()))});
self.addEventListener('message',e=>{if(e.data&&'offline' in e.data){offline=!!e.data.offline;offP=Promise.resolve(offline);
  e.waitUntil(caches.open(APP).then(c=>c.put(OFFKEY,new Response(offline?'1':'0'))).catch(()=>{}))}});
const isOSM=u=>/(^|\.)tile\.openstreetmap\.org$/.test(u.hostname)||(u.hostname==='server.arcgisonline.com'&&u.pathname.includes('/World_Imagery/'))||(u.hostname==='s3.amazonaws.com'&&u.pathname.startsWith('/elevation-tiles-prod/'));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
  const range=r.headers.get('range');
  if(range&&/\.pmtiles$/i.test(u.pathname))return e.respondWith(rangeFetch(r,range,e));
  if(/\.pmtiles$/i.test(u.pathname))return;
  if(isOSM(u))return e.respondWith(tileFetch(r,e));
  if(u.origin===location.origin)return e.respondWith(appFetch(r,e));
});
// app files: network first with timeout, revalidated with the server (bypasses the 10-min browser HTTP cache), cache fallback
async function appFetch(r,e){const c=await caches.open(APP);
  const ac=typeof AbortController==='function'?new AbortController():null,tm=ac?setTimeout(()=>ac.abort(),6000):0;
  try{const res=await fetch(r.url,{cache:'no-cache',credentials:'same-origin',signal:ac?.signal});
    if(res.ok){const k=new URL(r.url);k.search='';const cp=res.clone();e.waitUntil(c.put(k.href,cp).catch(()=>{}));return res}
    if(res.status>=500){const hit=(await c.match(r,{ignoreSearch:true}))||(r.mode==='navigate'&&await c.match('./'));if(hit)return hit}
    return res}
  catch(err){return (await c.match(r,{ignoreSearch:true}))||(r.mode==='navigate'&&await c.match('./'))||Response.error()}
  finally{if(tm)clearTimeout(tm)}}
// OSM tiles: cache first
async function tileFetch(r,e){const c=await caches.open(TILES),hit=await c.match(r.url);if(hit)return hit;
  const res=await fetch(r.url,{mode:'cors'});if(res.ok&&await offGet()){const cp=res.clone();e.waitUntil(c.put(r.url,cp).catch(()=>{}))}return res}
// PMTiles: store each byte range as its own entry; 206 cannot be cached directly.
// pmtiles.js asks with cache:'reload' after an ETag mismatch (file replaced on the server): skip the cache then and
// drop the old file's ranges, otherwise the stale header is served forever and the map never loads.
const rkey=(u,range)=>u+(u.includes('?')?'&':'?')+'__range='+encodeURIComponent(range);
const purging=new Map();
async function rangeFetch(r,range,e){const c=await caches.open(TILES),key=rkey(r.url,range),fresh=r.cache==='reload'||r.cache==='no-store';
  const hit=fresh?null:await c.match(key);
  if(hit)return new Response(await hit.blob(),{status:206,headers:new Headers(hit.headers)});
  let res;
  try{res=await fetch(r)}catch(err){
    // Identical legacy map bytes were moved to the new host. Keep previous offline
    // ranges available when disconnected; never substitute them for a forced reload.
    const m=/^https:\/\/spidersqdn\.github\.io\/FalCon2CP\/maps\/(map(?:250|500)k\.pmtiles)$/.exec(r.url);
    if(!fresh&&m){const old=await c.match(rkey('https://spidersqdn.github.io/DataBase/FalCon2CP/'+m[1],range));if(old)return new Response(await old.blob(),{status:206,headers:new Headers(old.headers)})}
    throw err;
  }
  if(res.status===206){const et=res.headers.get('etag');
    const cp=res.clone();
    e.waitUntil((async()=>{
      try{
        if(fresh&&et)await purge(c,r.url,et);
        if(await offGet()){const b=await cp.blob(),h=new Headers();
          ['content-range','content-type','etag','content-length'].forEach(k=>{const v=res.headers.get(k);if(v)h.set(k,v)});
          await c.put(key,new Response(b,{status:200,headers:h}))}
      }catch(err){}
    })())}
  return res}
function purge(c,url,et){const k=url+'|'+et;if(purging.has(k))return purging.get(k);
  const p=rkey(url,''),job=(async()=>{const ks=(await c.keys()).filter(q=>q.url.startsWith(p));
    await Promise.all(ks.map(async q=>{const m=await c.match(q);if(m&&m.headers.get('etag')!==et)await c.delete(q)}))})()
    .catch(()=>{}).finally(()=>purging.delete(k));
  purging.set(k,job);return job}
