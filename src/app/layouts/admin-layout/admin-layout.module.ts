import { FileIndexComponent } from '../../file-index/file-index.component';
import { TripSheetComponent } from '../../tours/trip-sheet';
import { MatMenuModule } from '@angular/material/menu';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AdminLayoutRoutes } from './admin-layout.routing';
import { DashboardComponent } from '../../dashboard/dashboard.component';
import { UserProfileComponent } from '../../user-profile/user-profile.component';
import { TableListComponent } from '../../table-list/table-list.component';
import { TypographyComponent } from '../../typography/typography.component';
import { IconsComponent } from '../../icons/icons.component';
import { MapsComponent } from '../../maps/maps.component';
import { NotificationsComponent } from '../../notifications/notifications.component';
import { UpgradeComponent } from '../../upgrade/upgrade.component';
import {MatButtonModule} from '@angular/material/button';
import {MatInputModule} from '@angular/material/input';
import {MatRippleModule} from '@angular/material/core';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatTooltipModule} from '@angular/material/tooltip';
import {MatSelectModule} from '@angular/material/select';
import { TourPlanningComponent } from '../../tours/planning/tour-planning.component';
import { ToursComponent } from '../../tours/tours/tours.component';
import {MatTableModule} from '@angular/material/table';
import { MatPaginatorIntl, MatPaginatorModule } from '@angular/material/paginator';
import {MatDialogModule} from '@angular/material/dialog';
import { ToursViewModalComponent } from '../../tours/tours-view-modal/tours-view-modal.component';
import {MatTabsModule} from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatOptionModule } from '@angular/material/core';
import { TourDonwloadAlumnsModalComponent } from '../../tours/tour-donwload-alumns-modal/tour-donwload-alumns-modal.component';
import { TourAddBusModalComponent } from '../../tours/tour-add-bus-modal/tour-add-bus-modal.component';
import { TourAddCoordinatorModalComponent } from '../../tours/tour-add-coordinator-modal/tour-add-coordinator-modal.component';
import { TourAddAirplaneModalComponent } from '../../tours/tour-add-airplane-modal/tour-add-airplane-modal.component';
import { TourAddHotelModalComponent } from '../../tours/tour-add-hotel-modal/tour-add-hotel-modal.component';
import { TourAddDocumentModalComponent } from '../../tours/tour-add-document-modal/tour-add-document-modal.component';
import { TourDownloadDocumentModalComponent } from '../../tours/tour-download-document-modal/tour-download-document-modal.component';
import { TourDeleteModalComponent } from '../../tours/tour-delete-modal/tour-delete-modal.component';
import { CoordinatorComponent } from 'app/coordinator/coordinator.component';
import { ComunnesComponent } from 'app/comunnes/comunnes.component';
import { BranchComponent } from 'app/branch/branch.component';
import { ActivitiesComponent } from 'app/activities/activities.component';
import { ProgramsComponent } from 'app/programs/programs.component';
import { SuppliersComponent } from 'app/suppliers/suppliers.component';
import { CoordinatorModalEditComponent } from 'app/coordinator/coordinator-modal-edit/coordinator-modal-edit.component';
import { CoordinatorModalCreateComponent } from 'app/coordinator/coordinator-modal-create/coordinator-modal-create.component';
import { BranchModalCreateComponent } from '../../branch/branch-modal-create/branch-modal-create.component';
import { BranchModalEditComponent } from '../../branch/branch-modal-edit/branch-modal-edit.component';
import { ComunnesModalEditComponent } from '../../comunnes/comunnes-modal-edit/comunnes-modal-edit.component';
import { ComunnesModalCreateComponent } from '../../comunnes/comunnes-modal-create/comunnes-modal-create.component';
import { ProgramsModalCreateComponent } from '../../programs/programs-modal-create/programs-modal-create.component';
import { ProgramsModalEditComponent } from '../../programs/programs-modal-edit/programs-modal-edit.component';
import { SuppliersModalEditComponent } from '../../suppliers/suppliers-modal-edit/suppliers-modal-edit.component';
import { SuppliersModalCreateComponent } from '../../suppliers/suppliers-modal-create/suppliers-modal-create.component';
import { ActivitiesModalCreateComponent } from '../../activities/activities-modal-create/activities-modal-create.component';
import { ActivitiesModalEditComponent } from '../../activities/activities-modal-edit/activities-modal-edit.component';
import { ProgramsModalListActivitiesComponent } from '../../programs/programs-modal-list-activities/programs-modal-list-activities.component';
import { ProgramsModalAddActivitiesComponent } from '../../programs/programs-modal-add-activities/programs-modal-add-activities.component';
import { CoordinatorModalViewImageComponent } from 'app/coordinator-modal-view-image/coordinator-modal-view-image.component';
import { TourAddDriverModalComponent } from 'app/tours/tour-add-driver-modal/tour-add-driver-modal.component';
import { NewTourModalComponent } from 'app/tours/new-tour-modal/new-tour-modal.component';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { MAT_DATE_FORMATS } from '@angular/material/core';
import { MapsCoordinatorComponent } from 'app/maps-coordinator/maps-coordinator.component';
import { GoogleMapsModule } from '@angular/google-maps';
import { TourViewAlumnsModalComponent } from 'app/tours/tour-view-alumns-modal/tour-view-alumns-modal.component';
import { MatListModule } from '@angular/material/list';
import { MatSortModule } from '@angular/material/sort';
import { TourViewBusModalComponent } from 'app/tours/tour-view-bus-modal/tour-view-bus-modal.component';
import { TourViewCoordinatorModalComponent } from 'app/tours/tour-view-coordinator-modal/tour-view-coordinator-modal.component';
import { TourViewDriverModalComponent } from 'app/tours/tour-view-driver-modal/tour-view-driver-modal.component';
import { PassengerEditDialogComponent } from 'app/tours/passenger-edit-dialog/passenger-edit-dialog.component';
import { MedicalRecordDialogComponent } from 'app/tours/medical-record-dialog/medical-record-dialog.component';
import { PassengerComponent } from 'app/passengers/passengers.component';
import { MedicalFileDialogComponent } from 'app/passengers/medical-file-dialog.component';
import { SchoolComponent } from 'app/school/school.component';
import { BusesComponent } from 'app/buses/buses.component';
import { PassengerAdultEditDialogComponent } from 'app/tours/passenger-adult-edit-dialog/passenger-adult-edit-dialog.component';
import { PassengerCreateDialogComponent } from 'app/passengers/passenger-create-dialog/passenger-create-dialog.component'; 

