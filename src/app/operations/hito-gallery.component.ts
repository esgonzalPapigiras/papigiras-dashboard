import { Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { from, of, Subscription } from 'rxjs';
import { catchError, map, mergeMap, timeout } from 'rxjs/operators';
import { saveAs } from 'file-saver';
import { OperationService } from './operation.service';
import { Hito } from './season';

interface Preview {
    id: number;
    url?: string;
    src?: SafeUrl;
    error?: string;
}
const extensions = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/gif', 'gif'], ['image/webp', 'webp']]);

@Component({
    selector: 'app-hito-gallery',
    templateUrl: './hito-gallery.component.html',
    styleUrls: ['./hito-gallery.component.scss']
})
export class HitoGalleryComponent implements OnChanges, OnDestroy {
    @Input() tourId: number;
    @Input() hito: Hito;
    @ViewChild('viewer', { static: true }) viewer: ElementRef<HTMLDialogElement>;
    rows: Preview[] = [];
    viewing: Preview = null;
    fullSrc: SafeUrl = null;
    fullError = '';
    private album = '';
    private previews: Subscription;
    private original: Subscription;
    private fullBlob: Blob = null;
    private fullUrl = '';

    constructor(private api: OperationService, private sanitizer: DomSanitizer) {}

    ngOnChanges() {
        const album = this.tourId + '/' + this.hito.binnacleDetailId;
        if (this.album !== album) {
            this.clear();
            this.album = album;
        }
        const ids = this.hito.photoIds;
        if (this.rows.length === ids.length && this.rows.every((row, i) => row.id === ids[i])) {
            if (this.previews?.closed && this.rows.some(row => row.error)) this.loadPreviews();
            return;
        }
        this.previews?.unsubscribe();
        const previous = new Map(this.rows.map(row => [row.id, row]));
        this.rows = ids.map(id => previous.get(id) || { id });
        for (const row of previous.values()) if (!ids.includes(row.id)) this.release(row);
        if (this.viewing && !ids.includes(this.viewing.id)) this.close();
        this.loadPreviews();
    }

    trackPhoto(index: number, row: Preview) { return row.id; }

    loadPreviews() {
        this.previews?.unsubscribe();
        const waiting = this.rows.filter(row => !row.src);
        waiting.forEach(row => row.error = '');
        this.previews = from(waiting).pipe(mergeMap(row =>
            this.api.hitoPhoto(this.tourId, this.hito.binnacleDetailId, row.id, true).pipe(timeout(20000),
                map(blob => ({ row, blob, error: '' })),
                catchError(e => of({ row, blob: null as Blob, error: this.reason(e.status) }))
            ), 4)
        ).subscribe(({ row, blob, error }) => {
            if (error || !this.isImage(blob)) {
                row.error = error || 'La imagen no se puede mostrar.';
                return;
            }
            row.url = URL.createObjectURL(blob);
            row.src = this.sanitizer.bypassSecurityTrustUrl(row.url);
        });
    }

    unreadable(row: Preview) { this.release(row); row.error = 'La imagen no se puede mostrar.'; }

    open(row: Preview) {
        this.resetOriginal();
        this.viewing = row;
        if (!this.viewer.nativeElement.open) this.viewer.nativeElement.showModal();
        this.original = this.api.hitoPhoto(this.tourId, this.hito.binnacleDetailId, row.id).pipe(timeout(30000)).subscribe(blob => {
            if (!this.isImage(blob)) { this.fullError = 'La imagen no se puede mostrar.'; return; }
            this.fullBlob = blob;
            this.fullUrl = URL.createObjectURL(blob);
            this.fullSrc = this.sanitizer.bypassSecurityTrustUrl(this.fullUrl);
        }, e => this.fullError = this.reason(e.status));
    }

    download() {
        if (this.fullBlob && this.viewing) saveAs(this.fullBlob, 'hito-' + this.viewing.id + '.' + extensions.get(this.fullBlob.type));
    }

    close() {
        if (this.viewer?.nativeElement.open) this.viewer.nativeElement.close();
        this.resetOriginal();
    }

    resetOriginal() {
        this.original?.unsubscribe();
        if (this.fullUrl) URL.revokeObjectURL(this.fullUrl);
        this.fullUrl = ''; this.fullBlob = null; this.fullSrc = null; this.fullError = ''; this.viewing = null;
    }
    private isImage(blob: Blob) { return !!blob && blob.size > 0 && extensions.has(blob.type); }
    private reason(status: number) {
        return status === 404 ? 'El archivo de esta foto no está disponible.' : 'No se pudo cargar la foto.';
    }
    private release(row: Preview) {
        if (row.url) URL.revokeObjectURL(row.url);
        row.url = ''; row.src = null;
    }
    private clear() {
        this.previews?.unsubscribe();
        this.close();
        this.rows.forEach(row => this.release(row));
        this.rows = [];
    }
    ngOnDestroy() { this.clear(); }
}
