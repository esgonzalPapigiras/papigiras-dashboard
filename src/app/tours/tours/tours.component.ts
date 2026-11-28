import { TourAddHotelModalComponent } from '../tour-add-hotel-modal/tour-add-hotel-modal.component';
import { environment } from '../../../environments/environment';
import { tripReport } from '../../operations/report';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { ComponentType } from '@angular/cdk/portal';
import { firstValueFrom, from, of, Subscription } from 'rxjs';
import { catchError, map, mergeMap, timeout, toArray } from 'rxjs/operators';
import { saveAs } from 'file-saver';
import Swal from 'sweetalert2';
import { FullTourSalesDTO } from '../../models/FullTourSalesDTO';
import { ToursServicesService } from '../../services/tours-services.service';
import { clean, dateLabel, ongoing, today, trip, Trip, PREPARATION, setDriver, readinessStatus } from '../../operations/season';
import { OperationService } from '../../operations/operation.service';
import { SheetDialogComponent } from '../../operations/sheets/sheet-tools.component';
import { TourViewAlumnsModalComponent } from '../tour-view-alumns-modal/tour-view-alumns-modal.component';
import { TourViewBusModalComponent } from '../tour-view-bus-modal/tour-view-bus-modal.component';
import { TourViewDriverModalComponent } from '../tour-view-driver-modal/tour-view-driver-modal.component';
import { TourAddCoordinatorModalComponent } from '../tour-add-coordinator-modal/tour-add-coordinator-modal.component';
import { TourDownloadDocumentModalComponent } from '../tour-download-document-modal/tour-download-document-modal.component';

import { overlaps, PlanningState, planningRange, planningState, planningTitle, teamLabel, TourView } from '../planning/tour-planning.model';

interface TourEntry extends Trip {
  record: FullTourSalesDTO;
  commune: string;
  phase: string;
  searchText: string;
  teamNames?: string[] | null;
  driverFromDialog?: boolean;
}
const DEFAULT_FILTERS = { query: '', phase: '', season: '', from: '', until: '', load: '', needs: '', sort: 'priority', reverse: false };

@Component({ selector: 'app-tours', templateUrl: './tours.component.html', styleUrls: ['./tours.component.scss'] })
export class ToursComponent implements OnInit, OnDestroy {
  entries: TourEntry[] = [];
  rows: TourEntry[] = [];
  reportRows: TourEntry[] = [];
  selected: TourEntry;
  seasons: string[] = [];
  filters = { ...DEFAULT_FILTERS };
  phases = ['', 'En curso', 'Próximas', 'Finalizadas'];
  sortOptions = [['priority', 'Prioridad operativa'], ['work', 'Más datos pendientes'], ['start', 'Fecha de salida'], ['end', 'Fecha de regreso'], ['school', 'Colegio'], ['course', 'Curso'], ['commune', 'Comuna'], ['code', 'Identificador']];
  tasks = PREPARATION;
  dateLabel = dateLabel;
  page = 0;
  pageSize = 10;
  plan: PlanningState;
  readonly views: { id: TourView; label: string; icon: string }[] = [
    { id:'lista', label:'Listado', icon:'view_list' },
    { id:'cronograma', label:'Cronograma', icon:'view_week' },
    { id:'calendario', label:'Calendario', icon:'date_range' }
  ];
  readonly teamLabel = teamLabel;
  loading = true;
  failed = false;
  advanced = false;
  missingTrip = false;
  readonly readOnly = environment.readOnly;
  rosterPrompt = false;
  private lastAction = '';
  private fetchSub: Subscription;
  private driverSub: Subscription;
  private teamSub: Subscription;
  private teamPage = '';
  verifying = false;
  private life = new Subscription();

  constructor(private ops: OperationService, private service: ToursServicesService, private route: ActivatedRoute, private router: Router, private dialog: MatDialog) {}

  ngOnInit() {
    this.filters.query = this.route.snapshot.queryParamMap.get('colegio') || '';
    this.life.add(this.route.queryParamMap.subscribe(() => this.syncRoute()));
    this.reload();
  }

