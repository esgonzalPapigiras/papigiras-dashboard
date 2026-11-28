import { Component, Input } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { environment } from '../../environments/environment';
import { FullTourSalesDTO } from '../models/FullTourSalesDTO';
import { administrationLink } from '../operations/administration-link';
import { trip } from '../operations/season';

export interface TripTask {
  record: FullTourSalesDTO;
  action: string;
  onDriversRead?: (present: boolean | null) => void;
}

export function failureMessage(error: any, fallback: string) {
  switch (error?.status) {
    case 401: return 'La sesión venció. Vuelve a ingresar a la plataforma.';
    case 403: return 'Tu cuenta no tiene permiso para esta operación.';
    case 404: return 'El servidor no encontró el registro o la operación solicitada.';
    case 409: return 'Los datos cambiaron. Actualiza la lista antes de continuar.';
    case 413: return 'El archivo supera el tamaño que admite el servidor.';
    case 415: return 'El servidor no admite este formato de archivo.';
    case 0: return 'Se interrumpió la conexión. Comprueba el estado antes de repetir la operación.';
    default: return fallback;
  }
}

export class TripTaskState {
  readonly readOnly = environment.readOnly;
  busy = false;
  error = '';
  notice = '';
  constructor(private ref: MatDialogRef<any>) {}

  async save(write: () => Promise<unknown>, verify: () => Promise<boolean>, message: string): Promise<boolean> {
    if (this.readOnly || this.busy) return false;
    this.busy = true;
    this.ref.disableClose = true;
    this.notice = this.error = '';
    let accepted = false;
    try {
      await write();
      accepted = true;
      if (!(await verify())) throw new Error('verification');
      this.notice = message;
      return true;
    } catch (error) {
      if (!accepted && (error?.status === 0 || error?.status >= 500)) {
        try {
          if (await verify()) { this.notice = message; return true; }
        } catch { /* Keep the original failure when the follow-up read is unavailable. */ }
      }
      this.error = accepted ? 'El servidor recibió el cambio, pero la nueva consulta no lo confirmó. Revisa el listado antes de repetirlo.'
        : failureMessage(error, 'El servidor no confirmó el cambio. Revisa el listado antes de volver a guardar.');
      return false;
    } finally {
      this.busy = false;
      this.ref.disableClose = false;
    }
  }
}

@Component({
  selector: 'app-trip-sheet',
  template: `
    <header class="ts-head"><span class="ts-symbol mi" aria-hidden="true">{{icon}}</span>
      <div><h2 mat-dialog-title>{{title}}</h2><p>{{context}}</p></div>
      <button class="ts-close" type="button" mat-dialog-close [disabled]="state.busy" aria-label="Cerrar ventana"><i class="mi" aria-hidden="true">close</i></button>
    </header>
    <mat-dialog-content class="ts-content"><ng-content></ng-content></mat-dialog-content>
    <div class="ts-feedback" *ngIf="state.error" role="alert">{{state.error}}</div>
    <div class="ts-saved" *ngIf="state.notice" role="status"><i class="mi" aria-hidden="true">check_circle</i>{{state.notice}}</div>
    <footer class="ts-footer">
      <ng-container *ngIf="state.readOnly; else editActions">
        <span class="ts-mode"><i class="mi" aria-hidden="true">visibility</i>Solo lectura</span>
        <a *ngIf="adminUrl as url" class="ts-primary" [href]="url" target="_blank" rel="noopener">Abrir administración<i class="mi" aria-hidden="true">open_in_new</i></a>
      </ng-container>
      <ng-template #editActions><ng-content select="[sheetActions]"></ng-content></ng-template>
    </footer>`
})
export class TripSheetComponent {
  @Input() title: string;
  @Input() icon: string;
  @Input() task: TripTask;
  @Input() state: TripTaskState;
  @Input() subtitle = '';
  @Input() editPath = '';
  get context() { if (!this.task) return this.subtitle; const t = trip(this.task.record); return [t.school, t.course, t.season].filter(Boolean).join(' · '); }
  get adminUrl() { return this.task ? administrationLink('/tours?gira=' + this.task.record.tourSalesId + '&accion=' + encodeURIComponent(this.task.action)) : administrationLink(this.editPath); }
}
