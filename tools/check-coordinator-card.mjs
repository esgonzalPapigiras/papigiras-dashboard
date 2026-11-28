import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import XLSX from 'xlsx';
import {createConsultationServer} from './consulta-oficial.mjs';
import {createAdminServer} from './administracion-oficial.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const row = {coordinatorId:910001, coordinatorName:'Sol', coordinatorLastname:'de Muestra', coordinatorRut:'QA-EQUIPO',
  coordinatorFechaNacimiento:'1996-01-15', coordinatorOficina:'Oficina anterior QA', coordinatorEmpresa:'Empresa anterior QA'};
const columns = Object.entries({coordinatorRut:'RUT', coordinatorName:'Nombres', coordinatorLastname:'Apellidos',
  coordinatorFechaNacimiento:'Fecha de nacimiento', coordinatorOficina:'Oficina', coordinatorEmpresa:'Empresa'})
  .map(([key,label],i) => ({key,label,required:i<3}));
const counts = {added:0, edited:0, removed:0, unchanged:0};
const reviews = [];
const datestring = row.coordinatorFechaNacimiento;
const fileRoot = process.env.QA_COORDINATOR_WORKBOOKS;
async function adminFile(complete) {
  if (fileRoot) return readFile(resolve(fileRoot, complete ? 'completa.xlsx' : 'vacia.xlsx'));
  const wb = XLSX.utils.book_new();
  const headings = columns.map(c => c.label);
  const data = XLSX.utils.aoa_to_sheet([headings.concat('Referencia de fila'),
    ...(complete ? [columns.map(c=>row[c.key]).concat('fila de prueba')] : [])]);
  data['!cols'] = [...columns.map(() => ({wch:21})), {hidden:true}];
  XLSX.utils.book_append_sheet(wb, data, 'Datos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Columna en Datos'],...headings.map(h=>[h])]), 'Instrucciones');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Catálogo de prueba','coordinator','revisión anterior']]), '_Papigiras');
  return XLSX.write(wb, {type:'buffer',bookType:'xlsx',bookSST:true});
}

async function service(input, options) {
  const url = new URL(input), path = url.pathname;
  if (path === '/api/auth/login') return Response.json({token:'operador-ficticio'});
  assert.equal(options.headers.Authorization,'Bearer operador-ficticio');
  if (path === '/api/coordinator/web/get') return Response.json([row]);
  if (path === '/api/admin/planillas/coordinator/ficha')
    return Response.json({base:'revisión de prueba',columns,row:url.searchParams.has('id') ? {values:row} : null,choices:{}});
  if (path === '/api/admin/planillas/coordinator/archivo')
    return new Response(await adminFile(url.searchParams.get('plantilla')==='false'));
  if (path === '/api/admin/planillas/coordinator/individual/revisar' || path === '/api/admin/planillas/coordinator/individual/confirmar') {
    const body = await new Response(options.body).json();
    if (path.endsWith('/confirmar')) {
      assert.equal(body.confirmation,'confirmación de prueba');
      assert.deepEqual(body.row,reviews[reviews.length-1]);
      return Response.json({...counts,[body.row.action==='create'?'added':'edited']:1});
    }
    reviews.push(body);
    const action = body.action==='create' ? 'add' : 'edit';
    return Response.json({issues:[],changes:[{action,label:'Sol de Muestra',fields:['Fecha de nacimiento']}],
      counts:{...counts,[action==='add'?'added':'edited']:1},confirmation:'confirmación de prueba'});
  }
  return new Response(null,{status:404});
}

