import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import xlsx from 'xlsx';
import { resolve } from 'node:path';
import { createConsultationServer } from './consulta-oficial.mjs';
import { createAdminServer } from './administracion-oficial.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

// Both servers below use this in-memory API; the browser can only access their loopback origins.
const id = 910001, code = 'QA-910001', base = '/api/tour/sales/web/';
const trip = {tourSalesId:id,tourSalesUuid:code,collegeName:'Colegio de ejemplo 01',addCourse:'3Q',tour:'Sur',
  tourSalesInit:'2026-11-25',tourSalesFinal:'2026-12-05',detalle:{seasonClient:'2026'},hotelName:null};
const passengerCounts = [1,0,42,null,1,1,1,1,1,1,1,128];
const tours = passengerCounts.map((alumnosCount,i) => ({...trip,alumnosCount,tourSalesId:id+i,tourSalesUuid:'QA-'+(id+i),collegeName:'Colegio de ejemplo '+String(i+1).padStart(2,'0')}));
const catalogue = [{id:17,patente:'QAAB12',marca:'Marca de ejemplo',modelo:null,anoBus:2024,empresa:null},
  {id:18,patente:'QAAB13',marca:'Otra marca',modelo:'Modelo de ejemplo',anoBus:2025,empresa:'Empresa de ejemplo'}];
