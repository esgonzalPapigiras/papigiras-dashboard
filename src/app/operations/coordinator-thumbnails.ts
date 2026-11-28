import { Injectable, OnDestroy } from '@angular/core';
import { SafeUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { Coordinator } from '../models/coordinator';
import { CoordinatorService } from '../services/coordinator.service';
import { TourCoordinatorAssignment } from '../models/tourCoordinatorAssignment';
import { DirectoryPortraits } from './directory-portraits';

type Identity = Coordinator | TourCoordinatorAssignment;

// GPS points and ranking entries identify their author by ID. The image reader
// uses the exact RUT recorded in the directory, including its punctuation.
@Injectable()
export class CoordinatorThumbnails implements OnDestroy {
  private directory: Coordinator[] | null = null;
  private directoryRead?: Subscription;
  private retryAfter = 0;
  private byId = new Map<number, Identity>();
  private ids: number[] = [];
  private focus?: number;
  private assignments: TourCoordinatorAssignment[] = [];
  readonly changes = this.portraits.changes;

  constructor(private service: CoordinatorService, private portraits: DirectoryPortraits) {}

  setDirectory(rows: Coordinator[]) {
    this.directory = rows;
    this.sync();
  }
  show(ids: number[], focus?: number, assignments: TourCoordinatorAssignment[] = []) {
    this.ids = ids;
    this.focus = focus;
    this.assignments = assignments;
    this.sync();
    if (!ids.length || this.directory || (this.directoryRead && !this.directoryRead.closed) || Date.now() < this.retryAfter) return;
    this.directoryRead = this.service.obtenerCoordinadores().subscribe({
      next: rows => this.setDirectory(rows),
      error: () => {
        this.retryAfter = Date.now() + 30000;
        this.sync();
      }
    });
  }

  private sync() {
    const directory = this.directory || [];
    const catalogIds = new Set(directory.filter(r => r.coordinatorRut?.trim()).map(r => Number(r.coordinatorId)));
    // Wait for the directory before displaying a roster portrait. It can reveal
    // two IDs with the same RUT. If it is unavailable, use explicit roster identities.
    const roster = this.directory || this.retryAfter ? this.assignments : [];
    const candidates: Identity[] = [...directory, ...roster.filter(a => !catalogIds.has(Number(a.coordinatorId)))];
    this.byId.clear();
    const identifiers = new Map<number, string>();
    for (const row of candidates) {
      const id = Number(row.coordinatorId);
      const rut = String(('coordinatorRut' in row ? row.coordinatorRut : row.rut) || '').trim();
      if (!rut || !Number.isSafeInteger(id) || id <= 0) continue;
      if (identifiers.has(id) && identifiers.get(id) !== rut) {
        this.byId.delete(id);
        identifiers.set(id, '');
      } else {
        identifiers.set(id, rut);
        this.byId.set(id, row);
      }
    }
    this.portraits.index('coordinator', candidates);
    this.portraits.page(this.ids.map(id => this.byId.get(Number(id))).filter(Boolean), this.byId.get(Number(this.focus)));
  }

  photo(id: number) { return this.portraits.photo(this.byId.get(Number(id))); }
  url(id: number) { return this.portraits.objectUrl(this.byId.get(Number(id))); }
  unreadable(id: number, src: SafeUrl) { this.portraits.unreadable(this.byId.get(Number(id)), src); }
  ngOnDestroy() { this.directoryRead?.unsubscribe(); }
}
