import { Injectable, OnDestroy } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { concat, defer, EMPTY, from, fromEvent, NEVER, Observable, of, Subject, Subscription, timer } from 'rxjs';
import { catchError, concatMap, exhaustMap, map, mergeMap, repeat, take, timeout } from 'rxjs/operators';
import { legacyPhotoPanel } from './administration-link';
import { OperationService } from './operation.service';

interface ProfileSubject {
  id: number;
  identification: string;
  tour: string;
  key: string;
}

function subjectsFor(kind: string, rows: any[]): Map<any, ProfileSubject> {
  const subjects = new Map<any, ProfileSubject>();
  if (kind !== 'coordinator' && kind !== 'passengers') return subjects;
  const coordinator = kind === 'coordinator';
  const owners = new Map<string, number>();
  const ownerKey = (s: ProfileSubject) => {
    const identity = /^[\d. -]+[\dk]$/i.test(s.identification)
      ? s.identification.replace(/[. -]/g,'').toUpperCase() : s.identification;
    return [s.tour, identity].join('/');
  };
  for (const row of rows) {
    const id = Number(coordinator ? row.coordinatorId : row.passengersId);
    const identification = String((coordinator ? row.coordinatorRut ?? row.rut : row.passengersIdentification) ?? '').trim();
    const tour = coordinator ? '' : String(row.portraitTourId || '');
    if (!Number.isSafeInteger(id) || id <= 0 || !/^[a-zA-Z0-9][a-zA-Z0-9. -]{0,127}$/.test(identification)
        || identification.includes('..') || (!coordinator && !/^[1-9]\d*$/.test(tour))) continue;
    const key = [kind, tour, identification].join('/');
    const subject = {id, identification, tour, key};
    const owner = ownerKey(subject);
    if (!owners.has(owner)) owners.set(owner, id);
    else if (owners.get(owner) !== id) owners.set(owner, 0);
    if (coordinator || ['M','F'].includes(String(row.passengersSex || '').trim().toUpperCase())) {
      subjects.set(row, subject);
    }
  }
  for (const [row, subject] of subjects) {
    if (owners.get(ownerKey(subject)) !== subject.id) subjects.delete(row);
  }
  return subjects;
}

const maxPassengerBytes = 8 * 1024 * 1024;
const maxCoordinatorBytes = 50 * 1024 * 1024;
const defaultPhotoHash = '75402d4532a639d4d619e1a530e506b67963d5407a8d5a8f3413f5df2f7e49c9';

function decodePassengerImage(encoded: unknown): Uint8Array | null {
  if (encoded == null || encoded === '') return null;
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxPassengerBytes / 3) * 4) throw new Error('Imagen no disponible');
  return Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
}

function rasterFormat(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b)) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP') return 'image/webp';
  const signature = String.fromCharCode(...bytes.slice(0,6));
  if (signature === 'GIF87a' || signature === 'GIF89a') return 'image/gif';
  if (String.fromCharCode(...bytes.slice(4,8)) === 'ftyp' && ['avif','avis'].includes(String.fromCharCode(...bytes.slice(8,12)))) return 'image/avif';
  return '';
}

interface Portrait {
  fingerprint: string;
  bytes?: Uint8Array;
  url: string;
  src: SafeUrl | null;
}

@Injectable()
export class DirectoryPortraits implements OnDestroy {
  readonly changes = new Subject<void>();
  private subjects = new Map<any, ProfileSubject>();
  private visible: ProfileSubject[] = [];
  private selectedKey = '';
  private pictures = new Map<string, Portrait>();
  private refresh: Subscription;
  private visibility = fromEvent(document, 'visibilitychange').subscribe(() => this.resume());

  constructor(private api: OperationService, private sanitizer: DomSanitizer) {}

  index(kind: string, rows: any[]) { this.subjects = subjectsFor(kind, rows); }

  photo(row: any): SafeUrl | null | undefined { return this.pictures.get(this.subjects.get(row)?.key)?.src; }
  objectUrl(row: any): string { return this.pictures.get(this.subjects.get(row)?.key)?.url || ''; }

  unreadable(row: any, src: SafeUrl) {
    const entry = this.pictures.get(this.subjects.get(row)?.key);
    if (!entry || !src || entry.src !== src) return;
    URL.revokeObjectURL(entry.url);
    entry.url = '';
    entry.src = null;
    this.changes.next();
  }

  page(rows: any[], selected: any) {
    this.selectedKey = this.subjects.get(selected)?.key || '';
    const items = rows.map(row => this.subjects.get(row)).filter(Boolean);
    const next = [...new Map(items.map(s => [s.key,s])).values()];
    if (next.length === this.visible.length && next.every((s,i) => s.key === this.visible[i].key && s.id === this.visible[i].id)) return;
    this.refresh?.unsubscribe();
    const keep = new Set(next.filter(s => this.visible.some(v => v.key === s.key && v.id === s.id)).map(s => s.key));
    for (const key of this.pictures.keys()) if (!keep.has(key)) this.clear(key);
    this.visible = next;
    this.resume();
  }

