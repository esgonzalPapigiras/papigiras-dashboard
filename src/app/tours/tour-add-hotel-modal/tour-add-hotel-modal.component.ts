import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ToursServicesService } from '../../services/tours-services.service';
import { TripTask, TripTaskState } from '../trip-sheet';

@Component({selector:'app-tour-add-hotel-modal',templateUrl:'./tour-add-hotel-modal.component.html'})
export class TourAddHotelModalComponent {
  state = new TripTaskState(this.ref);
  saved = this.task.record.hotelName || '';
  name = this.saved;
  confirmRemoval = false;
  constructor(private tours: ToursServicesService, private ref: MatDialogRef<TourAddHotelModalComponent>,
    @Inject(MAT_DIALOG_DATA) public task: TripTask) {}
  async save() {
    const name = this.name.trim(), id = this.task.record.tourSalesId;
    if (name === this.saved || (!name && !this.confirmRemoval) || name.length > 200) return;
    let stored: string;
    if (await this.state.save(async () => {
      const response = await firstValueFrom(this.tours.updateHotelName(id, name)); stored = response.hotelName || '';
    }, async () => {
      const record = await firstValueFrom(this.tours.hotelForTrip(this.task.record.tourSalesUuid));
      return stored === name && (record.hotelName || '') === name;
    }, name ? 'Alojamiento guardado.' : 'Alojamiento retirado.')) {
      this.saved = this.name = name; this.confirmRemoval = false;
    }
  }
}
