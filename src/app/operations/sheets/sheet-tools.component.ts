import { Component, EventEmitter, Inject, Input, OnInit, Output } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { coordinatorWorkbook, isHiddenCoordinatorField } from './coordinator-workbook';
import { saveAs } from 'file-saver';
import { environment } from '../../../environments/environment';

type Action = 'workbook' | 'create' | 'edit' | 'delete';
interface DialogData { module: string; title: string; action: Action; id?: number; tripCode?: string; createLabel: string; }
interface Column { key: string; label: string; required: boolean; }
interface Editor {
  base: string; columns: Column[]; row: { values: Record<string, string> } | null;
  choices: Record<string, { value: string; label: string }[]>;
}
interface Counts { added: number; edited: number; removed: number; unchanged: number; }
interface Review {
  counts: Counts; issues: {line?: number; message: string}[];
  changes: {action: string; label: string; line: number; fields: string[]}[];
  confirmation: string | null;
}

@Component({
  selector: 'app-sheet-tools',
  template: `
    <ng-container *ngIf="!readOnly">
      <ng-container *ngIf="recordId == null; else record">
        <button class="pilo-primary" (click)="open('create')"><i class="mi" aria-hidden="true">add</i>{{createLabel}}</button>
        <button class="pilo-secondary" (click)="open('workbook')"><i class="mi" aria-hidden="true">table_chart</i>Planilla Excel</button>
      </ng-container>
      <ng-template #record>
        <button class="pilo-secondary" (click)="open('edit', recordId)">Editar ficha</button>
        <button class="pilo-secondary" (click)="open('delete', recordId)">Eliminar</button>
      </ng-template>
    </ng-container>`,
  styles: [':host { display:inline-flex; flex-wrap:wrap; gap:8px; }']
})
export class SheetToolsComponent {
  @Input() module = '';
  @Input() title = '';
  @Input() createLabel = 'Nuevo registro';
  @Input() recordId?: number;
  @Output() saved = new EventEmitter<void>();
  readonly readOnly = environment.readOnly;
  constructor(private dialog: MatDialog) {}
  open(action: Action, id?: number) {
    if (this.readOnly || ((action === 'edit' || action === 'delete') && !id)) return;
    const data: DialogData = {module:this.module, title:this.title, createLabel:this.createLabel, action, id};
    this.dialog.open(SheetDialogComponent, {data, width:'670px', maxWidth:'95vw', maxHeight:'92vh',
      ariaLabel: this.title + ' · Gestión de datos', autoFocus:false}).afterClosed().subscribe(changed => {
      if (changed) this.saved.emit();
    });
  }
}

