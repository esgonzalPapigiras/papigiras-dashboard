import { Component, ElementRef, Inject, OnInit, ViewChild } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom, timeout } from 'rxjs';
import { saveAs } from 'file-saver';
import { DocumentDTO, documentAudience, documentLabel, teamOnlyDocument, tripDocumentTypes } from '../../models/document';
import { ToursServicesService } from '../../services/tours-services.service';
import { TripTask, TripTaskState, failureMessage } from '../trip-sheet';

type UploadPhase = 'ready' | 'sending' | 'checking' | 'unknown' | 'absent' | 'conflict';

@Component({
  selector: 'app-tour-download-document-modal',
  templateUrl: './tour-download-document-modal.component.html',
  styleUrls: ['./tour-download-document-modal.component.scss']
})
export class TourDownloadDocumentModalComponent implements OnInit {
  state = new TripTaskState(this.ref);
  @ViewChild('picker') picker: ElementRef<HTMLInputElement>;
  types = [...tripDocumentTypes, ['extra','Otros documentos']];
  docs: DocumentDTO[] = [];
  kind = this.task.action === 'Seguro' ? 'poliza' : 'gira';
  pending?: File;
  phase: UploadPhase = 'ready';
  editingAudience?: string;
  share = false;
  checkingAudience?: { id: string; shared: boolean };
  audience = documentAudience;
  appPreview(name: string) { return /\.(?:pdf|png|jpe?g)$/i.test(name || ''); }
  teamOnly = teamOnlyDocument;
  removing?: DocumentDTO;
  loading = false;
  failed = false;
  downloading = false;

  constructor(private tours: ToursServicesService, private ref: MatDialogRef<TourDownloadDocumentModalComponent>,
    @Inject(MAT_DIALOG_DATA) public task: TripTask) {}
  get uuid() { return this.task.record.tourSalesUuid; }
  get files() { return this.docs.filter(row => row.typeKey === this.kind); }
  count(key: string) { return this.docs.filter(row => row.typeKey === key).length; }
  ngOnInit() { this.load(); }

