import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { passengerDirectoryRows } from './passenger-directory';
import { Component, Inject, OnInit, Optional, ViewChild } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import { PassengerDTO } from 'app/models/passengerList';
import { MedicalFileDialogComponent } from './medical-file-dialog.component';
import { AlumnsService } from 'app/services/alumns.service';
import { ToursServicesService } from 'app/services/tours-services.service';
import Swal from 'sweetalert2';
import { saveAs } from 'file-saver';
import { MedicalRecordDialogComponent } from 'app/tours/medical-record-dialog/medical-record-dialog.component';
import { PassengerEditDialogComponent } from 'app/tours/passenger-edit-dialog/passenger-edit-dialog.component';
import * as XLSX from 'xlsx';
import { PassengerCreateDialogComponent } from './passenger-create-dialog/passenger-create-dialog.component';

@Component({
  selector: 'app-passengers',
  templateUrl: './passengers.component.html',
  styleUrls: ['./passengers.component.scss']
})
export class PassengerComponent implements OnInit {
  loadingDirectory = true;
  directoryError = false;

  dataSourceAlumnos = new MatTableDataSource<PassengerDTO>();
  @ViewChild(MatPaginator) paginatorAlumn: MatPaginator;
  @ViewChild(MatSort) sortAlumn: MatSort;
  displayedColumnsAlumnos: string[] = [
    "codigoGira",
    "passengersIdentification",
    "passengersFatherLastName",
    "passengersNames",
    "passengersBirthDate",
    "passengersSex",
    //"passengersSize",
    //"passengersDiet",
    //"passengersEmail",
    //"passengersPhone",
    "acciones",
  ];
  giras: any[] = [];

  constructor(
    private girasServices: ToursServicesService,
    private alumnsService: AlumnsService,
    public dialog: MatDialog,
    @Optional() @Inject(MAT_DIALOG_DATA) public data: any
  ) { }

