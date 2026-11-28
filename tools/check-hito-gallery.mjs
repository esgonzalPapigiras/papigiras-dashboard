// Run after building both panels. Default uses fictional objects and local HTTP brokers only.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {readFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createAdminServer} from './administracion-oficial.mjs';
import {createConsultationServer} from './consulta-oficial.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const live=process.argv.includes('--live');
let fixture;
if(live) {
  const chunks=[];
  for await(const part of process.stdin) chunks.push(part);
  fixture=JSON.parse(Buffer.concat(chunks).toString());
}
const lab='http://127.0.0.1:8084';
const trip={tourSalesId:910001,tourSalesUuid:'LAB-SCL-001',collegeName:'Colegio de prueba',addCourse:'4A',tour:'Destino de prueba',
  tourSalesInit:'2026-11-20',tourSalesFinal:'2026-11-30',detalle:{seasonClient:'2026'}};
const index='/api/tour/sales/web/tours/910001/hitos';
const hid=fixture?.hito || 600;
const album={binnacleDetailId:hid,binnacleTitulo:'Actividad de prueba',photoIds:[41]};
const empty={binnacleDetailId:hid+1,binnacleTitulo:'Hito sin fotos',photoIds:[]};
const sample=await readFile(new URL('./fixtures/lago-demo.jpg',import.meta.url));
let access=true, missing=false, noHitos=false;
let ids=[];
const failures=[];
function upstreamImage(path,query='') {
  return fetch(lab+path+query,{headers:{Authorization:fixture.admin},redirect:'error'});
}
async function api(input,options) {
  const {pathname:path,search}=new URL(input);
  if(path==='/api/auth/login')return Response.json({token:'gallery-test'});
  assert.equal(options.method,'GET');
  if(path==='/api/tour/sales/web/files/overview') return Response.json([{id:trip.tourSalesId,code:trip.tourSalesUuid,
    school:trip.collegeName,course:trip.addCourse,destination:trip.tour,season:trip.detalle.seasonClient,
    departure:trip.tourSalesInit,coordinators:[],vouchers:0,documents:0,photos:noHitos?0:album.photoIds.length}]);
  if(path==='/api/tour/sales/web/getFull')return Response.json([trip]);
  if(path===index){
    if(!access)return new Response(null,{status:503});
    if(noHitos)return Response.json([]);
    if(!live)return Response.json([empty,album]);
    const response=await upstreamImage(path);
    assert.equal(response.status,200);
    const own=(await response.json()).find(h=>h.binnacleDetailId===hid && h.binnacleTitulo===fixture.title);
    assert.ok(own);ids=own.photoIds;
    // Only the test record may be rendered, regardless of what else is in the local fixture tour.
    return Response.json([{...album,photoIds:ids}]);
  }
  if(path.startsWith(index+'/')){
    const m=path.slice(index.length).match(/^\/(\d+)\/photos\/(\d+)$/);
    assert(m && +m[1]===hid && (live?ids:album.photoIds).includes(+m[2]));
    if(missing && search && +m[2]===(live?ids:album.photoIds)[1])return new Response(null,{status:404});
    return live ? upstreamImage(path,search) : new Response(sample,{headers:{'Content-Type':'image/jpeg'}});
  }
  if(path.startsWith('/app/services/get/') && path.includes('hito'))throw Error('La galería llamó a la ruta móvil');
  return Response.json([]);
}
const checkApi=async (input,options)=>{
  try{return await api(input,options);}
  catch(e){failures.push(e.message);return new Response(null,{status:500});}
};
const servers=[createConsultationServer(checkApi,true),createAdminServer(checkApi)];
for(const server of servers){server.listen(0,'127.0.0.1');await once(server,'listening');}
const origins=servers.map(s=>'http://127.0.0.1:'+s.address().port);
let browser;
function digest(bytes){return createHash('sha256').update(bytes).digest('hex');}
async function decoded(page,n){
  await page.waitForFunction(count=>{
    const images=[...document.querySelectorAll('app-hito-gallery .tile img')];
    return images.length===count && images.every(img=>img.complete && img.naturalWidth>0);
  },n,{timeout:24000});
}
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const pages=[];
  for(const [i,origin] of origins.entries()){
    const ctx=await browser.newContext({viewport:i?{width:390,height:844}:{width:1320,height:850},serviceWorkers:'block'});
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue():route.abort());
    const page=await ctx.newPage();pages.push(page);
    page.on('pageerror',e=>failures.push(e.message));
    await page.goto(origin+'/archivos?gira=910001');
    await page.getByLabel('Correo').fill('qa@example.invalid');
    await page.getByLabel('Contraseña').fill('solo-prueba');
    await page.getByRole('button',{name:'Ingresar'}).click();
    await page.waitForURL(url=>url.pathname!=='/login');
    await page.goto(origin+'/archivos?gira=910001');
    await page.getByRole('button',{name:/Fotos de hitos/}).click();
    await decoded(page,1);
    assert.equal(await page.getByRole('button',{name:'Actividad de prueba · 1 foto',exact:true}).getAttribute('aria-pressed'),'true');
  }
  if(live && process.env.QA_ANGULAR_LAB==='1'){
    const origin='http://127.0.0.1:4200';
    const ctx=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
    await ctx.addInitScript(()=>localStorage.setItem('token','qa.gallery.fixture'));
    await ctx.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin===origin)return route.continue();
      if(url.origin!==lab)return route.abort();
      const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, OPTIONS'};
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      const response=await checkApi(url.href,{method:req.method()});
      const headers={...Object.fromEntries(response.headers),...cors};
      return route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
    });
    const page=await ctx.newPage();page.on('pageerror',e=>failures.push(e.message));pages.push(page);
    await page.goto(origin+'/archivos?gira=910001');
    await page.getByRole('heading',{name:trip.collegeName}).waitFor();
    await decoded(page,1);
  }
  if(live){
    const body=new FormData();
    body.set('hitoId',String(hid));body.set('tourId','910001');
    body.set('images',new Blob([Buffer.from(fixture.photo,'base64')],{type:'image/png'}),fixture.filename);
    const r=await fetch(lab+'/app/services/create-hito/fotos',{method:'POST',headers:{Authorization:fixture.coord},body,redirect:'error'});
    assert.equal(r.status,200);
  }else album.photoIds.push(42);
  // No click, tab switch or navigation between upload and the second decoded thumbnail.
  await Promise.all(pages.map(p=>decoded(p,2)));
  for(const page of pages){
    await page.getByRole('button',{name:'Ver foto 2 de Actividad de prueba'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.locator('img').waitFor();
    const [download]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Descargar foto'}).click()]);
    const bytes=[];for await(const part of await download.createReadStream())bytes.push(part);
    const id=live?ids[1]:42;
    const want=live?Buffer.from(await (await upstreamImage(index+'/'+hid+'/photos/'+id)).arrayBuffer()):sample;
    assert.equal(digest(Buffer.concat(bytes)),digest(want));assert.equal(download.suggestedFilename(),'hito-'+id+'.jpg');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  }
  if(pages.length===3)console.log('Angular LAB 4200 también recibió y abrió la foto nueva, con su descarga comprobada.');
  if(process.env.QA_IMAGES){
    await mkdir(process.env.QA_IMAGES,{recursive:true});
    await pages[0].locator('section.file-panel').screenshot({path:resolve(process.env.QA_IMAGES,'fotos-del-hito.png')});
  }
  if(!live){
    const page=pages[0];
    await page.getByRole('button',{name:'Hito sin fotos · 0 fotos'}).click();
    await page.getByText('Este hito aún no tiene fotos.').waitFor();
    missing=true;
    await page.getByRole('button',{name:'Actividad de prueba · 2 fotos'}).click();
    await page.getByText('El archivo de esta foto no está disponible.').waitFor();
    await decoded(page,1);
    missing=false;
    await page.locator('.tile').getByRole('button',{name:'Reintentar'}).click();
    await decoded(page,2);
    access=false;
    await page.getByRole('button',{name:'Actualizar carpeta'}).click();
    await page.getByText(/Se muestran los últimos hitos consultados/).waitFor();
    await decoded(page,2);
    await page.reload();await page.getByRole('button',{name:/Fotos de hitos/}).click();
    await page.getByText(/No se pudieron consultar los hitos/).waitFor();
    assert.equal(await page.getByText('Esta gira aún no tiene hitos publicados.').count(),0);
    access=true;noHitos=true;
    await page.getByRole('button',{name:'Reintentar'}).click();
    await page.getByText('Esta gira aún no tiene hitos publicados.').waitFor();
  }
  assert.deepEqual(failures,[]);
  console.log((live?'API LAB':'Datos sintéticos')+' · dos paneles recibieron la segunda foto con la pestaña abierta; miniaturas decodificadas y descargas comprobadas.');
}finally{
  await browser?.close();
  await Promise.all(servers.map(s=>new Promise(resolve=>s.close(resolve))));
}
