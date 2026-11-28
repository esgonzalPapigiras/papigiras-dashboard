// Exercise the two formats with the same rows a filtered directory supplies to the exporter.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const xlsx = require('xlsx');
global.Blob ||= require('node:buffer').Blob;
require.extensions['.ts'] = function loadTypeScript(mod, file) {
  const options = {target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS};
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:options}).outputText, file);
};

const {reportBlob} = require('../src/app/operations/report.ts');
const {medicalFileName} = require('../src/app/models/passengerList.ts');
const {documentLabel} = require('../src/app/models/document.ts');
const {directories, directoryFilterOptions, selectRecords} = require('../src/app/operations/directory.ts');
const {passengerDirectoryRows} = require('../src/app/passengers/passenger-directory.ts');

function checkPassengerFilters() {
  const cases = [
    ['M','Masculino','Alumno'], [' f ','Femenino','Alumno'],
    ...['AM','pm','APM'].map(code=>[code,'Masculino','Acompañante']),
    ...['AF',' pf ','APF'].map(code=>[code,'Femenino','Acompañante']),
    ...['MC','FC','MX','',null,undefined].map(code=>[code,'Sin clasificar','Sin clasificar'])
  ];
  for (const [code, sex, role] of cases) {
    const original = {passengersSex:code, passengersType:'Acompañante', passengersNames:'QA'};
    const [row] = passengerDirectoryRows([Object.freeze(original)], []);
    assert.deepEqual([row.sexLabel, row.roleLabel, row.passengersSex], [sex, role, code]);
  }
  const north = {tourSalesId:101, tourSalesUuid:'QA-N', tour:'Norte', collegeName:'Colegio Sol', detalle:{seasonClient:'2026'}};
  const south = {tourSalesId:102, tourSalesUuid:'QA-S', tour:'Sur', collegeName:'Colegio Río', tourSalesInit:'2027-01-10'};
  const people = [
    {passengersId:1, passengersNames:'Ana', passengersUuid:'101', medicalRecord:false},
    {passengersId:2, passengersNames:'Beto', codigoGira:'QA-N', medicalRecord:true},
    {passengersId:3, passengersNames:'Cora', passengersUuid:'QA-S', medicalRecord:true},
    {passengersId:4, passengersNames:'Dani', idTour:'102', medicalRecord:null}
  ];
  const spec = directories.passengers;
  const rows = passengerDirectoryRows(people, [north,south]);
  const matches = (filters, query='') => selectRecords(spec, rows, query, filters, spec.title, false).map(p => p.passengersId);
  assert.deepEqual(matches({collegeName:'Colegio Sol'}), [1,2]);
  assert.deepEqual(matches({codigoGira:'QA-S'}), [3,4]);
  assert.deepEqual(matches({destinationLabel:'Norte'}), [1,2]);
  assert.deepEqual(matches({seasonLabel:'2027'}), [3,4]);
  assert.deepEqual(matches({medicalStatus:'Completa'}), [2,3]);
  assert.deepEqual(matches({medicalStatus:'Pendiente'}), [1]);
  assert.deepEqual(matches({medicalStatus:'Por verificar'}), [4]);
  assert.deepEqual(matches({codigoGira:'QA-S',medicalStatus:'Completa'}, 'colegio rio'), [3]);
  assert.deepEqual(directoryFilterOptions(spec.filters, rows, {seasonLabel:'2026'}).codigoGira, ['QA-N']);
  assert.equal(passengerDirectoryRows(people, [north,{...south,tourSalesUuid:'QA-N'}])[1].destinationLabel, 'Por verificar');
  assert.equal(passengerDirectoryRows([{...people[0], codigoGira:'QA-S'}], [north,south])[0].destinationLabel, 'Por verificar');
  const partial = passengerDirectoryRows(people, []);
  assert.equal(partial.length, people.length);
  assert.equal(partial[0].seasonLabel, 'Por verificar');
  assert.equal(partial[1].codigoGira, 'QA-N');
  assert.equal(partial[1].medicalStatus, 'Completa');
}

async function check() {
  checkPassengerFilters();
  const report = {
    title:'Revisión de giras', context:'Colegio de muestra · Temporada de prueba',
    columns:['Colegio','Curso','Código','Destino','Temporada','Nómina','Bus','Chofer','Coordinadores','Seguro','Programa'],
    rows:Array.from({length:140}, (_,i) => ['Colegio de muestra','3° B',i,'Pucón',2026,38,'Pendiente','Completo','Por verificar','Completo',i===0?'=1+1':'Programa'])
  };
  const date = new Date('2026-11-24T12:00:00Z');
  const file = async format => Buffer.from(await (await reportBlob(report, format, date)).arrayBuffer());
  const book = xlsx.read(await file('xlsx'),{type:'buffer'});
  assert.deepEqual(book.SheetNames,['Datos','Resumen']);
  assert.deepEqual(xlsx.utils.sheet_to_json(book.Sheets.Datos,{header:1}),[report.columns,...report.rows]);
  assert.equal(book.Sheets.Datos.C2.t,'n');
  assert.equal(book.Sheets.Datos.K2.f,undefined);
  assert.equal(book.Sheets.Resumen.B2.v,report.context);
  assert.equal(book.Sheets.Resumen.B4.v,report.rows.length);
  const pdf = (await file('pdf')).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-'));
  assert.ok((pdf.match(/\/Type\s*\/Page\b/g)||[]).length>1);
  assert.equal(medicalFileName({passengersNames:'Niña',passengersFatherLastName:'de muestra',passengersIdentification:'DEMO-1'}),'Niña de muestra - DEMO-1.pdf');
  assert.equal(documentLabel('gira'),'Programa');
  assert.equal(documentLabel('Otro tipo'),'Otro tipo');
  console.log('Excel verificado con 140 registros, columnas y tipos. PDF multipágina, nombres de archivo y documentos verificados.');
}
check().catch(error => {console.error(error);process.exitCode=1;});