import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { ReportButtonComponent } from '../../operations/report-button.component';
import { SheetToolsComponent, SheetDialogComponent } from '../../operations/sheets/sheet-tools.component';
import { DirectoryComponent } from '../../operations/directory.component';
import { CommandComponent } from '../../operations/command.component';
import { HitoGalleryComponent } from '../../operations/hito-gallery.component';
import { FilesComponent } from '../../operations/files.component';
const MY_DATE_FORMATS = {
  display: {
    dateInput: 'DD/MM/YYYY', // Cambiar el formato aquí
    monthYearLabel: 'MMM YYYY',
    dateA11yLabel: 'LL',
    monthYearA11yLabel: 'MMMM YYYY',
  },
};

export function spanishPaginator(): MatPaginatorIntl {
  const labels = new MatPaginatorIntl();
  labels.itemsPerPageLabel = 'Filas por página';
  labels.nextPageLabel = 'Página siguiente';
  labels.previousPageLabel = 'Página anterior';
  labels.firstPageLabel = 'Primera página';
  labels.lastPageLabel = 'Última página';
  labels.getRangeLabel = (page, size, total) => !total || !size ? '0 de ' + total : (page*size+1) + '–' + Math.min((page+1)*size, total) + ' de ' + total;
  return labels;
}

@NgModule({
  imports: [
    CommonModule,
    RouterModule.forChild(AdminLayoutRoutes),
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatMenuModule,
    MatRippleModule,
    MatFormFieldModule,
    MatInputModule,
    MatAutocompleteModule,
    MatSelectModule,
    MatTooltipModule,
    MatTableModule,
    MatPaginatorModule,
    MatDialogModule,
    MatTabsModule,
    MatIconModule,
    MatOptionModule,
    MatDatepickerModule,
    MatNativeDateModule,
    GoogleMapsModule,
    MatListModule,
    MatSortModule,
    
  ],
  providers: [
    { provide: MatPaginatorIntl, useFactory: spanishPaginator },
    { provide: MAT_DATE_FORMATS, useValue: MY_DATE_FORMATS } // Aquí configuramos el formato
  ],
  declarations: [
    ReportButtonComponent,
    DashboardComponent, CommandComponent, FilesComponent, FileIndexComponent, HitoGalleryComponent, DirectoryComponent, SheetToolsComponent, SheetDialogComponent,
    UserProfileComponent,
    TableListComponent,
    TypographyComponent,
    IconsComponent,
    MapsComponent,
    NotificationsComponent,
    UpgradeComponent,
    ToursComponent,
    TourPlanningComponent,
    ToursViewModalComponent,
    TourDonwloadAlumnsModalComponent,
    TourAddCoordinatorModalComponent,
    TourAddBusModalComponent,
    TourAddAirplaneModalComponent,
    TourAddHotelModalComponent, TripSheetComponent,
    TourAddDocumentModalComponent,
    TourDownloadDocumentModalComponent,
    TourDeleteModalComponent,
    CoordinatorComponent,
    ComunnesComponent,
    BranchComponent,
    ActivitiesComponent,
    ProgramsComponent,
    SuppliersComponent,
    CoordinatorModalEditComponent,
    CoordinatorModalCreateComponent,
    BranchModalCreateComponent,
    BranchModalEditComponent,
    ComunnesModalEditComponent,
    ComunnesModalCreateComponent,
    ProgramsModalCreateComponent,
    ProgramsModalEditComponent,
    SuppliersModalEditComponent,
    SuppliersModalCreateComponent,
    ActivitiesModalCreateComponent,
    ActivitiesModalEditComponent,
    ProgramsModalListActivitiesComponent,
    ProgramsModalAddActivitiesComponent,
    CoordinatorModalViewImageComponent,
    TourAddDriverModalComponent,
    NewTourModalComponent,
    TourViewAlumnsModalComponent,
    MapsCoordinatorComponent,
    TourViewBusModalComponent,
    TourViewCoordinatorModalComponent,
    TourViewDriverModalComponent,
    PassengerEditDialogComponent,
    MedicalRecordDialogComponent,
    SchoolComponent,
    PassengerComponent,
    MedicalFileDialogComponent,
    BusesComponent,
    PassengerAdultEditDialogComponent,
    PassengerCreateDialogComponent,
  ]
})

export class AdminLayoutModule {}
