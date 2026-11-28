import { A11yModule } from '@angular/cdk/a11y';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { HTTP_INTERCEPTORS, HttpClientModule } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import { AppRoutingModule } from './app.routing';
import { ComponentsModule } from './components/components.module';
import { AdminSessionInterceptor } from './admin-session.interceptor';
import { ConsultationInterceptor } from './consultation.interceptor';
import { environment } from '../environments/environment';
import { AppComponent } from './app.component';
import { AdminLayoutComponent } from './layouts/admin-layout/admin-layout.component';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { LoginComponent } from './login/login.component';
import { BrowserModule } from '@angular/platform-browser';
import { MatChipsModule } from '@angular/material/chips';
import { SchoolComponent } from './school/school.component';
import { PassengerComponent } from './passengers/passengers.component';
import { BusesComponent } from './buses/buses.component';
import { BusModalEditComponent } from './buses/bus-modal-edit/bus-modal-edit/bus-modal-edit.component';
import { BusModalCreateComponent } from './buses/bus-modal-create/bus-modal-create.component';
import { PassengerAdultEditDialogComponent } from './tours/passenger-adult-edit-dialog/passenger-adult-edit-dialog.component';


@NgModule({
  imports: [
    FormsModule,
    ReactiveFormsModule,
    HttpClientModule,
    A11yModule,
    ComponentsModule,
    MatPaginatorModule,
    MatTableModule,
    MatTabsModule,
    RouterModule,
    AppRoutingModule,
    BrowserModule,
    BrowserAnimationsModule,
    MatChipsModule,
  ],
  declarations: [
    AppComponent,
    AdminLayoutComponent,
    LoginComponent,
    BusModalEditComponent,
    BusModalCreateComponent,
    
    
  ],
  providers: environment.readOnly ? [{ provide: HTTP_INTERCEPTORS, useClass: ConsultationInterceptor, multi: true }] : environment.preview ? [] : [{ provide: HTTP_INTERCEPTORS, useClass: AdminSessionInterceptor, multi: true }],
  bootstrap: [AppComponent]
})
export class AppModule { }
