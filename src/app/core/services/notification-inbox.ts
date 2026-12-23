import { HttpClient, HttpParams } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, auditTime, interval, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth';
import { ClinicConnection } from './clinic-connection';

export type InboxCategory = 'appointments' | 'clinical' | 'finance';
export interface InboxBadge { unread: number; through: number; }
export interface InboxRow {
  id: number;
  kind: string;
  createdAt: string;
  readAt: string | null;
  itemCount: number;
  amount: number | null;
}
export interface InboxPage { items: InboxRow[]; nextBefore: number | null; total: number; badge: InboxBadge; }
export interface InboxVisit {
  appointmentId: number;
  patientId: number;
  patientName: string;
  kind: string;
  state: string;
  startsAt: string;
}
export interface InboxTarget {
  type: 'booking' | 'review' | 'absence' | 'insurance' | 'appointments' | 'assessment';
  assessmentId?: number;
  patientId?: number;
  planId?: number;
  reviewId?: number;
  companyId?: number;
  receiptId?: number;
  months?: string[];
  visits?: InboxVisit[];
  state?: string;
  decision?: string;
  reference?: string;
  amount?: number;
}

@Injectable({ providedIn: 'root' })
export class NotificationInbox {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly url = environment.apiUrl.replace(/\/$/, '') + '/notifications';
  private badgeRequest?: Subscription;
  private generation = 0;
  readonly badge = signal<InboxBadge>({ unread: 0, through: 0 });
  readonly badgeFailed = signal(false);
  readonly revision = signal(0);

  constructor() {
    const connection = inject(ClinicConnection);
    this.auth.sessionChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.generation++;
      this.badgeRequest?.unsubscribe();
      this.badge.set({ unread: 0, through: 0 });
      this.badgeFailed.set(false);
      this.revision.update(value => value + 1);
      this.refreshBadge();
    });
    connection.inboxChanges.pipe(auditTime(180), takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (!this.auth.currentUser()) return;
      this.refreshBadge();
      this.revision.update(value => value + 1);
    });
    this.destroy.onDestroy(() => this.badgeRequest?.unsubscribe());
    // Keep persisted reminders visible when a live connection is unavailable.
    if (typeof window !== 'undefined') interval(30000).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (this.auth.currentUser()) this.refreshBadge();
    });
    this.refreshBadge();
  }

  refreshBadge() {
    if (!this.auth.currentUser()) return;
    const request = ++this.generation;
    this.badgeRequest?.unsubscribe();
    this.badgeRequest = this.http.get<InboxBadge>(this.url + '/badge').subscribe({
      next: state => {
        if (request !== this.generation) return;
        this.badgeFailed.set(false);
        const previous = this.badge();
        this.badge.set(state);
        if (previous.through !== state.through || previous.unread !== state.unread) this.revision.update(value => value + 1);
      },
      error: () => { if (request === this.generation) this.badgeFailed.set(true); }
    });
  }

  list(unread: boolean, category: string, before: number | null, limit: number) {
    let params = new HttpParams().set('unread', unread).set('limit', limit);
    if (before) params = params.set('before', before);
    if (category) params = params.set('category', category);
    return this.http.get<InboxPage>(this.url, { params });
  }

  target(id: number) { return this.http.get<InboxTarget>(this.url + '/' + id + '/target'); }
  read(id: number) { return this.write('/' + id + '/read', {}); }
  readAll(through: number) { return this.write('/read-all', { through }); }

  private write(path: string, body: object) {
    return this.http.put<InboxBadge>(this.url + path, body).pipe(tap(() => {
      // Overlapping acknowledgements and live hints share an authoritative count read.
      this.refreshBadge();
      this.revision.update(value => value + 1);
    }));
  }
}
