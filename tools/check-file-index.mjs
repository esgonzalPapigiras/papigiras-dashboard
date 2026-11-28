import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import xlsx from 'xlsx';
import { createAdminServer } from './administracion-oficial.mjs';
import { createConsultationServer, allowedRead } from './consulta-oficial.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const id = 910001, prefix = '/api/tour/sales/web/', overview = prefix+'files/overview';
const tour = {id,code:'LAB-SCL-001',school:'Colegio Horizonte de Prueba',course:'3B',destination:'Pucón (PCN)',
  season:'2026',departure:'2026-11-25',coordinators:['Equipo Álamo','Equipo Sur'],vouchers:1,documents:3,photos:5};
const docs = [{documentId:'1',documentType:'gira',documentName:'itinerario-prueba.pdf',tourId:String(id),visibleToAll:false}];
const internal=['VOUCHER','GENERAL','GENERAL'].map((category,i)=>({id:'12345678-1234-4123-8123-00000000000'+i,
  tourId:id,category,name:'Archivo de prueba '+i,originalName:'prueba.pdf',storedName:'prueba.pdf',
  sizeBytes:12,contentType:'application/pdf',createdAt:'2026-11-24T12:00:00Z'}));
const hitos=[{binnacleDetailId:101,binnacleTitulo:'Salida de prueba',photoIds:[1,2,3]},
  {binnacleDetailId:102,binnacleTitulo:'Llegada de prueba',photoIds:[4,5]}];
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/hlkAAAAASUVORK5CYII=','base64');
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
let calls=[], broken=false, zero=false, overviewStatus=200;
async function fixture(url,init={}) {
  const u=new URL(url), p=u.pathname, m=init.method || 'GET';
  calls.push(p);
  if(p==='/api/auth/login') return json({token:'qa.archive.fixture'});
  if(p===overview && overviewStatus!==200) return json({},overviewStatus);
  if(p===prefix+'getFull') return json([{tourSalesId:id,tourSalesUuid:tour.code,collegeName:tour.school,addCourse:tour.course,
    tour:tour.destination,tourSalesInit:tour.departure,detalle:{seasonClient:tour.season}}]);
  if(p===prefix+'tours/'+id+'/coordinators') return json([{name:'Equipo',lastname:'Sur',active:true}]);
  if(p===prefix+'bestCoordinator') return json([{tourSalesUuid:tour.code,cantidadFotos:5}]);
  if(p===overview) { assert.equal(m,'GET'); return broken ? json({},503) : json([zero?{...tour,photos:0,documents:0,vouchers:0,coordinators:[]}:tour]); }
  if(p===prefix+'getDocument') return json(docs);
  if(p==='/app/services/internal-documents') return json(internal);
  if(p===prefix+'tours/'+id+'/hitos') return json(hitos);
  if(p.includes('/photos/')) return new Response(png,{headers:{'Content-Type':'image/png'}});
  if(p.endsWith('/count')) return json(0);
  return json([]);
}
assert.equal(allowedRead('GET',new URL('http://127.0.0.1'+overview)),true);
assert.equal(allowedRead('POST',new URL('http://127.0.0.1'+overview)),false);
assert.equal(allowedRead('GET',new URL('http://127.0.0.1'+overview+'?otro=1')),false);
const lab=process.env.ANGULAR_LAB_URL;
if(lab && lab!=='http://127.0.0.1:4200') throw new Error('Se requiere el Angular LAB independiente.');
const servers=lab ? [] : [createAdminServer(fixture),createConsultationServer(fixture)];
for(const server of servers) { server.listen(0,'127.0.0.1'); await once(server,'listening'); }
const origins=lab ? [lab] : servers.map(server=>'http://127.0.0.1:'+server.address().port);
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  for(const [index,origin] of origins.entries()) {
    calls=[]; broken=false; zero=false; overviewStatus=200;
    const context=await browser.newContext({viewport:{width:1420,height:970},serviceWorkers:'block',acceptDownloads:true});
    if(lab) await context.addInitScript(()=>localStorage.setItem('token','qa.archive.fixture'));
    await context.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(lab && url.origin==='http://127.0.0.1:8084') {
        const headers={'Access-Control-Allow-Origin':lab,'Access-Control-Allow-Headers':'Content-Type, Authorization',
          'Access-Control-Allow-Methods':'GET, OPTIONS'};
        if(req.method()==='OPTIONS') return route.fulfill({status:204,headers});
        const r=await fixture(url,{method:req.method()});
        return route.fulfill({status:r.status,headers:{...headers,...Object.fromEntries(r.headers)},body:Buffer.from(await r.arrayBuffer())});
      }
      return url.origin===origin ? route.continue() : route.abort();
    });
    const page=await context.newPage(), jsErrors=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror',ex=>jsErrors.push(ex.message));
    if(!lab) {
      await page.goto(origin+'/tours');
      await page.getByLabel('Correo electrónico').fill('agencia@example.invalid');
      await page.getByLabel('Contraseña').fill('solo-fixtures');
      await page.getByRole('button',{name:'Ingresar',exact:true}).click();
      await page.waitForURL(u=>u.pathname==='/tours');
    }
    calls=[];
    await page.goto(origin+'/archivos');
    const root=page.locator('app-file-index'), card=root.locator('.trip-card');
    const btn=(s)=>root.getByRole('button',{name:s,exact:true});
    const label=s=>root.getByLabel(s,{exact:true});
    await card.waitFor();
    assert.equal(await card.count(),1);
    for(const v of [tour.school,tour.code,'25/11/2026','Pucón',...tour.coordinators,'3 documentos','5 fotos de hitos','1 voucher'])
      assert.ok((await card.innerText()).replace(/\s+/g,' ').includes(v),v);
    assert.equal(calls.filter(p=>p===overview).length,1);
    assert.ok(!calls.some(p=>p.includes('/hitos') || p.includes('internal-documents') || p.endsWith('getDocument')));
    const screenshot=async name=>{
      if(!process.env.QA_IMAGES || index>0) return;
      await mkdir(process.env.QA_IMAGES,{recursive:true});await page.evaluate(()=>document.fonts.ready);
      await root.screenshot({path:resolve(process.env.QA_IMAGES,(lab?'lab-':'')+name+'.png'),animations:'disabled'});
    };
    await screenshot('carpetas');
    for(const [field,value] of [['Código de gira','scl'],['Destino','pucon'],['Colegio','horizonte'],['Fecha de salida','2026-11-25'],['Coordinador','sur']])
      await label(field).fill(value);
    await label('Destino').fill('pcn'); assert.equal(await card.count(),1);
    await label('Destino').fill('pucon');
    await label('Buscar una gira').fill('3B'); assert.equal(await card.count(),1);
    await label('Fecha de salida').fill('2026-11-26'); await root.getByText('Ninguna gira coincide con los filtros.').waitFor();
    await label('Fecha de salida').fill('2026-11-25'); await card.waitFor();
    await btn('Lista').click();
    const row=root.locator('tbody tr');
    assert.equal(await btn('Lista').getAttribute('aria-pressed'),'true');
    assert.deepEqual(await row.locator('.num').allTextContents(),['3','5','1']);
    await screenshot('lista');
    for(const width of [1024,768,390,320]) {
      await page.setViewportSize({width,height:820});
      await page.waitForFunction(el=>el.scrollWidth<=el.clientWidth+1,await root.elementHandle(),{timeout:2000});
      assert.ok(await root.evaluate(el=>el.getBoundingClientRect().right<=document.documentElement.clientWidth+1),'Desbordamiento del índice a '+width);
      const box=await row.boundingBox();assert.ok(box && box.width<=width+1,'Lista móvil');
    }
    await page.setViewportSize({width:390,height:844}); await screenshot('lista-movil');
    await page.setViewportSize({width:1420,height:970});
    const downloadPromise=page.waitForEvent('download');
    if(lab) await btn('Descargar').click();
    else {
      await root.getByRole('button',{name:'Descargar informe de archivos de gira'}).click();
      await page.getByRole('menuitem',{name:/Excel/}).click();
    }
    const download=await downloadPromise, bytes=await readFile(await download.path());
    if(lab) { assert.ok(bytes.toString('utf8').includes('"3";"5"')); assert.ok(bytes.toString('utf8').includes('LAB-SCL-001')); }
    else {
      const book=xlsx.read(bytes);
      const data=xlsx.utils.sheet_to_json(book.Sheets.Datos,{header:1});
      assert.equal(data.length,2);assert.equal(data[1][2],tour.code);assert.deepEqual(data[1].slice(-3),[1,3,5]);
      const pdfDownload=page.waitForEvent('download');
      await root.getByRole('button',{name:'Descargar informe de archivos de gira'}).click();
      await page.getByRole('menuitem',{name:/PDF/}).click();
      const pdf=await readFile(await (await pdfDownload).path());
      assert.ok(pdf.toString('latin1',0,5).startsWith('%PDF-'));
    }
    await row.getByRole('button').click();
    await page.waitForURL(u=>u.searchParams.get('gira')===String(id));
    await page.getByRole('button',{name:/Documentos de gira/}).first().click();
    await page.getByText('itinerario-prueba.pdf',{exact:true}).waitFor();
    await page.getByRole('button',{name:/Fotos de hitos/}).first().click();
    await page.getByRole('button',{name:/Salida de prueba/}).first().waitFor();
    await page.getByRole('button',{name:lab ? /Todas las giras/ : /Todas las carpetas/}).click();
    await row.waitFor();
    assert.equal(await label('Coordinador').inputValue(),'sur');
    assert.equal(await btn('Lista').getAttribute('aria-pressed'),'true');
    await btn('Limpiar filtros').click();
    assert.equal(await label('Fecha de salida').inputValue(),'');
    await page.reload(); await row.waitFor();
    assert.equal(await btn('Lista').getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Actualizar',exact:true}).click();await row.waitFor();
    await btn('Actualizar').waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.querySelector('app-file-index .tool').disabled);
    broken=true; await btn('Actualizar').click();
    await root.getByText('No se pudo actualizar. Se muestran los últimos datos consultados.',{exact:false}).waitFor();
    assert.deepEqual(await row.locator('.num').allTextContents(),['3','5','1']);
    await page.reload();
    await page.getByText('No se pudieron consultar las carpetas ni sus cantidades.',{exact:false}).waitFor();
    assert.equal(await root.locator('tbody tr,.trip-card').count(),0);
    broken=false; zero=true; await btn('Reintentar').click();
    await row.waitFor(); assert.deepEqual(await row.locator('.num').allTextContents(),['0','0','0']);
    await label('Coordinador').fill('Sin coordinador');assert.equal(await row.count(),1);
    await btn('Carpetas').click();await card.waitFor();
    assert.ok((await card.innerText()).includes('Sin coordinador asignado'));
    if (!lab) {
      overviewStatus=404; await page.reload();
      await card.waitFor();
      await page.waitForFunction(() => document.querySelector('.trip-card')?.innerText.includes('Equipo Sur'));
      const counts = card.locator('.amount b');
      try {
        await page.waitForFunction(() => Array.from(document.querySelectorAll('.trip-card .amount b'))
          .map(el=>el.textContent.trim()).join(',')==='3,5,1');
      } catch {
        assert.deepEqual(await counts.allTextContents(), ['3','5','1'], 'Conteos de la API anterior; lecturas: '+calls.slice(-12).join(', '));
      }
      assert.ok(calls.includes(prefix+'getFull'));
      overviewStatus=403; await page.reload();
      await page.getByText('Tu sesión no tiene acceso a los archivos de gira.').waitFor();
      assert.equal(await card.count(),0);
    }
    assert.deepEqual(jsErrors,[]);
    await context.close();
    console.log('PASS navegador '+(lab?'Angular LAB':index?'consulta':'administración')+': cinco filtros y búsqueda, ambas vistas, 320–1420 px, descarga, carpeta y fotos, regreso, ceros y reintento.');
  }
} finally { await browser?.close(); for(const server of servers) server.close(); }