@Component({
  selector: 'app-sheet-dialog', templateUrl: './sheet-dialog.html', styleUrls:['./sheet-dialog.scss']
})
export class SheetDialogComponent implements OnInit {
  editor?: Editor; review?: Review; result?: Counts;
  values: Record<string,string> = {};
  file?: File;
  sync = false;
  busy = false; saving = false; error = ''; emptyConfirmed = false; page = 0; issuePage = 0;
  shownAction = '';
  visibleChanges: Review['changes'] = [];
  readonly pageSize = 12;
  get removalText() {
    const n = this.review.counts.removed;
    const singular = {buses:'bus',branch:'oficina',comunnes:'comuna',school:'colegio',coordinator:'coordinador',
      passengers:'pasajero',activities:'actividad',programs:'programa',suppliers:'proveedor',tours:'gira'}[this.data.module] || 'registro';
    const noun = n === 1 ? singular : (this.data.title || 'registros').toLowerCase();
    if (this.review.issues.length) return 'La planilla pide eliminar ' + n + ' ' + noun + '.';
    return (n === 1 ? 'Se eliminará ' : 'Se eliminarán ') + n + ' ' + noun + ' al confirmar.';
  }
  showChanges(action: string) {
    this.shownAction = action; this.page = 0;
    this.visibleChanges = action ? this.review.changes.filter(change => change.action === action) : this.review.changes;
  }
  readonly actionNames: Record<string,string> = {add:'Agregar', edit:'Modificar', delete:'Eliminar'};
  private baseUrl = environment.apiUrl + '/api/admin/planillas/' + encodeURIComponent(this.data.module);
  constructor(@Inject(MAT_DIALOG_DATA) public data: DialogData, private http: HttpClient,
              public ref: MatDialogRef<SheetDialogComponent>) {}
  ngOnInit() {
    if (this.data.action === 'workbook') this.ref.updateSize('35rem');
    else this.load();
  }
  get title() {
    if (this.result) return 'Cambios guardados';
    if (this.review) return 'Revisar cambios';
    return ({workbook:'Planilla de ' + this.data.title.toLowerCase(), create:this.data.createLabel,
      edit:'Editar ficha', delete:'Eliminar registro'})[this.data.action];
  }
  get headers() { return new HttpHeaders({Authorization:localStorage.getItem('token') || ''}); }
  get emptying() {
    const c = this.review?.counts;
    return this.data.action === 'workbook' && c && c.removed > 0 && !c.added && !c.unchanged && !c.edited;
  }
  private async run(work: () => Promise<void>) {
    if (this.busy || environment.readOnly) return;
    this.busy = true; this.error = '';
    try { await work(); } catch (e) {
      this.error = e?.status === 404 ? 'La operación de planillas aún no está disponible en este servidor. No se aplicó ningún cambio.' : e?.error?.message || (e?.status === 0 ? 'Se perdió la conexión. Puedes reintentar.' :
        'No se pudo completar la solicitud. Revisa la conexión y los permisos de administración.');
    } finally { this.busy = false; this.saving = false; this.ref.disableClose = !!this.result; }
  }
  load() { this.run(async () => {
    const params = this.data.id == null ? new HttpParams() : new HttpParams().set('id',String(this.data.id));
    this.editor = await firstValueFrom(this.http.get<Editor>(this.baseUrl+'/ficha', {headers:this.headers, params}));
    for (const col of this.editor.columns) this.values[col.key] = this.editor.row?.values[col.key] ?? '';
    if (this.data.module === 'coordinator') {
      // Keep values in the signed edit payload, including fields hidden from the form.
      this.editor.columns = this.editor.columns.filter(col => !isHiddenCoordinatorField(col.key));
    }
  }); }
  chooseMode(replace: boolean) {
    this.sync = replace;
    this.file = undefined;
    this.error = '';
  }
  download() { this.run(async () => {
    const template = !this.sync;
    const blob = await firstValueFrom(this.http.get(this.baseUrl+'/archivo',{headers:this.headers,params:{plantilla:String(template),gira:this.data.tripCode || ''},responseType:'blob'}));
    const scope = this.data.tripCode ? '-' + this.data.tripCode.replace(/[^\w-]+/g, '-') : '';
    const download = this.data.module === 'coordinator' ? await coordinatorWorkbook(blob) : blob;
    saveAs(download, 'Papigiras-' + this.data.title + scope + (template ? '-plantilla-vacia' : '-listado-completo') + '.xlsx');
  }); }
  select(input: HTMLInputElement) {
    const file = input.files?.[0]; input.value = ''; if (!file) return;
    this.file = undefined; this.review = undefined; this.error = '';
    if (!/\.xlsx$/i.test(file.name)) { this.error='Selecciona la planilla .xlsx descargada desde este módulo.'; return; }
    this.file = file; this.preview();
  }
  private individual() { return {base:this.editor.base, action:this.data.action, id:this.data.id ?? null, values:this.values}; }
  private body(confirm: boolean) {
    if (this.data.action !== 'workbook') return confirm ? {row:this.individual(), confirmation:this.review.confirmation} : this.individual();
    const form = new FormData(); form.append('archivo',this.file); form.append('sincronizar',String(this.sync)); form.append('gira',this.data.tripCode || '');
    if (confirm) { form.append('confirmation',this.review.confirmation); form.append('emptyConfirmed',String(this.emptyConfirmed)); }
    return form;
  }
  private endpoint(confirm: boolean) {
    return this.baseUrl + (this.data.action === 'workbook' ? '/' : '/individual/') + (confirm ? 'confirmar' : 'revisar');
  }
  preview() { this.run(async () => {
    this.emptyConfirmed = false; this.page = this.issuePage = 0;
    this.review = await firstValueFrom(this.http.post<Review>(this.endpoint(false),this.body(false),{headers:this.headers}));
    this.showChanges('');
  }); }
  confirm() {
    if (!this.review?.confirmation || this.review.issues.length || this.emptying && !this.emptyConfirmed) return;
    this.run(async () => {
      this.saving = this.ref.disableClose = true;
      try {
        this.result = await firstValueFrom(this.http.post<Counts>(this.endpoint(true),this.body(true),{headers:this.headers}));
      } catch (error) {
        if (error?.status !== 409) throw error;
        // Re-read only. An assignment may have appeared after the operator reviewed the file.
        this.review = await firstValueFrom(this.http.post<Review>(this.endpoint(false),this.body(false),{headers:this.headers}));
        this.emptyConfirmed = false;
        this.showChanges('');
        this.error = 'La carga no se aplicó. Revisa el resumen actualizado antes de continuar.';
      }
    });
  }
  reset() { this.review=undefined; this.error=''; this.emptyConfirmed=false; }
  fixed(key: string) {
    if (this.data.action==='delete' || key==='tour_sales_uuid') return true;
    return this.data.action==='edit' && (['coordinatorRut','passengers_identification','toursSales.tour_sales_uuid','passengers_sex'].includes(key)
      || this.data.module==='tours' && ['client.nameClient','client.course','client.season','commune','tour'].includes(key));
  }
  close() { if (!this.saving) this.ref.close(!!this.result); }
}
