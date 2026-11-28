import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class LoginService {
  constructor(private http: HttpClient) {}

  login(email: string, password: string) {
    return this.http.post<{ token?: string; authenticated?: boolean }>(
      environment.apiUrl + '/api/auth/login', { email, password }
    );
  }

  consultationSession() {
    return this.http.get<{ authenticated: boolean }>('/consulta/session');
  }

  endConsultation() {
    return this.http.post<void>('/consulta/logout', {});
  }
}
