import { Component, OnInit, ViewChild } from '@angular/core';
import { BusService } from 'app/services/bus.service';
import { BusFullDTO } from 'app/models/BusFullDTO';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, Sort } from '@angular/material/sort';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { BusModalEditComponent } from './bus-modal-edit/bus-modal-edit/bus-modal-edit.component';
import Swal from 'sweetalert2';
import { MatDialog } from '@angular/material/dialog';
import { BusModalCreateComponent } from './bus-modal-create/bus-modal-create.component';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';

// The consultation panel can export its own files while disconnected from the editing API.
const busReportColumns: {key: keyof BusFullDTO; label: string; required: boolean; hint: string}[] = [
  {key:'patente', label:'Patente', required:true, hint:'Letras y números de la patente del bus.'},
  {key:'anoBus', label:'Año del bus', required:true, hint:'Escribe los cuatro dígitos del año.'},
  {key:'empresa', label:'Empresa', required:false, hint:'Nombre de la empresa de transporte.'},
  {key:'modelo', label:'Modelo', required:false, hint:'Nombre del modelo del bus.'},
  {key:'marca', label:'Marca', required:true, hint:'Nombre de la marca del bus.'},
  {key:'capacidad', label:'Capacidad', required:false, hint:'Cantidad de asientos. Deja la celda vacía si la desconoces.'}
];

@Component({
  selector: 'app-buses',
  templateUrl: './buses.component.html',
  styleUrls: ['./buses.component.scss']
})
export class BusesComponent implements OnInit {
  loadingDirectory = true;
  directoryError = false;

  displayedColumns: string[] = [
    "patente",
    //"marca",
    "modelo",
    "anioBus",
    "empresa",
    //"capacidad",
    "acciones"
  ];

  dataSource = new MatTableDataSource<BusFullDTO>();
  @ViewChild(MatPaginator) paginator: MatPaginator;
  @ViewChild(MatSort) sort: MatSort;

  constructor(
    private busService: BusService,
    private _liveAnnouncer: LiveAnnouncer,
    public dialog: MatDialog
  ) { }

  ngOnInit(): void {
    this.obtenerBuses();
  }
  ngAfterViewInit() {
    this.dataSource.sort = this.sort;
    this.dataSource.paginator = this.paginator;
  }
  obtenerBuses() {
    this.loadingDirectory = true;
    this.directoryError = false;
    this.busService.obtenerBuses().subscribe({
      next: rows => { this.dataSource.data = rows || []; this.loadingDirectory = false; },
      error: () => { this.loadingDirectory = false; this.directoryError = true; }
    });
  }
  applyFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }
  announceSortChange(sortState: Sort) {
    if (sortState.direction) {
      this._liveAnnouncer.announce(`Sorted ${sortState.direction}ending`);
    } else {
      this._liveAnnouncer.announce("Sorting cleared");
    }
  }
  editarBus(row: any) {

    const dialogRef = this.dialog.open(BusModalEditComponent, {
      width: "820px", maxWidth: "96vw", maxHeight: "90vh",
      data: row.id // or row.id, whatever your backend sends
    });
    dialogRef.afterClosed().subscribe((result) => {
      if (result === true) {
        this.obtenerBuses();
      }
    });
  }
  applyDelete(event: any) {
    Swal.fire({
      title: "¿Estas seguro?",
      text: "No podrás revertir esto!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar"
    }).then((result) => {
      if (result.isConfirmed) {
        this.busService.deleteBus(event.id).subscribe({
          next: () => {
            Swal.fire("Eliminado", "El bus fue eliminado.", "success");
            this.obtenerBuses();
          },
          error: () => {
            Swal.fire("Error", "No se pudo eliminar el bus.", "error");
          }
        });
      }
    });
  }
  addBus() {
    const dialogRef = this.dialog.open(BusModalCreateComponent, {
      width: '1200px',
      height: '600px',
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result === true) {
        this.obtenerBuses(); // refresh the bus list
      }
    });
  }
  downloadTemplate() {
    this.downloadBusReport([], 'Template_Buses_CargaMasiva.xlsx');
  }
  triggerFileInput() {
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fileInput?.click(); // Abre el cuadro de diálogo de selección de archivo
  }
  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
      Swal.fire({
        title: 'Cargando...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });

      this.busService.uploadFile(file).subscribe({
        next: (response) => {
          Swal.close();
          if (response.code === '0') {
            Swal.fire('Éxito', 'Buses cargados correctamente', 'success');
            this.obtenerBuses(); // refresh table
          } else {
            Swal.fire('Error', response.response, 'error');
          }
        },
        error: (err) => {
          Swal.close();
          Swal.fire('Error', 'Hubo un problema al cargar el archivo', 'error');
        }
      });

      event.target.value = ''; // reset input
    } else {
      Swal.fire('Error', 'Debes cargar un archivo Excel para continuar', 'error');
    }
  }
  downloadBuses() {
    this.downloadBusReport(this.dataSource.data, 'buses.xlsx');
  }
  private downloadBusReport(buses: BusFullDTO[], filename: string) {
    const headers = busReportColumns.map(col => col.label + (col.required ? ' · Obligatorio' : ' · Opcional'));
    const rows = buses.map(bus => busReportColumns.map(({key}) =>
      key === 'capacidad' && bus.capacidad === 0 ? '' : bus[key]));
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    worksheet['!cols'] = headers.map(label => ({wch: Math.max(22, label.length + 4)}));
    const guide = XLSX.utils.aoa_to_sheet([
      ['Columna', 'Cuándo completarla', 'Cómo escribir el dato'],
      ...busReportColumns.map(col => [col.label, col.required ? 'Obligatorio' : 'Opcional', col.hint])
    ]);
    guide['!cols'] = [{wch:20}, {wch:23}, {wch:65}];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Datos');
    XLSX.utils.book_append_sheet(workbook, guide, 'Instrucciones');
    const excelBuffer: any = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/octet-stream' });
    saveAs(blob, filename);
  }

}