  private async readList() {
    const list = await firstValueFrom(this.tours.getDocument(this.task.record.tourSalesId).pipe(timeout(12000)));
    if (!Array.isArray(list)) throw new Error('Invalid document list');
    this.docs = list.map(row => ({...row, typeKey: (row.documentType || 'extra').toLowerCase()}));
    const known = new Map<string,string>(tripDocumentTypes);
    known.set('extra','Otros documentos');
    for (const row of this.docs) if (!known.has(row.typeKey)) known.set(row.typeKey, documentLabel(row.documentType));
    this.types = Array.from(known);
    this.failed = false;
  }
  async load() {
    if (this.state.busy || this.loading) return;
    this.loading = true;
    try { await this.readList(); } catch { this.failed = true; }
    finally { this.loading = false; }
  }
  get canUpload() {
    return !this.state.readOnly && !this.failed && !this.loading && !!this.uuid && (tripDocumentTypes.has(this.kind) || this.kind === 'extra');
  }
  selectKind(key: string) {
    if (this.state.busy || this.pending || this.checkingAudience) return;
    this.kind = key; this.removing = undefined; this.editingAudience = undefined; this.clearFeedback();
  }
  private clearFeedback() { this.state.error = this.state.notice = ''; }
  private busy(value: boolean) { this.state.busy = value; this.ref.disableClose = value; }
  pick(event: Event) {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!this.canUpload || this.state.busy || this.pending || this.checkingAudience || !file) return;
    this.clearFeedback();
    if (!file.size || file.size > 50 * 1024 * 1024) { this.state.error = 'Elige un archivo con contenido de hasta 50 MB.'; return; }
    if (file.name.includes('..') || /[\\/\x00-\x1f]/.test(file.name) || file.name.length > 255) {
      this.state.error = 'Usa un nombre de archivo sin barras, caracteres de control ni puntos consecutivos.'; return;
    }
    if (this.docs.some(d => d.documentName?.toLowerCase() === file.name.toLowerCase())) {
      this.state.error = 'Ya existe un archivo con ese nombre en esta gira. Puedes descargarlo para revisarlo.'; return;
    }
    this.pending = file; this.phase = 'ready'; this.editingAudience = undefined; this.removing = undefined;
  }
  discard() {
    if (this.state.busy) return;
    this.pending = undefined; this.phase = 'ready'; this.clearFeedback();
  }
  private async matchesFile(doc: DocumentDTO, file: File) {
    const bytes = await firstValueFrom(this.tours.downloadDocument(this.uuid, doc.documentName).pipe(timeout(45000)));
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== file.size) return false;
    const saved = new Uint8Array(bytes);
    for (let offset = 0; offset < file.size; offset += 1024 * 1024) {
      const part = new Uint8Array(await file.slice(offset, offset + 1024 * 1024).arrayBuffer());
      if (part.some((byte, index) => byte !== saved[offset + index])) return false;
    }
    return true;
  }
  private async verifyUpload(file: File, allowRetry: boolean) {
    this.phase = 'checking';
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, attempt * 500));
      try {
        await this.readList();
        const matches = this.docs.filter(d => d.documentName?.toLowerCase() === file.name.toLowerCase());
        if (!matches.length) {
          if (attempt < 2) continue;
          this.phase = allowRetry ? 'absent' : 'unknown';
          this.state.error = allowRetry ? 'El archivo aún no figura en la gira. Puedes volver a subirlo.'
            : 'La carga sigue sin confirmar. Vuelve a comprobar si el archivo llegó.';
          return;
        }
        const doc = matches[0];
        if (matches.length !== 1 || !doc.documentId || doc.documentName !== file.name || doc.typeKey !== this.kind
            || !(await this.matchesFile(doc, file))) {
          this.phase = 'conflict';
          this.state.error = 'Hay un registro con ese nombre, pero no coincide con el archivo elegido. Revisa la copia guardada antes de continuar.';
          return;
        }
        this.pending = undefined; this.phase = 'ready';
        this.state.notice = 'Documento guardado y comprobado.';
        return;
      } catch {
        if (attempt < 2) continue;
        this.phase = 'unknown';
        this.state.error = 'No se pudo comprobar el contenido guardado. Usa «Comprobar carga» para volver a consultarlo.';
      }
    }
  }
  async upload(checkOnly = false) {
    const file = this.pending;
    if (!file || !this.uuid || this.state.readOnly || this.loading || this.state.busy) return;
    if (!checkOnly && (!this.canUpload || (this.phase !== 'ready' && this.phase !== 'absent'))) return;
    this.busy(true); this.clearFeedback();
    try {
      if (!checkOnly) {
        this.phase = 'sending';
        try {
          await firstValueFrom(this.tours.uploadDocumentsExtra(file, file.name, this.uuid, 'documentosextras', this.kind).pipe(timeout(120000)));
        } catch (error) {
          if ([400,401,403,404,413,415,422].includes(error?.status)) {
            this.phase = 'ready'; this.state.error = failureMessage(error, 'El servidor rechazó el archivo. Revisa el nombre y el formato.'); return;
          }
          // A lost or unreadable reply can follow a committed upload. Only repeat the reads.
        }
      }
      await this.verifyUpload(file, checkOnly);
    } finally { this.busy(false); }
  }

  editAudience(doc: DocumentDTO) {
    if (this.state.readOnly || this.state.busy || this.pending || this.checkingAudience || !doc.documentId || this.teamOnly(doc)) return;
    this.editingAudience = doc.documentId; this.share = doc.visibleToAll === true;
    this.removing = undefined; this.clearFeedback();
  }
  async visibility(doc?: DocumentDTO) {
    if (this.state.readOnly || this.state.busy || this.loading) return;
    const change = this.checkingAudience || (doc && this.editingAudience === doc.documentId && {id: doc.documentId, shared: this.share});
    if (!change || !change.id) return;
    this.busy(true); this.clearFeedback();
    try {
      if (!this.checkingAudience) {
        this.checkingAudience = change;
        try {
          await firstValueFrom(this.tours.changeDocumentVisibility(change.id, change.shared).pipe(timeout(20000)));
        } catch (error) {
          if ([400,401,403,404,409,422].includes(error?.status)) {
            this.checkingAudience = undefined; this.editingAudience = undefined;
            this.state.error = error.status === 409 ? 'No se pudo compartir. Comprueba que el archivo se pueda descargar y que admita acceso familiar.'
              : failureMessage(error, 'El servidor rechazó el cambio de acceso.');
            try { await this.readList(); } catch { this.failed = true; }
            return;
          }
        }
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await new Promise(resolve => setTimeout(resolve, attempt * 500));
        try {
          await this.readList();
          const row = this.docs.find(d => d.documentId === change.id);
          if (row && row.visibleToAll === change.shared) {
            this.state.notice = change.shared ? 'Acceso confirmado. El documento aparece para las familias de esta gira.'
              : 'Acceso confirmado. El documento quedó solo para el equipo de la gira.';
            this.checkingAudience = undefined; this.editingAudience = undefined; return;
          }
          if (attempt === 2) {
            this.state.error = row ? 'El cambio no quedó aplicado. La tarjeta muestra el acceso que informó el servidor.' : 'El documento ya no figura en esta gira.';
            this.checkingAudience = undefined; this.editingAudience = undefined;
          }
        } catch {
          if (attempt === 2) this.state.error = 'No se pudo confirmar quién tiene acceso. Vuelve a comprobarlo.';
        }
      }
    } finally { this.busy(false); }
  }
  async checkFile(doc: DocumentDTO) {
    if (!doc.documentId || this.loading || this.downloading || this.state.busy || this.pending || this.checkingAudience) return;
    this.clearFeedback(); this.busy(true);
    try {
      await this.readList();
      const current = this.docs.find(item => item.documentId === doc.documentId);
      if (!current || current.documentName !== doc.documentName || current.typeKey !== doc.typeKey) {
        this.state.error = 'El registro cambió. Revisa la lista actualizada.'; return;
      }
      const bytes = await firstValueFrom(this.tours.downloadDocument(this.uuid, current.documentName).pipe(timeout(45000)));
      if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength) throw new Error('empty');
      this.state.notice = 'Archivo disponible para descargar. ' + this.audience(current) + '.';
    } catch (error) {
      this.state.error = error?.status === 404 ? 'El documento figura en la lista, pero el servidor no encontró el archivo para descargar.'
        : failureMessage(error, 'No se pudo comprobar el archivo guardado. Puedes volver a consultarlo.');
    } finally { this.busy(false); }
  }
  async download(doc: DocumentDTO) {
    if (this.downloading) return;
    this.downloading = true; this.clearFeedback();
    try { const bytes = await firstValueFrom(this.tours.downloadDocument(this.uuid, doc.documentName).pipe(timeout(45000))); saveAs(new Blob([bytes]),doc.documentName); }
    catch (error) { this.state.error = failureMessage(error,'No se pudo descargar el archivo. Puedes volver a intentarlo.'); }
    finally { this.downloading = false; }
  }
  async remove() {
    const doc = this.removing;
    if (!doc?.documentId || this.failed || this.loading) return;
    if (this.docs.some(other => other.documentId !== doc.documentId && other.documentName === doc.documentName)) {
      this.state.error = 'Dos registros comparten el mismo archivo. La eliminación requiere revisar ambos registros.'; return;
    }
    if (await this.state.save(() => firstValueFrom(this.tours.deleteDocument(doc.documentId, this.uuid, doc.documentName)),
      async () => { await this.readList(); return !this.docs.some(d => d.documentId === doc.documentId); }, 'Documento eliminado.')) this.removing = undefined;
  }
}
