import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription, distinctUntilChanged, map } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { InboxTarget, InboxVisit, NotificationInbox } from '../../core/services/notification-inbox';
import { ActionButtonDirective } from '../../shared/action-ui/action-button';
import { TableLoadingComponent } from '../../shared/table-ui/table-ui';
import { InboxFeed, cairoTime, inboxAmount } from './inbox-feed';

@Component({
  selector: 'app-inbox-center',
  imports: [InboxFeed, TranslateModule],
  styleUrl: './inbox-center.css',
  template: `
    <section class="inbox-workspace" aria-labelledby="inbox-title">
      <header><h1 id="inbox-title">{{ 'INBOX.TITLE' | translate }}</h1>
        @if (!inbox.badgeFailed()) { <p>{{ 'INBOX.COUNT' | translate:{count: inbox.badge().unread} }}</p> }
      </header>
      <div class="inbox-surface"><app-inbox-feed /></div>
    </section>
  `,
})
export class InboxCenter {
  readonly inbox = inject(NotificationInbox);
}

@Component({
  selector: 'app-inbox-destination',
  imports: [ActionButtonDirective, RouterLink, TableLoadingComponent, TranslateModule],
  styleUrl: './inbox-center.css',
  templateUrl: './inbox-destination.html',
})
export class InboxDestination {
  private readonly inbox = inject(NotificationInbox);
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly locale = inject(TranslateService);
  readonly target = signal<InboxTarget | null>(null);
  readonly loading = signal(true);
  readonly unavailable = signal(false);
  readonly failed = signal(false);
  readonly back = signal<Record<string, string | null>>({});
  private id = 0;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(p =>
      this.back.set({ tab: p.get('tab'), category: p.get('category'), before: p.get('before') }));
    this.route.paramMap.pipe(map(p => Number(p.get('id'))), distinctUntilChanged(), takeUntilDestroyed(this.destroy))
      .subscribe(id => {
        this.id = Number.isSafeInteger(id) && id > 0 ? id : 0;
        if (this.id) this.inbox.read(this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({ error: () => {} });
        this.reload();
      });
  }

  private lookup?: Subscription;
  reload() {
    this.lookup?.unsubscribe();
    this.target.set(null);
    this.failed.set(false);
    this.unavailable.set(!this.id);
    this.loading.set(!!this.id);
    if (!this.id) return;
    this.lookup = this.inbox.target(this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: value => { this.target.set(value); this.loading.set(false); },
      error: error => {
        const unavailable = error.status === 403 || error.status === 404;
        this.unavailable.set(unavailable);
        this.failed.set(!unavailable);
        this.loading.set(false);
      },
    });
  }

  visitLink(visit: InboxVisit) {
    if (visit.kind === 'Assessment' && this.auth.hasRole('Senior') && !['Cancelled', 'NoShow'].includes(visit.state))
      return { commands: ['/senior/assessment-form'], query: { patientId: visit.patientId, sessionId: visit.appointmentId } };
    if (visit.kind === 'Session' && (this.auth.hasRole('Doctor') || this.auth.hasRole('Senior')))
      return { commands: [this.auth.hasRole('Doctor') ? '/doctor/session-notes' : '/senior/session-notes', visit.appointmentId],
        query: this.target()?.type === 'review' ? { section: 'REASSESSMENT', reviewId: this.target()?.reviewId } : {} };
    return this.auth.hasRole('Receptionist')
      ? { commands: ['/receptionist/patients'], query: { patientId: visit.patientId, appointmentId: visit.appointmentId } } : null;
  }
  exact(value: string) { return cairoTime(value, this.locale.currentLang); }
  amount(value: number) { return inboxAmount(value, this.locale.currentLang); }
}
