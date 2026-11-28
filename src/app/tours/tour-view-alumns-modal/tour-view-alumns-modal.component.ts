import { Component, ElementRef, Inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { Observable, Subscription } from 'rxjs';
import Swal from 'sweetalert2';
import { PassengerDTO } from 'app/models/passengerList';
import { TourSalesDetail } from 'app/models/toursalesdetail';
import { ToursServicesService } from 'app/services/tours-services.service';
import { PassengerEditDialogComponent } from '../passenger-edit-dialog/passenger-edit-dialog.component';
import { PassengerAdultEditDialogComponent } from '../passenger-adult-edit-dialog/passenger-adult-edit-dialog.component';
import { MedicalRecordDialogComponent } from '../medical-record-dialog/medical-record-dialog.component';
import { Report } from '../../operations/report';
import { MedicalFileDialogComponent } from '../../passengers/medical-file-dialog.component';
import { environment } from 'environments/environment';

type Group = 'students' | 'adults';
type Field = keyof PassengerDTO;
interface Column { key: Field; label: string; }
interface RosterContext { id: number; school?: string; course?: string; season?: string; }

const identityColumns: Column[] = [
  {key: 'passengersIdentification', label: 'RUT'},
  {key: 'passengersNames', label: 'Nombres'},
  {key: 'passengersFatherLastName', label: 'Apellidos'}
];
const columnsByGroup: Record<Group, Column[]> = {
  students: [...identityColumns,
    {key: 'passengersSize', label: 'Talla'}, {key: 'passengersDiet', label: 'Dieta'},
    {key: 'namePassengersAttorney', label: 'Apoderado'}, {key: 'emailPassengersAttorney', label: 'Correo del apoderado'},
    {key: 'phonePassengersAttorney', label: 'Teléfono del apoderado'}],
  adults: [...identityColumns, {key: 'passengersPhone', label: 'Teléfono'}, {key: 'passengersEmail', label: 'Correo'}]
};

function valueOf(row: PassengerDTO, field: Field): string {
  if (field === 'passengersFatherLastName') {
    return [row.passengersFatherLastName, row.passengersMotherLastName].filter(Boolean).join(' ');
  }
  return String(row[field] ?? '');
}

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

@Component({
  selector: 'app-tour-view-alumns-modal',
  templateUrl: './tour-view-alumns-modal.component.html',
  styleUrls: ['./tour-view-alumns-modal.component.scss']
})
export class TourViewAlumnsModalComponent implements OnInit, OnDestroy {
  @ViewChild('scrollArea') private scrollArea: ElementRef<HTMLElement>;
  readonly groups: {key: Group; label: string}[] = [
    {key: 'students', label: 'Alumnos'}, {key: 'adults', label: 'Acompañantes'}
  ];
  readonly readOnly = environment.readOnly;
  readonly sizes = [5, 10, 25, 100];
  readonly lists: Record<Group, PassengerDTO[] | null> = {students: null, adults: null};
  readonly errors: Record<Group, boolean> = {students: false, adults: false};
  group: Group = 'students';
  orderBy: Field | '' = 'passengersFatherLastName';
  descending = false;
  query = '';
  filtered: PassengerDTO[] = [];
  pageRows: PassengerDTO[] = [];
  page = 0;
  pageSize = 5;
  private detail: TourSalesDetail | null = null;
  private countsLoading = false;
  private reads = new Subscription();
  private readonly collator = new Intl.Collator('es-CL', {numeric: true, sensitivity: 'base'});

  constructor(private dialog: MatDialog, @Inject(MAT_DIALOG_DATA) public data: RosterContext,
              private tours: ToursServicesService) {}

  ngOnInit() { this.refresh(); }
  ngOnDestroy() { this.reads.unsubscribe(); }

  get context(): string {
    return [this.data.school || this.detail?.nameClient, this.data.course || this.detail?.courseClient,
      this.data.season || this.detail?.seasonClient].filter(Boolean).join(' · ');
  }
  get total(): number | null {
    const {students, adults} = this.lists;
    return students && adults ? students.length + adults.length : null;
  }
  get groupLabel(): string { return this.group === 'students' ? 'Alumnos' : 'Acompañantes'; }
  get columns(): Column[] { return columnsByGroup[this.group]; }
  get first(): number { return this.page * this.pageSize; }

  breakdown(group: Group): string {
    if (!this.detail) return this.countsLoading ? 'Cargando desglose…' : 'Desglose sin información';
    const women = group === 'students' ? this.detail.cantidadMujeres : this.detail.acompananteFemenino;
    const men = group === 'students' ? this.detail.cantidadHombres : this.detail.acompananteMasculino;
    return [women == null ? '— mujeres' : women + (Number(women) === 1 ? ' mujer' : ' mujeres'),
      men == null ? '— hombres' : men + (Number(men) === 1 ? ' hombre' : ' hombres')].join(' · ');
  }

  fullName(row: PassengerDTO): string {
    return [row.passengersNames, row.passengersFatherLastName, row.passengersMotherLastName].filter(Boolean).join(' ');
  }
  trackPassenger(_index: number, person: PassengerDTO) { return person.passengersId; }

  refresh() {
    this.reads.unsubscribe();
    this.reads = new Subscription();
    this.detail = null;
    this.countsLoading = true;
    this.load('students', this.tours.listAlumn(this.data.id));
    this.load('adults', this.tours.listAcompanantes(this.data.id));
    this.reads.add(this.tours.obtenerDetalleGira(this.data.id).subscribe({
      next: detail => { this.detail = detail; this.countsLoading = false; },
      error: () => { this.countsLoading = false; }
    }));
  }

  private load(group: Group, request: Observable<PassengerDTO[]>) {
    this.lists[group] = null;
    this.errors[group] = false;
    if (this.group === group) { this.filtered = []; this.pageRows = []; }
    this.reads.add(request.subscribe({
      next: rows => {
        this.lists[group] = rows == null ? [] : Array.isArray(rows) ? rows : null;
        this.errors[group] = this.lists[group] === null;
        if (this.group === group) this.apply();
      },
      error: () => { this.errors[group] = true; }
    }));
  }

  selectGroup(group: Group) {
    if (group === this.group) return;
    this.group = group;
    if (this.orderBy && !this.columns.some(col => col.key === this.orderBy)) {
      this.orderBy = 'passengersFatherLastName';
      this.descending = false;
    }
    this.apply(true);
  }
  clearSearch() { this.query = ''; this.apply(true); }
  reverse() { this.descending = !this.descending; this.apply(true); }

  apply(resetPage = false) {
    if (resetPage) this.page = 0;
    const terms = normalize(this.query.trim()).split(/\s+/).filter(Boolean);
    const rows = this.lists[this.group] || [];
    const columns = this.columns;
    this.filtered = rows.filter(row => {
      if (!terms.length) return true;
      const compactId = normalize(String(row.passengersIdentification || '')).replace(/[.\-\s]/g, '');
      const text = normalize(columns.map(col => valueOf(row, col.key)).concat(compactId).join(' '));
      return terms.every(term => {
        const idTerm = term.replace(/[.\-]/g, '');
        return text.includes(term) || (!!idTerm && compactId.includes(idTerm));
      });
    });
    const key = this.orderBy;
    if (key) {
      const direction = this.descending ? -1 : 1;
      this.filtered.sort((a, b) => direction * this.collator.compare(valueOf(a, key), valueOf(b, key)));
    }
    this.updatePage();
  }

  private updatePage() {
    const lastPage = Math.max(0, Math.ceil(this.filtered.length / this.pageSize) - 1);
    this.page = Math.max(0, Math.min(this.page, lastPage));
    this.pageRows = this.filtered.slice(this.first, this.first + this.pageSize);
  }
  goPage(delta: number) {
    this.page += delta;
    this.updatePage();
    const area = this.scrollArea.nativeElement;
    const list = area.querySelector('.roster-list');
    if (list) area.scrollTop += Math.min(0, list.getBoundingClientRect().top - area.getBoundingClientRect().top);
  }

  exportRoster = (): Report => ({
    title: 'Nómina de ' + this.groupLabel.toLowerCase(),
    context: [this.context, this.query.trim()].filter(Boolean).join(' · '),
    columns: this.columns.map(column => column.label),
    rows: this.filtered.map(row => this.columns.map(column => valueOf(row, column.key)))
  });

  edit(row: PassengerDTO) {
    if (this.readOnly) return;
    const config = {width: '720px', disableClose: true, data: row};
    const ref = this.group === 'adults' ? this.dialog.open(PassengerAdultEditDialogComponent, config) : this.dialog.open(PassengerEditDialogComponent, config);
    ref.afterClosed().subscribe(updated => { if (updated) this.refresh(); });
  }

  async remove(row: PassengerDTO) {
    const role = this.group === 'students' ? 'pasajero' : 'acompañante';
    if (this.readOnly) return;
    const person = [this.fullName(row), row.passengersIdentification].filter(Boolean).join(' · ');
    const result = await Swal.fire({
      title: '¿Eliminar ' + role + '?', text: 'Se eliminará el registro de ' + person + '.',
      icon: 'warning', showCancelButton: true, confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar',
      reverseButtons: true, focusCancel: true
    });
    if (!result.isConfirmed) return;
    if (!row.passengersId) {
      Swal.fire({icon: 'warning', title: 'Falta el identificador del pasajero.'});
      return;
    }
    Swal.fire({title: 'Eliminando…', allowOutsideClick: false, didOpen: () => Swal.showLoading()});
    this.tours.deletePassenger(row.passengersId).subscribe({
      next: response => {
        if (response?.status !== 'success') {
          Swal.fire({icon: 'error', title: 'No se pudo eliminar', text: response?.message || 'El servidor rechazó el cambio.'});
          return;
        }
        this.refresh();
        Swal.fire({icon: 'success', title: 'Eliminado', timer: 1400, showConfirmButton: false});
      },
      error: () => Swal.fire({icon: 'error', title: 'No se pudo eliminar el pasajero.'})
    });
  }

  private openMedical(row: PassengerDTO) {
    this.dialog.open(MedicalFileDialogComponent, {
      data: {...row, passengersUuid: String(this.data.id), collegeName: this.data.school},
      width: '450px', maxWidth: 'calc(100vw - 24px)', panelClass: 'trip-sheet-dialog'
    });
  }
  medicalRecord(row: PassengerDTO): void {
    if (row.medicalRecord === true) { this.openMedical(row); return; }
    if (row.medicalRecord !== false || this.readOnly) return;
    const ref = this.dialog.open(MedicalRecordDialogComponent, {
      width: '760px', disableClose: true, data: {
        idTour: this.data.id, idPassenger: row.passengersId, nombres: row.passengersNames,
        apellidos: valueOf(row, 'passengersFatherLastName'), RUT: row.passengersIdentification,
        curso: row.passengersCourse, fechaNacimiento: row.passengersBirthDate
      }
    });
    ref.afterClosed().subscribe(created => { if (created) this.refresh(); });
  }
}
