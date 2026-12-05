import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// Mirror the backend auth DTOs and responses (backend/src/auth, backend/src/users).
export interface PublicUser {
  id: string;
  email: string;
  isDemo: boolean;
}

export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}

export interface Credentials {
  email: string;
  password: string;
}

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  register(credentials: Credentials): Observable<AuthResponse> {
    return this.http.post<AuthResponse>('/api/auth/register', credentials);
  }

  login(credentials: Credentials): Observable<AuthResponse> {
    return this.http.post<AuthResponse>('/api/auth/login', credentials);
  }

  // The shared demo account; needs no credentials.
  demo(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>('/api/auth/demo', {});
  }

  me(): Observable<PublicUser> {
    return this.http.get<PublicUser>('/api/auth/me');
  }
}