  reload() {
    this.teamSub?.unsubscribe();
    this.teamPage = '';
    this.fetchSub?.unsubscribe();
    this.driverSub?.unsubscribe();
    this.loading = !this.entries.length;
    this.failed = false;
    const base = today();
    this.fetchSub = this.service.obtenerGirasFull().subscribe({
      next: records => {
        this.entries = records.map(record => {
          const t = trip(record);
          const commune = record.detalle?.communesName || record.communeName || '';
          const phase = ongoing(t, base) ? 'En curso' : t.start > base ? 'Próximas' : t.end && t.end < base ? 'Finalizadas' : 'Sin fecha confirmada';
          return { ...t, record, commune, phase, searchText: clean([t.code,t.school,t.course,t.destination,commune].join(' ')) };
        });
        this.seasons = Array.from(new Set(this.entries.map(t => t.season))).sort().reverse();
        this.loading = false;
        this.selected = this.entries.find(t => t.id === Number(this.route.snapshot.queryParamMap.get('gira')));
        this.filter(false);
        this.syncRoute();
        this.verifying = this.entries.length > 0;
        const visible = this.rows.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
        const priority = new Set([...(this.selected ? [this.selected] : []), ...visible, ...this.entries]);
        this.driverSub = this.ops.drivers(Array.from(priority)).subscribe({
          next: ({tour,state}) => {
            if (tour.driverFromDialog) return;
            setDriver(tour,state);
            if (this.filters.load || this.filters.needs === 'Chofer' || this.filters.sort === 'work') this.filter(false);
          },
          complete: () => { this.verifying=false; this.filter(false); }
        });
      },
      error: () => { this.loading = false; this.failed = true; }
    });
  }

  private syncRoute() {
    const params = this.route.snapshot.queryParamMap;
    this.plan = planningState(params, today());
    if (this.loading || this.failed) return;
    const id = params.get('gira');
    this.selected = id ? this.entries.find(t => t.id === Number(id)) : undefined;
    this.missingTrip = !!id && !this.selected;
    this.syncVisibleTours();
    const action = params.get('accion');
    const key = id && action ? id + '/' + action : '';
    if (key === this.lastAction) return;
    this.lastAction = key;
    this.rosterPrompt = false;
    if (this.selected && (action === 'Hotel' || PREPARATION.some(t => t.key === action))) this.manage(action);
  }

  setPlan(change: Partial<PlanningState>) {
    const value = { ...this.plan, ...change };
    this.router.navigate([], {relativeTo:this.route, queryParamsHandling:'merge', queryParams:{
      vista:value.view === 'lista' ? null : value.view,
      fecha:value.date,
      escala:value.scale === 'mes' ? null : value.scale,
      semanas:value.weeks === 4 ? null : value.weeks,
      gira:null, accion:null
    }});
  }

