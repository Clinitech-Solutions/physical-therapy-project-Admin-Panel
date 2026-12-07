import { inject } from '@angular/core';
import { AuthService, onClinicSessionChange } from './auth';

/** Keep a tab's uncertain operations recoverable only by the employee who created them. */
export class EmployeeOperationStorage {
  private readonly auth = inject(AuthService, { optional: true });
  private owner = this.employee();

  constructor(private readonly prefix: string, accountChanged: () => void) {
    if (this.owner) {
      try {
        for (const oldKey of this.keys('')) {
          const key = this.key(oldKey);
          if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, sessionStorage.getItem(oldKey)!);
          sessionStorage.removeItem(oldKey);
        }
      } catch { /* The caller retains in-memory retry intent. */ }
    }
    onClinicSessionChange(() => {
      this.owner = this.employee();
      accountChanged();
    });
  }

  private employee() { return this.auth?.currentUser?.()?.id ?? ''; }
  private bucket() { return this.owner ? `ptcenter.employee.${encodeURIComponent(this.owner)}.` : ''; }
  key(name: string) { return this.bucket() + name; }
  keys(bucket = this.bucket()) {
    if (typeof sessionStorage === 'undefined') return [];
    return Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index)!)
      .filter(key => key.startsWith(bucket + this.prefix));
  }
}
