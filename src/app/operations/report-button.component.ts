import { Component, Input } from '@angular/core';
import { saveAs } from 'file-saver';
import { clean, today } from './season';
import { Report, ReportFormat, reportBlob } from './report';

@Component({
  selector:'app-report-button',
  template:`
    <button type="button" class="pilo-secondary" [disabled]="disabled || busy" [matMenuTriggerFor]="formats" [attr.aria-label]="'Descargar informe de '+label">
      <i class="mi" aria-hidden="true">file_download</i>{{busy?'Preparando…':'Descargar'}}
    </button>
    <mat-menu #formats="matMenu">
      <button mat-menu-item (click)="download('xlsx')"><mat-icon>table_chart</mat-icon>Excel (.xlsx)</button>
      <button mat-menu-item (click)="download('pdf')"><mat-icon>picture_as_pdf</mat-icon>PDF (.pdf)</button>
    </mat-menu>
    <small *ngIf="error" class="notice" role="alert">Falló la descarga. Vuelve a intentarlo.</small>`
})
export class ReportButtonComponent {
  @Input() snapshot: () => Report | Promise<Report>;
  @Input() label = 'esta vista';
  @Input() disabled = false;
  busy = false;
  error = false;

  async download(format: ReportFormat) {
    if (this.disabled || this.busy) return;
    this.busy = true;
    this.error = false;
    try {
      const report = await this.snapshot();
      const stamp = new Date();
      const name = clean(report.title).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
      const blob = await reportBlob(report, format, stamp);
      saveAs(blob,name+'-'+today(stamp)+'.'+format);
    } catch {
      this.error = true;
    } finally {
      this.busy = false;
    }
  }
}
