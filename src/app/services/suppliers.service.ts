import { environment } from '../../environments/environment';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { statusTour } from 'app/models/statusTour';
import { Suppliers } from 'app/models/suppliers';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class SuppliersService {

  url = environment.apiUrl;
  //url = 'http://localhost:8084';
  constructor(private http: HttpClient) { }

  public obtenerSuppliers(): Observable<Suppliers[]> {
    const headers = new HttpHeaders().set('Authorization', localStorage.getItem('token'));
    return this.http.get<Suppliers[]>(this.url.concat('/api/suppliers/web/get'), { headers })
  }

  public listStatusTour(): Observable<statusTour[]> {
    const headers = new HttpHeaders().set('Authorization', localStorage.getItem('token'));
    return this.http.get<statusTour[]>(this.url.concat('/api/suppliers/web/get'), { headers })
  }

  public deletesuppliers(id: number): Observable<any[]> {
    const headers = new HttpHeaders().set('Authorization', localStorage.getItem('token'));
    const params = new HttpParams().set('id', id.toString());
    return this.http.delete<any[]>(this.url.concat('/api/suppliers/web/delete'), { headers, params })
  }

  public suppliersCreate(coordinator: Suppliers): Observable<any> {
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': localStorage.getItem('token') || ''  // Asegúrate de usar el formato adecuado para el token
    });
    return this.http.post(this.url.concat('/api/suppliers/web/create'), JSON.stringify(coordinator), { headers });
  }

  public suppliersUpdate(coordinator: Suppliers, id: String): Observable<any> {
    const params = new HttpParams().set('id', id.toString());
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': localStorage.getItem('token') || ''  // Asegúrate de usar el formato adecuado para el token
    });
    return this.http.post(this.url.concat('/api/suppliers/web/update'), JSON.stringify(coordinator), { headers, params });
  }
}
