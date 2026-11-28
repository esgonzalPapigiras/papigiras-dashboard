import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { SafeUrl } from '@angular/platform-browser';

@Component({
  selector: 'app-coordinator-modal-view-image',
  templateUrl: './coordinator-modal-view-image.component.html',
  styleUrls: ['./coordinator-modal-view-image.component.scss']
})
export class CoordinatorModalViewImageComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: {name: string; photo: () => SafeUrl | null | undefined}) {}
}
