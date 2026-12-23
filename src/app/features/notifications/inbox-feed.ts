import { Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { InboxPage, InboxRow, NotificationInbox } from '../../core/services/notification-inbox';
import { ActionButtonDirective } from '../../shared/action-ui/action-button';
import { TableEmptyComponent, TableLoadingComponent } from '../../shared/table-ui/table-ui';
import { ClinicalClock } from '../doctor/clinical-clock';

const icons: Record<string, string> = {
  AssessmentClosureRequired: 'clipboard2-exclamation',
  AssessmentArrived: 'person-check', TreatmentArrived: 'person-check',
  PlanReady: 'clipboard2-check', ReviewRequested: 'file-earmark-medical',
  ReviewCompleted: 'file-earmark-check', ReviewCancelled: 'file-earmark-x',
  AppointmentBooked: 'calendar-plus', AppointmentChanged: 'calendar-event',
  AppointmentCancelled: 'calendar-x', AppointmentNoShow: 'calendar-x',
  AbsenceAttention: 'calendar-exclamation', CoverageConfirmed: 'calendar-check',
  ClaimsSubmitted: 'receipt', ClaimSubmitted: 'receipt', ChequeRecorded: 'cash-stack', InsurerSettlement: 'cash-stack',
};

@Component({
  selector: 'app-inbox-feed',
  imports: [ActionButtonDirective, RouterLink, TableEmptyComponent, TableLoadingComponent, TranslateModule],
  templateUrl: './inbox-feed.html',
  styleUrl: './inbox-feed.css',
  host: { '[class.inbox-preview]': 'preview()' },
})
export class InboxFeed {
  readonly preview = input(false);
  readonly opened = output<void>();
  private readonly auth = inject(AuthService);
  readonly inbox = inject(NotificationInbox);
  private readonly locale = inject(TranslateService);
  private readonly clock = inject(ClinicalClock);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly routeState = signal(this.route.snapshot.queryParamMap);
  private readonly previewUnread = signal(false);
  private readonly retryVersion = signal(0);
  readonly page = signal<InboxPage | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly mutationFailed = signal(false);
  readonly writing = signal(false);
  readonly categories = computed(() => ['appointments', 'clinical',
    ...(this.auth.hasRole('Ceo') || this.auth.hasRole('Admin') || this.auth.hasRole('Owner') ? ['finance'] : [])]);
  readonly unread = computed(() => this.preview() ? this.previewUnread() : this.routeState().get('tab') === 'unread');
  readonly category = computed(() => {
    const category = this.preview() ? '' : this.routeState().get('category') ?? '';
    return this.categories().includes(category) ? category : '';
  });
  readonly before = computed(() => {
    const value = this.preview() ? null : Number(this.routeState().get('before'));
    return value && Number.isSafeInteger(value) && value > 0 ? value : null;
  });
  readonly origin = computed(() => this.preview() ? {} : { tab: this.unread() ? 'unread' : null,
    category: this.category() || null, before: this.before() });
  private lastScope = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => this.routeState.set(params));
    effect(onCleanup => {
      const user = this.auth.currentUser()?.id;
      const unread = this.unread(), category = this.category(), before = this.before(), preview = this.preview();
      this.inbox.revision();
      this.retryVersion();
      if (!user) {
        this.page.set(null);
        return;
      }
      const scope = JSON.stringify([user, unread, category, before, preview]);
      if (scope !== this.lastScope) this.page.set(null);
      this.lastScope = scope;
      this.loading.set(true);
      this.failed.set(false);
      const read = this.inbox.list(unread, category, before, preview ? 6 : 20).subscribe({
        next: value => { this.page.set(value); this.loading.set(false); },
        error: () => { this.failed.set(true); this.loading.set(false); },
      });
      onCleanup(() => read.unsubscribe());
    });
  }

  filter(unread: boolean) {
    if (this.preview()) this.previewUnread.set(unread);
    else this.navigate({ tab: unread ? 'unread' : null, before: null });
  }

  selectCategory(category: string) { this.navigate({ category: category || null, before: null }); }
  turn(before: number | null) { this.navigate({ before }); }
  private navigate(query: Record<string, string | number | null>) {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ...this.origin(), ...query } });
  }
  retry() {
    this.mutationFailed.set(false);
    this.inbox.refreshBadge();
    this.retryVersion.update(value => value + 1);
  }
  markAll() { this.mutate(); }
  mark(row: InboxRow) { this.mutate(row.id); }
  private mutate(id?: number) {
    const through = this.page()?.badge.through;
    if (this.writing() || !through) return;
    this.writing.set(true);
    this.mutationFailed.set(false);
    const request = id ? this.inbox.read(id) : this.inbox.readAll(through);
    request.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.writing.set(false))).subscribe({
      error: () => this.mutationFailed.set(true),
    });
  }
  icon(kind: string) { return 'bi bi-' + (icons[kind] ?? 'bell'); }
  relative(value: string) {
    const minutes = Math.max(0, Math.floor((this.clock.now() - Date.parse(value)) / 60000));
    const unit = minutes >= 1440 ? 'day' : minutes >= 60 ? 'hour' : 'minute';
    const divisor = unit === 'day' ? 1440 : unit === 'hour' ? 60 : 1;
    return new Intl.RelativeTimeFormat(this.locale.currentLang === 'ar' ? 'ar-EG' : 'en-GB', { numeric: 'auto' })
      .format(-Math.floor(minutes / divisor), unit);
  }
  exact(value: string) { return cairoTime(value, this.locale.currentLang); }
  amount(value: number | null) { return inboxAmount(value, this.locale.currentLang); }
}

export function cairoTime(value: string, language: string) {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB',
    { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function inboxAmount(value: number | null, language: string) {
  return value == null ? '' : new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-GB',
    { style: 'currency', currency: 'EGP' }).format(value);
}
