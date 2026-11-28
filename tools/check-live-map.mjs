import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createConsultationServer} from './consulta-oficial.mjs';
import {createAdminServer} from './administracion-oficial.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const trip={tourSalesId:910001,tourSalesUuid:'QA-GIRA',collegeName:'Colegio de muestra',addCourse:'3Q',tour:'Sur',tourSalesInit:'2099-12-01',tourSalesFinal:'2099-12-09',detalle:{seasonClient:'2026'}};
const ongoingTrip={...trip,tourSalesId:910002,tourSalesUuid:'QA-EN-CURSO',tourSalesInit:'2020-01-01',tourSalesFinal:'2098-12-31'};
let gps=0,hitos=0,change=false,deny=false;
const upstream = lab => async (input,opts)=>{
  const url=new URL(input), path=url.pathname;
  if(lab) assert.equal(url.origin,'http://127.0.0.1:8084');
  if(path==='/api/auth/login') return Response.json({token:'solo-fixture'});
  assert.equal(opts.headers.Authorization,'Bearer solo-fixture');
  if(path==='/api/tour/sales/web/getFull') return Response.json([ongoingTrip,trip]);
  if(path==='/app/services/last/positions') return Response.json([{uuidTour:trip.tourSalesUuid}]);
  if (url.searchParams.get('idTour')==='910002' || path==='/api/tour/sales/web/tours/910002/hitos') return Response.json([]);
  if(path==='/app/services/gps/data'){gps++;return Response.json([{coordinatorId:910001,coordinatorName:'Sol',coordinatorLastname:'Ejemplo',latitude:change?-35:-34,longitude:-72,recordedAt:new Date().toISOString(),sharingEnabled:true}]);}
  if(path==='/api/tour/sales/web/tours/910001/hitos'){
    hitos++; if(deny)return new Response(null,{status:403});
    const base={binnacleDetailId:1,binnacleTitulo:'Llegada de prueba',binnacleFecha:'2026-11-25',binnacleHora:'12:30',binnacleLatitud:'-34.02',binnacleLongitud:'-72'};
    return Response.json([base,{...base,binnacleDetailId:2,binnacleLatitud:'',binnacleTitulo:'Sin ubicación'},...(change?[{...base,binnacleDetailId:3,binnacleTitulo:'Visita nueva',binnacleLatitud:'-34.03'}]:[])]);
  }
  if(path.includes('profile-photos')||path.includes('images'))return new Response(null,{status:404});
  return Response.json([]);
};
const servers=[createConsultationServer(upstream(true),true),createAdminServer(upstream(false))];
for(const server of servers){server.listen(0,'127.0.0.1');await once(server,'listening');}
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  for(const [index,server] of servers.entries()){
    const origin='http://127.0.0.1:'+server.address().port;
    const ctx=await browser.newContext({viewport:{width:1450,height:950},serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await ctx.newPage(); page.setDefaultTimeout(12000);
    const errors=[];page.on('pageerror',e=>errors.push(e.name));
    change=false;deny=false;
    await page.goto(origin+'/tours');
    await page.getByLabel('Correo electrónico').fill('demo@example.invalid');
    await page.getByLabel('Contraseña').fill('solo-fixtures');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await page.waitForURL(u=>u.pathname==='/tours');
    await page.goto(origin+'/maps');
    await page.waitForFunction(()=>document.querySelector('.map-tools select:nth-of-type(1)') && Array.from(document.querySelectorAll('.map-tools select')).some(s=>s.value==='todas'));
    const pin=page.locator('.fleet-pin'), flag=page.locator('.hito-pin');
    await flag.first().waitFor(); await pin.hover();
    await page.locator('.map-hover-card').getByText('Sol Ejemplo').waitFor();
    assert.match(await page.locator('.map-hover-card').innerText(),/QA-GIRA/);
    await page.getByText('1 hito sin coordenadas').waitFor();
    if(process.env.QA_IMAGES&&index===0){await mkdir(process.env.QA_IMAGES,{recursive:true});await page.screenshot({path:resolve(process.env.QA_IMAGES,'mapa-coordinador.png')});}
    const mainSearch=page.getByRole('searchbox',{name:'Buscar en el mapa'});
    await mainSearch.fill('llegada'); assert.equal(await pin.count(),0); assert.equal(await flag.count(),1);
    await mainSearch.fill(''); await pin.waitFor();
    const old=await pin.locator('..').getAttribute('style'); change=true;
    await page.waitForFunction(value=>document.querySelector('.fleet-pin')?.parentElement.getAttribute('style')!==value,old,{timeout:16000});
    await page.getByRole('button',{name:/Visita nueva/}).waitFor({timeout:22000});
    assert.equal(await flag.count(),2);
    await page.locator('summary',{hasText:'Buscar giras'}).click();
    const search=page.getByRole('searchbox',{name:/colegio/});
    await search.fill('inexistente');await page.locator('.options:visible').getByText('Sin coincidencias').waitFor();
    await search.fill('QA-GIRA');await page.locator('.options:visible label').first().waitFor();
    await page.locator('summary',{hasText:'Buscar giras'}).click();
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:/Visita nueva/}).click();
    await page.locator('.map-pop').getByText('Visita nueva').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    deny=true;await page.getByText(/Hitos sin actualizar/).waitFor({timeout:23000});
    assert.equal(await flag.count(),2);
    await page.goto(origin+'/maps?estado=todas&resumen=1');
    await page.getByText(/Coordinadores con ubicación registrada: 1/).waitFor();
    assert.ok(!(await page.locator('body').innerText()).includes('Sol Ejemplo'));
    assert.equal(await page.locator('.map-canvas').count(),0);
    assert.deepEqual(errors,[]);await ctx.close();
  }
  assert.ok(gps>=4 && hitos>=6);
  console.log('Mapa verificado en administración y consulta LAB: hover, filtros, móvil, GPS en movimiento, hito nuevo, sin coordenadas y recuperación de datos anteriores ante 403.');
}finally{await browser?.close();for(const server of servers)server.close();}
