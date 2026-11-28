import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import xlsx from 'xlsx';
import { createConsultationServer } from './consulta-oficial.mjs';
import { createAdminServer } from './administracion-oficial.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const trips = [];
function add(school, course, start, end) {
  const id = 910001 + trips.length;
  trips.push({tourSalesId:id, tourSalesUuid:'QA-'+id, collegeName:school, addCourse:course, tour:'Ruta austral',
    tourSalesInit:start, tourSalesFinal:end, detalle:{seasonClient:'2026'}, alumnosCount:3});
}
add('Colegio Laguna de Ejemplo','3A','2026-11-28','2026-12-06');
add('Colegio Valle de Ejemplo','4B','2026-12-01','2026-12-02');
add('Colegio Mirador de Ejemplo','3C','2026-12-02','2026-12-02');
add('Liceo Río de Ejemplo','3D','2026-12-02','2026-12-10');
add('Colegio Sendero de Ejemplo','4E','2026-12-06','2026-12-18');
add('Colegio Bosque de Ejemplo','3F','2026-12-13','2026-12-21');
add('Colegio Caleta de Ejemplo','3A','2026-12-29','2027-01-04');
add('Colegio Isla de Ejemplo','4B','2027-02-07','2027-02-14');
add('Colegio sin regreso de ejemplo','4A','2026-12-01','');
add('Colegio con fechas invertidas','3C','2026-12-19','2026-12-02');
add('Colegio Prado de Ejemplo','3C','2026-12-02','2026-12-05');
add('Colegio Cerro de Ejemplo','4F','2026-12-07','2026-12-14');
add('Colegio Bisiesto de Ejemplo','3A','2028-02-29','2028-03-02');
const [laguna,valle,mirador] = trips;
const problems = [];
let writes=0;
function json(value) { return new Response(JSON.stringify(value), {headers:{'Content-Type':'application/json'}}); }
async function fixture(input, init) {
  const path = new URL(input).pathname;
  if (path === '/api/auth/login' && init.method === 'POST') return json({token:'solo-fixture'});
  assert.equal(init.headers.Authorization,'Bearer solo-fixture');
  if (init.method !== 'GET') { writes++; return new Response(null,{status:405}); }
  if (path.endsWith('/getFull')) return json(trips);
  if (path.endsWith('/coordinators')) return json([{coordinatorId:910001,name:'Ana',lastname:'Ejemplo',active:true}]);
  return json(path.endsWith('/count') ? 0 : []);
}
const servers=[createConsultationServer(fixture),createAdminServer(fixture)];
let browser;
try {
  for (const server of servers) { server.listen(0,'127.0.0.1'); await once(server,'listening'); }
  const [viewer,admin]=servers.map(s=>'http://127.0.0.1:'+s.address().port);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined, args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const ctx=await browser.newContext({ viewport:{width:1440,height:1000}, locale:'es-CL', timezoneId:'America/Santiago', serviceWorkers:'block' });
  await ctx.route('**/*', route=>[viewer,admin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const page=await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>problems.push(e.message));
  const name=(s)=>page.getByRole('button',{name:s,exact:true});
  const heading=(title)=>page.getByRole('heading',{level:2,name:title});
  async function login(url) {
    await page.goto(url);
    await page.getByLabel('Correo electrónico').fill('qa@example.invalid');
    await page.getByLabel('Contraseña').fill('solo-fixtures');
    await name('Ingresar').click();
    await page.waitForURL(u=>u.pathname==='/tours');
  }
  async function jump(date) {
    const input=page.getByLabel('Ir a fecha',{exact:true});
    await input.fill(date);
    await input.dispatchEvent('change');
    await page.waitForURL(u=>u.searchParams.get('fecha')===date);
  }
  async function capture(label) {
    if (!process.env.QA_IMAGES) return;
    await mkdir(process.env.QA_IMAGES,{recursive:true});
    await page.locator('.tour-workspace').screenshot({path:resolve(process.env.QA_IMAGES,label+'.png')});
  }
  const calendarUrl=viewer+'/tours?vista=calendario&fecha=2026-12-02';
  await login(calendarUrl);
  await heading(/diciembre de 2026/i).waitFor();
  assert.equal(await name('Calendario').getAttribute('aria-pressed'),'true');
  const weekOne=page.locator('.calendar-week').first();
  const cross=weekOne.locator('a.cal-bar').filter({hasText:laguna.collegeName});
  assert.equal(await cross.evaluate(a=>a.style.gridColumn),'2 / span 6');
  const overflow=weekOne.getByRole('button',{name:/Ver las 5 giras del miércoles,? 2 de diciembre/i});
  await overflow.waitFor();
  const quietDay = weekOne.locator('.overflow-days > div').nth(5);
  assert.equal(await quietDay.getByRole('button').count(), 1);
  // When two long trips remain on a Saturday, both have visible lanes.
  assert.equal(await page.locator('.calendar-week').nth(2).locator('.overflow-days > div').nth(5).getByRole('button').count(),0);
  await capture('calendario-mensual');
  await overflow.click();
  await heading(/miércoles,? 2 de diciembre/i).waitFor();
  assert.equal(await page.locator('.agenda-trip').count(),5);
  assert.equal(await page.locator('.agenda-trip').filter({hasText:mirador.collegeName}).locator('.event-label').textContent(),'Salida y regreso');
  assert.equal(await page.locator('.agenda-trip').filter({hasText:valle.collegeName}).locator('.event-label').textContent(),'Regreso');
  await page.locator('.agenda-trip').first().locator('.team').filter({hasText:'Ana Ejemplo'}).waitFor();
  await capture('calendario-diario');
  await page.locator('.agenda-trip').filter({hasText:mirador.collegeName}).click();
  await page.getByRole('heading',{name:mirador.collegeName,exact:true}).waitFor();
  await page.getByRole('link',{name:'Volver al calendario'}).click();
  await heading(/miércoles,? 2 de diciembre/i).waitFor();
  await name('Semana').click();
  await heading(/30 nov.*6 dic.*2026/i).waitFor();
  assert.equal(await page.locator('.calendar.week .cal-bar').count(),6);
  await capture('calendario-semanal');
  await name('Período siguiente').click(); await heading(/7.*13 dic.*2026/i).waitFor();
  await name('Período anterior').click(); await heading(/30 nov.*6 dic.*2026/i).waitFor();

  await name('Cronograma').click();
  await page.locator('.gantt-bar').first().waitFor();
  await page.getByLabel('Horizonte del cronograma').selectOption({label:'2 semanas'});
  await page.waitForURL(u=>u.searchParams.get('semanas')==='2');
  await page.locator('.gantt-identity').first().locator('.team').filter({hasText:'Ana Ejemplo'}).waitFor();
  const line=(s)=>page.locator('.gantt-line').filter({has:page.locator('strong',{hasText:s})});
  const leftBar=line(laguna.collegeName).locator('.gantt-bar');
  assert.match(await leftBar.getAttribute('class'),/from-before/);
  const width=await leftBar.evaluate(b=>parseFloat(b.style.width));
  assert.equal(width,50);
  assert.ok(Math.abs(await line(mirador.collegeName).locator('.gantt-bar').evaluate(b=>parseFloat(b.style.width)) - 100/14) < .001);
  await page.locator('.undated summary').click(); assert.equal(await page.locator('.undated a').count(),2);
  await page.locator('.undated summary').click();
  await capture('cronograma');
  const school=page.getByLabel('Buscar giras');
  await school.fill('Mirador');await page.waitForFunction(()=>document.querySelectorAll('.gantt-identity').length===1);
  await name('Listado').click();await page.locator('.trip-entry').waitFor();assert.equal(await page.locator('.trip-entry').count(),1);
  await name('Cronograma').click();assert.equal(await school.inputValue(),'Mirador');
  await page.locator('.gantt-identity').first().click();
  await page.getByRole('link',{name:'Volver al cronograma'}).click();
  assert.equal(await school.inputValue(),'Mirador');
  await school.fill('');
  await name('Calendario').click(); await name('Día').click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:/Descargar informe de las giras del período/}).click();
  await page.getByRole('menuitem',{name:/Excel/}).click();
  const book=xlsx.readFile(await (await download).path());
  const rows=xlsx.utils.sheet_to_json(book.Sheets.Datos,{header:1});
  assert.equal(rows.length,6); assert.ok(rows.flat().includes(mirador.collegeName));
  await jump('2027-01-31');
  await name('Mes').click(); await name('Período siguiente').click();
  await heading(/febrero de 2027/i).waitFor();
  assert.equal(await page.getByLabel('Ir a fecha').inputValue(),'2027-02-28');
  await jump('2028-02-29');await name('Día').click();
  assert.equal(await page.locator('.agenda-trip').count(),1);
  await jump('2027-01-20');
  assert.ok(await page.getByRole('button',{name:/Descargar informe de las giras del período/}).isDisabled());
  await page.getByRole('button',{name:/Ir a la próxima salida/}).click();
  await heading(/7 de febrero/i).waitFor();
  await name('Hoy').click();
  const today=await page.evaluate(()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
  await page.waitForURL(u=>u.searchParams.get('fecha')===today);

  await page.setViewportSize({width:390,height:820});
  await page.goto(calendarUrl);await heading(/diciembre de 2026/i).waitFor();
  await page.getByRole('button',{name:/miércoles,? 2 de diciembre.*5 giras/i}).click();
  await page.locator('.agenda-trip').first().waitFor();
  await name('Mes').click(); await capture('calendario-movil');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
  await name('Cronograma').click();await page.locator('.gantt-scroll').waitFor();
  assert.ok(await page.locator('.gantt-scroll').evaluate(e=>{
    if (e.scrollWidth <= e.clientWidth) return false;
    e.scrollLeft = 120; e.scrollTop = 90;
    const frame=e.getBoundingClientRect();
    const axis=e.querySelector('.gantt-axis').getBoundingClientRect();
    const label=e.querySelector('.gantt-identity').getBoundingClientRect();
    return Math.abs(frame.top-axis.top) < 2 && Math.abs(frame.left-label.left) < 2;
  }));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
  await login(admin+'/tours?vista=cronograma&fecha=2026-12-02');
  await page.locator('.gantt-identity').first().waitFor();
  assert.equal(await name('Cronograma').getAttribute('aria-pressed'),'true');
  assert.deepEqual(problems,[]); assert.equal(writes,0);
  console.log('OK · Ambas vistas locales, períodos, superposiciones y fechas límite, navegación, filtros, informe y móvil. Sin escrituras a la API.');
} finally {
  if (browser) await browser.close();
  for (const server of servers) if (server.listening) await new Promise(resolve=>server.close(resolve));
}
