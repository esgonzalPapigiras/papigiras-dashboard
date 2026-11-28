import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import xlsx from 'xlsx';
import { jsPDF } from 'jspdf';
import { createAdminServer } from './administracion-oficial.mjs';
import { createConsultationServer } from './consulta-oficial.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const id = 910001;
const root = '/api/tour/sales/web/';
const listPath = '/api/passenger/web/get/tour';
const pdfPath = '/app/services/get/pdf/view/medical-records';
const sample = new jsPDF();
sample.text('Ficha de prueba de la nómina', 14, 20);
const pdf = Buffer.from(sample.output('arraybuffer'));
const tour = {tourSalesId:id, tourSalesUuid:'QA-910001', collegeName:'Colegio Horizonte de Prueba', addCourse:'3B',
  tour:'SUR', alumnosCount:3, addAlumnListDocComputed:true, tourSalesInit:'2026-11-24',tourSalesFinal:'2026-12-02',
  detalle:{seasonClient:'2026'}};
const student = {passengersId:910011, passengersNames:'Alma Sofía', passengersFatherLastName:'Andina',
  passengersMotherLastName:'Ejemplo', passengersIdentification:'QA.910.011-K', passengersSize:'M',
  passengersDiet:'Vegetariana', namePassengersAttorney:'Clara Ejemplo', emailPassengersAttorney:'clara.ejemplo@example.invalid',
  phonePassengersAttorney:'+56 9 0000 0011', medicalRecord:true};
const second = {...student, passengersId:910012, passengersNames:'Julián', passengersFatherLastName:'Brújula',
  passengersMotherLastName:'Muestra', passengersIdentification:'QA.910.012-0', passengersSize:'L',
  passengersDiet:'Tradicional', namePassengersAttorney:'María Muestra', emailPassengersAttorney:'familia.muestra@example.invalid',
  phonePassengersAttorney:'+56 9 0000 0012', medicalRecord:false};
const adult = {passengersId:910013, passengersNames:'Elena', passengersFatherLastName:'Río', passengersMotherLastName:'Prueba',
  passengersIdentification:'QA.910.013-1', passengersEmail:'elena.rio@example.invalid', passengersPhone:'+56 9 0000 0013'};
