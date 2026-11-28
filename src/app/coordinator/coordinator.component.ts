import { LiveAnnouncer } from "@angular/cdk/a11y";
import { Component, OnInit, ViewChild } from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { MatPaginator } from "@angular/material/paginator";
import { MatSort, Sort } from "@angular/material/sort";
import { MatTableDataSource } from "@angular/material/table";
import { Coordinator } from "app/models/coordinator";
import { CoordinatorService } from "app/services/coordinator.service";
import Swal from "sweetalert2";
import { CoordinatorModalCreateComponent } from "./coordinator-modal-create/coordinator-modal-create.component";
import * as XLSX from 'xlsx';
import { CoordinatorModalEditComponent } from "./coordinator-modal-edit/coordinator-modal-edit.component";
import { CoordinatorModalViewImageComponent } from "app/coordinator-modal-view-image/coordinator-modal-view-image.component";
import { DirectoryComponent } from "app/operations/directory.component";
import { coordinatorWorkbook, isHiddenCoordinatorField } from 'app/operations/sheets/coordinator-workbook';
import { saveAs } from 'file-saver';

@Component({
  selector: "app-coordinator",
  templateUrl: "./coordinator.component.html",
  styleUrls: ["./coordinator.component.scss"],
})
export class CoordinatorComponent implements OnInit {
  loadingDirectory = true;
  directoryError = false;

  displayedColumns: string[] = [
    "coordinatorName",
    "coordinatorLastname",
    "coordinatorCelular",
    "coordinatorCorreo",
    "acciones",
  ];
  dataSource = new MatTableDataSource<Coordinator>();
  selectedFile: File | null = null;
  id: string;

  @ViewChild(MatPaginator) paginator: MatPaginator;
  @ViewChild("fileInput") fileInput: any;
  @ViewChild("fileInputImage") fileInputImage: any;
  @ViewChild(MatSort) sort: MatSort;

  constructor(
    private _liveAnnouncer: LiveAnnouncer,
    public dialog: MatDialog,
    private coordinatorServices: CoordinatorService
  ) { }

  ngOnInit() {
    this.obtenerCoordinadores();
  }

  ngAfterViewInit() {
    this.dataSource.sort = this.sort;
    this.dataSource.paginator = this.paginator;
  }

  applyFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }

  applyDelete(event: any) {
    Swal.fire({
      title: "Estas Seguro?",
      text: "No puedes revertir esto!!!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      confirmButtonText: "Si,Estoy Seguro",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        // Llamamos al servicio para eliminar el coordinador
        this.coordinatorServices.deleteCoordinador(event.coordinatorId).subscribe(
          (response) => {
            Swal.fire("Eliminado!", "Has eliminado el registro.", "success");
            this.obtenerCoordinadores();
          },
          (error) => {
            Swal.fire("Error", "No se pudo eliminar el registro.", "error");
          }
        );
      }
    });
  }

  triggerFileInput() {
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fileInput?.click(); // Abre el cuadro de diálogo de selección de archivo
  }

  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
      // Muestra un mensaje de carga con SweetAlert2
      Swal.fire({
        title: 'Cargando...',
        allowOutsideClick: false,
        didOpen: () => {
          Swal.showLoading();
          this.coordinatorServices.uploadFile(file).subscribe(response => {

            if (response.code === "0") {
              this.showSuccessDialog();
              this.obtenerCoordinadores();
            } else {
              this.showSuccessDialogError();
            }
          }, error => {

            // Maneja cualquier error durante la carga
            Swal.fire({
              icon: "error",
              title: "Oops...",
              text: "Hubo un problema al cargar el archivo"
            });
          });
        },
      });
      event.target.value = '';
    } else {
      Swal.fire({
        icon: "error",
        title: "Oops...",
        text: "Debes cargar un archivo Excel para continuar"
      });
    }
  }

  showSuccessDialog() {
    Swal.fire({
      icon: "success",
      title: "Oops...",
      text: "Archivo cargado exitosamente"
    });
  }

  showSuccessDialogError() {
    Swal.fire({
      icon: "error",
      title: "Oops...",
      text: "Archivo no se logro cargar"
    });
  }
  /** Announce the change in sort state for assistive technology. */
  announceSortChange(sortState: Sort) {
    // This example uses English messages. If your application supports
    // multiple language, you would internationalize these strings.
    // Furthermore, you can customize the message to add additional
    // details about the values being sorted.
    if (sortState.direction) {
      this._liveAnnouncer.announce(`Sorted ${sortState.direction}ending`);
    } else {
      this._liveAnnouncer.announce("Sorting cleared");
    }
  }

  editarCoordinator(row: any) {
    const dialogRef = this.dialog.open(CoordinatorModalEditComponent, {
      width: "820px", maxWidth: "96vw", maxHeight: "90vh",
      data: row.coordinatorId
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result === true) {
        // Suponiendo que se retorna "true" cuando la creación es exitosa
        this.obtenerCoordinadores(); // O llama a tu método de refresco de data
      }
    });
  }

  obtenerCoordinadores() {
    this.loadingDirectory = true;
    this.directoryError = false;
    this.coordinatorServices.obtenerCoordinadores().subscribe({
      next: rows => { this.dataSource.data = rows || []; this.loadingDirectory = false; },
      error: () => { this.loadingDirectory = false; this.directoryError = true; }
    });
  }

  verImagen(row: Coordinator, directory: DirectoryComponent) {
    this.dialog.open(CoordinatorModalViewImageComponent, {
      width: "480px", maxWidth: "96vw", maxHeight: "90vh",
      data: {name:directory.title(row), photo:() => directory.portraits.photo(row)}
    });
  }

  addCoordinator() {
    const dialogRef = this.dialog.open(CoordinatorModalCreateComponent, {
      width: "820px", maxWidth: "96vw", maxHeight: "90vh",

    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result === true) {
        // Suponiendo que se retorna "true" cuando la creación es exitosa
        this.obtenerCoordinadores(); // O llama a tu método de refresco de data
      }
    });
  }

  async downloadTemplate(): Promise<void> {
    try {
      const response = await fetch('assets/templates/Coordinadores_CargaMasiva.xlsx');
      if (!response.ok) throw new Error('Plantilla no disponible');
      const workbook = await coordinatorWorkbook(await response.blob());
      saveAs(workbook, 'Template_Coordinadores_CargaMasiva.xlsx');
    } catch {
      Swal.fire("No se pudo descargar la plantilla", "Vuelve a intentarlo.", "error");
    }
  }

  downloadCoordinators(): void {
    const coordinadores = this.dataSource.data;
    if (!coordinadores || coordinadores.length === 0) {
      Swal.fire("No hay coordinadores cargados", "", "warning");
      return;
    }
    Swal.fire({
      title: "Generando Excel...",
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
        const data = coordinadores.map((c: any) => ({
          "coordinatorRut": c.coordinatorRut,
          "coordinatorName": c.coordinatorName,
          "coordinatorLastname": c.coordinatorLastname,
          "coordinatorFechaNacimiento": c.coordinatorFechaNacimiento,
          "coordinatorCelular": c.coordinatorCelular,
          "coordinatorCorreo": c.coordinatorCorreo,
          "coordinatorSex": c.coordinatorSex,
          "coordinatorResidencia": c.coordinatorResidencia,
          "coordinatorOficina": c.coordinatorOficina,
          "coordinatorCarrera": c.coordinatorCarrera,
          "coordinatorEmpresa": c.coordinatorEmpresa,
          "coordinatorInstaAt": c.coordinatorInstaAt,
          "coordinatorInstaPersonal": c.coordinatorInstaPersonal,
          "coordinatorProfesion": c.coordinatorProfesion,
          "coordinatorUniversidad": c.coordinatorUniversidad,
        }));
        const worksheet = XLSX.utils.json_to_sheet(data);
        // The legacy importer reads columns by position, including these two optional slots.
        worksheet['!cols'] = Object.keys(data[0]).map(key => ({hidden:isHiddenCoordinatorField(key)}));
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Coordinadores");
        const excelBuffer = XLSX.write(workbook, {
          bookType: "xlsx",
          type: "array"
        });
        const blob = new Blob([excelBuffer], { type: "application/octet-stream" });
        saveAs(blob, "coordinadores.xlsx");
        Swal.close();
      }
    });
  }

  EnviarImagen(row: any) {

    this.id = row.coordinatorRut;
    this.fileInputImage.nativeElement.value = "";
    this.fileInputImage.nativeElement.click();
  }

  onFileSelectedImage(event: any) {

    const file = event.target.files[0];
    if (file) {
      this.selectedFile = file;
      // Llamar a la función de carga cuando el archivo es seleccionado
      this.uploadFile(file,);
    }
  }

  uploadFile(file: File): void {
    const reader = new FileReader();
    reader.onloadend = () => {
      const arrayBuffer = reader.result as ArrayBuffer;
      const uint8Array = new Uint8Array(arrayBuffer);

      // Llamar al servicio para subir el archivo
      Swal.fire({
        title: "Guardando Imagen...",
        text: "Por favor espera mientras se guarda la imagen.",
        allowOutsideClick: false,
        didOpen: () => {
          Swal.showLoading();
          this.coordinatorServices.uploadDocumentsPicture(uint8Array, file.name, this.id, 'coordinadores').subscribe({
            next: (response) => {
              Swal.close();
              Swal.fire(
                "Éxito",
                "Se actualizó la foto de perfil.",
                "success"
              );
            },
            error: (err) => {
              Swal.close();
              Swal.fire(
                "Error",
                "No se pudo actualizar la foto.",
                "error"
              );
            }
          });
        }
      });

    };
    reader.readAsArrayBuffer(file); // Lee el archivo como ArrayBuffer
  }
}
