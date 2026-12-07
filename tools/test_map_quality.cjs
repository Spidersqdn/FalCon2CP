// Optional browser regression test; requires Playwright in the test environment.
// Run from the repo root: node tools/test_map_quality.cjs
// Uses synthetic native-resolution raster tiles; no network, map login, or real route data.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const fixture=`window.__tiles=[];window.__tileFail=false;window.pmtiles={FileSource:class{},PMTiles:class{
  async getHeader(){await new Promise(r=>setTimeout(r,40));return {minZoom:7,maxZoom:13,tileType:2}}
  async getZxy(z,x,y){window.__tiles.push([z,x,y]);if(window.__tileFail)throw new Error('fixture failure');
    if(z<7||z>13)return null;if(!window.__png){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
      g.fillStyle='#3ba56c';g.fillRect(0,0,256,256);g.fillStyle='#163c2a';for(let i=0;i<256;i+=8){g.fillRect(i,0,1,256);g.fillRect(0,i,256,1)}
      g.fillStyle='#fff';g.font='16px sans-serif';g.fillText('Native raster / ต้นฉบับ',8,24);
      window.__png=Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]),x=>x.charCodeAt(0)).buffer}
    return {data:window.__png}}
}};`;
const server=http.createServer((req,res)=>{let url=new URL(req.url,'http://localhost').pathname;
  if(url==='/config.js'){res.setHeader('Content-Type','application/javascript');return res.end(`window.CONFIG={PASS_HASH:'',MAP_URL:'http://127.0.0.1:${server.address().port}/fixture.pmtiles',MAPS:[{name:'Fixture',url:'http://127.0.0.1:${server.address().port}/fixture.pmtiles'}]};`)}
  if(url==='/lib/pmtiles.js'){res.setHeader('Content-Type','application/javascript');return res.end(fixture)}
  const file=path.join(root,url==='/'?'index.html':url);if(!file.startsWith(root)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
  const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const check=async(page,label,fn)=>{const value=await page.evaluate(fn);assert.equal(value,true,`${label}: ${JSON.stringify(value)}`);console.log('PASS',label)};
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{browser=await webkit.launch({headless:true});const context=await browser.newContext({viewport:{width:1180,height:820},deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.accept()});
  await page.route('**/*',r=>r.request().url().startsWith(`http://127.0.0.1:${server.address().port}/`)||/^(blob|data):/.test(r.request().url())?r.continue():r.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForTimeout(250);
  await page.evaluate(async()=>{pickMap(CONFIG.MAPS[0].url);await pmSrc.hdr;S.pts=[{type:'PZ',name:'ต้นทาง',lat:16.12,lon:103.55},{type:'LZ',name:'ปลายทาง',lat:16.15,lon:103.60}];S.alt=[];S.ui.prRot=false;S.ui.airports=false;
    if(pvOn)pvToggle();map.setView([16.13,103.58],10.25,{animate:false});await pmSrc.hdr;await tilesReady(base);draw();});
  await check(page,'retina screen requests sufficient source pixels',()=>base._tileZoom+base._detail===Math.min(13,Math.ceil(map.getZoom()+Math.log2(devicePixelRatio))));
  await page.evaluate(async()=>{window.__dprDescriptor=Object.getOwnPropertyDescriptor(window,'devicePixelRatio');Object.defineProperty(window,'devicePixelRatio',{value:1,configurable:true});map.invalidateSize();await tilesReady(base)});
  await check(page,'display-density change refreshes tiles without changing zoom',()=>base._tileZoom+base._detail===Math.ceil(map.getZoom()));
  await page.evaluate(async()=>{Object.defineProperty(window,'devicePixelRatio',__dprDescriptor);map.invalidateSize();await tilesReady(base)});
  await check(page,'sampler clamps min/max and preserves source coordinates',async()=>{for(const [z,d,min,max] of [[0,.25,0,3],[3.75,.2,6,12],[10.25,3.125,6,13],[18,3,6,12]]){
    const box=document.createElement('div');box.style.cssText='position:absolute;width:160px;height:160px';document.body.appendChild(box);const m=L.map(box,{zoomSnap:0,fadeAnimation:false,zoomAnimation:false}).setView([16,103],z),seen=[];
    const l=new HiRes({density:d,src:{min,max,get:async(z,x,y)=>{seen.push([z,x,y]);return URL.createObjectURL(new Blob([__png],{type:'image/png'}))}}}).addTo(m);
    try{await tilesReady(l);const level=Math.min(max,Math.max(min,Math.ceil(z+Math.log2(d)-1e-9))),pt=m.project(m.getCenter(),level).divideBy(256).floor();
      if(!seen.length||!seen.every(t=>t[0]===level)||!seen.some(t=>t[1]===pt.x&&t[2]===pt.y))return false}finally{m.remove();box.remove()}}return true});
  for(const pct of [25,100,400]){await page.evaluate(async pct=>{pvSet(pct);await tilesReady(base)},pct);
    await check(page,`paper ${pct}% uses display density`,()=>base._tileZoom+base._detail===Math.min(13,Math.max(7,Math.ceil(map.getZoom()+Math.log2(screenDensity())-1e-9))));}
  await page.evaluate(async()=>{if(pvOn)pvToggle();map.setView([16.13,103.58],17,{animate:false});await tilesReady(base)});
  await check(page,'overzoom stops at native archive level',()=>base._tileZoom+base._detail===13);
  await page.evaluate(async()=>{$('pP').value='A4';$('pS').value='250000';$('pF').value='100';$('pM').value='10';$('pO').value='p';__tiles=[];await previewPages('pdf')});
  await check(page,'A4 preview is lossless and uses native tiles',()=>!!PV&&PV.imgs.length===1&&PV.imgs[0].parts.every(p=>p.u.startsWith('data:image/png'))&&__tiles.length>0&&__tiles.every(p=>p[0]===13));
  await check(page,'captured map retains colored raster pixels',async()=>{const im=new Image();im.src=PV.imgs[0].parts[0].u;await im.decode();const c=document.createElement('canvas');c.width=c.height=20;const g=c.getContext('2d');g.drawImage(im,0,0,20,20);const p=g.getImageData(0,0,20,20).data;let green=0;for(let i=0;i<p.length;i+=4)if(p[i+1]>p[i]+10&&p[i+1]>p[i+2]+10)green++;return green>150});
  await check(page,'sliced captures preserve pixel positions at fractional density',async()=>{for(const [w,h] of [[9000,16],[16,9000],[795,1111]]){
    const el=document.createElement('div');el.style.cssText=`position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:linear-gradient(${w>h?'to right':'to bottom'},#f00,#00f)`;document.body.appendChild(el);
    try{const scale=w===795?3.125:1.125,full=await html2canvas(el,{scale,logging:false}),parts=await captureParts(el,scale),ref=full.getContext('2d');
      for(const p of parts.parts){const im=new Image();im.src=p.u;await im.decode();const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const g=cv.getContext('2d');g.drawImage(im,0,0);
        const x=Math.floor(im.width/2),y=Math.floor(im.height/2),a=g.getImageData(x,y,1,1).data,b=ref.getImageData(Math.round(p.x*parts.w)+x,Math.round(p.y*parts.h)+y,1,1).data;
        if(im.width!==Math.round(p.w*parts.w)||im.height!==Math.round(p.h*parts.h)||a.some((v,i)=>Math.abs(v-b[i])>1))return false;cv.width=cv.height=0}full.width=full.height=0;
    }finally{el.remove()}}return true});
  await page.evaluate(async()=>{pvClose();$('pP').value='A3';await previewPages('pdf')});
  await check(page,'native A3 splits large capture without losing resolution',async()=>{if(!PV||PV.imgs.length!==1||PV.imgs[0].parts.length<2)return false;
    const p=PV.imgs[0];let area=0;for(const t of p.parts){const im=new Image();im.src=t.u;await im.decode();if(im.width*im.height>CAP_PIXELS||im.width>CAP_SIDE||im.height>CAP_SIDE)return false;area+=t.w*t.h}return Math.abs(area-1)<1e-9&&p.w>=Math.floor(PV.c.pw*300/25.4)});
  await page.evaluate(async()=>{window.__parts=PV.imgs.map(p=>p.parts.map(t=>t.u));naAll(1);const Pdf=jspdf.jsPDF;jspdf.jsPDF=function(...a){const p=new Pdf(...a);p.save=()=>{window.__pdf=p.output();window.__pdfPages=p.getNumberOfPages()};return p};await pvPDF()});
  await check(page,'PDF preserves PNG tiles and arrow without JPEG recompression',()=>__pdfPages===1&&__pdf.includes('/FlateDecode')&&!__pdf.includes('/DCTDecode')&&PV.imgs.every((p,i)=>p.parts.every((t,j)=>t.u===__parts[i][j])));
  await page.evaluate(async()=>{window.print=()=>window.__printed=true;await pvPrint()});await page.waitForFunction(()=>window.__printed);
  await check(page,'print reuses original parts and overlays SVG arrow',()=>[...$('prt').querySelectorAll('img')].filter(i=>i.src.startsWith('data:image/png')).every((i,k)=>i.src===__parts[0][k])&&!!$('prt').querySelector('img[src^="data:image/svg+xml"]'));
  await page.evaluate(async()=>{document.body.classList.remove('prtmode');pvClose();$('pP').value='A4';$('pO').value='l';S.ui.prRot=true;await previewPages('pdf')});
  await check(page,'rotated landscape pages retain native sampling',()=>!!PV&&PV.c.land&&!!PV.c.rot&&PV.imgs[0].parts.every(p=>p.u.startsWith('data:image/png')));
  await page.evaluate(async()=>{pvClose();S.ui.prRot=false;map.setView([16.13,103.58],11,{animate:false});await openSlide()});
  await check(page,'SLIDE completes as a high-resolution PNG',async()=>{const b=await slBlob();return $('slC').dataset.ready==='1'&&$('slC').width===4800&&$('slC').height===2700&&b.type==='image/png'});
  await page.evaluate(async()=>{S.alt=[{type:'PZ',name:'ต้นทาง',lat:16.12,lon:103.55},{type:'CP1',name:'จุดสำรอง',lat:16.14,lon:103.56},{type:'LZ',name:'ปลายทาง',lat:16.15,lon:103.60}];draw();await openDraft();$('df_note').value='ทดสอบ';window.__files=[];dfSend=async f=>{window.__files=f};await draftOut('docx')});
  await check(page,'DOC PLAN Word previews 8 pages before save and embeds 4 lossless 4800px maps',async()=>{if(__files.length!==0||!DF_PV||DF_PV.pages.length!==8||$('dfp').style.display!=='flex')return false;await dfSavePreview();if(__files.length!==1)return false;const z=await JSZip.loadAsync(await __files[0].arrayBuffer());for(let i=1;i<=4;i++){const b=await z.file(`word/media/map${i}.png`).async('blob'),im=new Image();im.src=URL.createObjectURL(b);await im.decode();URL.revokeObjectURL(im.src);if(im.width!==4800||im.height!==2700)return false}return true});
  await page.evaluate(async()=>{dfClosePreview();window.__files=[];await draftOut('pdf')});
  await check(page,'DOC PLAN PDF previews 8 pages before save with no lossy JPEG',async()=>{if(__files.length!==0||!DF_PV||DF_PV.pages.length!==8)return false;await dfSavePreview();const t=new TextDecoder('latin1').decode(await __files[0].arrayBuffer());return t.includes('/Count 8')&&!t.includes('/DCTDecode')});
  await page.evaluate(async()=>{dfClosePreview();window.__files=[];await draftOut('png')});
  await check(page,'DOC PLAN PNG previews and saves all 8 A4 pages at 300 DPI',async()=>{if(__files.length!==0||!DF_PV||DF_PV.pages.length!==8)return false;await dfSavePreview();if(__files.length!==8)return false;for(const f of __files){const im=new Image();im.src=URL.createObjectURL(f);await im.decode();URL.revokeObjectURL(im.src);if(im.width<2480||im.height<3500)return false}dfClosePreview();return S.pts[0].name==='ต้นทาง'&&S.pts.at(-1).name==='ปลายทาง'});
  const previousDialogs=dialogs.length;await page.evaluate(async()=>{__tileFail=true;await previewPages('pdf')});
  assert.ok(dialogs.length>previousDialogs&&dialogs.at(-1).includes('โหลดแผนที่ไม่ครบ'),'Tile failure must be reported');console.log('PASS incomplete tiles block export');
  assert.deepEqual(errors,[]);assert.equal(previousDialogs,0,`Unexpected dialogs: ${dialogs}`);console.log('PASS no browser errors');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1});