  ngOnInit(): void {
    this.obtenerTodosPasajeros();
  }
  ngAfterViewInit() {
    this.dataSourceAlumnos.paginator = this.paginatorAlumn;
    this.dataSourceAlumnos.sort = this.sortAlumn;
  }
  obtenerTodosPasajeros() {
    this.loadingDirectory = true;
    this.directoryError = false;
    forkJoin({people:this.alumnsService.obtenerPasajeros(), tours:this.girasServices.obtenerGirasFull().pipe(catchError(()=>of([])))}).subscribe({
      next: ({people,tours}) => {
        this.dataSourceAlumnos.data = passengerDirectoryRows(people, tours);
        this.loadingDirectory = false;
      },
      error: () => { this.loadingDirectory = false; this.directoryError = true; }
    });
  }
  applyFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.dataSourceAlumnos.filter = filterValue.trim().toLowerCase();
  }
  addPassenger() {
    const ref = this.dialog.open(PassengerCreateDialogComponent, {
      width: '720px',
      disableClose: true,
    });
    ref.afterClosed().subscribe((updated?: PassengerDTO) => {
      if (updated) {
        this.obtenerTodosPasajeros();
      }
    });
  }
  openMedicalFile(row: PassengerDTO): void {
    if (row.medicalRecord !== true) return;
    this.dialog.open(MedicalFileDialogComponent, {
      data:row, width:'450px', maxWidth:'calc(100vw - 24px)', panelClass:'trip-sheet-dialog'
    });
  }

  createMedicalRecord(row: PassengerDTO): void {
    const dialogRef = this.dialog.open(MedicalRecordDialogComponent, {
      width: '760px',
      disableClose: true,
      data: {
        idTour: row.passengersUuid,
        idPassenger: row.passengersId,
        nombres: row.passengersNames,
        apellidos: `${row.passengersFatherLastName ?? ''} ${row.passengersMotherLastName ?? ''}`.trim(),
        RUT: row.passengersIdentification,
        curso: row.passengersCourse,
        fechaNacimiento: row.passengersBirthDate,
      },
    });

    dialogRef.afterClosed().subscribe((createdOk: boolean) => {
      if (createdOk) {
        this.obtenerTodosPasajeros();
      }
    });
  }
  editarPasajero(pasajero: any): void {
    const ref = this.dialog.open(PassengerEditDialogComponent, {
      width: '720px',
      disableClose: true,
      data: pasajero
    });
    ref.afterClosed().subscribe((updated?: PassengerDTO) => {
      if (updated) {
        this.obtenerTodosPasajeros();
      }
    });
  }
  eliminarPasajero(row: any) {

    const nombre = row.passengersNames || row.namePassengersAttorney || '';
    const identificacion = row.passengersIdentification || '';
    Swal.fire({
      title: '¿Eliminar pasajero?',
      text: `${nombre} · ${identificacion}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then(result => {
      if (!result.isConfirmed) return;
      // 1) Definir ID a enviar
      const idParam = (row.passengersUuid && String(row.passengersUuid).trim().length > 0)
        ? String(row.passengersUuid)
        : String(row.passengersId ?? '');
      if (!idParam) {
        Swal.fire({ icon: 'warning', title: 'Sin ID', text: 'No se encontró el identificador del pasajero.' });
        return;
      }
      Swal.fire({ title: 'Eliminando...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      this.girasServices.deletePassenger(row.passengersId).subscribe({
        next: (resp) => {
          if (resp?.status === 'success') {
            this.obtenerTodosPasajeros();
            Swal.fire({
              icon: 'success',
              title: 'Eliminado',
              text: resp.message || 'Pasajero eliminado correctamente',
              timer: 1600,
              showConfirmButton: false
            });
          } else {
            Swal.fire({
              icon: 'error',
              title: 'No se pudo eliminar',
              text: resp?.message || 'La operación fue rechazada por el servidor'
            });
          }
        },
        error: (err) => {
          const serverMsg = err?.error?.message;
          Swal.fire({
            icon: 'error',
            title: 'Error',
            text: serverMsg || 'No se pudo eliminar el pasajero'
          });
        }
      });
    });
  }
  triggerFileInput() {
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fileInput?.click();
  }
  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
      Swal.fire({
        title: 'Cargando...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      this.alumnsService.uploadFile(file).subscribe({
        next: (response) => {
          Swal.close();
          if (response.code === '0') {
            Swal.fire('Éxito', 'Pasajeros cargados correctamente', 'success');
            this.obtenerTodosPasajeros();
          } else {
            Swal.fire('Error', response.response, 'error');
          }
        },
        error: (err) => {
          Swal.close();
          Swal.fire('Error', 'Hubo un problema al cargar el archivo', err);
        }
      });
      event.target.value = ''; // reset input
    } else {
      Swal.fire('Error', 'Debes cargar un archivo Excel para continuar', 'error');
    }
  }
  downloadTemplatePassenger() {
    const url = 'assets/templates/Pasajeros_CargaMasiva.xlsx';
    fetch(url)
      .then(res => res.blob())
      .then(blob => {
        const link = document.createElement('a');
        link.href = window.URL.createObjectURL(blob);
        link.download = 'Template_Pasajeros_CargaMasiva.xlsx';
        link.click();
        window.URL.revokeObjectURL(link.href);
      });
  }
  downloadPassengers() {
    const pasajeros = this.dataSourceAlumnos.data;
    if (!pasajeros || pasajeros.length === 0) {
      Swal.fire("No hay pasajeros cargados", "", "warning");
      return;
    }
    Swal.fire({
      title: "Generando Excel...",
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
        const data = pasajeros.map((p: any) => ({
          "Codigo Gira": p.codigoGira,
          "RUT": p.passengersIdentification,
          "Apellidos": `${p.passengersFatherLastName} ${p.passengersMotherLastName}`,
          "Nombres": p.passengersNames,
          "F. Nacimiento": p.passengersBirthDate,
          "Sexo": p.passengersSex,
          "Talla Polera": p.passengersSize,
          "Dieta": p.passengersDiet,
          "Celular": p.passengersPhone,
          "Email": p.passengersEmail,
          "Nombre Apoderado": p.namePassengersAttorney,
          "Teléfono Apoderado": p.phonePassengersAttorney,
          "Email Apoderado": p.emailPassengersAttorney,
        }));
        const worksheet = XLSX.utils.json_to_sheet(data);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Pasajeros");
        const excelBuffer = XLSX.write(workbook, {
          bookType: "xlsx",
          type: "array"
        });
        const blob = new Blob([excelBuffer], { type: "application/octet-stream" });
        saveAs(blob, "pasajeros.xlsx");
        Swal.close();
      }
    });
  }
}
