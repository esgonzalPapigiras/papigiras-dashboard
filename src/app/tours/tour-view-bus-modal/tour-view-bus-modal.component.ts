import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { BusService } from '../../services/bus.service';
import { ToursServicesService } from '../../services/tours-services.service';
import { BusFullDTO } from '../../models/BusFullDTO';
import { TripulationBusDTO } from '../../models/tripulationBusDTO';
import { clean } from '../../operations/season';
import { TripTask, TripTaskState } from '../trip-sheet';

@Component({selector:'app-tour-view-bus-modal',templateUrl:'./tour-view-bus-modal.component.html'})
export class TourViewBusModalComponent implements OnInit {
  state = new TripTaskState(this.ref);
  assigned: TripulationBusDTO[] = [];
  fleet: BusFullDTO[] = [];
  selected?: BusFullDTO;
  removing?: TripulationBusDTO;
  query = '';
  loading = true;
  failed = false;
  fleetLoading = false;
  fleetFailed = false;
  constructor(private buses: BusService, private tours: ToursServicesService, private ref: MatDialogRef<TourViewBusModalComponent>,
    @Inject(MAT_DIALOG_DATA) public task: TripTask) {}
  ngOnInit() { this.load(); if (!this.state.readOnly) this.loadFleet(); }
  get id() { return this.task.record.tourSalesId; }
  private plate(value: string) { return clean(value).replace(/[^a-z0-9]/g, ''); }
  linked(bus: BusFullDTO) { return this.assigned.some(link => link.bus_id === bus.id || this.plate(link.tourTripulationBusPatent) === this.plate(bus.patente)); }
  get matches() {
    const term = clean(this.query.trim());
    return this.fleet.filter(bus => !this.linked(bus) && (clean([bus.patente,bus.marca,bus.modelo,bus.empresa].join(' ')).includes(term)
      || (!!this.plate(term) && this.plate(bus.patente).includes(this.plate(term)))));
  }
  async load() {
    this.loading = true; this.failed = false;
    try { this.assigned = await firstValueFrom(this.tours.listaBusGira(this.id)); return true; }
    catch { this.failed = true; return false; }
    finally { this.loading = false; }
  }
  async loadFleet() {
    this.fleetFailed = false; this.fleetLoading = true;
    try { this.fleet = await firstValueFrom(this.buses.obtenerBuses()); }
    catch { this.fleetFailed = true; }
    finally { this.fleetLoading = false; }
  }
  async assign() {
    const bus = this.selected;
    if (!bus || this.failed || this.loading || this.fleetFailed || this.linked(bus)) return;
    const row: TripulationBusDTO = {tourTripulationId:0, idTour:this.id,bus_id:bus.id,tourTripulationBusPatent:bus.patente,
      tourTripulationBusBrand:bus.marca, tourTripulationBusModel:bus.modelo || '', tourTripulationBusYear:String(bus.anoBus ?? ''),
      tourTripulationBusEnterprise:bus.empresa || ''};
    if (await this.state.save(() => firstValueFrom(this.tours.addBusNew(row, this.id)), async () => await this.load() && this.linked(bus),
      'Bus asignado a la gira.')) { this.selected = undefined; this.query = ''; }
  }
  async remove() {
    const bus = this.removing;
    if (!bus || this.failed || this.loading) return;
    if (await this.state.save(() => firstValueFrom(this.buses.removeBus(bus.tourTripulationId)),
      async () => await this.load() && !this.assigned.some(b => b.tourTripulationId === bus.tourTripulationId),
      'Bus retirado de esta gira.')) this.removing = undefined;
  }
}
