import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { clean, initials } from '../../operations/season';
import { Coordinator } from '../../models/coordinator';
import { TourCoordinatorAssignment } from '../../models/tourCoordinatorAssignment';
import { CoordinatorService } from '../../services/coordinator.service';
import { ToursServicesService } from '../../services/tours-services.service';
import { TripTask, TripTaskState } from '../trip-sheet';

import { DirectoryPortraits } from '../../operations/directory-portraits';
import { CoordinatorThumbnails } from '../../operations/coordinator-thumbnails';

@Component({providers:[DirectoryPortraits, CoordinatorThumbnails], selector:'app-tour-add-coordinator-modal',templateUrl:'./tour-add-coordinator-modal.component.html'})
export class TourAddCoordinatorModalComponent implements OnInit {
  state = new TripTaskState(this.ref);
  fleet: Coordinator[] = [];
  assigned: TourCoordinatorAssignment[] = [];
  selected: number[] = [];
  query = '';
  loading = true;
  failed = false;
  confirmEmpty = false;
  initials = initials;
  constructor(public thumbnails: CoordinatorThumbnails, private directory: CoordinatorService, private tours: ToursServicesService, public ref: MatDialogRef<TourAddCoordinatorModalComponent>,
    @Inject(MAT_DIALOG_DATA) public task: TripTask) {}
  ngOnInit() { this.load(); }
  get id() { return this.task.record.tourSalesId; }
  async load() {
    this.loading = true; this.failed = false;
    try {
      const [team, list] = await Promise.all([firstValueFrom(this.tours.getTourCoordinators(this.id)),
        this.state.readOnly ? Promise.resolve([]) : firstValueFrom(this.directory.obtenerCoordinadores())]);
      this.assigned = team.filter(row => row.active !== false); this.fleet = list; this.selected = this.assigned.map(a => a.coordinatorId);
      if (!this.state.readOnly) this.thumbnails.setDirectory(list);
      this.refreshPhotos();
    } catch { this.failed = true; }
    finally { this.loading = false; }
  }
  refreshPhotos() { this.thumbnails.show(this.selected, undefined, this.assigned); }
  resetSelection() { this.selected = this.assignedIds; this.confirmEmpty = false; this.refreshPhotos(); }
  get assignedIds() { return this.assigned.map(a => a.coordinatorId); }
  get changed() {
    return this.selected.length !== this.assigned.length || this.assigned.some(row => !this.selected.includes(row.coordinatorId));
  }
  name(id: number) {
    const row = this.assigned.find(a => a.coordinatorId === id);
    const person = this.fleet.find(c => c.coordinatorId === id);
    return (person ? [person.coordinatorName,person.coordinatorLastname] : [row?.name,row?.lastname]).filter(Boolean).join(' ') || 'Nombre por verificar';
  }
  get choices() { const term = clean(this.query.trim()); return this.fleet.filter(c =>
    clean([c.coordinatorName,c.coordinatorLastname,c.coordinatorRut].join(' ')).includes(term)); }
  toggle(id:number) {
    if (this.state.readOnly || this.state.busy) return;
    this.selected = this.selected.includes(id) ? this.selected.filter(item => item !== id) : [...this.selected,id];
    this.refreshPhotos();
    this.confirmEmpty = false; this.state.error = this.state.notice = '';
  }
  async save() {
    if (!this.changed || this.failed || this.loading) return;
    if (!this.selected.length && !this.confirmEmpty) { this.confirmEmpty = true; return; }
    const ids = this.selected.slice();
    const ok = await this.state.save(() => firstValueFrom(this.tours.updateTourCoordinators(this.id, ids)), async () => {
      const team = (await firstValueFrom(this.tours.getTourCoordinators(this.id))).filter(a => a.active !== false);
      this.assigned = team;
      return ids.length === team.length && team.every(row => ids.includes(row.coordinatorId));
    }, 'Equipo guardado en esta gira.');
    if (ok) this.confirmEmpty = false;
  }
}
