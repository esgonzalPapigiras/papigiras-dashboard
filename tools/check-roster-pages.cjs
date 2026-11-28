const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');
const rxjs = require('rxjs');

// Exercise the component with arrays and cancellable observables alone. No browser, API or stored identity is needed.
const filename = join(__dirname, '../src/app/tours/tour-view-alumns-modal/tour-view-alumns-modal.component.ts');
const js = ts.transpileModule(readFileSync(filename, 'utf8'), {compilerOptions: {
  target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, experimentalDecorators: true
}}).outputText;
const decorate = () => () => {};
const modules = {'@angular/core': {Component: decorate, Inject: decorate, ViewChild: decorate},
  'environments/environment': {environment:{readOnly:false}}, 'rxjs':rxjs};
const sandbox = {exports: {}, require: name => modules[name] || {}};
runInNewContext(js, sandbox);
const rows = Array.from({length:13}, (_,i)=>({passengersNames:'Fila de prueba '+(i+1)}));
const model = new sandbox.exports.TourViewAlumnsModalComponent(null,{id:910001},null);
model.scrollArea = {nativeElement: {querySelector:()=>null}};
model.lists.students = rows;
model.apply();
assert.equal(model.pageRows.length,5);
model.goPage(1); assert.equal(model.pageRows[0],rows[5]);
model.goPage(1); assert.equal(model.pageRows.length,3);
model.goPage(1); assert.equal(model.page,2);
model.query = 'Fila de prueba 12'; model.apply(true);
assert.equal(model.page,0); assert.equal(model.pageRows[0],rows[11]);
model.clearSearch(); model.pageSize = 10; model.apply(true);
model.goPage(1); assert.equal(model.first,10); assert.equal(model.pageRows.length,3);
model.lists.students=rows.slice(0,4); model.apply(); assert.equal(model.page,0);
model.goPage(-1); assert.equal(model.first,0);

const oldRequest = new rxjs.Subject(), currentRequest = new rxjs.Subject();
let nextRequest = oldRequest;
const api = {listAlumn:()=>nextRequest, listAcompanantes:()=>rxjs.of([]), obtenerDetalleGira:()=>rxjs.of({})};
const live = new sandbox.exports.TourViewAlumnsModalComponent(null,{id:910001},api);
live.refresh(); nextRequest=currentRequest; live.refresh();
oldRequest.next(rows); assert.equal(live.total,null);
currentRequest.next(rows); assert.equal(live.total,13);
oldRequest.error(new Error('obsolete')); assert.equal(live.errors.students,false);
currentRequest.next(null); assert.equal(live.total,0); assert.equal(live.errors.students,false);
live.ngOnDestroy(); assert.equal(currentRequest.observed,false);
console.log('PASS paginación, última página, búsqueda, cambio de tamaño, altas/bajas, respuesta vacía y cancelación de lecturas anteriores.');
