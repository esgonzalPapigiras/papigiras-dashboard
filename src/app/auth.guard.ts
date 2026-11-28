import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, RouterStateSnapshot } from '@angular/router';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../environments/environment';
import { LoginService } from './services/login.service';

@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate {
  constructor(private router: Router, private auth: LoginService) {}

  canActivate(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot) {
    const login = this.router.createUrlTree(['/login'], {queryParams:{volver:state.url}});
    if (environment.readOnly) {
      return this.auth.consultationSession().pipe(
        map(session => session.authenticated || login),
        catchError(() => of(login))
      );
    }
    return Boolean(localStorage.getItem('token')) || login;
  }
}
