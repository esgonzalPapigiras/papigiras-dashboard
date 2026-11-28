import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, map, mergeMap, toArray, timeout } from 'rxjs/operators';
import { ToursServicesService } from '../services/tours-services.service';
import { Signal, Hito, InternalFile, Result, Trip, trip, includesDriver } from './season';
export function read<T>(source: Observable<T>, empty: T): Observable<Result<T>> {
    return source.pipe(timeout(18000), map(value => ({ value: value ?? empty, failed: false })), catchError(() => of({ value: empty, failed: true })));
}
export function batch<A, B>(items: A[], fn: (item: A) => Observable<B>): Observable<B[]> {
    return from(items).pipe(mergeMap(fn, 4), toArray());
}
@Injectable({ providedIn: 'root' })
export class OperationService {
    private galleryRetryAt = 0;
    constructor(private http: HttpClient, public tours: ToursServicesService) { }
    get headers() { return new HttpHeaders({ Authorization: localStorage.getItem('token') || '' }); }
    trips(): Observable<Trip[]> { return this.tours.obtenerGirasFull().pipe(map(rows => rows.map(trip))); }
    drivers<T extends Trip>(trips: T[]) {
        return from(trips).pipe(mergeMap(tour => this.tours.listaTripulantes(tour.id).pipe(
            timeout(18000), map(includesDriver), catchError(() => of(null)),
            map(state => ({ tour, state }))
        ), 4));
    }
    hitos(tourId: number) {
        const url = this.tours.url + '/api/tour/sales/web/tours/' + tourId + '/hitos';
        if (Date.now() < this.galleryRetryAt) return throwError(() => ({status:404}));
        return this.http.get<Hito[]>(url, { headers: this.headers }).pipe(catchError(error => {
            // An older Spring server returns its default unmapped-route response.
            // A trip-specific error or permission denial must not hide other trips.
            if (error.status === 404 && error.error?.error === 'Not Found' && error.error?.path === new URL(url, window.location.origin).pathname && !error.error?.message) {
                this.galleryRetryAt = Date.now() + 60000;
            }
            return throwError(() => error);
        }));
    }
    hitoPhoto(tourId: number, hitoId: number, photoId: number, thumbnail = false) {
        const path = '/api/tour/sales/web/tours/' + tourId + '/hitos/' + hitoId + '/photos/' + photoId;
        const params = thumbnail ? { thumbnail: 'true' } : {};
        return this.http.get(this.tours.url + path, { headers: this.headers, params, responseType: 'blob' });
    }
    gps(id: number) { return this.http.get<Signal[]>(this.tours.url + '/app/services/gps/data', { headers: this.headers, params: { idTour: id } }); }
    files(id: number) { return this.http.get<InternalFile[]>(this.tours.url + '/app/services/internal-documents', { headers: this.headers, params: { tourId: id } }); }
    download(id: number, doc: string) { return this.http.get(this.tours.url + '/app/services/internal-documents/' + encodeURIComponent(doc), { headers: this.headers, params: { tourId: id }, responseType: 'blob' }); }
    portrait(rut: string) { return this.http.get(this.tours.url + '/api/coordinator/web/images/' + encodeURIComponent(rut), { headers: this.headers, responseType: 'blob' }); }
    passengerPortrait(identification: string, tourId: string) {
        return this.http.post<{image: string | null}>(this.tours.url + '/app/services/get/fotos/passenger', null,
            { headers: this.headers, params: {passengerId:identification, tourId} });
    }
    portraitChanges(kind: 'coordinator' | 'passenger', after?: string) {
        const url = this.tours.url + '/api/admin/profile-photos/' + kind + '/changes';
        return this.http.get<{revision: string; changedId: number | null}>(url,
            {headers:this.headers, params:after ? {after} : {}});
    }
}
