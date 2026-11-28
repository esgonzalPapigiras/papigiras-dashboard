import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { jsPDF } from 'jspdf';
import xlsx from 'xlsx';
import { createAdminServer } from './administracion-oficial.mjs';
import { createConsultationServer } from './consulta-oficial.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const tourId = '910001', tripCode = 'QA-GIRA';
const passengers = ['Alba', 'Bruno', 'Clara'].map((name, i) => ({
  passengersId: 910011 + i, passengersUuid: tourId, codigoGira: tripCode,
  passengersIdentification: 'QA-' + (i + 1), passengersNames: name, passengersFatherLastName: 'Ejemplo',
  passengersSex: ['M', ' apf ', 'MC'][i], passengersCourse: '3Q', collegeName: 'Colegio de muestra', medicalRecord: [false, true, null][i]
}));
const [pending, complete, unknown] = passengers;
complete.codigoGira = ''; // This row carries only the numeric tour reference.
unknown.passengersUuid = '';
unknown.codigoGira = 'QA-SIN-ENLACE';
unknown.collegeName = 'Colegio del Valle';
const destination = 'Lago de muestra';
const requests = [], errors = [];
let responseMode = 'pdf';
const document = new jsPDF();
document.text('Ficha de prueba - Bruno Ejemplo', 20, 30);
const pdf = Buffer.from(document.output('arraybuffer'));
const json = (data, status = 200) => Response.json(data, {status});

async function api(input, options) {
  const {pathname, searchParams} = new URL(input);
  if (pathname === '/api/auth/login') return json({token:'solo-fixture'});
  assert.equal(options.headers.Authorization, 'Bearer solo-fixture');
  assert.equal(options.method, 'GET');
  if (pathname === '/api/passenger/web/get/all') return json(passengers);
  if (pathname === '/api/tour/sales/web/getFull') {
    return json([{tourSalesId:Number(tourId), tourSalesUuid:tripCode, collegeName:'Colegio de muestra', detalle:{seasonClient:'2026', toursName:destination}}]);
  }
  if (pathname === '/app/services/get/pdf/view/medical-records') {
    requests.push(Object.fromEntries(searchParams));
    assert.equal(searchParams.get('tourId'), tourId);
    assert.equal(searchParams.get('idPassenger'), String(complete.passengersId));
    assert.equal(searchParams.get('identificacion'), complete.passengersIdentification);
    if (responseMode === 'forbidden') return json({}, 403);
    if (responseMode === 'offline') return json({}, 503);
    if (responseMode === 'invalid') return json({error:'fixture'});
    return new Response(pdf, {headers:{'Content-Type':'application/pdf'}});
  }
  if (pathname === '/api/buses/getAll') return json([{id:1, patente:'QAAB12', marca:'Marca de prueba',empresa:'Transportes de muestra'}]);
  return json(pathname.endsWith('/count') ? 0 : []);
}

