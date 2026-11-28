import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../environments/environment';

@Injectable()
export class AdminSessionInterceptor implements HttpInterceptor {
  constructor(private router: Router) {}
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const url = new URL(req.url, window.location.origin);
    const source = new URL(environment.apiUrl || window.location.origin);
    return next.handle(req).pipe(catchError(error => {
      if (url.origin === source.origin && error?.status === 401 && url.pathname !== '/api/auth/login'
          && req.headers.get('Authorization') && req.headers.get('Authorization') === localStorage.getItem('token') && this.router.url.split('?')[0] !== '/login') {
        localStorage.removeItem('token');
        this.router.navigate(['/login'],{queryParams:{volver:this.router.url},replaceUrl:true});
      }
      return throwError(() => error);
    }));
  }
}
