import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';

import { CoordinatorModalViewImageComponent } from './coordinator-modal-view-image.component';

describe('CoordinatorModalViewImageComponent', () => {
  let component: CoordinatorModalViewImageComponent;
  let fixture: ComponentFixture<CoordinatorModalViewImageComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ CoordinatorModalViewImageComponent ],
      imports: [ MatDialogModule ],
      providers: [{provide:MAT_DIALOG_DATA,useValue:{name:'Coordinador de prueba',photo:() => null}}]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CoordinatorModalViewImageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