const servers = [createConsultationServer(service),createAdminServer(service)];
for (const server of servers) {server.listen(0,'127.0.0.1'); await once(server,'listening');}
const origins = servers.map(s=>'http://127.0.0.1:'+s.address().port);
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const context=await browser.newContext({viewport:{width:1440,height:850},serviceWorkers:'block'});
  await context.route('**/*', r=>origins.includes(new URL(r.request().url()).origin) ? r.continue() : r.abort());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  async function screenshot(name) {
    if (!process.env.QA_IMAGES) return;
    await mkdir(process.env.QA_IMAGES,{recursive:true});
    await page.screenshot({path:resolve(process.env.QA_IMAGES,name+'.png'),animations:'disabled'});
  }
  async function download(control) {
    const next = page.waitForEvent('download');
    await control.click();
    const bytes = await readFile(await (await next).path());
    return {bytes,book:XLSX.read(bytes,{cellStyles:true,type:'buffer'})};
  }
  const button = name => page.getByRole('button',{name,exact:true});
  function hiddenColumns(sheet, legacy) {
    const headers = XLSX.utils.sheet_to_json(sheet,{header:1})[0];
    for (const [i,key] of headers.entries()) {
      const hidden = (legacy ? ['coordinatorOficina','coordinatorEmpresa'] : ['Oficina','Empresa','Referencia de fila']).includes(key);
      assert.equal(Boolean(sheet['!cols']?.[i]?.hidden), hidden, key);
    }
    assert(headers.includes(legacy ? 'coordinatorFechaNacimiento':'Fecha de nacimiento'));
  }

  for (const [i,origin] of origins.entries()) {
    row.coordinatorFechaNacimiento=datestring;
    await page.goto(origin+'/coordinator');
    await page.getByLabel('Correo').fill('qa@example.invalid');
    await page.getByLabel('Contraseña').fill('control-ficticio');
    await button('Ingresar').click();
    const detail=page.getByRole('region',{name:'Ficha del registro'});
    await detail.getByText('15-01-1996',{exact:true}).waitFor();
    await page.locator('.dir-row').getByText('Nacimiento · 15-01-1996',{exact:true}).waitFor();
    assert.equal(await page.getByText(/^(Oficina|Empresa)( anterior QA)?$/).count(),0);
    assert.equal(await page.getByRole('option',{name:/^(Empresa|Oficina)$/}).count(),0);
    const more=button('Más acciones de la ficha');
    assert.equal(await more.count(),i);
    if (i) {
      await more.click();
      await page.getByRole('menuitem',{name:/Cambiar foto de perfil/}).waitFor();
      await page.getByRole('menuitem',{name:/Eliminar registro/}).waitFor();
      assert.equal(await page.getByRole('menuitem',{name:/Ver foto de perfil/}).count(),0);
      await page.keyboard.press('Escape');
      await screenshot('coordinador-escritorio');
    }
    await button('Ver foto de perfil').click();
    await page.locator('mat-dialog-container').waitFor();
    await button('Cerrar').click();
    await page.getByRole('button',{name:/Descargar informe/}).click();
    const report=await download(page.getByRole('menuitem',{name:/Excel/}));
    const [record]=XLSX.utils.sheet_to_json(report.book.Sheets.Datos);
    assert.equal(record['Fecha de nacimiento'],'15-01-1996');
    assert(!('Empresa' in record) && !('Oficina' in record));

    if (!i) {
      for (const [name,full] of [['Descargar plantilla',false],['Descargar planilla completa',true]]) {
        await button('Planillas').click();
        const {book}=await download(page.getByRole('menuitem',{name:new RegExp(name)}));
        const table=book.Sheets[book.SheetNames[0]];
        hiddenColumns(table,true);
        assert.equal(table.D1.v,'coordinatorFechaNacimiento');
        if (full) assert.equal(table.D2.v,datestring);
      }
    } else {
      for (const edit of [false,true]) {
        await button(edit?'Editar ficha':'Nuevo coordinador').click();
        const dialog=page.getByRole('dialog');
        const birth=dialog.getByLabel('Fecha de nacimiento');
        await birth.waitFor();
        assert.equal(await dialog.getByLabel(/Oficina|Empresa/).count(),0);
        if (!edit) {
          await dialog.getByLabel(/Nombres/).fill('Sol');
          await dialog.getByLabel(/Apellidos/).fill('de Muestra');
          await dialog.getByLabel(/RUT/).fill('QA-ALTA');
        }
        await birth.fill('1997-02-18');
        await button('Revisar cambios').click();
        await button('Confirmar cambios').click();
        await button('Listo').click();
        const request=reviews[reviews.length-1];
        assert.equal(request.action,edit?'edit':'create');
        assert.equal(request.values.coordinatorOficina,edit?row.coordinatorOficina:'');
        assert.equal(request.values.coordinatorEmpresa,edit?row.coordinatorEmpresa:'');
        assert.equal(request.values.coordinatorFechaNacimiento,'1997-02-18');
      }
      await button('Planilla Excel').click();
      for (const full of [false,true]) {
        if (full) await page.getByRole('radio',{name:/Reemplazar listado con Excel/}).check();
        const {bytes,book}=await download(button(full?'Descargar listado completo':'Descargar plantilla vacía'));
        hiddenColumns(book.Sheets.Datos,false);
        const guide=book.Sheets.Instrucciones;
        for (const field of ['Oficina','Empresa','Fecha de nacimiento']) {
          const cell=Object.keys(guide).find(k=>/^A\d+$/.test(k) && guide[k].v===field);
          assert(cell,field);
          assert.equal(Boolean(guide['!rows'][XLSX.utils.decode_cell(cell).r]?.hidden),field!=='Fecha de nacimiento');
        }
        assert(book.Sheets._Papigiras);
        if (fileRoot) await writeFile(resolve(fileRoot, full?'completa-visible.xlsx':'vacia-visible.xlsx'),bytes);
      }
      await button('Cancelar').click();
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('.dir-row').click();
    await detail.getByText('15-01-1996',{exact:true}).waitFor();
    assert(await button('Ver foto de perfil').isVisible());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    if (!i) await screenshot('coordinador-movil');
    await button('Ver foto de perfil').click();
    await button('Cerrar').click();
    await page.setViewportSize({width:1440,height:850});
    for (const [value,expected] of [['','Sin registrar'],['31/02/1996','Por verificar'],['15/01/1996','15-01-1996']]) {
      row.coordinatorFechaNacimiento=value;
      await page.reload();
      await detail.locator('dl > div').filter({hasText:'Fecha de nacimiento'}).locator('dd').getByText(expected,{exact:true}).waitFor();
    }
    console.log((i?'Administración':'Consulta')+' · ficha, foto directa y planillas verificadas en escritorio y móvil.');
  }
  assert.equal(reviews.length,2);
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  for (const server of servers) {server.closeAllConnections();server.close();}
}
