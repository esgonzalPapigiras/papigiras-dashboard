import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom, timeout } from 'rxjs';
import { CountryCode } from 'libphonenumber-js/max';
import { TripulationsDTO } from '../../models/tripulations';
import { ToursServicesService } from '../../services/tours-services.service';
import { includesDriver, initials, today } from '../../operations/season';
import { TripTask, TripTaskState } from '../trip-sheet';
import { birthDay, birthInput, birthLabel, driverCard, driverPhone, formatRut, phoneCountries, rutKey, setMaskedInput, validRut } from './driver-fields';

@Component({selector:'app-tour-view-driver-modal',templateUrl:'./tour-view-driver-modal.component.html',styleUrls:['./tour-view-driver-modal.component.scss']})
export class TourViewDriverModalComponent implements OnInit {
  state = new TripTaskState(this.ref);
  rows: ReturnType<typeof driverCard>[] = [];
  draft?: TripulationsDTO;
  removing?: TripulationsDTO;
  confirmsCrew = !!this.task.record.addTripulation;
  loading = true;
  failed = false;
  initials = initials;
  readonly countries = phoneCountries;
  readonly today = today();
  country: CountryCode = 'CL';
  phone = '';
  birth = '';
  touched = {rut:false, phone:false, birth:false};
  private unconfirmed?: {matches: () => boolean; complete: () => void; message: string};

  constructor(private tours: ToursServicesService, private ref: MatDialogRef<TourViewDriverModalComponent>,
    @Inject(MAT_DIALOG_DATA) public task: TripTask) {}
  get id() { return this.task.record.tourSalesId; }
  ngOnInit() { this.load(); }

  async load() {
    this.loading = true; this.failed = false;
    try {
      const rows = await firstValueFrom(this.tours.listaTripulantes(this.id).pipe(timeout(18000)));
      const present = includesDriver(rows);
      if (present === null) throw new Error('Listado de tripulación incompleto');
      this.rows = rows.filter(person => Number(person?.tourTripulationTypeId) === 1).map(driverCard);
      this.task.onDriversRead?.(present);
      return true;
    } catch {
      this.failed = true;
      this.task.onDriversRead?.(null);
      return false;
    } finally { this.loading = false; }
  }

  async retryRead() {
    if (!await this.load() || !this.unconfirmed) return;
    const check = this.unconfirmed;
    this.unconfirmed = undefined;
    if (check.matches()) {
      check.complete();
      this.state.notice = check.message;
      this.state.error = '';
    } else {
      this.state.error = 'La consulta se completó y el cambio todavía no aparece. Revisa el listado antes de volver a guardar.';
    }
  }

  private async writeAndConfirm(write: () => Promise<unknown>, matches: () => boolean, complete: () => void, message: string) {
    const confirmed = await this.state.save(write, async () => {
      if (await this.load()) return matches();
      this.unconfirmed = {matches,complete,message};
      return false;
    }, message);
    if (confirmed) complete();
  }

  edit(row?: TripulationsDTO) {
    if (this.state.readOnly || this.state.busy || this.failed) return;
    this.state.error = this.state.notice = '';
    this.removing = undefined;
    this.draft = row ? {...row, tourTripulationIdentificationId:formatRut(row.tourTripulationIdentificationId)} : {
      tourTripulationTypeId:1, tourTripulationNameId:'', tourTripulationIdentificationId:'',
      tourTripulationDescriptionId:'conductor', tourTripulationPhoneId:''};
    const phone = driverPhone(row?.tourTripulationPhoneId);
    this.country = phone?.country || 'CL';
    this.phone = phone?.country ? phone.nationalNumber : row?.tourTripulationPhoneId || '';
    this.birth = birthLabel(row?.fechaNacimiento);
    this.touched = {rut:!!row, phone:!!row, birth:!!row};
  }

  setRut(input: HTMLInputElement) {
    this.draft.tourTripulationIdentificationId = setMaskedInput(input,formatRut(input.value));
    if (rutKey(input.value).length >= 9 || /[^\dK.\s-]/i.test(input.value)) this.touched.rut = true;
  }
  setBirth(input: HTMLInputElement) { this.birth = setMaskedInput(input,birthInput(input.value)); }
  pickDate(iso: string) { this.birth = birthLabel(iso); this.touched.birth = true; }
  get birthIso() { return birthDay(this.birth); }
  setPhone(value: string) {
    this.phone = value;
    if (value.replace(/\D/g,'').length >= 9 || /[^\d\s()+.-]/.test(value)) this.touched.phone = true;
    if (!/^\s*(\+|00)/.test(value)) return;
    const international = driverPhone(value,this.country);
    if (international?.country) {
      this.country = international.country;
      this.phone = international.nationalNumber;
    }
  }
  get rutError() { return !validRut(this.draft?.tourTripulationIdentificationId); }
  get phoneError() { return !!this.phone.trim() && !driverPhone(this.phone,this.country); }
  get birthError() { return !!this.birth.trim() && (!this.birthIso || this.birthIso > this.today); }
  get canSave() {
    return !!this.draft?.tourTripulationNameId?.trim() && !this.rutError && !this.phoneError && !this.birthError;
  }

  async save() {
    if (!this.draft || this.state.readOnly || this.failed || this.loading || this.state.busy) return;
    this.touched = {rut:true,phone:true,birth:true};
    if (!this.canSave) return;
    const d = {...this.draft, tourTripulationNameId:this.draft.tourTripulationNameId.trim(),
      tourTripulationIdentificationId:formatRut(this.draft.tourTripulationIdentificationId),
      tourTripulationPhoneId:driverPhone(this.phone,this.country)?.number || '', fechaNacimiento:this.birthIso || undefined};
    const identity = (rut: string) => rutKey(rut).replace(/^0+(?=\d)/,'');
    if (this.rows.some(({person}) => identity(person.tourTripulationIdentificationId) === identity(d.tourTripulationIdentificationId)
        && person.tourTripulationId !== d.tourTripulationId)) {
      this.state.error = 'Este chofer ya está asignado a la gira.'; return;
    }
    await this.writeAndConfirm(() => firstValueFrom(d.tourTripulationId ? this.tours.updateTripulation(d)
      : this.tours.addTripulationNew(d, String(this.id), this.confirmsCrew)), () => this.rows.some(({person}) =>
        identity(person.tourTripulationIdentificationId) === identity(d.tourTripulationIdentificationId)
        && (!d.tourTripulationId || person.tourTripulationId === d.tourTripulationId)
        && person.tourTripulationNameId === d.tourTripulationNameId && (driverPhone(person.tourTripulationPhoneId)?.number || person.tourTripulationPhoneId || '') === d.tourTripulationPhoneId
        && birthDay(person.fechaNacimiento) === birthDay(d.fechaNacimiento)), () => {
          if (!d.tourTripulationId) this.task.record.addTripulation = this.confirmsCrew;
          this.draft = undefined;
        }, 'Chofer guardado en esta gira.');
  }
  async remove() {
    const row = this.removing;
    if (!row?.tourTripulationId || this.failed || this.loading) return;
    await this.writeAndConfirm(() => firstValueFrom(this.tours.deleteTripulation(row.tourTripulationId,this.id)),
      () => !this.rows.some(r => r.person.tourTripulationId === row.tourTripulationId), () => {
        this.removing = undefined;
        this.confirmsCrew = this.task.record.addTripulation = false;
      }, 'Chofer retirado de la gira.');
  }
}
