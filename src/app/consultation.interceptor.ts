import { Injectable } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpHandler, HttpHeaders, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Injectable()
export class ConsultationInterceptor implements HttpInterceptor {
  constructor(private router: Router) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const url = new URL(req.url, window.location.origin);
    const login = url.pathname === '/api/auth/login';
    const report = url.pathname === '/api/tour/sales/web/bestCoordinator';
    // The mobile API implements the passenger's trip-scoped portrait lookup as a read-only POST.
    const portrait = url.pathname === '/app/services/get/fotos/passenger';
    const logout = url.pathname === '/consulta/logout';

    if (url.origin !== window.location.origin ||
        (req.method !== 'GET' && !(req.method === 'POST' && (login || report || portrait || logout)))) {
      return throwError(() => new HttpErrorResponse({
        status: 405, statusText: 'Esta vista permite solo consultas.'
      }));
    }

    // The session cookie belongs to this preview. Legacy service headers are unnecessary.
    const local = req.clone({ headers: new HttpHeaders().set('X-Papigiras-Consulta', '1') });
    return next.handle(local).pipe(catchError(error => {
      if (error.status === 401 && !login && url.pathname !== '/consulta/session') {
        this.router.navigateByUrl('/login');
      }
      return throwError(() => error);
    }));
  }
}