  resume() {
    this.refresh?.unsubscribe();
    if (document.hidden || !this.visible.length) return;
    // Existing pictures must be visible even when the optional change feed is slow.
    const selectedFirst = this.visible.slice().sort((a,b) => Number(b.key === this.selectedKey) - Number(a.key === this.selectedKey));
    const updates = defer(() => this.watch()).pipe(repeat());
    this.refresh = (legacyPhotoPanel ? this.pollPage() : concat(this.readPhotos(selectedFirst), updates)).subscribe();
  }

  private watch(): Observable<unknown> {
    const kind = this.visible[0].tour ? 'passenger' : 'coordinator';
    let cursor: string | undefined;
    const listen = defer(() => this.api.portraitChanges(kind, cursor)).pipe(
      timeout(30000),
      concatMap(notice => {
        if (!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(notice?.revision || ''))
          throw new Error('Versión de fotos no disponible');
        const previous = cursor;
        cursor = notice.revision;
        if (previous === cursor) return EMPTY;
        const changed = previous && notice.changedId != null ? this.visible.filter(s => s.id === notice.changedId) : this.visible;
        return this.readPhotos(changed);
      }),
      repeat()
    );
    return listen.pipe(catchError(error => {
      if (error?.status === 401) { for (const key of this.pictures.keys()) this.clear(key); return NEVER; }
      if ([403,404,405,501].includes(error?.status)) return this.pollPage();
      // Read while reconnecting; an unknown or expired cursor always reloads the visible page.
      return this.pollPage(3);
    }));
  }

  private pollPage(ticks?: number) {
    let offset = 0;
    const clock = timer(0, 5000);
    return (ticks ? clock.pipe(take(ticks)) : clock).pipe(exhaustMap(tick => {
      const all = this.visible;
      const focus = all.find(s => s.key === this.selectedKey);
      const others = all.filter(s => s !== focus);
      // On older servers keep the detail current and refresh the rest of this page in turns.
      const ordered = [focus, ...others.slice(offset), ...others.slice(0,offset)].filter(Boolean);
      const batch = tick ? ordered.slice(0,4) : ordered;
      if (tick && others.length) offset = (offset + (focus ? 3 : 4)) % others.length;
      return this.readPhotos(batch);
    }));
  }

  private readPhotos(subjects: ProfileSubject[]) {
    return from(subjects).pipe(mergeMap(subject => this.read(subject).pipe(
      timeout(subject.tour ? 12000 : 45000),
      mergeMap(bytes => from(this.prepare(bytes, !!subject.tour))),
      map(photo => this.replace(subject.key, photo)),
      catchError(error => {
        if ([401,403,404,410].includes(error?.status)) this.clear(subject.key);
        return EMPTY;
      })
    ), 3));
  }

  private read(subject: ProfileSubject): Observable<Uint8Array | null> {
    if (subject.tour) return this.api.passengerPortrait(subject.identification, subject.tour).pipe(
      map(record => decodePassengerImage(record?.image))
    );
    return this.api.portrait(subject.identification).pipe(mergeMap(blob => {
      if (!blob?.size) return of(null);
      if (blob.size > maxCoordinatorBytes) return of(null);
      return from(blob.arrayBuffer()).pipe(map(buffer => new Uint8Array(buffer)));
    }));
  }

  private async prepare(bytes: Uint8Array | null, passenger: boolean) {
    if (!bytes?.length) return null;
    if (bytes.length > (passenger ? maxPassengerBytes : maxCoordinatorBytes)) return null;
    const type = rasterFormat(bytes);
    if (!type) return null;
    const hash = window.crypto?.subtle ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)) : null;
    const fingerprint = hash ? Array.from(hash, n => n.toString(16).padStart(2,'0')).join('') : '';
    if (passenger && fingerprint === defaultPhotoHash) return null;
    return {bytes, type, fingerprint};
  }

  private replace(key: string, next: {bytes: Uint8Array; type: string; fingerprint: string} | null) {
    if (!next) { this.clear(key); return; }
    const last = this.pictures.get(key);
    if (last && (next.fingerprint ? last.fingerprint === next.fingerprint :
      last.bytes?.length === next.bytes.length && last.bytes.every((n,i) => n === next.bytes[i]))) return;
    const url = URL.createObjectURL(new Blob([next.bytes], {type:next.type}));
    this.clear(key);
    this.pictures.set(key, {fingerprint:next.fingerprint, bytes:next.fingerprint ? undefined : next.bytes,
      url, src:this.sanitizer.bypassSecurityTrustUrl(url)});
    this.changes.next();
  }

  private clear(key: string) {
    const old = this.pictures.get(key);
    if (old?.url) URL.revokeObjectURL(old.url);
    if (this.pictures.delete(key)) this.changes.next();
  }

  ngOnDestroy() {
    this.refresh?.unsubscribe();
    this.visibility.unsubscribe();
    this.changes.complete();
    for (const key of this.pictures.keys()) this.clear(key);
    this.subjects.clear();
  }
}
