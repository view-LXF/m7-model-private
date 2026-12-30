// Node >=18. CommonJS for compatibility with established Playwright/Node installations.
// Run: node qa/neutral-viewer.cjs /path/to/Studio-69/index.html [--baseline]
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os=require('node:os');
const path = require('node:path'), { pathToFileURL } = require('node:url'), http = require('node:http');
const {gzipSync} = require('node:zlib'), { chromium } = require('playwright-core');

function spheres() {
  const p=[], n=[], ix=[], lat=24, lon=40;
  for(let j=0;j<=lat;j++) for(let i=0;i<=lon;i++) {
    const theta=j*Math.PI/lat, phi=2*Math.PI*i/lon;
    const v=[Math.sin(theta)*Math.cos(phi),Math.cos(theta),Math.sin(theta)*Math.sin(phi)];
    n.push(...v); p.push(...v.map(x=>x*.85));
  }
  for(let j=0;j<lat;j++) for(let i=0;i<lon;i++){
    const a=j*(lon+1)+i,b=a+lon+1; ix.push(a,a+1,b,a+1,b+1,b);
  }
  const views=[], parts=[], accessors=[];
  const add=(array, type, count, componentType, extras={})=>{
    let raw=Buffer.from(array.buffer), offset=parts.reduce((acc,b)=>acc+b.length,0);
    views.push({buffer:0,byteOffset:offset,byteLength:raw.length}); parts.push(raw,Buffer.alloc((-raw.length)&3));
    accessors.push({bufferView:views.length-1,componentType,type,count,...extras});
    return accessors.length-1;
  };
  const pos=add(new Float32Array(p),'VEC3',p.length/3,5126,{min:[-.85,-.85,-.85],max:[.85,.85,.85]});
  const norm=add(new Float32Array(n),'VEC3',p.length/3,5126), idx=add(new Uint16Array(ix),'SCALAR',ix.length,5123);
  const wide=process.argv.includes('--wide'); const dark=process.argv.includes('--dark');const surf=dark?[[.025,.025,.025,0,.78],[.09,.09,.09,1,.2],[.032,.034,.039,.08,.38]]:[[.18,.18,.18,0,.78],[.45,.45,.45,1,.2],[.22,.24,.28,.08,.38]];
  const materials=surf.map(([r,g,b,m,q],i)=>({name:'Swatch '+i,pbrMetallicRoughness:{baseColorFactor:[r,g,b,1],metallicFactor:m,roughnessFactor:q}}));
  const count=wide?7:3, nodes=Array.from({length:count},(_,i)=>({mesh:i%3,translation:[(i-(count-1)/2)*(wide?2.2:2),0,0]}));
  const binary=Buffer.concat(parts); const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:Array.from({length:count},(_,i)=>i)}],
     nodes,
     meshes:materials.map((_,i)=>({primitives:[{attributes:{POSITION:pos,NORMAL:norm},indices:idx,material:i}]})),
     materials,buffers:[{byteLength:binary.length}],bufferViews:views,accessors};
  const json=Buffer.from(JSON.stringify(doc)), jsonSize=(json.length+3)&~3, total=28+jsonSize+binary.length;
  const out=Buffer.alloc(total); out.write('glTF');out.writeUInt32LE(2,4);out.writeUInt32LE(total,8);out.writeUInt32LE(jsonSize,12);out.write('JSON',16);
  out.fill(32,20,20+jsonSize);json.copy(out,20); const b=20+jsonSize; out.writeUInt32LE(binary.length,b);out.write('BIN\0',b+4); binary.copy(out,b+8);return {out,tris:ix.length};
}
function makeFixture(root, html) {
  const {out,tris}=spheres(), rows=[], dataDir=path.join(root,'data');fs.mkdirSync(dataDir);
  const icon='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="gray"/></svg>');
  const plate='<svg xmlns="http://www.w3.org/2000/svg" width="7680" height="256" viewBox="0 0 7680 256"><rect width="7680" height="256" fill="#777"/></svg>';
  fs.writeFileSync(path.join(root,'gray.svg'),plate);
  for(const id of ['01','02','03']) {
    rows.push({id,name:'Material swatches '+id,cat:'Calibration',file:'swatches.glb',bytes:out.length,tris,finishes:3,maps:[],photo:'gray.svg',thumb:icon});
    fs.writeFileSync(path.join(dataDir,id+'.js'),'registerMesh('+JSON.stringify(id)+','+JSON.stringify(gzipSync(out).toString('base64'))+');');
  }
  const template=fs.readFileSync(html,'utf8'),re=/(<script[^>]*\bid=["']catalog["'][^>]*>)[\s\S]*?(<\/script>)/i;
  assert(re.test(template),'no embedded testable catalog');
  // Change catalog metadata only. The unmodified production renderer, boot code, DOM and styles run.
  fs.writeFileSync(path.join(root,'index.html'),template.replace(re,(_,head,tail)=>head+JSON.stringify(rows)+tail));
}
async function startServer(dir) {
  const s=http.createServer((req,res)=>{const key=new URL(req.url,'http://localhost').pathname;
    if(!/^\/(index\.html|gray\.svg|data\/0[123]\.js)$/.test(key)) {res.writeHead(404).end();return;}
    const type=key.endsWith('html')?'text/html':key.endsWith('svg')?'image/svg+xml':'application/javascript';
    res.writeHead(200,{'content-type':type+'; charset=utf-8'});fs.createReadStream(path.join(dir,key.slice(1))).pipe(res);
  });
  await new Promise((r,j)=>s.once('error',j).listen(0,'127.0.0.1',r));return s;
}
const median=a=>{const b=a.slice().sort((x,y)=>x-y);return (b[(b.length-1)>>1]+b[b.length>>1])/2;};
async function sample(page) {
  // Read the genuine WebGL canvas on the frame triggered by the public exposure input.
  // This works with preserveDrawingBuffer:false; readback is excluded from timing.
  return page.evaluate(async()=>{
    const c=document.querySelector('#view'), power=document.querySelector('#lightPower');
    power.dispatchEvent(new Event('input',{bubbles:true}));
    return new Promise(resolve=>requestAnimationFrame(()=>{
      const t=document.createElement('canvas');t.width=192;t.height=120;
      const ctx=t.getContext('2d',{willReadFrequently:true});ctx.drawImage(c,0,0,t.width,t.height);
      const data=ctx.getImageData(0,0,t.width,t.height).data,lum=[], hist=Array(32).fill(0);
      let hash=2166136261,clips=0;
      for(let i=0;i<data.length;i+=4) {
        // Ignore antialiasing / ground shadows; compare only opaque swatches.
        if(data[i+3]<249)continue;
        const v=Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);lum.push(v);hist[v>>3]++;
        hash=Math.imul(hash^data[i],16777619); hash=Math.imul(hash^data[i+1],16777619);hash=Math.imul(hash^data[i+2],16777619);
        if(Math.min(data[i],data[i+1],data[i+2])>=250)clips++;
      }
      lum.sort((a,b)=>a-b);
      const q=p=>lum[Math.min(lum.length-1,Math.floor(p*lum.length))];
      resolve({hist,pixels:lum.length,p10:q(.10),p50:q(.50),p90:q(.90),clipPct:Math.round(10000*clips/Math.max(1,lum.length))/100,hash:(hash>>>0).toString(16)});
    }));
  });
}
async function framing(page) {
  return page.evaluate(async()=>{
    const c=document.querySelector('#view'),power=document.querySelector('#lightPower');
    power.dispatchEvent(new Event('input',{bubbles:true}));
    return new Promise(resolve=>requestAnimationFrame(()=>{
      const t=document.createElement('canvas');t.width=512;t.height=384;
      const ctx=t.getContext('2d',{willReadFrequently:true});ctx.drawImage(c,0,0,t.width,t.height);
      const a=ctx.getImageData(0,0,t.width,t.height).data;
      const columns=Array(t.width).fill(0);let loX=t.width,loY=t.height,hiX=-1,hiY=-1,opaque=0;
      for(let i=0;i<a.length;i+=4){
        if(a[i+3]<249)continue;
        const x=(i/4)%t.width,y=Math.floor(i/4/t.width);columns[x]++;opaque++;
        loX=Math.min(loX,x);loY=Math.min(loY,y);hiX=Math.max(hiX,x);hiY=Math.max(hiY,y);
      }
      const groups=columns.reduce((count,v,i)=>count+(v>0&&(i===0||columns[i-1]===0)?1:0),0);
      const canvas=c.getBoundingClientRect(),stage=document.querySelector('#stage').getBoundingClientRect();
      const top=Math.max(canvas.top,stage.top,document.querySelector('header').getBoundingClientRect().bottom);
      const bottom=Math.min(canvas.bottom,stage.bottom,document.querySelector('footer').getBoundingClientRect().top);
      const left=Math.max(canvas.left,stage.left,0),right=Math.min(canvas.right,stage.right,document.documentElement.clientWidth);
      const x0=canvas.left+loX/t.width*canvas.width,x1=canvas.left+(hiX+1)/t.width*canvas.width;
      const y0=canvas.top+loY/t.height*canvas.height,y1=canvas.top+(hiY+1)/t.height*canvas.height;
      const margins=[x0-left,right-x1,y0-top,bottom-y1].map(v=>Math.floor(v*10)/10);
      resolve({opaque,groups,margins,visualWidth:Math.round(right-left),visualHeight:Math.round(bottom-top)});
    }));
  });
}
async function run() {
  const input=path.resolve(process.argv[2]||'Studio-69/index.html'), baseline=process.argv.includes('--baseline');
  const gallery=process.argv.includes('--gallery'), galleryEntry=process.argv.includes('--gallery-entry');
  const compare=process.argv.find(v=>v.startsWith('--compare='))?.slice(10);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-neutral-'));let browser,server;
  try {
    makeFixture(root,input);server=await startServer(root);
    const httpUrl='http://127.0.0.1:'+server.address().port+'/index.html', fileUrl=pathToFileURL(path.join(root,'index.html')).href;
    const launch=process.env.BROWSER_EXE?{executablePath:process.env.BROWSER_EXE}:{channel:process.env.BROWSER_CHANNEL||'msedge'};
    browser=await chromium.launch({...launch,headless:true});
    const report={browser:browser.version(),baseline,runs:[]};
    for(const mobile of [false,true]){
      const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:800},deviceScaleFactor:mobile?2.75:1.5,hasTouch:mobile,isMobile:mobile});
      try{
        await ctx.addInitScript(mem=>Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>mem}),mobile?4:8);
        const page=await ctx.newPage(),errors=[],external=[];let failNext=false;
        page.setDefaultTimeout(12000);
        page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(/shader error|validate_status false/i.test(m.text()))errors.push(m.text())});
        await ctx.route(/^https?:\/\//,route=>{
          const u=new URL(route.request().url());
          if(u.origin!==new URL(httpUrl).origin || !mobile){external.push(u.href);return route.abort();}
          if(failNext&&u.pathname==='/data/03.js'){failNext=false;return route.fulfill({status:404,contentType:'application/javascript',body:''});}
          return route.continue();
        });
        if(!mobile)await ctx.setOffline(true);
        let t=performance.now(); await page.goto((mobile?httpUrl:fileUrl)+(galleryEntry?'?look=gallery':''));
        const ready=id=>page.waitForFunction(i=>document.querySelector('#view').dataset.ready===i,id,{timeout:25000});
        await ready('01'); const first=Math.round(performance.now()-t);
        const act=id=>page.evaluate(id=>document.getElementById(id).click(),id);
        const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const set=(id,value)=>page.selectOption('#'+id,value,{force:true});
        const panel=async()=>{if(await page.locator('#lightPanel').isHidden())await page.locator('#lighting').click();};
        const layout=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
          bufferScale:Number((document.getElementById('view').width/document.getElementById('view').clientWidth).toFixed(2)),buf:[document.getElementById('view').width,document.getElementById('view').height]}));
        assert(layout.scroll<=layout.client,'document overflows horizontally');if(mobile)assert(layout.bufferScale<=1.56,'memory-constrained DPR cap regression');
        await panel();const hasLook=(await page.locator('#studioLook').count())===1;
        assert(baseline||hasLook,'new lighting preset selector absent');
        let appearance={}, images={},still4k=null,captureBackdropDelta=null;
        if(hasLook)assert.equal(await page.locator('#studioLook').inputValue(),galleryEntry?'gallery':'photo');
        const presets=hasLook?(gallery?['photo','classic','gallery']:['photo','classic']):['baseline'];
        for(const preset of presets){
          await set('pass','0'); if(hasLook)await set('studioLook',preset);
          await set('pass','0');await frame();const beauty=await sample(page);
          if(compare&&hasLook&&!mobile){
            await act('lightClose');await frame();
            const clip=await page.evaluate(()=>{
              const stage=document.querySelector('#stage').getBoundingClientRect(),h=document.querySelector('header').getBoundingClientRect().bottom,f=document.querySelector('footer').getBoundingClientRect().top;
              const top=Math.max(stage.top,h+15),bottom=Math.min(stage.bottom,f-15);
              return {x:stage.left+8,y:top,width:stage.width-16,height:bottom-top};
            });
            images[preset]=(await page.screenshot({clip,scale:'css'})).toString('base64');
            await panel();
          }
          await set('pass','1');await frame();const baseColor=await sample(page);
          assert(beauty.pixels>128&&beauty.p90>beauty.p10,'empty/flat render');assert(baseColor.pixels>128);
          let framingInfo=null;
          if(process.argv.includes('--wide')){
            await set('pass','0');await act('lightClose');await frame();
            await page.waitForTimeout(500); // settle optional camera transitions
            framingInfo=await framing(page);
            if(process.argv.includes('--strict-frame')&&(preset==='photo'||preset==='gallery')){
              const minX=Math.max(12,framingInfo.visualWidth*.05);
              assert(framingInfo.opaque>128&&framingInfo.groups===7,'calibration row incomplete');
              assert(framingInfo.margins[0]>=minX&&framingInfo.margins[1]>=minX&&framingInfo.margins[2]>=12&&framingInfo.margins[3]>=12,'calibration row threatens overlay or viewport edge: '+JSON.stringify(framingInfo));
            }
            await panel();
          }
          appearance[preset]={beauty,baseColor,framing:framingInfo};
        }
        if(hasLook){
          assert.notEqual(appearance.photo.beauty.hash,appearance.classic.beauty.hash,'beauty modes are identical');
          const a=appearance.photo.baseColor,b=appearance.classic.baseColor;
          // Different CSS authoring can shift a swatch edge on mobile. Compare the sampled
          // luminance distribution with a <1% allowance, rather than requiring identical outlines.
          const distance=a.hist.reduce((acc,f,k)=>acc+Math.abs(f/a.pixels-b.hist[k]/b.pixels),0)*.5;
          if(!process.argv.includes('--wide'))assert(distance<.01,'lighting preset unexpectedly changes base-color inspection');
          await set('pass','0'); await set('studioLook','photo');
        }
        if(gallery&&process.argv.includes('--wide')){
          await set('pass','0'); await set('studioLook','gallery');
          await act('lightClose');await frame();await page.waitForTimeout(500);
          if(!mobile){
            await page.setViewportSize({width:390,height:844});await page.waitForTimeout(550);
            const f=await framing(page);
            assert(f.groups===7&&f.margins[0]>=12&&f.margins[1]>=12&&f.margins[2]>=12&&f.margins[3]>=12,'gallery after dynamic resize clips: '+JSON.stringify(f));
            layout.resize390=f;await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(550);
            const back=await framing(page);assert(back.groups===7&&back.margins[0]>=12&&back.margins[1]>=12,'gallery resize restore failed');
            layout.resizeRestore=back;
          }
          await panel();await set('studioLook','photo');
        }
        for(const val of ['1','2','3','4','5','0']){await set('pass',val);assert.equal(await page.locator('#probe').isVisible(),val!=='0');if(hasLook)assert.equal(await page.locator('#studioLook').isDisabled(),val!=='0');}
        await act('wire');assert.equal(await page.locator('#wire').getAttribute('aria-pressed'),'true');await act('wire');
        await act('lightClose');
        if(!mobile&&process.argv.includes('--still4k')){
          // Test only a JPEG screenshot of the three neutral test spheres, never an asset export.
          if(gallery){await panel();await set('studioLook','gallery');await act('lightClose');await frame();await page.waitForTimeout(500);}
          const screenshot=gallery?(await page.locator('#stage').screenshot({scale:'css'})).toString('base64'):null;
          await act('cameraTop');await page.locator('#cameraDialog input[value="3840"]').check();
          const [snap]=await Promise.all([page.waitForEvent('download',{timeout:45000}),act('shotSave')]);
          const jpeg=path.join(root,'swatch-test.jpg');await snap.saveAs(jpeg);
          still4k=await page.evaluate(async encoded=>{
            const data=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),img=await createImageBitmap(new Blob([data],{type:'image/jpeg'}));
            const size=[img.width,img.height];img.close();return size;
          },fs.readFileSync(jpeg).toString('base64'));
          assert.equal(Math.max(...still4k),3840);assert(Math.min(...still4k)>0);
          if(gallery){
            captureBackdropDelta=await page.evaluate(async ({screen,jpeg})=>{
              const sample=async(str,type)=>{
                const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(str),c=>c.charCodeAt(0))],{type}));
                const t=document.createElement('canvas');t.width=200;t.height=160;const c=t.getContext('2d',{willReadFrequently:true});
                c.drawImage(bitmap,0,0,t.width,t.height);bitmap.close();
                // Sample blank areas away from the swatches and UI overlays.
                return [[.12,.24],[.88,.24],[.12,.72],[.88,.72]].map(([x,y])=>Array.from(c.getImageData(x*t.width,y*t.height,1,1).data).slice(0,3));
              };
              const a=await sample(screen,'image/png'),b=await sample(jpeg,'image/jpeg');
              return {screen:a,jpeg:b,maxDelta:Math.max(...a.map((p,i)=>Math.max(...p.map((v,j)=>Math.abs(v-b[i][j])))))};
            },{screen:screenshot,jpeg:fs.readFileSync(jpeg).toString('base64')});
            assert(captureBackdropDelta.maxDelta<=12,'gallery screenshot background mismatch: '+JSON.stringify(captureBackdropDelta));
            await panel();await set('studioLook','photo');await act('lightClose');
          }
          assert.equal(await page.locator('#view').getAttribute('data-ready'),'01');
        }
        await act('theme');assert.equal(await page.locator('body').evaluate(b=>b.classList.contains('day')),true);await act('theme');
        await act('stillMode');await page.waitForFunction(()=>document.querySelector('#photo').dataset.ready==='01');await act('meshMode');await ready('01');
        const times=[];for(let j=0;j<4;j++){t=performance.now();await act(j%2?'prev':'next');await ready(j%2?'01':'02');times.push(Math.round(performance.now()-t));}
        if(mobile){
          failNext=true;await act('prev');await page.waitForFunction(()=>!document.querySelector('#status').hidden&&!document.querySelector('#view').dataset.ready&&document.querySelector('#status').textContent.includes('WebGL'));
          await act('meshMode');await ready('03'); // failed request must not poison in-flight cache.
        }
        // Issue two switch intents in one renderer turn; the last must win.
        await page.evaluate(()=>{document.querySelector('#next').click();document.querySelector('#prev').click()});await ready(mobile?'03':'01');await frame();
        assert.equal(await page.locator('#view').getAttribute('data-ready'),mobile?'03':'01');
        if(mobile)await page.locator('#menuBtn').click();
        await page.locator('#find').fill('not a test swatch');
        assert.equal(await page.locator('#list .entry').count(),0);
        await page.locator('#find').fill('Material swatches 02');await ready('02');
        assert.equal(await page.locator('#list .entry').count(),1);
        await page.locator('#find').fill('');assert.equal(await page.locator('#list .entry').count(),3);
        if(mobile)await act('close');
        assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
        if(images.photo&&images.classic){
          const board=await ctx.newPage();await board.setViewportSize({width:1200,height:950});
          await board.setContent('<meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#11151a;color:#f1f4f8;font:16px system-ui}main{width:1200px;padding:28px}h1{font-size:26px;margin:0}p{margin:6px 0 22px;color:#acb9c4}.pair{display:flex;gap:14px}section{min-width:0;flex:1}h2{font-size:18px;margin:0 0 8px}img{display:block;width:100%;height:auto;border:1px solid #39454e}</style><main><h1>同一组三维材质球 · 灯光对比</h1><p>同一视角、相同材质及曝光滑杆；截图直接取自 Studio 查看器。</p><div class="pair"><section><h2>经典棚灯</h2><img src="data:image/png;base64,'+images.classic+'"></section><section><h2>'+ (gallery?'展厅':'摄影棚') +'</h2><img src="data:image/png;base64,'+(gallery?images.gallery:images.photo)+'"></section></div></main>');
          await board.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
          await board.locator('main').screenshot({path:path.resolve(compare),scale:'css'});await board.close();
        }
        for(const k of Object.values(appearance)){delete k.beauty.hist;delete k.baseColor.hist;}
        report.runs.push({transport:mobile?'loopback HTTP':'file, offline',memory:mobile?4:8,layout,firstMs:first,medianSwitchMs:median(times),switchMs:times,appearance,still4k,captureBackdropDelta,unexpectedExternal:external.length,pageErrors:errors.length});
      }finally{await ctx.close();}
    }
    console.log(JSON.stringify(report,null,2));
  }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));const clean=fs.realpathSync(root);assert.equal(path.dirname(clean),fs.realpathSync(os.tmpdir()));assert.match(path.basename(clean),/^studio-neutral-[A-Za-z0-9]+$/);fs.rmSync(clean,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