const servers = [createConsultationServer(api), createAdminServer(api)];
for (const server of servers) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
}
const origins = servers.map(s => 'http://127.0.0.1:' + s.address().port);
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const context = await browser.newContext({viewport:{width:1440, height:900}, serviceWorkers:'block'});
  await context.route('**/*', route => origins.includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror', err => errors.push(err.message));
  const modal = page.getByRole('dialog');
  const row = name => page.locator('.dir-item').filter({has:page.locator('.record-name b', {hasText:name})});
  const available = row(complete.passengersNames).getByRole('button', {name:/Ficha médica completa/});
  const close = () => modal.getByRole('button', {name:'Cerrar ventana'}).click();
  async function capture(name) {
    if (!process.env.QA_IMAGES) return;
    await mkdir(process.env.QA_IMAGES, {recursive:true});
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.locator('.cdk-overlay-container .ng-animating').first().waitFor({state:'hidden'});
    await page.screenshot({path:resolve(process.env.QA_IMAGES, name + '.png'), animations:'disabled'});
  }

  const filters = page.getByRole('region', {name:'Filtros de pasajeros'});
  const select = (name, value) => filters.getByRole('combobox', {name,exact:true}).selectOption(value);
  const count = page.locator('.dir-index header span');
  const clearFilters = page.getByRole('button', {name:'Limpiar filtros',exact:true});
  const filteredReport = page.getByRole('button', {name:'Descargar informe de los registros filtrados'});
  async function checkFilters(captureDesktop) {
    assert.equal(await filters.getByRole('combobox').count(), 6);
    const roles = [[pending,'Alumno','school'],[complete,'Acompañante','group'],[unknown,'Sin clasificar','help_outline']];
    for (const [person, label, icon] of roles) {
      const badge = row(person.passengersNames).locator('.passenger-role');
      assert.equal(await badge.getAttribute('data-role'), label);
      assert.equal(await badge.locator('[aria-hidden="true"]').textContent(), icon);
      assert.ok((await badge.textContent()).includes(label));
    }
    if (captureDesktop) await capture('sexo-y-tipo');
    await select('Sexo', 'Masculino');
    assert.equal(await page.locator('.record-detail h2').innerText(), 'Alba Ejemplo');
    await select('Sexo', 'Sin clasificar');
    assert.equal(await count.innerText(), '1');
    assert.equal(await page.locator('.record-detail .passenger-role').getAttribute('data-role'), 'Sin clasificar');
    await select('Sexo', 'Femenino');
    assert.equal(await count.innerText(), '1');
    assert.equal(await page.locator('.record-detail .passenger-role').getAttribute('data-role'), 'Acompañante');
    await clearFilters.click();
    await select('Colegio', 'Colegio de muestra');
    assert.equal(await count.innerText(), '2');
    assert.deepEqual(await filters.getByLabel('Código de gira').locator('option').allTextContents(), ['Todos los códigos',tripCode]);
    await select('Código de gira', tripCode);
    await select('Destino', destination);
    await select('Temporada', '2026');
    await select('Ficha médica', 'Completa');
    await select('Sexo', 'Femenino');
    assert.equal(await count.innerText(), '1');
    assert.equal(await page.locator('.record-detail h2').innerText(), 'Bruno Ejemplo');
    await available.waitFor();
    if (captureDesktop) await capture('filtros-pasajeros-escritorio');

    await filteredReport.click();
    const exported = page.waitForEvent('download');
    await page.getByRole('menuitem', {name:/Excel/}).click();
    const report = xlsx.read(await readFile(await (await exported).path()), {type:'buffer'});
    const [first, ...extra] = xlsx.utils.sheet_to_json(report.Sheets.Datos);
    assert.equal(extra.length, 0);
    assert.equal(first.Nombre, 'Bruno Ejemplo');
    assert.equal(first.Destino, destination);
    assert.equal(first.Sexo, 'Femenino');
    assert.equal(first['Tipo de pasajero'], 'Acompañante');
    assert.equal(first['Ficha médica'], 'Completa');
    assert.equal(report.Sheets.Resumen.B4.v, 1);
    assert.ok(report.Sheets.Resumen.B2.v.includes('Ficha médica: Completa'));

    await select('Sexo', '');
    await select('Ficha médica', 'Pendiente');
    assert.equal(await page.locator('.record-detail h2').innerText(), 'Alba Ejemplo');
    const search = page.getByRole('searchbox');
    await search.fill('Clara');
    await page.getByText('No hay coincidencias.', {exact:false}).waitFor();
    assert.equal(await filteredReport.isDisabled(), true);
    await clearFilters.click();
    assert.equal(await search.inputValue(), 'Clara');
    assert.equal(await page.locator('.record-detail h2').innerText(), 'Clara Ejemplo');
    await search.fill('');
    await select('Ficha médica', 'Por verificar');
    assert.equal(await count.innerText(), '1');
    assert.equal(await page.locator('.record-detail h2').innerText(), 'Clara Ejemplo');
    await clearFilters.click();
    assert.equal(await count.innerText(), '3');
  }

  for (const [index, origin] of origins.entries()) {
    await page.goto(origin + '/tours');
    await page.getByLabel('Correo electrónico').fill('agencia@example.invalid');
    await page.getByLabel('Contraseña').fill('solo-fixtures');
    await page.getByRole('button', {name:'Ingresar', exact:true}).click();
    await page.waitForURL(url => url.pathname === '/tours');
    const before = requests.length;
    await page.goto(origin + '/passenger');
    await row(pending.passengersNames).locator('.medical-tag', {hasText:'Ficha médica pendiente'}).waitFor();
    await row(unknown.passengersNames).locator('.medical-tag', {hasText:'Ficha médica por verificar'}).waitFor();
    await available.waitFor();
    assert.equal(await row(pending.passengersNames).getByRole('button', {name:/[Ff]icha médica/}).count(), 0);
    assert.equal(await page.locator('.record-detail button', {hasText:'Completar ficha médica'}).isVisible(), index === 1);
    assert.equal(requests.length, before);
    if (index === 0) await capture('listado-ficticio');
    await checkFilters(index === 0);
    await row(pending.passengersNames).locator('.dir-row').click();
    assert.equal(requests.length, before);
    await available.focus();
    await page.keyboard.press('Enter');
    await modal.getByText('Bruno Ejemplo', {exact:true}).waitFor();
    const download = modal.getByRole('link', {name:'Descargar PDF'});
    await download.waitFor();
    const downloadEvent = page.waitForEvent('download');
    await download.click();
    const file = await downloadEvent;
    assert.equal(file.suggestedFilename(), 'Bruno Ejemplo - QA-2.pdf');
    assert.deepEqual(await readFile(await file.path()), pdf);

    const openTab = context.waitForEvent('page');
    await modal.getByRole('link', {name:'Ver ficha en otra pestaña'}).click();
    const tab = await openTab;
    await tab.waitForURL(url => url.protocol === 'blob:' && url.origin === origin);
    await tab.waitForFunction(() => document.contentType === 'application/pdf');
    assert.equal(await tab.evaluate(() => window.opener === null), true);
    await tab.close();
    await close();
    assert.equal(requests.length, before + 1);
    assert.equal(await page.locator('.record-detail h2').innerText(), 'Alba Ejemplo');

    const search = page.getByRole('searchbox');
    await search.fill(complete.passengersNames);
    await page.locator('.record-detail').getByRole('button', {name:'Ver ficha médica'}).click();
    await download.waitFor();
    await close();
    await search.fill('');
  }

  await page.goto(origins[0] + '/passenger');
  responseMode = 'offline';
  await available.click();
  await modal.getByRole('alert').getByText(/No se pudo obtener/).waitFor();
  assert.equal(await modal.getByRole('link').count(), 0);
  responseMode = 'invalid';
  await modal.getByRole('button', {name:'Reintentar'}).click();
  await modal.getByText('El archivo recibido no se puede abrir como PDF.').waitFor();
  responseMode = 'pdf';
  await modal.getByRole('button', {name:'Reintentar'}).click();
  await modal.getByRole('link', {name:'Descargar PDF'}).waitFor();
  await close();
  responseMode = 'forbidden';
  await available.click();
  await modal.getByText(/Tu cuenta no tiene permiso/).waitFor();
  assert.equal(await modal.getByRole('link').count(), 0);
  await close();
  responseMode = 'pdf';

  await page.setViewportSize({width:390, height:844});
  await page.reload();
  await available.waitFor();
  await capture('listado-movil-ficticio');
  const toggleFilters = page.getByRole('button', {name:/^Filtros/});
  assert.equal(await toggleFilters.getAttribute('aria-expanded'), 'false');
  await toggleFilters.click();
  await select('Temporada','2026');
  await select('Sexo','Femenino');
  await select('Ficha médica','Completa');
  await capture('sexo-movil');
  for (const width of [320,390]) {
    await page.setViewportSize({width, height:844});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await filters.getByLabel('Destino').isVisible(), true);
    assert.equal(await filters.getByLabel('Sexo',{exact:true}).isVisible(), true);
  }
  await toggleFilters.click();
  assert.equal(await count.innerText(), '1');
  await clearFilters.click();
  await available.click();
  await modal.getByRole('link', {name:'Descargar PDF'}).waitFor();
  await capture('acciones-movil-ficticias');
  await close();
  assert.equal(await page.locator('.dir-index').isVisible(), true);
  await row(complete.passengersNames).locator('.dir-row').click();
  await page.getByRole('button', {name:'Volver al listado'}).click();
  await available.waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  const beforeBadId = requests.length;
  complete.passengersUuid = tripCode;
  await page.reload();
  await available.click();
  await modal.getByText(/Falta identificar al pasajero o su gira/).waitFor();
  assert.equal(await modal.getByRole('link').count(), 0);
  assert.equal(requests.length, beforeBadId);
  await close();
  complete.passengersUuid = tourId;

  await page.goto(origins[0] + '/bus');
  const bus = page.locator('.dir-row', {hasText:'QAAB12'});
  await page.getByRole('combobox',{name:'Empresa',exact:true}).selectOption('Transportes de muestra');
  await bus.click();
  await page.locator('.record-detail h2', {hasText:'QAAB12'}).waitFor();
  assert.equal(await page.locator('.dir-row-actions').count(), 0);
  assert.deepEqual(errors, []);
  console.log('Pasajeros: seis filtros combinables y tipo de pasajero, contador, búsqueda, exportación filtrada, ficha médica y navegación móvil verificados en consulta y administración con datos ficticios.');
} finally {
  await browser?.close();
  for (const server of servers) server.close();
}
