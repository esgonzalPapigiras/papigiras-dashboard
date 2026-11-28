import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Activities } from '../../models/activities';
import { ClientAddActivities } from '../../models/clientAddActivities';
import { ActivitiesService } from '../../services/activities.service';
import { ProgramsService } from '../../services/programs.service';
import { clean } from '../../operations/season';
import { TripTaskState } from '../../tours/trip-sheet';

@Component({selector:'app-programs-modal-add-activities',templateUrl:'./programs-modal-add-activities.component.html'})
export class ProgramsModalAddActivitiesComponent implements OnInit {
  state = new TripTaskState(this.ref);
  assigned: ClientAddActivities[] = [];
  catalogue: Activities[] = [];
  selected: Activities[] = [];
  removing?: ClientAddActivities;
  query = '';
  loading = true;
  failed = false;
  constructor(private programs: ProgramsService, private activities: ActivitiesService, private ref: MatDialogRef<ProgramsModalAddActivitiesComponent>,
    @Inject(MAT_DIALOG_DATA) public data: {tours_id:number; longName:string; toursName:string}) {}
  ngOnInit() { this.load(); }
  get id() { return String(this.data.tours_id); }
  async load() {
    this.loading = true; this.failed = false;
    try { const [rows,all] = await Promise.all([firstValueFrom(this.programs.listActivitiesProgram(this.id)),
      this.state.readOnly ? Promise.resolve([]) : firstValueFrom(this.activities.obtenerActividades())]); this.assigned = rows; this.catalogue = all;
      const selectedIds = new Set(this.selected.map(a => a.itinerary_id));
      this.selected = all.filter(a => selectedIds.has(a.itinerary_id)); return true; }
    catch { this.failed = true; return false; }
    finally { this.loading = false; }
  }
  get choices() { const term = clean(this.query.trim()); return this.catalogue.filter(row => clean([row.itinerary_name,row.itinerary_description,row.itinerary_includes].join(' ')).includes(term)); }
  toggle(row: Activities) { this.selected = this.selected.includes(row) ? this.selected.filter(item => item !== row) : [...this.selected,row]; }
  async add() {
    if (this.failed || this.loading || this.state.busy || this.state.readOnly || !this.selected.length) return;
    const granted = this.selected.slice(), before = this.assigned.length;
    await this.state.save(async () => {
      for (const row of granted) {
        await firstValueFrom(this.programs.addProgramActivities({idTour:this.data.tours_id,idActivity:row.itinerary_id,isSelect:true},this.id));
        this.selected = this.selected.filter(item => item !== row);
      }
    }, async () => await this.load() && this.assigned.length >= before + granted.length, 'Actividades agregadas al programa.');
    if (this.state.error) await this.load();
  }
  async remove() {
    const row = this.removing;
    if (!row || this.failed || this.loading) return;
    if (await this.state.save(() => firstValueFrom(this.programs.activitiesProgramDeleteList(row.tourActivitiesId)),
      async () => await this.load() && !this.assigned.some(a => a.tourActivitiesId === row.tourActivitiesId), 'Actividad retirada del programa.')) this.removing = undefined;
  }
}
