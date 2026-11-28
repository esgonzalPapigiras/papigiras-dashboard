import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createConsultationServer, allowedRead} from './consulta-oficial.mjs';
import {createAdminServer} from './administracion-oficial.mjs';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const tour = '910001';
const code = 'GIRA-QA';
const identification = 'QA-ALUMNA';
const rut = '99.910.001-5';
const people = [
  {passengersId:910011, passengersNames:'Alba', passengersIdentification:identification, passengersSex:'F', passengersUuid:code},
  {passengersId:910012, passengersNames:'Bruno', passengersIdentification:'QA-ALUMNO', passengersSex:'M', passengersUuid:tour},
  {passengersId:910013, passengersNames:'Carmen', passengersIdentification:'QA-ADULTA', passengersSex:'AF', passengersUuid:tour}
].map(row => ({...row, passengersFatherLastName:'de Muestra', collegeName:'Colegio de muestra', medicalRecord:false}));
const coordinator = {coordinatorId:910001, coordinatorRut:rut, coordinatorName:'Sol', coordinatorLastname:'de Muestra', coordinatorPicture:false};
const personPath = '/app/services/get/fotos/passenger';
const coordPath = '/api/coordinator/web/images/' + rut;
const checked = (method,path) => allowedRead(method,new URL(path,'http://127.0.0.1'));
assert(checked('POST',personPath+'?tourId='+tour+'&passengerId='+identification));
for (const path of [personPath,personPath+'?tourId=0&passengerId=QA', personPath+'?tourId=1&passengerId=QA&passengerId=QB',
    personPath+'?tourId=1&passengerId=..%2FQA', '/app/services/add/fotos/passenger?tourId=1&passengerId=QA']) assert(!checked('POST',path));

let pupilImage, coordinatorImage;
let supportsChanges = true;
let initialNoticeGate;
let rosterUnavailable = false;
const trip = {tourSalesId:Number(tour),tourSalesUuid:code,collegeName:'Colegio de muestra',addCourse:'3Q',tour:'Sur',
  tourSalesInit:'2020-01-01',tourSalesFinal:'2039-12-31',detalle:{seasonClient:'2026'}};
const channels = Object.fromEntries(['coordinator','passenger'].map(kind => [kind,{revision:randomUUID(),waiters:new Set()}]));
function saved(kind,id) {
  const c = channels[kind];
  c.previous=c.revision; c.revision=randomUUID(); c.id=id;
  for (const wake of [...c.waiters]) wake();
}
async function notice(kind, after, signal) {
  if (initialNoticeGate && !after) await initialNoticeGate;
  if (!supportsChanges) return new Response(null,{status:404});
  const c = channels[kind];
  if (after === c.revision && !signal.aborted) await new Promise(resolveWait => {
    const wake=()=>{clearTimeout(timer); signal.removeEventListener('abort',wake); c.waiters.delete(wake); resolveWait();};
    const timer=setTimeout(wake,20000); c.waiters.add(wake); signal.addEventListener('abort',wake,{once:true});
  });
  return Response.json({revision:c.revision,changedId: after && after===c.previous ? c.id : null});
}
const read = [];
const authHeaders = {Authorization:'Bearer operador-ficticio'};
async function api(input, options) {
  const {pathname,searchParams} = new URL(input);
  if (pathname === '/api/auth/login') return Response.json({token:'operador-ficticio'});
  assert.equal(options.headers.Authorization,authHeaders.Authorization);
  const channel = /^\/api\/admin\/profile-photos\/(coordinator|passenger)\/changes$/.exec(pathname);
  if (channel) return notice(channel[1],searchParams.get('after'),options.signal);
  if (pathname === '/api/passenger/web/get/all') return Response.json(people);
  if (pathname === '/api/tour/sales/web/getFull') return Response.json([trip]);
  if (pathname === '/api/tour/sales/web/get/id') return Response.json(trip);
  if (pathname === '/api/coordinator/web/get') return Response.json([coordinator]);
  if (pathname === '/api/tour/sales/web/tours/'+tour+'/coordinators')
    return rosterUnavailable ? new Response(null,{status:503}) : Response.json([{coordinatorId:910001,name:'Sol',lastname:'de Muestra',active:true}]);
  if (pathname === '/api/tour/sales/web/tours/'+tour+'/hitos') return Response.json([{binnacleDetailId:1,photoIds:[],
    binnacleTitulo:'Parada de prueba',binnacleLatitud:'',binnacleLongitud:'',binnacleFecha:'2026-11-25',binnacleHora:'10:00',
    author:{coordinatorId:910001,name:'Sol',lastname:'de Muestra'}}]);
  if (pathname === '/app/services/gps/data') return Response.json([{coordinatorId:910001,coordinatorName:'Sol',
    coordinatorLastname:'de Muestra',latitude:-33.45,longitude:-70.65,recordedAt:new Date().toISOString(),sharingEnabled:true}]);
  if (pathname === coordPath) {
    assert.equal(options.method,'GET');
    read.push('coordinator');
    return coordinatorImage ? new Response(coordinatorImage,{headers:{'Content-Type':'image/jpeg'}}) : new Response(null,{status:404});
  }
  if (pathname === personPath) {
    assert.equal(options.method,'POST');
    assert.equal(options.body,undefined);
    assert.equal(searchParams.get('tourId'),tour);
    const id = searchParams.get('passengerId');
    assert([identification,'QA-ALUMNO'].includes(id));
    read.push(id);
    const bytes = id === identification ? pupilImage : null;
    return Response.json({image:bytes?.toString('base64') ?? null});
  }
  return Response.json(pathname.endsWith('/count') ? 0 : []);
}

