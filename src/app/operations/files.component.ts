import { ArchiveTour } from '../file-index/file-index.model';
import { FileIndexComponent } from '../file-index/file-index.component';
import { Report } from './report';
import { Component, HostListener, ViewChild, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, forkJoin, timer } from 'rxjs';
import { map, timeout } from 'rxjs/operators';
import { saveAs } from 'file-saver';
import { OperationService, read } from './operation.service';
import { InternalFile, Hito, dateLabel } from './season';
import { DocumentDTO, documentAudience, documentLabel } from '../models/document';
@Component({ selector: 'app-trip-files', templateUrl: './files.component.html' })
export class FilesComponent implements OnInit, OnDestroy {
    @ViewChild(FileIndexComponent) index: FileIndexComponent;
    folder: ArchiveTour = null;
    kind = 'VOUCHER';
    private tours: ArchiveTour[] = [];
    private routeId: number | null = null;
    loadingFiles = false;
    loadError = false;
    message = '';
    docs: InternalFile[] = [];
    publicDocs: DocumentDTO[] = [];
    marks: Hito[] = [];
    errors = { internal: false, public: false, marks: false };
    selectedHito: Hito = null;
    loadingMarks = false;
    haveMarks = false;
    galleryError = '';
    private galleryRequest: Subscription;
    private galleryTimer: Subscription;
    tabList = [['VOUCHER', 'Vouchers'], ['GENERAL', 'Internos'], ['PUBLIC', 'Documentos de gira'], ['PHOTO', 'Fotos de hitos']];
    private root: Subscription;
    private detail: Subscription;
    private actions = new Subscription();
    constructor(private api: OperationService, private route: ActivatedRoute, private router: Router) { }
    dateLabel = dateLabel;
    documentLabel = documentLabel;
    documentAudience = documentAudience;
    ngOnInit() {
        this.root = this.route.queryParamMap.subscribe(params => {
            const id = Number(params.get('gira'));
            const previous = this.routeId;
            this.routeId = Number.isSafeInteger(id) && id > 0 ? id : null;
            if (this.routeId) this.syncFolder(this.tours);
            else {
                this.back();
                if (previous) this.index?.refresh();
            }
        });
        this.galleryTimer = timer(15000, 15000).subscribe(() => {
            if (this.folder && this.kind === 'PHOTO' && !document.hidden) this.readMarks();
        });
    }
    navigate(id: number | null) {
        this.router.navigate([], {relativeTo:this.route, queryParams:{gira:id}, queryParamsHandling:'merge'});
    }
    syncFolder(rows: ArchiveTour[]) {
        this.tours = rows;
        if (!this.routeId) return;
        const match = rows.find(t => t.id === this.routeId);
        if (match && this.folder?.id !== match.id) this.enter(match);
        else if (match) this.folder = match;
        else if (this.folder) this.back();
    }
    private folderReadAt = 0;
    @HostListener('document:visibilitychange')
    resume() {
        if (document.hidden || !this.folder) return;
        if (Date.now() - this.folderReadAt > 30000) this.refreshFolder();
        else if (this.kind === 'PHOTO') this.readMarks();
    }
    refreshFolder() {
        if (!this.folder || this.loadingFiles) return;
        this.readFolder(this.folder);
    }
    enter(t: ArchiveTour) {
        this.back();
        this.folder = t;
        this.kind = 'VOUCHER';
        this.readFolder(t);
    }
    private readFolder(t: ArchiveTour) {
        this.detail?.unsubscribe();
        this.folderReadAt = Date.now();
        this.loadingFiles = true;
        this.readMarks();
        this.detail = forkJoin({ internal: read(this.api.files(t.id), []), public: read(this.api.tours.getDocument(t.id), []) }).subscribe(r => {
            this.loadingFiles = false;
            this.docs = r.internal.value;
            this.publicDocs = r.public.value.filter(d => !!d.documentName?.trim());
            this.errors.internal = r.internal.failed;
            this.errors.public = r.public.failed;

        });
    }
    private readMarks() {
        if (!this.folder || this.loadingMarks) return;
        this.loadingMarks = true;
        this.galleryRequest = this.api.hitos(this.folder.id).pipe(timeout(18000), map(rows => {
            if (!Array.isArray(rows) || rows.some(h => !Array.isArray(h.photoIds))) {
                throw new Error('Formato de galería desconocido');
            }
            return rows;
        })).subscribe(rows => {
            this.loadingMarks = false;
            this.haveMarks = true;
            this.errors.marks = false;
            this.galleryError = '';
            this.marks = rows;
            if (this.kind === 'PHOTO') this.selectAlbum();
        }, e => {
            this.loadingMarks = false;
            this.errors.marks = true;
            this.galleryError = this.haveMarks ? 'No se pudo actualizar la galería. Se muestran los últimos hitos consultados.' :
                e.status === 403 ? 'Esta cuenta no tiene permiso para consultar las fotos de la gira.' :
                e.status === 404 ? 'El servidor no tiene disponible la galería para esta gira.' :
                'No se pudieron consultar los hitos de esta gira.';
        });
    }
    trackHito(index: number, h: Hito) { return h.binnacleDetailId; }
    private selectAlbum() {
        this.selectedHito = this.marks.find(h => h.binnacleDetailId === this.selectedHito?.binnacleDetailId)
            || this.marks.find(h => h.photoIds.length > 0) || this.marks[0] || null;
    }
    back() {
        this.detail?.unsubscribe();
        this.galleryRequest?.unsubscribe();
        this.folder = null;
        this.message = ''; this.galleryError = '';
        this.selectedHito = null;
        this.haveMarks = this.loadingMarks = this.loadingFiles = false;
        this.errors = { internal: false, public: false, marks: false };
        this.docs = []; this.marks = []; this.publicDocs = [];
    }
    chooseTab(kind: string) {
        this.message = '';
        this.kind = kind;
        if (kind === 'PHOTO') {
            this.selectAlbum();
            this.readMarks();
        }
    }
    retryCategory() {
        if (this.kind === 'PHOTO') this.readMarks();
        else this.refreshFolder();
    }
    exportFiles = (): Report => {
        if (!this.folder) return this.index.exportReport();
        const title = this.tabList.find(tab=>tab[0]===this.kind)[1];
        const context = [this.folder.school,this.folder.course,this.folder.season].join(' · ');
        if (this.kind==='PUBLIC') return {title,context,columns:['Tipo','Nombre','Quién puede verlo'],rows:this.publicDocs.map(f=>[documentLabel(f.documentType),f.documentName,documentAudience(f)])};
        if (this.kind==='PHOTO' && this.selectedHito) return {title:'Fotos del hito',context:context+' · '+this.selectedHito.binnacleTitulo,
          columns:['Hito','Identificador de foto'],rows:this.selectedHito.photoIds.map(id=>[this.selectedHito.binnacleTitulo,id])};
        if (this.kind==='PHOTO') return {title,context,columns:['Hito','Fecha','Hora'],rows:this.marks.map(h=>[h.binnacleTitulo,h.binnacleFecha,h.binnacleHora])};
        return {title,context,columns:['Nombre','Actividad','Archivo original','Tamaño en bytes','Fecha de carga'],rows:this.files.map(f=>[f.name,f.activityName||'',f.originalName,f.sizeBytes,f.createdAt])};
    };
    get files() { return this.docs.filter(d => d.category === this.kind); }
    get tabError() { return this.kind === 'PUBLIC' ? this.errors.public : this.kind === 'PHOTO' ? this.errors.marks : this.errors.internal; }
    count(kind: string) {
        if (kind === 'PHOTO' ? this.loadingMarks && !this.haveMarks : this.loadingFiles)
            return '…';
        if (kind === 'PUBLIC')
            return this.errors.public ? '—' : this.publicDocs.length;
        if (kind === 'PHOTO')
            return this.errors.marks && !this.haveMarks ? '—' : this.marks.length;
        return this.errors.internal ? '—' : this.docs.filter(f => f.category === kind).length;
    }
    download(f: InternalFile) { this.message = ''; this.actions.add(this.api.download(this.folder.id, f.id).subscribe(blob => saveAs(blob, f.originalName || f.name), () => this.message = 'No se pudo descargar el archivo.')); }
    legacy(f: DocumentDTO) { this.message = ''; this.actions.add(this.api.tours.downloadDocument(this.folder.code, f.documentName).subscribe(bytes => saveAs(new Blob([bytes]), f.documentName), () => this.message = 'No se pudo descargar el documento.')); }
    ngOnDestroy() { this.root?.unsubscribe();  this.galleryTimer?.unsubscribe(); this.back(); this.actions.unsubscribe(); }
}