  exportRows = async () => {
    const f = this.filters;
    const states = {pending:'Con pendientes',done:'Carga completa',unknown:'Por verificar'};
    const range = planningRange(this.plan);
    const period = this.plan.view === 'lista' ? '' : planningTitle(this.plan, range);
    const context = [period, f.season && 'Temporada '+f.season, f.query, f.phase, states[f.load], f.needs && 'Falta '+f.needs,
      f.from && 'Salida desde '+f.from, f.until && 'Regreso hasta '+f.until, this.sortOptions.find(s=>s[0]===f.sort)?.[1]].filter(Boolean).join(' · ');
    const tours = this.reportRows.slice();
    const report = tripReport('Preparación de giras',context,tours);
    const teams = await firstValueFrom(from(tours).pipe(mergeMap(t => t.teamNames != null
      ? of({tour:t, names:t.teamNames}) : this.teamFor(t), 3), toArray()));
    const byId = new Map(teams.map(item => [item.tour.id, item.names]));
    report.columns.splice(2,0,'Coordinadores asignados');
    report.rows.forEach((row,i) => {
      const names = byId.get(tours[i].id);
      row.splice(2,0,names == null ? 'Por verificar' : names.join(' · ') || 'Sin asignar');
    });
    return report;
  };
  get invalidRange() { return !!(this.filters.from && this.filters.until && this.filters.from > this.filters.until); }
  get pageCount() { return Math.max(1, Math.ceil(this.rows.length / this.pageSize)); }
  get extraCount() {
    const readiness = this.plan.view === 'lista' ? 0 : Number(!!this.filters.load) + Number(!!this.filters.needs);
    return Number(!!this.filters.from) + Number(!!this.filters.until) + readiness;
  }
  filter(resetPage = true) {
    const f = this.filters;
    const terms = clean(f.query).trim().split(/\s+/).filter(Boolean);
    const rank = { 'En curso': 0, 'Próximas': 1, 'Finalizadas': 2, 'Sin fecha confirmada': 3 };
    this.rows = this.invalidRange ? [] : this.entries.filter(t => (!f.season || t.season === f.season) && (!f.phase || t.phase === f.phase)
      && (!f.from || !!t.start && t.start >= f.from) && (!f.until || !!t.end && t.end <= f.until)
      && (!f.needs || t.pending.includes(f.needs)) && (!f.load || (f.load === 'done' ? !t.pending.length && !t.unknown.length : f.load==='pending' ? t.pending.length > 0 : t.unknown.length > 0))
      && terms.every(term => t.searchText.includes(term))).sort((a, b) => {
        const result = f.sort === 'priority'
          ? rank[a.phase] - rank[b.phase] || (a.phase === 'Finalizadas' ? b.end.localeCompare(a.end) : a.start.localeCompare(b.start))
          : f.sort === 'work' ? b.pending.length - a.pending.length || b.unknown.length - a.unknown.length
          : String(a[f.sort] || '').localeCompare(String(b[f.sort] || ''), 'es', { numeric: true });
        return (f.reverse ? -1 : 1) * (result || a.school.localeCompare(b.school, 'es') || a.id - b.id);
      });
    this.page = resetPage ? 0 : Math.min(this.page, Math.max(0, Math.ceil(this.rows.length / this.pageSize) - 1));
    this.syncVisibleTours();
  }

  turn(page: number) {
    this.page = Math.max(0, Math.min(page, this.pageCount - 1));
    this.syncVisibleTours();
  }

  private syncVisibleTours() {
    const range = planningRange(this.plan);
    this.reportRows = this.plan.view === 'lista' ? this.rows : this.rows.filter(t => overlaps(t, range));
    let visible: TourEntry[] = [];
    if (this.selected) visible = [this.selected];
    else if (this.plan.view === 'lista') visible = this.rows.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
    else if (this.plan.view === 'cronograma' || this.plan.scale === 'dia') visible = this.reportRows;
    const key = visible.map(t => t.id).join(',');
    if (key === this.teamPage) return;
    this.teamPage = key;
    this.teamSub?.unsubscribe();
    this.teamSub = from(visible.filter(t => t.teamNames === undefined)).pipe(
      mergeMap(tour => this.teamFor(tour), 3)
    ).subscribe(({tour, names}) => tour.teamNames = names);
  }

  private teamFor(tour: TourEntry) {
    return this.service.getTourCoordinators(tour.id).pipe(
      timeout(15000),
      map(team => ({tour, names:team.filter(person => person.active !== false).map(person =>
        [person.name, person.lastname].filter(Boolean).join(' ').trim() || 'Nombre por verificar')})),
      catchError(() => of({tour, names:null as string[] | null}))
    );
  }

  clear() { this.filters = { ...DEFAULT_FILTERS }; this.filter(); }
  status = readinessStatus;
  get orderedTasks() {
    if (!this.selected) return [];
    const priority = (key: string) => this.selected.pending.includes(key) ? 0 : this.selected.unknown.includes(key) ? 1 : 2;
    return this.tasks.slice().sort((a,b) => priority(a.key) - priority(b.key));
  }

