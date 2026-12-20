import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom, interval } from 'rxjs';
import { BookingService } from '../../../core/services/booking.service';
import { AppointmentWorkflowService } from '../../../core/services/appointment-workflow.service';
import { CheckoutReview, CheckoutReviewItem } from '../../../core/models/booking.model';
import { ReceptionEvents, apiError } from '../../../core/services/reception-api';
import { watchClinic } from '../../../core/services/live-refresh';
import { ReceptionistLocale } from '../../receptionist-locale';
import { ActionButtonDirective } from '../../action-ui/action-button';
import { TableEmptyComponent } from '../../table-ui/table-ui';

@Component({
  selector: 'app-checkout-review',
  imports: [TranslateModule, ActionButtonDirective, TableEmptyComponent],
  templateUrl: './checkout-review.html',
  styleUrl: './checkout-review.css',
})
export class CheckoutReviewComponent implements OnInit {
  private readonly booking = inject(BookingService);
  private readonly destroy = inject(DestroyRef);
  readonly workflow = inject(AppointmentWorkflowService);
  private readonly events = inject(ReceptionEvents);
  readonly locale = new ReceptionistLocale();
  readonly review = signal<CheckoutReview | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly expanded = signal(false);
  readonly notifiedPatients = signal<number[]>([]);
  readonly isOpen = signal(false);
  @ViewChild('reviewDialog') private reviewDialog!: ElementRef<HTMLDialogElement>;
  private returnFocus: HTMLElement | null = null;
  private generation = 0;
  private readonly live = watchClinic(['appointments', 'clinical', 'sessions', 'booking'], () => void this.refresh(), { busy: this.busy });

  constructor() {
    this.events.changed.pipe(takeUntilDestroyed()).subscribe(() => void this.refresh());
    if (typeof window !== 'undefined') interval(60000).pipe(takeUntilDestroyed()).subscribe(() => void this.refresh());
  }
  ngOnInit() { void this.refresh(); }
  openDialog() {
    this.returnFocus = document.activeElement as HTMLElement;
    this.expanded.set(true);
    this.reviewDialog.nativeElement.showModal();
    this.isOpen.set(true);
    void this.refresh();
  }
  closeDialog(event?: Event) {
    event?.preventDefault();
    if (this.busy()) return;
    this.reviewDialog.nativeElement.close();
    this.isOpen.set(false);
  }
  dialogClosed() {
    if (this.reviewDialog.nativeElement.open) return;
    this.isOpen.set(false);
    this.returnFocus?.focus();
  }
  backdropClick(event: MouseEvent) {
    const dialog = this.reviewDialog.nativeElement, bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) this.closeDialog();
  }
  toggle() { this.expanded.update(open => !open); }
  async refresh() {
    if (this.busy()) return;
    const generation = ++this.generation;
    this.loading.set(true); this.error.set('');
    try {
      const review = await firstValueFrom(this.booking.checkoutReview().pipe(takeUntilDestroyed(this.destroy)));
      if (generation === this.generation) this.review.set(review);
    } catch (error) { if (generation === this.generation) { this.review.set(null); this.error.set(apiError(error)); } }
    finally { if (generation === this.generation) this.loading.set(false); }
  }
  async complete() {
    if (!this.review()?.canCloseDay || this.loading() || this.busy() || this.error()) return;
    await this.perform(async () => { this.review.set(await firstValueFrom(this.booking.completeCheckoutReview())); });
  }
  async checkout(item: CheckoutReviewItem) {
    if (!item.canCheckout || this.loading() || this.busy() || !this.workflow.canTransition('Completed')) return;
    await this.perform(async () => { await firstValueFrom(this.workflow.transition(item.appointmentId, 'Completed')); });
  }
  async noShow(item: CheckoutReviewItem) {
    if (!item.canMarkNoShow || this.loading() || this.busy()) return;
    await this.perform(async () => { await firstValueFrom(this.workflow.noShow(item.appointmentId), { defaultValue: null }); });
  }
  async remind(item: CheckoutReviewItem) {
    if (!item.canNotifySenior || this.loading() || this.busy()) return;
    await this.perform(async () => {
      const open = await firstValueFrom(this.booking.followUpAssessment(item.patientId));
      if (open.some(a => a.notificationSent)) this.notifiedPatients.update(ids => [...new Set([...ids, item.patientId])]);
      if (open.some(a => a.requiresSeniorResponse && !a.seniorId)) throw new Error(this.locale.text('SENIOR_ASSIGNMENT_REQUIRED', 'Assign a senior to the assessment before requesting review.'));
    });
  }
  private async perform(action: () => Promise<void>) {
    this.busy.set(true); this.error.set('');
    let failure = '';
    try { await action(); } catch (error) { failure = apiError(error); }
    finally { this.busy.set(false); await this.refresh(); if (failure) this.error.set(failure); }
  }
}
