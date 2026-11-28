import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, QueryList, ViewChildren } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { forkJoin, Subject, Subscription, throwError } from 'rxjs';
import { catchError, map, mergeMap, startWith, timeout } from 'rxjs/operators';
import { saveAs } from 'file-saver';
import { ToursServicesService } from '../services/tours-services.service';
import { StadisticsService } from '../services/stadistics.service';
import { OperationService, read } from '../operations/operation.service';
import { trip } from '../operations/season';
import { ArchiveTour, blankFilters, departureLabel, folderRows, matchingTours, unassigned } from './file-index.model';

@Component({
  selector: 'app-file-index',
  templateUrl: './file-index.component.html',
  styleUrls: ['./file-index.component.scss']
})
export class FileIndexComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() csv = true;
  @Input() active = true;
  @Output() opened = new EventEmitter<ArchiveTour>();
  @Output() loaded = new EventEmitter<ArchiveTour[]>();
  tours: ArchiveTour[] = [];
  visible: ArchiveTour[] = [];
  seasons: string[] = [];
  schools: string[] = [];
  destinations: string[] = [];
  team: string[] = [];
  season = '';
  view: 'folders' | 'list' = 'folders';
  filters = blankFilters();
  loading = false;
  received = false;
  error = '';
  unassigned = unassigned;
  dateLabel = departureLabel;
  private scoped: ArchiveTour[] = [];
  private readAt = 0;
  private request: Subscription;
  @ViewChildren('archiveEntry', {read:ElementRef}) private entries: QueryList<ElementRef<HTMLElement>>;
  private observer: IntersectionObserver;
  private life = new Subscription();
  private visibleFolder = new Subject<ArchiveTour>();
  private needsTeam = new Subject<ArchiveTour>();
  private requestedDocs = new WeakSet<ArchiveTour>();
  private requestedTeam = new WeakSet<ArchiveTour>();
  private builtIndex = false;
  private reportYears = new Map<number, number>();
  private photoTotals = new Map<string, number>();
  private generation = 0;
  compatibility = false;

  constructor(private http: HttpClient, private api: ToursServicesService, private operations: OperationService, private stats: StadisticsService) {}

  ngOnInit() {
    // Older servers expose the same files and assignments through individual, protected reads.
    // Load only displayed folders. An unavailable count stays unknown.
    this.life.add(this.visibleFolder.pipe(mergeMap(t => forkJoin({
      internal:read(this.operations.files(t.id), []), shared:read(this.api.getDocument(t.id), [])
    }).pipe(map(result => ({t, ...result}))), 2)).subscribe(({t,internal,shared}) => {
      if (!internal.failed && Array.isArray(internal.value)) {
        t.vouchers = internal.value.filter(v => v.category === 'VOUCHER').length;
        if (!shared.failed && Array.isArray(shared.value)) t.documents = internal.value.filter(v => v.category === 'GENERAL').length +
            shared.value.filter(v => v.documentName?.trim()).length;
      }
    }));
    this.life.add(this.needsTeam.pipe(mergeMap(t => read(this.api.getTourCoordinators(t.id), [])
      .pipe(map(result => ({t,result}))), 2)).subscribe(({t,result}) => {
      if (result.failed || !Array.isArray(result.value) || !this.tours.includes(t)) return;
      t.coordinators = this.unique(result.value.filter(p => p.active !== false).map(p => [p.name,p.lastname].filter(Boolean).join(' ').trim()));
      t.teamPending = false;
      this.scopeSeason();
    }));
    try { this.view = localStorage.getItem('trip-archive-view') === 'list' ? 'list' : 'folders'; } catch {}
    this.refresh();
  }

  ngAfterViewInit() {
    this.observer = new IntersectionObserver(entries => {
      if (!this.compatibility || !this.active) return;
      for (const e of entries) if (e.isIntersecting) {
        const t = this.tours.find(t => t.id === Number((e.target as HTMLElement).dataset.tripId));
        if (!t) continue;
        if (!this.requestedDocs.has(t)) { this.requestedDocs.add(t); this.visibleFolder.next(t); }
        this.loadTeam(t);
      }
    });
    this.life.add(this.entries.changes.pipe(startWith(this.entries)).subscribe(() => {
      this.observer.disconnect();
      if (this.compatibility) this.entries.forEach(ref => this.observer.observe(ref.nativeElement));
    }));
  }

  private loadTeam(t: ArchiveTour) {
    if (this.requestedTeam.has(t)) return;
    this.requestedTeam.add(t); this.needsTeam.next(t);
  }

  refresh() {
    if (this.loading) return;
    this.loading = true;
    const headers = new HttpHeaders({Authorization: localStorage.getItem('token') || ''});
    this.generation++;
    this.builtIndex = false;
    this.request = this.http.get<ArchiveTour[]>(this.api.url + '/api/tour/sales/web/files/overview', {headers})
      .pipe(timeout(18000), map(folderRows), catchError(err => {
        if (err.status !== 404 && err.status !== 405) return throwError(() => err);
        this.builtIndex = true;
        return this.api.obtenerGirasFull().pipe(timeout(18000), map(rows => rows.map(row => {
          const t = trip(row);
          return {id:t.id, code:t.code, school:t.school, course:t.course, destination:t.destination, season:t.season,
            departure:t.start, coordinators:row.coordinatorName?.trim() ? [row.coordinatorName.trim()] : [], teamPending:true,
            documents:null, vouchers:null, photos:null} as ArchiveTour;
        }).sort((a,b) => a.school.localeCompare(b.school,'es') || a.course.localeCompare(b.course,'es'))));
      })).subscribe(rows => {
        this.loading = false; this.error = '';
        this.compatibility = this.builtIndex;
        this.reportYears.clear(); this.photoTotals.clear();
        this.tours = rows;
        this.seasons = this.unique(rows.map(t => t.season)).sort((a, b) =>
          (Number(b) || 0) - (Number(a) || 0) || a.localeCompare(b, 'es'));
        if (!this.received) {
          let preferred = '';
          try { preferred = sessionStorage.getItem('pilo-season') || ''; } catch {}
          this.season = (preferred === '*' || this.seasons.includes(preferred)) ? preferred : this.seasons[0] || '*';
        } else if (this.season !== '*' && !this.seasons.includes(this.season)) this.season = '*';
        this.received = true;
        this.readAt = Date.now();
        this.scopeSeason();
        if (this.compatibility && this.entries && this.observer) this.entries.forEach(ref => {
          this.observer.unobserve(ref.nativeElement); this.observer.observe(ref.nativeElement);
        });
        this.loaded.emit(rows);
      }, err => {
        this.loading = false;
        if (err.status === 401 || err.status === 403) {
          this.compatibility = false;
          this.tours = []; this.seasons = []; this.received = false; this.scopeSeason();
          this.error = 'Tu sesión no tiene acceso a los archivos de gira.';
        } else {
          this.error = this.received ? 'No se pudo actualizar. Se muestran los últimos datos consultados.' :
            'No se pudieron consultar las carpetas ni sus cantidades.';
        }
      });
  }

  @HostListener('document:visibilitychange')
  onVisible() {
    if (this.active && !document.hidden && Date.now() - this.readAt > 30000) this.refresh();
  }

  private unique(values: string[]) {
    return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
  }

  selectSeason(value: string) {
    this.season = value;
    try { sessionStorage.setItem('pilo-season', value); } catch {}
    this.scopeSeason();
  }

  private scopeSeason() {
    this.scoped = this.tours.filter(t => this.season === '*' || t.season === this.season);
    this.schools = this.unique(this.scoped.map(t => t.school));
    this.destinations = this.unique(this.scoped.map(t => t.destination));
    this.team = this.unique(this.scoped.reduce((all, t) => all.concat(t.coordinators.length || t.teamPending ? t.coordinators : [unassigned]), [] as string[]));
    if (this.compatibility && this.scoped.length) {
      const generation = this.generation;
      for (const year of new Set(this.scoped.map(t => Number(t.season)).filter(year => year >= 1901 && year <= 9999))) {
        if (this.reportYears.has(year)) continue;
        this.reportYears.set(year,generation);
        this.life.add(read(this.stats.bestCoordinator(year), []).subscribe(report => {
          if (report.failed || generation !== this.generation) return;
          for (const row of report.value) if (Number.isSafeInteger(row.cantidadFotos) && row.cantidadFotos >= 0) {
            this.photoTotals.set(row.tourSalesUuid, Math.max(this.photoTotals.get(row.tourSalesUuid) || 0,row.cantidadFotos));
          }
          for (const t of this.tours) if (this.photoTotals.has(t.code)) t.photos = this.photoTotals.get(t.code);
        }));
      }
    }
    this.filter();
  }

  filter() {
    if (this.compatibility && (this.filters.coordinator.trim() || this.filters.query.trim())) {
      this.scoped.forEach(t => this.loadTeam(t));
    }
    this.visible = matchingTours(this.scoped, this.filters);
  }
  get filtered() { return Object.values(this.filters).some(Boolean); }
  clear() { this.filters = blankFilters(); this.filter(); }
  setView(view: 'folders' | 'list') {
    this.view = view;
    try { localStorage.setItem('trip-archive-view', view); } catch {}
  }

  exportReport = () => ({
    title: 'Archivos de gira', context: this.season === '*' ? 'Todas las temporadas' : this.season,
    columns: ['Colegio', 'Curso', 'Código de gira', 'Destino', 'Fecha de salida', 'Coordinadores', 'Vouchers', 'Documentos', 'Fotos de hitos'],
    rows: this.visible.map(t => [t.school, t.course, t.code, t.destination, departureLabel(t.departure),
      t.coordinators.join(', ') || (t.teamPending ? 'Por consultar' : unassigned), t.vouchers ?? '—', t.documents ?? '—', t.photos ?? '—'])
  });

  downloadCsv() {
    const report = this.exportReport();
    const cell = (value: string | number) => {
      const s = String(value);
      return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
    };
    const body = [report.columns, ...report.rows].map(row => row.map(cell).join(';')).join('\r\n');
    saveAs(new Blob(['\uFEFF', body], {type: 'text/csv;charset=utf-8'}), 'archivos-de-gira.csv');
  }

  trackTour(index: number, tour: ArchiveTour) { return tour.id; }
  ngOnDestroy() { this.observer?.disconnect(); this.request?.unsubscribe(); this.life.unsubscribe(); }
}
