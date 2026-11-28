import { Report } from '../operations/report';
import { AfterViewInit, Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import { forkJoin, Subscription } from 'rxjs';
import { StadisticsService } from '../services/stadistics.service';
import { OperationService, read } from '../operations/operation.service';
import { today } from '../operations/season';
import { BestCoordinators } from '../models/bestCoordinator';
import { CoordinatorReportDTO } from '../models/CoordinatorReportDTO';
@Component({ selector: 'app-dashboard', templateUrl: './dashboard.component.html', styleUrls: ['./dashboard.component.css'] })
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
    displayedColumns = ['cantidadHitos', 'cantidadFotos', 'tourSalesUuid', 'tourSalesInit', 'tourSalesFinal', 'nameClient', 'courseClient', 'tourTripulationNameId'];
    displayedColumnsCoordinatorReport = ['coordinatorRut', 'coordinatorName', 'coordinatorLastname', 'tourSalesUuid', 'tourSalesInit', 'tourSalesFinal', 'hasSharedLocation'];
    dataSource = new MatTableDataSource<BestCoordinators>();
    coordinatorReportSource = new MatTableDataSource<CoordinatorReportDTO>();
    @ViewChild(MatPaginator)
    paginator: MatPaginator;
    @ViewChild(MatSort)
    sort: MatSort;
    @ViewChild('coordinatorReportPaginator')
    coordinatorReportPaginator: MatPaginator;
    @ViewChild('coordinatorReportSort')
    coordinatorReportSort: MatSort;
    years: number[] = [];
    selectedYear: number;
    summary: {
        title: string;
        value: string;
    }[] = [];
    series: {
        year: string;
        sold: number;
        done: number | null;
    }[] = [];
    loading = true;
    partial = false;
    rankingError = false;
    private sub = new Subscription();
    private rankingSub: Subscription;
    constructor(private stats: StadisticsService, private api: OperationService) { }
    ngOnInit() { this.reload(); }
    ngAfterViewInit() { this.dataSource.sort = this.sort; this.dataSource.paginator = this.paginator; this.coordinatorReportSource.sort = this.coordinatorReportSort; this.coordinatorReportSource.paginator = this.coordinatorReportPaginator; }
    reload() {
        this.sub.unsubscribe();
        this.sub = new Subscription();
        this.loading = true;
        this.sub.add(forkJoin({ students: read(this.stats.countAlumns(), null), programs: read(this.stats.countProgram(), null), clients: read(this.stats.countClient(), null), tours: read(this.stats.countTours(), null),
            sold: read(this.stats.listBuyYears(), {}), trips: read(this.api.trips(), []), report: read(this.stats.getCoordinatorReport(), []) }).subscribe(r => {
            this.loading = false;
            this.partial = Object.values(r).some(s => s.failed);
            this.summary = [['Pasajeros', r.students], ['Programas', r.programs], ['Colegios / clientes', r.clients], ['Giras', r.tours]].map(([title, v]: [
                string,
                any
            ]) => ({ title, value: v.failed ? '—' : String(v.value) }));
            const allYears = new Set<string>([...Object.keys(r.sold.value), ...r.trips.value.map(t => (t.end || t.start).slice(0, 4))].filter(y => /^\d{4}$/.test(y)));
            this.years = Array.from(allYears).map(Number).sort((a, b) => b - a);
            const past = today();
            this.series = this.years.map(y => ({ year: String(y), sold: r.sold.failed ? null : Number(r.sold.value[y] || 0), done: r.trips.failed ? null : r.trips.value.filter(t => t.end.startsWith(String(y)) && t.end < past).length }));
            const preferred = Number(sessionStorage.getItem('pilo-season'));
            this.selectedYear = this.years.includes(preferred) ? preferred : this.years[0];
            this.coordinatorReportSource.data = r.report.value;
            if (this.selectedYear)
                this.onYearChange();
        }));
    }
    exportYears = (): Report => ({title:'Giras por año',columns:['Año','Vendidas','Finalizadas por fecha'],rows:this.series.map(y=>[y.year,y.sold ?? 'Por verificar',y.done ?? 'Por verificar'])});
    private ordered<T>(source: MatTableDataSource<T>) {
        const rows = source.filteredData.slice();
        return source.sort?.active && source.sort.direction ? source.sortData(rows,source.sort) : rows;
    }
    exportActivity = (): Report => ({title:'Actividad por gira',context:String(this.selectedYear),columns:['Hitos','Fotos','Código de gira','Salida','Regreso','Colegio','Curso','Tripulante'],
      rows:this.ordered(this.dataSource).map(r=>[r.cantidadHitos,r.cantidadFotos,r.tourSalesUuid,r.tourSalesInit,r.tourSalesFinal,r.nameClient,r.courseClient,r.tourTripulationNameId])});
    exportStaff = (): Report => ({title:'Reporte de coordinadores',context:this.coordinatorReportSource.filter,columns:['RUT','Nombre','Apellido','Código de gira','Salida','Regreso','Compartió ubicación'],
      rows:this.ordered(this.coordinatorReportSource).map(r=>[r.coordinatorRut,r.coordinatorName,r.coordinatorLastname,r.tourSalesUuid,r.tourSalesInit,r.tourSalesFinal,r.hasSharedLocation?'Sí':'No'])});
    onYearChange() {
        this.rankingSub?.unsubscribe();
        this.dataSource.data = [];
        this.rankingError = false;
        this.rankingSub = read(this.stats.bestCoordinator(this.selectedYear), []).subscribe(r => { this.rankingError = r.failed; this.dataSource.data = r.value; this.paginator?.firstPage(); });
    }
    applyCoordinatorFilter(event: Event) { this.coordinatorReportSource.filter = (event.target as HTMLInputElement).value.trim().toLowerCase(); this.coordinatorReportPaginator?.firstPage(); }
    ngOnDestroy() { this.sub.unsubscribe(); this.rankingSub?.unsubscribe(); }
}
