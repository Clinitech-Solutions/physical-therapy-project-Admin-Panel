import { Injectable, signal, PLATFORM_ID, inject, computed } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';
import { UserRole, LoginRequest, AuthResponse, User } from '../models/auth.model';
import { environment } from '../../../environments/environment';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
export type { UserRole } from '../models/auth.model';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly TOKEN_KEY = 'mediqova-token';
  
  currentRole = signal<UserRole | null>(null);
  currentUser = signal<User | null>(null);
  readonly sessionToken = signal<string | null>(null);
  private readonly sessionChange = new Subject<void>();
  readonly sessionChanges = this.sessionChange.asObservable();
  isAuthenticated = computed(() => !!this.currentUser());
  
  private platformId = inject(PLATFORM_ID);
  private router = inject(Router);
  private http = inject(HttpClient);

  constructor() {
    this.initAuth();
  }

  initAuth() {
    if (isPlatformBrowser(this.platformId)) {
      const token = localStorage.getItem(this.TOKEN_KEY);
      if (token) {
        this.acceptSession(token);
      }
    }
  }

  login(credentials: LoginRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.apiUrl}/auth/login`, credentials).pipe(
      tap(response => {
        if (response && response.token) {
          this.setToken(response.token);
          this.acceptSession(response.token);
        }
      })
    );
  }

  logout() {
    if (isPlatformBrowser(this.platformId) && localStorage.getItem(this.TOKEN_KEY) === this.sessionToken()) {
      localStorage.removeItem(this.TOKEN_KEY);
    }
    this.endLocalSession();
  }

  endLocalSession() {
    const signedIn = this.sessionToken() !== null;
    this.currentRole.set(null);
    this.currentUser.set(null);
    this.sessionToken.set(null);
    if (signedIn) this.sessionChange.next();
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    if (isPlatformBrowser(this.platformId)) {
      return this.sessionToken();
    }
    return null;
  }

  hasRole(role: string): boolean {
    const user = this.currentUser();
    return !!user?.roles?.includes(role as UserRole);
  }

  private setToken(token: string) {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.TOKEN_KEY, token);
    }
  }

  private acceptSession(token: string) {
    const previous = this.sessionToken();
    this.processToken(token);
    this.sessionToken.set(token);
    if (previous !== token) this.sessionChange.next();
  }

  private processToken(token: string) {
    const payload = this.decodeJwt(token);
    if (payload) {
      let roles: UserRole[] = [];
      
      if (Array.isArray(payload.roles)) {
        roles = payload.roles;
      } else {
        // Fallback for .NET roles which can be stored in the 'role' or the schema URL claim
        const rolesClaim = payload['role'] || payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];
        if (Array.isArray(rolesClaim)) {
          roles = rolesClaim;
        } else if (typeof rolesClaim === 'string') {
          roles = [rolesClaim];
        }
      }

      // A supervisor with clinical roles keeps the supervisory workspace; all actual roles stay intact.
      const primary = ['Admin', 'SuperAdmin', 'Ceo', 'Senior', 'Doctor', 'Receptionist', 'Owner', 'Patient'].find(role => roles.includes(role));
      this.currentRole.set(primary ?? roles[0] ?? null);
      
      this.currentUser.set({
        id: payload.nameid || payload.sub || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'] || '',
        email: payload.email || '',
        userName: payload.userName || payload.unique_name || payload.name || '',
        roles: roles,
        ...payload
      });
    }
  }

  private decodeJwt(token: string): any {
    try {
      const base64Url = token.split('.')[1];
      if (!base64Url) return null;
      
      // Base64Url decode without third party libs
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      
      return JSON.parse(jsonPayload);
    } catch (e) {
      console.error('Error decoding JWT', e);
      return null;
    }
  }
}

export function onClinicSessionChange(reset: () => void) {
  inject(AuthService, { optional: true })?.sessionChanges?.pipe(takeUntilDestroyed()).subscribe(reset);
}