// Mirror the two mobile contracts. The write receives the student's numeric ID;
// its reader uses the stored identification and the very same tour.
async function mobileUpload(path, field, bytes, identity) {
  const form = new FormData();
  form.set(field,new Blob([bytes],{type:'image/png'}),'perfil.png');
  const request = new Request('http://127.0.0.1'+path,{method:'POST',headers:{Authorization:identity},body:form});
  const url = new URL(request.url);
  const file = (await request.formData()).get(field);
  if (url.pathname === '/app/services/coordinator/me/picture') {
    assert.equal(identity,'Bearer coordinador-ficticio');
    assert.equal(field,'file');
    coordinatorImage = Buffer.from(await file.arrayBuffer());
    saved('coordinator',910001);
  } else {
    assert.equal(url.pathname,'/app/services/add/fotos/passenger');
    assert.equal(identity,'Bearer familia-ficticia');
    assert.equal(field,'image');
    assert.equal(url.searchParams.get('tourId'),tour);
    assert.equal(url.searchParams.get('passengerId'),String(people[0].passengersId));
    pupilImage = Buffer.from(await file.arrayBuffer());
    saved('passenger',910011);
  }
}
const servers = [createConsultationServer(api),createAdminServer(api)];
for (const s of servers) { s.listen(0,'127.0.0.1'); await once(s,'listening'); }
const origins = servers.map(s => 'http://127.0.0.1:'+s.address().port);
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const context = await browser.newContext({viewport:{width:1200,height:790},serviceWorkers:'block'});
  await context.route('**/*', route => origins.includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(11500);
  const failures = [];
  page.on('pageerror',e => failures.push(e.message));
  const images = [];
  for (const color of ['#238462','#6850a0']) {
    const encoded = await page.evaluate(background => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 80;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle=background; ctx.fillRect(0,0,80,80);
      ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(40,28,13,0,Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(40,80,28,31,0,Math.PI,2*Math.PI); ctx.fill();
      return canvas.toDataURL('image/png').split(',')[1];
    },color);
    images.push(Buffer.from(encoded,'base64'));
  }
  const listAndDetail = ['.dir-item.chosen .record-icon img','.record-detail header img'];
  async function colorOnListAndDetail(red, selectors = listAndDetail, tab = page) {
    await tab.waitForFunction(({value, selectors}) => {
      return selectors.every(css => {
        const img = document.querySelector(css);
        if (!img?.complete || img.naturalWidth !== 80) return false;
        const canvas = document.createElement('canvas'); canvas.width=canvas.height=1;
        const ctx = canvas.getContext('2d'); ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,1,1).data[0] === value;
      });
    }, {value:red, selectors},{timeout:11500});
  }
  async function fitsAvatar(selector) {
    const centered = await page.locator(selector).first().evaluate(img => {
      const photo = img.getBoundingClientRect();
      const holder = img.parentElement.getBoundingClientRect();
      return photo.width <= holder.width && photo.height <= holder.height &&
        Math.abs(photo.width - holder.width) <= 4 && Math.abs(photo.height - holder.height) <= 4 &&
        Math.abs(photo.left + photo.width/2 - holder.left - holder.width/2) <= 1 &&
        Math.abs(photo.top + photo.height/2 - holder.top - holder.height/2) <= 1;
    });
    assert(centered,'La foto debe quedar centrada dentro de la miniatura '+selector);
  }
  for (const [idx,origin] of origins.entries()) {
    await page.goto(origin+'/coordinator');
    await page.getByLabel('Correo').fill('qa@example.invalid');
    await page.getByLabel('Contraseña').fill('solo-prueba');
    await page.getByRole('button',{name:'Ingresar'}).click();
    await page.locator('.dir-item.chosen').waitFor();
    for (const kind of ['coordinator','passenger']) {
      pupilImage = coordinatorImage = null;
      read.length=0;
      if (kind==='passenger') await page.goto(origin+'/passenger');
      else await page.reload();
      const selected = page.locator('.dir-item.chosen');
      await selected.waitFor();
      await selected.locator('.record-icon').getByText(kind==='coordinator'?'SD':'AD',{exact:true}).waitFor();
      const subject = kind==='coordinator' ? 'coordinator' : identification;
      for (let i=0;i<100 && !read.includes(subject);i++) await new Promise(r => setTimeout(r,30));
      assert(read.includes(subject));
      const upload = image => kind==='coordinator'
        ? mobileUpload('/app/services/coordinator/me/picture','file',image,'Bearer coordinador-ficticio')
        : mobileUpload('/app/services/add/fotos/passenger?passengerId=910011&tourId='+tour,'image',image,'Bearer familia-ficticia');
      // The directory stays mounted through the first upload and the later replacement.
      const start = Date.now();
      await upload(images[0]); await colorOnListAndDetail(0x23);
      const elapsed = Date.now()-start;
      assert(elapsed<2500,'El primer cambio debe llegar por el aviso, antes del sondeo periódico');
      if (kind==='coordinator') {
        await page.getByRole('button',{name:'Ver foto de perfil',exact:true}).click();
        await colorOnListAndDetail(0x23,['mat-dialog-container img']);
      }
      await upload(images[1]);
      await colorOnListAndDetail(0x68, kind==='coordinator' ? [...listAndDetail,'mat-dialog-container img'] : listAndDetail);
      if (kind==='coordinator') await page.getByRole('button',{name:'Cerrar',exact:true}).click();
      assert.equal(await page.locator('.dir-item:not(.chosen) img').count(),0);
      if (process.env.QA_IMAGES && idx===0) {
        await mkdir(process.env.QA_IMAGES,{recursive:true});
        await page.screenshot({path:resolve(process.env.QA_IMAGES,kind+'-perfil.png'),animations:'disabled'});
      }
      await page.evaluate(() => {
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      const count = read.length;
      await upload(images[0]);
      await new Promise(r => setTimeout(r,5100));
      assert.equal(count,read.length);
      await page.evaluate(() => {delete document.hidden; document.dispatchEvent(new Event('visibilitychange'));});
      await colorOnListAndDetail(0x23);
      if (kind==='passenger') {
        await page.getByRole('button',{name:/Bruno de Muestra/}).first().click();
        assert.equal(await page.locator('.record-detail header img').count(),0);
      }
      console.log((idx ? 'Administración' : 'Consulta')+', '+kind+': primera carga visible en '+elapsed+' ms, reemplazo y regreso a la pestaña comprobados.');
    }
    await page.goto(origin+'/maps?gira='+tour);
    await mobileUpload('/app/services/coordinator/me/picture','file',images[0],'Bearer coordinador-ficticio');
    await colorOnListAndDetail(0x23,['.fleet-pin img']);
    await mobileUpload('/app/services/coordinator/me/picture','file',images[1],'Bearer coordinador-ficticio');
    await colorOnListAndDetail(0x68,['.fleet-pin img']);
    console.log((idx ? 'Administración' : 'Consulta')+', foto del marcador y vista ampliada comprobadas.');
  }
  coordinatorImage = images[0];
  let releaseNotice;
  initialNoticeGate = new Promise(resolveGate => {releaseNotice = resolveGate;});
  try {
    await page.goto(origins[0]+'/coordinator');
    await colorOnListAndDetail(0x23);
  } finally {
    releaseNotice();
    initialNoticeGate = undefined;
  }
  // An already stored photo must appear without a mobile upload, even with a stale
  // picture flag, a legacy server or an unavailable tour roster.
  supportsChanges = false;
  for (const [idx,origin] of origins.entries()) {
    const selectors = ['.fleet-pin img','.point-list .point-photo','.map-pop .map-person img'];
    coordinatorImage = images[0];
    await page.goto(origin+'/coordinator');
    await colorOnListAndDetail(0x23);
    await page.getByPlaceholder('Buscar en coordinadores').fill('sol');
    await colorOnListAndDetail(0x23);
    for (const css of listAndDetail) await fitsAvatar(css);
    rosterUnavailable = true;
    await page.goto(origin+'/maps?gira='+tour);
    await page.locator('.point-list button').filter({hasText:'Sol de Muestra'}).click();
    await colorOnListAndDetail(0x23,selectors);
    await fitsAvatar('.fleet-pin img');
    if (process.env.QA_IMAGES && !idx)
      await page.locator('.map-layout').screenshot({path:resolve(process.env.QA_IMAGES,'coordinador-mapa.png')});
    await mobileUpload('/app/services/coordinator/me/picture','file',images[1],'Bearer coordinador-ficticio');
    await colorOnListAndDetail(0x68,selectors);
    rosterUnavailable = false;
    await page.goto(origin+'/dashboard');
    await colorOnListAndDetail(0x68,['.rank-row .avatar img']);
    await fitsAvatar('.rank-row .avatar img');
    if (process.env.QA_IMAGES && !idx)
      await page.locator('.rank-row').first().screenshot({path:resolve(process.env.QA_IMAGES,'coordinador-ranking.png')});
    await page.goto(origin+'/tours?gira='+tour+'&accion=Coordinador');
    await colorOnListAndDetail(0x68,['.ts-row .ts-avatar img']);
    await fitsAvatar('.ts-row .ts-avatar img');
    console.log((idx?'Administración':'Consulta')+', retrato existente, mapa sin asignaciones, actividad, detalle, ranking y equipo de gira verificados.');
  }
  // A valid PNG with an ancillary private chunk exercises the original upload limit
  // without requiring a large canvas or committing a photograph to the repository.
  const size = 8 * 1024 * 1024;
  const chunk = Buffer.alloc(12 + size);
  chunk.writeUInt32BE(size); chunk.write('paDd',4,'ascii');
  chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
  coordinatorImage = Buffer.concat([images[0].subarray(0,-12),chunk,images[0].subarray(-12)]);
  assert(coordinatorImage.length > 8 * 1024 * 1024);
  await page.goto(origins[0]+'/coordinator');
  await colorOnListAndDetail(0x23);
  coordinatorImage = images[0];
  console.log('Foto de coordinador superior a 8 MiB y servida como image/jpeg sobre PNG verificada en listado y ficha.');
  pupilImage = null;
  await page.goto(origins[1]+'/passenger');
  await page.locator('.dir-item.chosen .record-icon').getByText('AD',{exact:true}).waitFor();
  await mobileUpload('/app/services/add/fotos/passenger?passengerId=910011&tourId='+tour,'image',images[0],'Bearer familia-ficticia');
  await colorOnListAndDetail(0x23);
  await mobileUpload('/app/services/add/fotos/passenger?passengerId=910011&tourId='+tour,'image',images[1],'Bearer familia-ficticia');
  await colorOnListAndDetail(0x68);
  console.log('Compatibilidad con un servidor anterior comprobada.');
  // Exercise the local administration origin without contacting that live viewer.
  // The browser is offline. Every response comes from the isolated fixture above.
  const offline = await browser.newContext({offline:true,serviceWorkers:'block'});
  const legacyOrigin = 'http://127.0.0.1:4324';
  let unexpectedNotices = 0;
  await offline.route('**/*',async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== legacyOrigin) return route.abort();
    if (url.pathname.startsWith('/api/admin/profile-photos/')) {
      unexpectedNotices++;
      return route.fulfill({status:401,body:''});
    }
    const headers = {};
    for (const field of ['accept','content-type','authorization']) {
      if (req.headers()[field]) headers[field] = req.headers()[field];
    }
    if (req.headers().origin) headers.origin = origins[1];
    const response = await fetch(origins[1]+url.pathname+url.search,{
      method:req.method(),headers,body:req.postDataBuffer() || undefined,redirect:'error'
    });
    await route.fulfill({status:response.status,contentType:response.headers.get('content-type') || 'application/octet-stream',
      body:Buffer.from(await response.arrayBuffer())});
  });
  try {
    coordinatorImage = images[0];
    const legacyTab = await offline.newPage();
    await legacyTab.goto(legacyOrigin+'/coordinator');
    await legacyTab.getByLabel('Correo').fill('qa@example.invalid');
    await legacyTab.getByLabel('Contraseña').fill('solo-prueba');
    await legacyTab.getByRole('button',{name:'Ingresar'}).click();
    await colorOnListAndDetail(0x23,listAndDetail,legacyTab);
    await mobileUpload('/app/services/coordinator/me/picture','file',images[1],'Bearer coordinador-ficticio');
    await colorOnListAndDetail(0x68,listAndDetail,legacyTab);
    assert.equal(unexpectedNotices,0);
    console.log('Origen de administración anterior reproducido sin red, con foto previa y reemplazo en la ficha abierta.');
  } finally { await offline.close(); }
  assert.deepEqual(failures,[]);
} finally {
  await browser?.close();
  for (const s of servers) {s.closeAllConnections(); s.close();}
}