const people = ['Ana Ejemplo','Diego Muestra','Luz Prueba'].map((name,i) => ({coordinatorId:91+i,coordinatorName:name.split(' ')[0],coordinatorLastname:name.split(' ')[1],coordinatorRut:'QA-'+i}));
let selected = [91,92], buses = [], drivers = [], files = [], failUpload = false, failHotel = true, writes = 0, auths = 0, assigns = 0;
let replies = 'ok', checksOffline = 0, uploadPosts = 0, accessPosts = 0;
let crewUnavailable=false, failNextDriverVerification=false, holdCrewRead;
const activities = [{itinerary_id:17,itinerary_name:'Visita de ejemplo',itinerary_description:'Visita al lago'}];
let programActivities = [];
const contents = new Map(), visitedTeams = new Set(), problems = [];
const jsonify = (value,status=200) => new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
async function fixture(input,options) {
  const u=new URL(input), p=u.pathname, method=options.method;
  if(p==='/api/auth/login') {
    const form=await new Response(options.body).json();
    assert.equal(form.email,'agencia@example.invalid'); assert.equal(form.password,'solo-fixtures');
    auths++; return jsonify({token:'solo-fixture'});
  }
  assert.equal(options.headers.Authorization,'Bearer solo-fixture');
  if(method!=='GET') writes++;
  if (p===base+'getFull') return jsonify(tours.map(t => ({...t,tourSalesBusSelected:t.tourSalesId===id && buses.length>0,
    tourSalesCoordinatorSelected:t.tourSalesId===id && selected.length>0,addSegurityPolicyDoc:t.tourSalesId===id && files.some(f=>f.documentType==='poliza')})));
  const team=p.match(/\/tours\/(\d+)\/coordinators$/);
  if(team) {
    const tour=Number(team[1]); visitedTeams.add(tour);
    if(tour===id+2) return jsonify({},503);
    if(method==='PUT') { assert.equal(tour,id); selected=(await new Response(options.body).json()).coordinatorIds; }
    const ids=tour===id?selected:tour===id+11?[93]:[];
    return jsonify(ids.map(n=>{const c=people.find(row=>row.coordinatorId===n);return {coordinatorId:n,name:c.coordinatorName,lastname:c.coordinatorLastname,active:true};}));
  }
  if(p==='/api/coordinator/web/get') return jsonify(people);
  if(p==='/api/buses/getAll') return jsonify(catalogue);
  if(p===base+'get/bus') return jsonify(buses);
  if(p===base+'create/bus') {
    assert.equal(Number(u.searchParams.get('id')),id);
    const link=await new Response(options.body).json(); assert.equal(link.bus_id,17); assigns++; buses.push({...link,tourTripulationId:25}); return jsonify(link);
  }
  if(p==='/api/buses/remove/25' && method==='DELETE'){buses=[];return new Response(null,{status:204});}
  if(p===base+'get/tripulation') {
    if(Number(u.searchParams.get('id'))!==id) return jsonify([]);
    if(crewUnavailable) return jsonify({},503);
    const snapshot=drivers.slice();
    if(holdCrewRead) {const hold=holdCrewRead;holdCrewRead=undefined;hold.started();await hold.until;}
    return jsonify(snapshot);
  }
  if(p===base+'delete/tripulation' && method==='DELETE') {
    assert.equal(Number(u.searchParams.get('idTour')),id);
    drivers=drivers.filter(person=>person.tourTripulationId!==Number(u.searchParams.get('id')));
    return new Response(null,{status:204});
  }
  if(p===base+'create/tripulation' || p===base+'update/tripulation') {
    const row=await new Response(options.body).json(); assert.equal(row.tourTripulationTypeId,1);
    if(p===base+'create/tripulation'){assert.equal(u.searchParams.get('id'),String(id));row.tourTripulationId=57;drivers.push(row);} else drivers=[row];
    if(failNextDriverVerification) {crewUnavailable=true;failNextDriverVerification=false;}
    return jsonify(row);
  }
  if(p===base+'tours/'+id+'/hotel' && method==='PUT') {
    const data=await new Response(options.body).json();
    if(failHotel){failHotel=false;return jsonify({},503);}
    tours[0].hotelName=data.hotelName||null;return jsonify({hotelName:tours[0].hotelName,addHotel:!!tours[0].hotelName});
  }
  if(p===base+'get/id'){assert.equal(u.searchParams.get('id'),code);return jsonify(tours[0]);}
  if(p===base+'getDocument') {if(checksOffline>0){checksOffline--;return jsonify({},503);} assert.equal(u.searchParams.get('idtour'),String(id));return jsonify(files);}
  if(p===base+'s3/upload') {
    uploadPosts++;
    const body=await new Request('http://fixture.invalid/',{...options,redirect:'error'}).formData();
    assert.equal(body.get('Uuid'),code);assert.equal(body.get('folder'),'documentosextras');
    if(failUpload){failUpload=false;return jsonify({},503);}
    const file=body.get('file'), kind=body.get('tipoDoc');
    files.push({documentId:String(files.length+1),documentType:kind==='contract'?'Contract':kind,documentName:file.name,visibleToAll:false});
    contents.set(file.name,Buffer.from(await file.arrayBuffer()));
    if (replies === 'missing') { contents.delete(file.name); return jsonify({},503); }
    if (replies === 'wrong') { contents.get(file.name)[2] ^= 1; return jsonify({code:'0'}); }
    if (replies === 'lost') return new Response('respuesta sin JSON',{status:200});
    return jsonify({code:'0',route:code+'/documentosextras/'});
  }
  if(p===base+'download'){assert.equal(u.searchParams.get('folderName'),code);const data=contents.get(u.searchParams.get('fileName'));
    return data ? new Response(data) : new Response(null,{status:404});}
  if(p===base+'changeDocument'){accessPosts++;files.find(f=>f.documentId===u.searchParams.get('documentId')).visibleToAll=u.searchParams.get('visibleToAll')==='true';if(replies==='lost-access'){checksOffline=3;return jsonify({},502);} return new Response(null,{status:204});}
  if(p==='/api/tours/web/get') return jsonify([{tours_id:3,longName:'Programa de ejemplo', toursName:'QA'}]);
  if(p==='/api/activities/web/get') return jsonify(activities);
  if(p==='/api/touradd/web/activities/getlist') return jsonify(programActivities);
  if(p==='/api/touradd/web/activities/create') {
    const row=await new Response(options.body).json(); assert.equal(row.idTour,3);assert.equal(row.idActivity,17);
    programActivities.push({tourActivitiesId:35,itineraryName:activities[0].itinerary_name}); return jsonify(row);
  }
  if(p.endsWith('/count'))return jsonify(0);
  if(method==='GET') return jsonify([]);
  problems.push(method+' '+p); return jsonify({},404);
}
const servers=[createAdminServer(fixture),createConsultationServer(fixture)];
for(const s of servers){s.listen(0,'127.0.0.1');await once(s,'listening');}
const [admin,view]=servers.map(s=>'http://127.0.0.1:'+s.address().port);
let browser;
const pics=process.env.QA_IMAGES;
async function capture(page,name){if(pics){await mkdir(pics,{recursive:true});await page.screenshot({path:resolve(pics,name+'.png')});}}
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined, args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const context=await browser.newContext({viewport:{width:1220,height:850},serviceWorkers:'block'});
  await context.route('**/*',r=>[admin,view].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>problems.push(e.message));
  const button=t=>page.getByRole('button',{name:t,exact:true});
  async function login(origin,path) {
    await page.goto(origin+path);
    await page.getByLabel('Correo electrónico').fill('agencia@example.invalid');
    await page.getByLabel('Contraseña').fill('solo-fixtures');
    await button('Ingresar').click();await page.waitForURL(url=>url.pathname==='/tours');
  }
  const action=(origin,key)=>page.goto(origin+'/tours?gira='+id+'&accion='+encodeURIComponent(key));
  const close=async()=>{await button('Cerrar ventana').click();await page.locator('mat-dialog-container').waitFor({state:'detached'});};
  await login(view,'/tours');
  await page.getByText('Coordinadores · Ana Ejemplo · Diego Muestra',{exact:true}).waitFor();
  await page.getByText('Equipo por verificar',{exact:true}).waitFor();
  assert.ok(await page.getByText('Sin coordinador asignado',{exact:true}).count()>0);
  const tripRow = i => page.locator('.trip-entry').filter({has:page.getByText(tours[i].collegeName,{exact:true})});
  const countLabel = async i => (await tripRow(i).locator('.passenger-count').innerText()).replace(/\s+/g,' ').trim();
  for (const [i,label] of ['1 pasajero','0 pasajeros','42 pasajeros','Pasajeros Por verificar'].entries()) {
    assert.equal(await countLabel(i),label);
  }
  for (const width of [1440,1024,768,390,320]) {
    await page.setViewportSize({width,height:850});
    assert.ok(await tripRow(2).evaluate(row=>{
      const badge=row.querySelector('.passenger-count');
      const icons=row.querySelectorAll('.req-icon');
      const count=badge.getBoundingClientRect(), first=icons[0].getBoundingClientRect();
      return icons.length===6 && badge.nextElementSibling===icons[0] && count.right<=first.left
        && count.top<first.bottom && first.top<count.bottom
        && Array.from(icons).every(icon=>icon.getBoundingClientRect().right<=row.getBoundingClientRect().right+1);
    }), 'La cantidad debe preceder a los seis indicadores a '+width+' px');
    if (pics && (width===1440 || width===390)) {
      await mkdir(pics,{recursive:true});
      await tripRow(2).screenshot({path:resolve(pics,'pasajeros-'+width+'.png')});
    }
  }
  await page.setViewportSize({width:1220,height:850});
  await page.getByLabel('Buscar giras').fill(tours[2].collegeName);
  assert.equal(await page.locator('.trip-entry').count(),1);
  assert.equal(await countLabel(2),'42 pasajeros');
  await page.getByLabel('Buscar giras').fill('');
  assert.equal(visitedTeams.has(id+11),false);
  await page.getByRole('button',{name:'Página siguiente'}).click();
  await page.getByText('Coordinador · Luz Prueba',{exact:true}).waitFor();
  assert.equal(await countLabel(11),'128 pasajeros');
  for(const [key,title] of [['Bus','Buses de la gira'],['Chofer','Choferes de la gira'],['Coordinador','Coordinadores de la gira'],['Seguro','Documentos de la gira'],['Hotel','Alojamiento']]){
    await action(view,key);await page.getByRole('heading',{name:title,exact:true}).waitFor();
    assert.equal(await page.locator('mat-dialog-container').getByRole('button',{name:/Asignar bus|Agregar chofer|Elegir archivo|Guardar/}).count(),0);
    assert.equal(await page.locator('mat-dialog-container input:not([type="hidden"])').count(),0);
    await close();
  }
  assert.equal(writes,0);
  await login(admin,'/tours?gira='+id+'&accion=Bus');
  await page.getByRole('radio',{name:/QAAB12/}).check();
  await capture(page,'seleccion-de-bus');
  await button('Asignar bus').click();await page.getByText('Bus asignado a la gira.').waitFor();
  await close();await action(admin,'Bus');await page.locator('.ts-row').filter({hasText:'QAAB12'}).waitFor();
  assert.equal(await page.getByRole('radio',{name:/QAAB12/}).count(),0);assert.equal(assigns,1);
  await close();
  const detailUrl=admin+'/tours?gira='+id;
  const crewTask=page.locator('.trip-task').filter({hasText:'Choferes'});
  const crewStatus=crewTask.locator('.task-status');
  const statusIs=text=>crewStatus.getByText(text,{exact:true}).waitFor();
  const fields={
    name:page.getByLabel('Nombre completo'),rut:page.getByLabel('RUT',{exact:true}),
    country:page.getByRole('combobox',{name:'País del teléfono'}),phone:page.getByLabel('Teléfono',{exact:true}),
    birth:page.getByLabel('Fecha de nacimiento',{exact:true})
  };
  const saveDriver=button('Guardar chofer');
  let release,started;
  const waiting=new Promise(done=>{started=done;});
  holdCrewRead={started,until:new Promise(done=>{release=done;})};
  await page.goto(detailUrl);await waiting;await statusIs('Consultando…');
  await crewTask.click();await button('Agregar chofer').click();await fields.name.fill('Chofer de ejemplo');
  const baselineWrites=writes;
  assert.match(await fields.country.locator('option:checked').innerText(),/Chile \(\+56\)/);
  await fields.rut.pressSequentially('999100180');
  assert.equal(await fields.rut.inputValue(),'99.910.018-0');
  assert.ok(await page.locator('#driver-rut-error').isVisible());assert.ok(await saveDriver.isDisabled());
  await page.locator('#trip-driver-form').evaluate(form=>form.requestSubmit());
  assert.equal(writes,baselineWrites);
  await fields.rut.fill('');await fields.rut.pressSequentially('99910018k');
  assert.equal(await fields.rut.inputValue(),'99.910.018-K');
  await fields.phone.fill('12x');await fields.phone.blur();
  assert.ok(await page.locator('#driver-phone-error').isVisible());assert.ok(await saveDriver.isDisabled());
  await fields.phone.fill('221234567');assert.ok(await saveDriver.isEnabled());
  await fields.phone.fill('987654321');
  await fields.birth.fill('31-02-2000');await fields.birth.blur();
  assert.ok(await page.locator('#driver-date-error').isVisible());assert.ok(await saveDriver.isDisabled());
  await fields.birth.fill('31-12-2099');assert.ok(await saveDriver.isDisabled());
  await fields.birth.fill('');await fields.birth.pressSequentially('29022000');
  assert.equal(await fields.birth.inputValue(),'29-02-2000');assert.ok(await saveDriver.isEnabled());
  await capture(page,'chofer-formulario');
  failNextDriverVerification=true;
  await saveDriver.click();await button('Reintentar consulta').waitFor();
  assert.equal(writes,baselineWrites+1);await statusIs('Consulta no disponible');
  crewUnavailable=false;await button('Reintentar consulta').click();
  await page.getByText('Chofer guardado en esta gira.').waitFor();
  assert.equal(writes,baselineWrites+1);
  assert.equal(drivers[0].tourTripulationIdentificationId,'99.910.018-K');
  assert.equal(drivers[0].tourTripulationPhoneId,'+56987654321');
  assert.equal(drivers[0].fechaNacimiento,'2000-02-29');
  await page.getByText(/Nacimiento 29-02-2000/).waitFor();await capture(page,'chofer-asignado');
  await close();await statusIs('Completo');
  const oldResponse=page.waitForResponse(r=>r.url().includes('/get/tripulation?id='+id));
  release();await oldResponse;await statusIs('Completo');
  await crewTask.click();await button('Agregar chofer').click();await fields.name.fill('Chofer duplicado');
  await fields.rut.fill('99910018k');await saveDriver.click();
  await page.getByText('Este chofer ya está asignado a la gira.').waitFor();assert.equal(writes,baselineWrites+1);
  await button('Cancelar edición').click();await button('Editar').click();
  assert.equal(await fields.birth.inputValue(),'29-02-2000');
  await fields.name.fill('Chofer actualizado');
  await fields.country.selectOption({label:'España (+34)'});await fields.phone.fill('612345678');
  await page.getByLabel('Elegir fecha en el calendario').fill('1999-03-01');
  assert.equal(await fields.birth.inputValue(),'01-03-1999');
  await saveDriver.click();await page.getByText('Chofer actualizado',{exact:true}).waitFor();
  assert.equal(drivers[0].tourTripulationPhoneId,'+34612345678');
  assert.equal(drivers[0].fechaNacimiento,'1999-03-01');
  await close();await action(view,'Chofer');
  await page.getByText(/Tel\. \+34 612 34 56 78 · Nacimiento 01-03-1999/).waitFor();assert.equal(await button('Editar').count(),0);
  await close();await page.goto(detailUrl);await statusIs('Completo');
  crewUnavailable=true;await button('Actualizar ficha').click();await statusIs('Consulta no disponible');
  await crewTask.click();await button('Reintentar consulta').waitFor();
  crewUnavailable=false;await button('Reintentar consulta').click();await page.getByText('Chofer actualizado',{exact:true}).waitFor();
  await button('Quitar').click();await button('Quitar chofer').click();
  await page.getByText('Chofer retirado de la gira.').waitFor();await close();await statusIs('Pendiente');
  drivers=[{tourTripulationId:58,tourTripulationTypeId:1,tourTripulationNameId:'Chofer de prueba anterior',
    tourTripulationIdentificationId:'123?',tourTripulationPhoneId:'xyz',fechaNacimiento:'1995-08-04'}];
  await crewTask.click();await page.getByText('Revisar RUT y teléfono').waitFor();await button('Editar').click();
  assert.ok(await saveDriver.isDisabled());assert.equal(await fields.birth.inputValue(),'04-08-1995');
  await fields.rut.fill('999100198');await fields.phone.fill('+34 612 34 56 78');
  assert.equal(await fields.phone.inputValue(),'612345678');
  assert.match(await fields.country.locator('option:checked').innerText(),/España/);
  await fields.phone.fill('');await fields.birth.fill('');await saveDriver.click();
  await page.getByText('Chofer guardado en esta gira.').waitFor();
  assert.equal(drivers[0].tourTripulationPhoneId,'');assert.equal(drivers[0].fechaNacimiento,undefined);
  await close();
  await action(admin,'Hotel');await page.getByLabel('Nombre del hotel').fill('Hotel de ejemplo');await button('Guardar alojamiento').click();
  await page.locator('.ts-feedback').waitFor();assert.equal(await page.getByLabel('Nombre del hotel').inputValue(),'Hotel de ejemplo');
  await button('Guardar alojamiento').click();await page.getByText('Alojamiento guardado.').waitFor();await close();
  await action(admin,'Hotel');assert.equal(await page.getByLabel('Nombre del hotel').inputValue(),'Hotel de ejemplo');await close();
  await action(admin,'Seguro');await page.getByRole('button',{name:'Seguro',exact:true}).waitFor();
  const file={name:'seguro-de-ejemplo.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\ncontenido de ejemplo\n%%EOF')};
  await page.locator('input[type=file]').setInputFiles(file);failUpload=true;
  await page.getByText(/Al subirlo, solo la agencia/).waitFor();
  await button('Subir documento').click();await button('Comprobar carga').waitFor();
  await button('Comprobar carga').click();await button('Volver a subir').waitFor();assert.equal(uploadPosts,1);
  replies='lost';await button('Volver a subir').click();await page.getByText('Documento guardado y comprobado.').waitFor();
  assert.equal(uploadPosts,2);replies='ok';await close();
  await action(admin,'Seguro');await page.getByText(file.name,{exact:true}).waitFor();
  const downloading=page.waitForEvent('download');await button('Descargar').click();assert.equal((await downloading).suggestedFilename(),file.name);
  await page.getByText('Solo el equipo de la gira',{exact:true}).waitFor();
  await button('Comprobar archivo').click();await page.getByText('Archivo disponible para descargar. Solo el equipo de la gira.').waitFor();
  await button('Cambiar quién puede verlo').click();
  await page.getByRole('radio',{name:/Compartir con las familias/}).check();
  await button('Cancelar').click();assert.equal(accessPosts,0);
  await button('Cambiar quién puede verlo').click();
  await page.getByRole('radio',{name:/Compartir con las familias/}).check();
  await capture(page,'elegir-visibilidad');
  replies='lost-access';await button('Compartir con las familias').click();
  await button('Comprobar acceso').waitFor();await page.getByText('Acceso pendiente de confirmar').waitFor();
  await button('Comprobar acceso').click();await page.getByText('Visible para apoderados y alumnos',{exact:true}).waitFor();
  assert.equal(accessPosts,1);replies='ok';
  await capture(page,'documento-compartido');
  await page.locator('input[type=file]').setInputFiles(file);await page.getByText(/Ya existe un archivo con ese nombre/).waitFor();
  await button('Cambiar quién puede verlo').click();await page.getByRole('radio',{name:/Solo el equipo/}).check();
  await button('Dejar solo para el equipo').click();await page.getByText('Solo el equipo de la gira',{exact:true}).waitFor();assert.equal(accessPosts,2);
  await button('Contrato').click();await page.locator('input[type=file]').setInputFiles({...file,name:'contrato.pdf'});replies='missing';
  await button('Subir documento').click();await button('Comprobar carga').waitFor();assert.equal(uploadPosts,3);
  assert.equal(await page.getByText('Documento guardado y comprobado.').count(),0);
  contents.set('contrato.pdf',file.buffer);replies='ok';await button('Comprobar carga').click();
  await page.getByText('Documento guardado y comprobado.').waitFor();assert.equal(uploadPosts,3);
  await page.locator('input[type=file]').setInputFiles({...file,name:'otra-copia.pdf'});replies='wrong';await button('Subir documento').click();
  await page.getByText(/no coincide con el archivo elegido/).waitFor();assert.equal(uploadPosts,4);
  replies='ok';await button('Cerrar comprobación').click();
  await page.setViewportSize({width:390,height:720});await page.getByRole('button',{name:/^Seguro/}).click();
  assert.ok(await page.locator('mat-dialog-content').evaluate(c=>c.scrollWidth<=c.clientWidth+1));
  await capture(page,'acceso-interno-movil');await page.setViewportSize({width:1220,height:850});
  await close();await action(admin,'Coordinador');await page.getByRole('checkbox',{name:/Luz Prueba/}).check();
  await button('Guardar asignación').click();await page.getByText('Equipo guardado en esta gira.').waitFor();await close();
  await page.goto(admin+'/tours');await page.getByText('Coordinadores · Ana Ejemplo · Diego Muestra · Luz Prueba',{exact:true}).waitFor();
  await capture(page,'coordinadores-en-giras');
  await page.setViewportSize({width:390,height:720});await action(admin,'Bus');await page.locator('.ts-row').filter({hasText:'QAAB12'}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
  const box=await page.getByRole('dialog').boundingBox();assert.ok(box.width<=390 && box.height<=720);
  await capture(page,'bus-en-movil');
  await close();await action(admin,'Chofer');await button('Agregar chofer').click();
  assert.ok(await page.getByLabel('Nombre completo').isVisible());
  assert.ok(await page.locator('mat-dialog-content').evaluate(c=>c.scrollWidth<=c.clientWidth+1));
  await capture(page,'chofer-en-movil');
  await page.setViewportSize({width:1220,height:850});
  await page.goto(view+'/tours');await page.getByText('Coordinadores · Ana Ejemplo · Diego Muestra · Luz Prueba',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Descargar informe de las giras filtradas'}).click();
  const exported=page.waitForEvent('download');
  await page.getByRole('menuitem',{name:/Excel/}).click();
  const book=xlsx.readFile(await (await exported).path());
  const cells=xlsx.utils.sheet_to_json(book.Sheets.Datos,{header:1});
  assert.ok(cells.some(row=>row.includes('Coordinadores asignados')));
  assert.ok(cells.some(row=>row.includes('Ana Ejemplo · Diego Muestra · Luz Prueba')));
  assert.ok(cells.some(row=>row.includes('Luz Prueba')));
  const before=writes;
  await action(view,'Seguro');await page.getByText(file.name,{exact:true}).waitFor();await page.getByText('Solo el equipo de la gira',{exact:true}).waitFor();assert.equal(await button('Cambiar quién puede verlo').count(),0);
  contents.delete(file.name);await button('Comprobar archivo').click();await page.getByText(/no encontró el archivo para descargar/).waitFor();
  contents.set(file.name,file.buffer);await button('Comprobar archivo').click();await page.getByText('Archivo disponible para descargar. Solo el equipo de la gira.').waitFor();assert.equal(writes,before);
  await page.goto(admin+'/programs');await button('Actividades del programa').click();
  await page.getByRole('checkbox',{name:/Visita de ejemplo/}).check();await button('Agregar al programa').click();
  await page.getByText('Actividades agregadas al programa.').waitFor();await close();
  await page.goto(view+'/programs');await button('Actividades del programa').click();
  await page.getByText('Visita de ejemplo',{exact:true}).waitFor();assert.equal(await button('Agregar al programa').count(),0);
  assert.deepEqual(problems,[]);assert.equal(auths,2);
  console.log('OK · WEB-020: bytes confirmados, fallo real, respuesta perdida, archivo ausente o distinto, permisos, relecturas y cero reenvíos automáticos. Choferes: RUT, teléfono, fecha, alta, edición, retiro, legado, consulta, carreras y reintentos. Regresiones de giras, descargas y ancho móvil.');
} finally { await browser?.close(); await Promise.all(servers.map(s=>new Promise(resolve=>{s.close(resolve);s.closeAllConnections();}))); }
