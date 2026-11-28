import { Component, Inject, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import Swal from 'sweetalert2';
import { Program } from 'app/models/program';
import { ComunnesService } from 'app/services/comunnes.service';
import { ProgramsService } from 'app/services/programs.service';
import { ToursServicesService } from 'app/services/tours-services.service';
import { clean } from '../../operations/season';

@Component({
  selector: 'app-new-tour-modal',
  templateUrl: './new-tour-modal.component.html',
  styleUrls: ['./new-tour-modal.component.scss']
})
export class NewTourModalComponent implements OnInit {

  form!: FormGroup;
  catalogFailed = {comuna:false,colegio:false,programa:false};
  saving = false;
  formMessage = '';

  years: number[] = [];
  // ¡ojo! usar variables distintas por select
  searchTerm = '';
  searchTermCollege = '';
  searchTermProgram = '';

  comunnes: any[] = [];
  colleges: any[] = [];
  programs: Program[] = [];

  filteredList: any[] = [];
  filteredListCollege: any[] = [];
  filteredListProgram: any[] = [];

  // ngModel (para selects con buscador en panel)
  selectedComuna: any;
  selectedCollege: any;
  selectPrograma: any;

  constructor(
    public dialogRef: MatDialogRef<NewTourModalComponent>,
    private fb: FormBuilder,
    @Inject(MAT_DIALOG_DATA) public data: any,
    private comunnesService: ComunnesService,

    private programService: ProgramsService,
    private tourService: ToursServicesService
  ) { }

  ngOnInit(): void {
    const curr = new Date().getFullYear();
    this.years = Array.from({ length: 4 }, (_, i) => curr + i);

    this.form = this.fb.group({
      startDate: [null, Validators.required],
      endDate: [null, Validators.required],
      comunaId: [null, Validators.required],
      collegeId: [null, Validators.required],
      programId: [null, Validators.required],
      curso: ['', Validators.required],
      temporada: [curr, Validators.required]
    }, { validators: [this.dateRangeValidator] });

    this.obtenerComunas();
    this.obtenerColegios();
    this.obtenerPrograma();
  }

  // -------- Validación rango de fechas --------
  private dateRangeValidator = (group: AbstractControl): ValidationErrors | null => {
    const start = group.get('startDate')?.value;
    const end = group.get('endDate')?.value;
    if (!start || !end) return null;
    const s = new Date(start).setHours(0, 0, 0, 0);
    const e = new Date(end).setHours(0, 0, 0, 0);
    return s <= e ? null : { dateRange: 'startDate must be <= endDate' };
  };

  // ---------- Utilidad: tomar ID con múltiples posibles claves ----------
  private pickId(obj: any, candidates: string[]): number | string | null {
    for (const k of candidates) {
      if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return null;
  }

  // ---------- Búsquedas en selects ----------
  showCommune = (row: any): string => row ? row.communesName || '' : '';
  onSearchChange() {
    const term = clean(this.searchTerm.trim());
    this.filteredList = term
      ? this.comunnes.filter(c => clean(this.showCommune(c)).includes(term))
      : [...this.comunnes];
  }

  showSchool = (row: any): string => row ? row.name || '' : '';
  onSearchChangeCollege() {
    const term = clean(this.searchTermCollege.trim());
    this.filteredListCollege = term
      ? this.colleges.filter(c => clean(this.showSchool(c)).includes(term))
      : [...this.colleges];
  }

  showProgram = (row: any): string => row ? row.longName || row.toursName || '' : '';
  onSearchChangeProgram() {
    const term = clean(this.searchTermProgram.trim());
    this.filteredListProgram = term
      ? this.programs.filter(p => clean(this.showProgram(p)+' '+p.toursName).includes(term))
      : [...this.programs];
  }

  // ---------- Carga de datos ----------
  obtenerComunas() {
    this.catalogFailed.comuna = false;
    this.comunnesService.ObtenerCommunes().subscribe(respon => {
      this.comunnes = respon || [];
      this.filteredList = [...this.comunnes];

    }, () => { this.catalogFailed.comuna = true; });
  }

  obtenerColegios() {
    this.catalogFailed.colegio = false;
    this.tourService.listCollege().subscribe(respon => {
      this.colleges = respon || [];
      this.filteredListCollege = [...this.colleges];

    }, () => { this.catalogFailed.colegio = true; });
  }

  obtenerPrograma() {
    this.catalogFailed.programa = false;
    this.programService.obtenerProgram().subscribe(respon => {
      this.programs = respon || [];
      this.filteredListProgram = [...this.programs];

    }, () => { this.catalogFailed.programa = true; });
  }

  // ---------- Handlers: guardan el ID en el form ----------
  onSelectComuna(obj: any) {
    this.selectedComuna = obj;
    const id = this.pickId(obj, ['communesId', 'id']);
    this.form.patchValue({ comunaId: id });
  }

  onSelectCollege(obj: any) {
    this.selectedCollege = obj;
    const id = this.pickId(obj, ['collegeId', 'id']);
    this.form.patchValue({ collegeId: id });
  }

  onSelectProgram(obj: any) {
    this.selectPrograma = obj;
    const id = this.pickId(obj, ['tours_id','tour_id']);
    this.form.patchValue({ programId: id });
  }

  // ---------- Guardado ----------
  onClose(): void {
    this.dialogRef.close();
  }

  private missingFields(): string[] {
    return Object.entries(this.form.controls)
      .filter(([_, c]) => c.invalid || c.value === null || c.value === undefined || c.value === '')
      .map(([k]) => k);
  }

  onSave() {

    if (this.saving) return;
    this.formMessage = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const labels = {startDate:'salida',endDate:'regreso',comunaId:'comuna',collegeId:'colegio',programId:'programa',curso:'curso',temporada:'temporada'};
      const missing = this.missingFields().map(key=>labels[key]);
      this.formMessage = missing.length ? 'Completa los campos o elige una opción de la lista: '+missing.join(', ')+'.' : 'Revisa las fechas del viaje.';
      return;
    }
    this.saving = true;
    const val = this.form.value;
    //console.log(val)

    const payload = {
      tourSalesId: 0,
      tourSalesUuid: 0,
      tourSalesInit: this.formatDateToYYYYMMDD(val.startDate),
      tourSalesFinal: this.formatDateToYYYYMMDD(val.endDate),
      tourGroups: val.temporada,
      tourInitialPay: 0,
      tourSalesStudentcount: 0,
      tourSalesPrice: 0,
      tourSalesStatus: 'Completada',
      branchId: 1,
      clientId: 1,
      communeId: val.comunaId,
      tourId: val.programId,
      tour: '',
      seller: '',
      tourSalesBusSelected: false,
      tourSalesTripulationSelected: 0,
      tourSalesCoordinatorSelected: false,
      addHotel: false,
      addAirplane: false,
      addSegurityPolicyDoc: false,
      addAlumnListDoc: false,
      addProgramDoc: false,
      addDetailHotelDoc: false,
      addMedicalDoc: false,
      addTripulation: false,
      addCourse: val.curso,
      collegeName: this.selectedCollege?.name ?? null
    };

    Swal.fire({ title: 'Guardando...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    // Llama a tu endpoint real

    this.tourService.tourCreate(payload).subscribe({
      next: () => {
        Swal.close();
        Swal.fire('OK', 'Gira creada', 'success');
        this.dialogRef.close(true);
      },
      error: (e) => {
        Swal.close();
        Swal.fire('Error', 'No se pudo crear la gira', 'error');
        this.saving = false;
      }
    });
  }

  private formatDateToDDMMYYYY(date: any): string | null {
    if (!date) return null;
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0'); // meses base 0
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  }

  private formatDateToYYYYMMDD(date: Date | string | null): string | null {
    if (!date) return null;
    const d = new Date(date);
    if (isNaN(d.getTime())) return null; // invalid date
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;  // ISO format
  }
}