  private openForm<T>(component: ComponentType<T>, title: string, data?: unknown, refreshOnClose = true) {
    const roster = component === (TourViewAlumnsModalComponent as ComponentType<any>);
    const config: MatDialogConfig = { data, ariaLabel: title, width: roster ? '65rem' : '36rem', maxWidth:'calc(100vw - 20px)',
      maxHeight:'calc(100vh - 24px)', autoFocus:roster ? 'first-heading' : false, panelClass:roster ? 'roster-dialog' : 'trip-sheet-dialog' };
    const closed = this.dialog.open(component, config).afterClosed();
    if (refreshOnClose) this.life.add(closed.subscribe(() => this.reload()));
  }
  manage(key: string) {
    const t = this.selected;
    if (!t) return;
    const task = {record:t.record, action:key};
    switch (key) {
      case 'Nómina':
        if (t.record.addAlumnListDocComputed || (t.passengers || 0) > 0) this.openForm(TourViewAlumnsModalComponent, 'Nómina de pasajeros', { id:t.id, school:t.school, course:t.course, season:t.season });
        else if (!this.readOnly) this.editRoster(t);
        else this.rosterPrompt = true;
        break;
      case 'Coordinador': this.openForm(TourAddCoordinatorModalComponent, 'Coordinadores de la gira', task); break;
      case 'Bus': this.openForm(TourViewBusModalComponent, 'Buses de la gira', task); break;
      case 'Chofer':
        this.openForm(TourViewDriverModalComponent, 'Choferes de la gira', {...task,
          onDriversRead: (present: boolean | null) => {
            t.driverFromDialog = true;
            setDriver(t,present);
            this.filter(false);
          }
        }, false);
        break;
      case 'Hotel': this.openForm(TourAddHotelModalComponent, 'Alojamiento', task); break;
      case 'Seguro':
      case 'Programa': this.openForm(TourDownloadDocumentModalComponent, 'Documentos de la gira', task); break;
    }
  }
  editRoster(t: TourEntry) {
    if (this.readOnly || !t.code) return;
    this.dialog.open(SheetDialogComponent, {data:{module:'passengers',title:'Pasajeros',action:'workbook',tripCode:t.code},
      width:'670px',maxWidth:'95vw',maxHeight:'92vh',ariaLabel:'Planilla de pasajeros de esta gira',autoFocus:false
    }).afterClosed().subscribe(saved=>{if(saved)this.reload();});
  }
  exportList() {
    this.life.add(this.service.exportGiras().subscribe({ next: blob => saveAs(blob, 'giras.xlsx'), error: () => Swal.fire('No se pudo descargar el listado', 'Vuelve a intentarlo.', 'error') }));
  }
  manifest(t: TourEntry) {
    this.life.add(this.service.listPDF(t.id).subscribe({ next: pdf => saveAs(new Blob([pdf], { type: 'application/pdf' }), 'manifiesto_gira_' + t.code + '.pdf'),
      error: () => Swal.fire('No se pudo descargar el manifiesto', 'Vuelve a intentarlo.', 'error') }));
  }
  async remove(t: TourEntry) {
    if (this.readOnly) return;
    const answer = await Swal.fire({ title: '¿Eliminar esta gira?', text: t.school + ' · ' + t.course + ' (' + t.code + '). Esta acción es permanente.',
      icon: 'warning', showCancelButton: true, focusCancel: true, confirmButtonText: 'Eliminar gira', cancelButtonText: 'Cancelar' });
    if (!answer.isConfirmed) return;
    this.life.add(this.service.deleteGira(t.id).subscribe({ next: () => { this.router.navigate(['/tours'],{replaceUrl:true}); this.reload(); },
      error: () => Swal.fire('No se pudo eliminar la gira', 'Vuelve a intentarlo.', 'error') }));
  }
  ngOnDestroy() { this.teamSub?.unsubscribe(); this.driverSub?.unsubscribe(); this.fetchSub?.unsubscribe(); this.life.unsubscribe(); }
}
