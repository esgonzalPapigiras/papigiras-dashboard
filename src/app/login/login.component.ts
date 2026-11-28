import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { LoginService } from '../services/login.service';
import { localLabPanel } from '../operations/administration-link';

@Component({ selector:'app-login', templateUrl:'./login.component.html', styleUrls:['./login.component.scss'] })
export class LoginComponent {
  readonly lab = localLabPanel;
  preview = environment.preview;
  readOnly = environment.readOnly;
  email = '';
  password = '';
  errorMessage = '';
  busy = false;

  constructor(private auth: LoginService, private router: Router, private route: ActivatedRoute) {}

  onSubmit() {
    if (this.busy) return;
    this.busy = true;
    this.errorMessage = '';
    this.auth.login(this.email.trim(),this.password).subscribe({
      next: response => {
        const valid = this.readOnly ? response?.authenticated === true : typeof response?.token === 'string' && !!response.token.trim();
        if (!valid) {
          this.failed('El servidor no confirmó la sesión. Vuelve a intentarlo.');
          return;
        }
        this.busy = false;
        this.password = '';
        if (!this.readOnly) {
          const bearer = response.token.trim().replace(/^Bearer\s+/i, '');
          localStorage.setItem('token', 'Bearer ' + bearer);
        }
        const next = this.route.snapshot.queryParamMap.get('volver') || '';
        const validPath = /^\/(dashboard|tours|maps|archivos|informes|coordinator|passenger|bus|school|activities|programs|suppliers|branch|communes)(?:\?[^#]*)?$/.test(next);
        this.router.navigateByUrl(validPath ? next : '/dashboard', { replaceUrl:true });
      },
      error: err => this.failed(err.status===401 || err.status===403 ? 'Revisa tu correo y contraseña.' : 'No se pudo iniciar sesión. Vuelve a intentarlo.')
    });
  }

  private failed(message:string) {
    this.busy=false;
    this.errorMessage=message;
    if (!this.readOnly) localStorage.removeItem('token');
  }
}
