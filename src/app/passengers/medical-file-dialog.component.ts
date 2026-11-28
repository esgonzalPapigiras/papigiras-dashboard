import { Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { PassengerDTO } from '../models/passengerDTO';
import { medicalFileName } from '../models/passengerList';
import { directories, directoryTitle } from '../operations/directory';
import { ToursServicesService } from '../services/tours-services.service';
import { failureMessage } from '../tours/trip-sheet';

@Component({
  selector: 'app-medical-file-dialog',
  template: `
    <header class="ts-head">
      <span class="ts-symbol mi" aria-hidden="true">medical_services</span>
      <h2 mat-dialog-title>Ficha médica</h2>
      <button type="button" class="ts-close" mat-dialog-close aria-label="Cerrar ventana"><i class="mi" aria-hidden="true">close</i></button>
    </header>
    <mat-dialog-content class="ts-content">
      <p class="student">{{name}}</p>
      <p *ngIf="context" class="context">{{context}}</p>
      <p *ngIf="!file && !error" role="status" class="loading">Preparando el PDF…</p>
      <p *ngIf="error" role="alert" class="ts-error">{{error}}</p>
    </mat-dialog-content>
    <footer class="ts-footer" *ngIf="file || retryable">
      <button *ngIf="retryable" type="button" class="ts-secondary" (click)="load()">Reintentar</button>
      <ng-container *ngIf="file">
        <a class="ts-secondary" [href]="file" [attr.download]="filename"><i class="mi" aria-hidden="true">file_download</i>Descargar PDF</a>
        <a class="ts-primary" [href]="file" target="_blank" rel="noopener noreferrer" aria-label="Ver ficha en otra pestaña">Ver ficha<i class="mi" aria-hidden="true">open_in_new</i></a>
      </ng-container>
    </footer>`,
  styles: [`
    :host { display:block; font-family:InterPilo,Arial,sans-serif; }
    .student { margin:0; font-weight:650; overflow-wrap:anywhere; }
    .context,.loading { color:var(--muted); font-size:.85rem; }
    .context { margin:.2rem 0 0; overflow-wrap:anywhere; }
    .loading,.ts-error { margin:.8rem 0 0; }
    .ts-secondary .mi { font-size:1.05rem; }
    a:focus-visible,button:focus-visible { outline:2px solid var(--pine); outline-offset:2px; }
  `]
})
export class MedicalFileDialogComponent implements OnInit, OnDestroy {
  readonly name = directoryTitle(this.row, directories.passengers);
  readonly context = [this.row.collegeName, this.row.passengersCourse, this.row.codigoGira].filter(Boolean).join(' · ');
  readonly filename = medicalFileName(this.row);
  file: SafeUrl | null = null;
  error = '';
  retryable = false;
  private objectUrl: string;
  private request: Subscription;

  constructor(@Inject(MAT_DIALOG_DATA) private row: PassengerDTO,
              private tours: ToursServicesService, private sanitizer: DomSanitizer) {}

  ngOnInit() { this.load(); }

  load() {
    if (this.file || (this.request && !this.request.closed)) return;
    this.error = '';
    this.retryable = false;
    // The global passenger directory stores the numeric tour_sales_id in passengersUuid.
    const tourId = String(this.row.passengersUuid ?? this.row.idTour ?? '').trim();
    const passengerId = String(this.row.passengersId ?? '').trim();
    if (!/^[1-9]\d*$/.test(tourId) || !/^[1-9]\d*$/.test(passengerId)) {
      this.error = 'Falta identificar al pasajero o su gira para abrir esta ficha.';
      return;
    }
    this.request = this.tours.downloadDocumentMedical(tourId, passengerId, this.row.passengersIdentification).subscribe({
      next: (bytes: ArrayBuffer) => {
        if (!bytes || bytes.byteLength < 5 || String.fromCharCode(...new Uint8Array(bytes, 0, 5)) !== '%PDF-') {
          this.error = 'El archivo recibido no se puede abrir como PDF.';
          this.retryable = true;
          return;
        }
        this.objectUrl = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
        this.file = this.sanitizer.bypassSecurityTrustUrl(this.objectUrl);
      },
      error: err => {
        this.error = err.status === 404 ? 'El PDF de esta ficha ya no está disponible.'
          : failureMessage(err, 'No se pudo obtener el PDF de la ficha médica. Vuelve a intentarlo.');
        this.retryable = err.status !== 401 && err.status !== 403;
      }
    });
  }

  ngOnDestroy() {
    this.request?.unsubscribe();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
  }
}