let pupils=[student, second], adults=[adult], outage=false, countsUnavailable=false, pdfReads=0;
const writes=[], jsErrors=[];
function json(data, status=200) { return new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json'}}); }
async function fixture(input, options) {
  const u=new URL(input), p=u.pathname, method=options.method || 'GET';
  if (p==='/api/auth/login') return json({token:'qa.roster.fixture'});
  if (p===root+'getFull') return json([tour]);
  if ([root+'getDetails',listPath,listPath+'/adult'].includes(p)) assert.equal(Number(u.searchParams.get('id')),id);
  if (p===root+'getDetails') return countsUnavailable ? json({},503) : json({cantidadHombres:1,cantidadMujeres:1,acompananteFemenino:1,acompananteMasculino:0});
  if (p===listPath) return outage ? json({},503) : json(pupils);
  if (p===listPath+'/adult') return json(adults);
  if (p===pdfPath) {
    assert.equal(u.searchParams.get('tourId'), String(id));
    assert.equal(u.searchParams.get('idPassenger'), String(student.passengersId));
    assert.equal(u.searchParams.get('identificacion'), student.passengersIdentification);
    pdfReads++; return new Response(pdf,{headers:{'Content-Type':'application/pdf'}});
  }
  if (p==='/api/passenger/web/delete' && method==='DELETE') {
    const target=Number(u.searchParams.get('id')); assert.equal(target, second.passengersId);
    writes.push(target); pupils=pupils.filter(row=>row.passengersId!==target); return json({status:'success'});
  }
  if (p.endsWith('/count')) return json(0);
  if (method==='GET') return json([]);
  throw new Error('Operación de fixture inesperada: '+method+' '+p);
}

const lab=process.env.ANGULAR_LAB_URL;
if (lab && lab!=='http://127.0.0.1:4200') throw new Error('La prueba LAB sólo admite 4200.');
const servers = lab ? [] : [createAdminServer(fixture), createConsultationServer(fixture)];
for (const server of servers) { server.listen(0,'127.0.0.1'); await once(server,'listening'); }
const origins = lab ? [lab] : servers.map(server=>'http://127.0.0.1:'+server.address().port);
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined, args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  for (const [index,origin] of origins.entries()) {
    pupils=[student,second]; adults=[adult]; outage=false; countsUnavailable=false;
    const consultation=index===1;
    const context=await browser.newContext({viewport:{width:1280,height:860},serviceWorkers:'block',acceptDownloads:true});
    if (lab) await context.addInitScript(()=>localStorage.setItem('token','qa.roster.fixture'));
    await context.route('**/*',async route=>{
      const request=route.request(), url=new URL(request.url());
      if (lab && url.origin==='http://127.0.0.1:8084') {
        const headers={'Access-Control-Allow-Origin':lab,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS'};
        if (request.method()==='OPTIONS') return route.fulfill({status:204,headers});
        const response=await fixture(url,{method:request.method()});
        return route.fulfill({status:response.status,headers:{...headers,...Object.fromEntries(response.headers)},body:Buffer.from(await response.arrayBuffer())});
      }
      return url.origin===origin ? route.continue() : route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(8500); page.on('pageerror',error=>jsErrors.push(error.message));
    const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
    await page.goto(origin+'/tours');
    if (lab) {
      await page.locator('tr').filter({hasText:tour.collegeName}).locator('button').filter({has:page.locator('.alumnos-count')}).click();
    } else {
      await page.getByLabel('Correo electrónico').fill('agencia@example.invalid');
      await page.getByLabel('Contraseña').fill('solo-fixtures');
      await btn('Ingresar').click();
      await page.waitForURL(u=>u.pathname==='/tours');
      await page.goto(origin+'/tours?gira='+id+'&accion='+encodeURIComponent('Nómina'));
    }
    const roster=page.locator('app-tour-view-alumns-modal');
    const people=roster.locator('li.passenger');
    const group=name=>roster.getByRole('radio',{name,exact:true});
    const search=roster.getByRole('searchbox');
    const see=(loc)=>loc.waitFor({state:'visible'});
    const capture=async name=>{
      if (process.env.QA_IMAGES) {
        await mkdir(process.env.QA_IMAGES,{recursive:true});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await page.waitForTimeout(350); // Allow Chrome to repaint the overlay after resizing the viewport.
        await page.screenshot({path:resolve(process.env.QA_IMAGES,name+'.png'),animations:'disabled'});
      }
    };
    await see(people.filter({hasText:student.passengersNames}));
    assert.equal(await people.count(),2);
    assert.equal(await roster.locator('.head-total strong').innerText(),'3');
    await see(roster.getByText(tour.collegeName+' · 3B · 2026',{exact:true}));
    await see(roster.getByText('1 mujer · 0 hombres',{exact:true}));
    assert.equal(await group('Alumnos').isChecked(),true);
    await page.evaluate(()=>document.fonts.ready);
    if (!consultation) await capture((lab?'lab-':'')+'nomina-escritorio');
    for (const width of [1024,768,740,390,320]) {
      await page.setViewportSize({width,height:width<741?760:820});
      assert.ok(await roster.evaluate(el=>{
        const box=el.getBoundingClientRect(), viewport=document.documentElement.clientWidth;
        const within=element=>{
          const rect=element.getBoundingClientRect();
          return rect.width===0 || rect.left>=box.left-1 && rect.right<=box.right+1;
        };
        return box.left>=0 && box.right<=viewport+1 && el.scrollWidth<=el.clientWidth+1 &&
          Array.from(el.querySelectorAll('.roster-grid > *, .roster-toolbar > *, .roster-pager > *')).every(within) &&
          Array.from(el.querySelectorAll('.passenger > div')).every(cell=>cell.scrollWidth<=cell.clientWidth+1);
      }), 'Desborde horizontal a '+width+' px');
      assert.ok(await roster.locator('.close-roster').evaluate(el=>{
        const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      }), 'El botón para cerrar debe quedar accesible a '+width+' px');
      if (width===390) {
        assert.ok(await roster.locator('.roster-pager').evaluate(el=>{
          const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }));
        if (!consultation) await capture((lab?'lab-':'')+'nomina-movil');
        await btn('Ver ficha médica de Alma Sofía Andina Ejemplo',roster).click();
        const viewer=page.locator('app-medical-file-dialog'); await see(viewer.getByRole('link',{name:'Descargar PDF'}));
        await btn('Cerrar ventana',viewer).click();
      }
    }
    await page.setViewportSize({width:1280,height:860});
    await search.fill('julian brujula'); await see(roster.getByText('1–1 de 1 alumno',{exact:true}));
    assert.equal(await people.count(),1);
    await search.fill('qa910011-k'); await see(people.filter({hasText:student.passengersNames}));
    await search.fill('familia.muestra'); await see(people.filter({hasText:second.passengersNames}));
    await search.fill('texto inexistente'); await see(btn('Limpiar búsqueda',roster)); await btn('Limpiar búsqueda',roster).click();
    await roster.getByLabel('Ordenar por',{exact:true}).selectOption('passengersDiet');
    assert.ok((await people.first().innerText()).includes(second.passengersNames));
    await btn('Orden ascendente. Cambiar a descendente',roster).click();
    assert.ok((await people.first().innerText()).includes(student.passengersNames));
    await roster.getByLabel('Filas por página').selectOption({label:'10'});
    assert.equal(await btn('Página siguiente',roster).isDisabled(),true);
    await search.fill('alma');
    const downloadAction=lab ? btn('Descargar nómina en Excel',roster) : btn('Descargar informe de la nómina filtrada',roster);
    const filePromise=page.waitForEvent('download');
    await downloadAction.click();
    if (!lab) await page.getByRole('menuitem',{name:/Excel/}).click();
    const file=await filePromise;
    const book=xlsx.read(await readFile(await file.path()),{type:'buffer'});
    const exported=xlsx.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1});
    assert.equal(exported.length,2); assert.equal(exported[1][0],student.passengersIdentification); assert.equal(exported[1][2],'Andina Ejemplo');
    if (!lab) {
      const filePromise=page.waitForEvent('download'); await downloadAction.click(); await page.getByRole('menuitem',{name:/PDF/}).click();
      const pdfReport=await filePromise; assert.equal((await readFile(await pdfReport.path())).subarray(0,5).toString(),'%PDF-');
    }
    await search.fill('');
    await btn('Ver ficha médica de Alma Sofía Andina Ejemplo',roster).click();
    const viewer=page.locator('app-medical-file-dialog');
    await see(viewer.getByRole('link',{name:'Ver ficha en otra pestaña'}));
    const viewLink=viewer.getByRole('link',{name:'Ver ficha en otra pestaña'});
    const href=await viewLink.getAttribute('href');
    assert.ok(href.startsWith('blob:'+origin+'/'));
    const opening=context.waitForEvent('page');
    await viewLink.click();
    const preview=await opening;
    await preview.waitForURL(href);
    await preview.close();
    const pdfDownload=page.waitForEvent('download');
    await viewer.getByRole('link',{name:'Descargar PDF'}).click();
    assert.deepEqual(await readFile(await (await pdfDownload).path()),pdf);
    await btn('Cerrar ventana',viewer).click();
    if (consultation) {
      assert.equal(await roster.locator('.row-menu').count(),0);
      assert.equal(await roster.getByRole('button',{name:/Completar ficha/}).count(),0);
    } else {
      await btn('Completar ficha médica de Julián Brújula Muestra',roster).click();
      const form=page.locator('app-medical-record-dialog'); await see(form); await form.getByRole('button',{name:/cancelar|cerrar/i}).first().click();
      await btn('Acciones de Alma Sofía Andina Ejemplo',roster).click(); await page.getByRole('menuitem',{name:'Editar pasajero'}).click();
      const edit=page.locator('app-passenger-edit-dialog'); await see(edit); await edit.getByRole('button',{name:/cancelar|cerrar/i}).first().click();
    }
    await group('Acompañantes').check(); await see(people.filter({hasText:adult.passengersEmail}));
    assert.equal(await people.count(),1); assert.equal(await roster.locator('.medical').count(),0);
    if (!consultation) {
      await btn('Acciones de Elena Río Prueba',roster).click(); await page.getByRole('menuitem',{name:'Editar pasajero'}).click();
      const edit=page.locator('app-passenger-adult-edit-dialog'); await see(edit); await edit.getByRole('button',{name:/cancelar|cerrar/i}).first().click();
    }
    await group('Acompañantes').focus(); await page.keyboard.press('ArrowLeft');
    assert.equal(await group('Alumnos').isChecked(),true);
    outage=true; await btn('Actualizar nómina y conteos',roster).click(); await see(roster.getByRole('alert'));
    assert.equal(await roster.locator('.head-total strong').innerText(),'—');
    await group('Acompañantes').check(); await see(people.filter({hasText:adult.passengersEmail}));
    outage=false; countsUnavailable=true; await group('Alumnos').check(); await btn('Reintentar',roster).click();
    await see(people.filter({hasText:student.passengersNames}));
    assert.equal(await roster.locator('.head-total strong').innerText(),'3');
    await see(roster.getByText('Desglose sin información',{exact:true}).first());
    countsUnavailable=false;
    pupils=[{...student,medicalRecord:null, namePassengersAttorney:'', phonePassengersAttorney:'',
      emailPassengersAttorney:'contacto-de-prueba-extremadamente-largo-sin-espacios-abcdefghijklmnopqrstuvwxyz@example.invalid'},second];
    await btn('Actualizar nómina y conteos',roster).click(); await see(roster.getByText('Sin información',{exact:true}));
    await page.setViewportSize({width:320,height:680});
    const contact=people.first().locator('.contact');
    assert.ok(await contact.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.setViewportSize({width:1280,height:860}); pupils=[student,second]; adults=[]; await btn('Actualizar nómina y conteos',roster).click(); await group('Acompañantes').check();
    await see(roster.getByText('Sin acompañantes en esta gira.',{exact:true}));
    await group('Alumnos').check();
    if (!consultation) {
      for (const confirm of [false,true]) {
        await btn('Acciones de Julián Brújula Muestra',roster).click(); await page.getByRole('menuitem',{name:'Eliminar registro'}).click();
        await btn(confirm?'Sí, eliminar':'Cancelar').click();
      }
      await see(roster.getByText('1–1 de 1 alumno',{exact:true}));
    }
    await btn('Cerrar ventana',roster).click(); await roster.waitFor({state:'detached'});
    await context.close();
  }
  assert.deepEqual(jsErrors,[]);
  assert.deepEqual(writes,[second.passengersId]); assert.equal(pdfReads,2*origins.length);
  console.log('PASS nómina: grupos, conteos, consultas, orden, filtros, permisos, descargas, acciones, errores, paginación y cinco tamaños; únicamente fixtures locales.');
} finally { await browser?.close(); for (const server of servers) server.close(); }
