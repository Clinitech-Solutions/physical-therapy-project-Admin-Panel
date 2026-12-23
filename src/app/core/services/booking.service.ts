import { inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { catchError, defer, map, tap, throwError, shareReplay, Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BookingAccount, BookingClinician, BookingContext, BookingPlan, BookingPreview, BookingReceipt, BookingRequest, BookingPaymentMethod, OpenAssessment, CheckoutReview } from '../models/booking.model';
import { numericId, ReceptionEvents, unknownOutcome, ReceptionError } from './reception-api';
import { pagedRecords } from './reception-pagination';
import { Patient } from '../models/patient.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './auth';
import { LiveRefresh } from './live-refresh';

const bookingKey = 'ptcenter.pending-booking-key';
const collectionKey = 'ptcenter.pending-collection-key';
@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly http = inject(HttpClient);
  private readonly events = inject(ReceptionEvents);
  private readonly auth = inject(AuthService, { optional: true });
  private readonly live = inject(LiveRefresh);
  private readonly url = `${environment.apiUrl}/Bookings`;
  private owner = this.auth?.currentUser?.()?.id ?? '';
  private key(name: string) { return this.owner ? `${name}.${this.owner}` : name; }
  private read(name: string) {
    try { return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(this.key(name)); }
    catch { return null; }
  }
  constructor() {
    this.events.changed.pipe(takeUntilDestroyed()).subscribe(kind => {
      if (kind !== 'rooms') this.clearLookups();
    });
    this.live.changes.pipe(takeUntilDestroyed()).subscribe(changes => {
      if (!changes || changes.some(change => ['staff', 'companies', 'settings', 'absences'].includes(change.resource))) {
        this.clearLookups();
        return;
      }
      for (const change of changes) {
        if (!['booking', 'patients', 'appointments', 'billing', 'sessions', 'clinical'].includes(change.resource)) continue;
        if (!change.patientIds) this.clearLookups();
        else for (const id of change.patientIds) this.invalidatePatient(id);
      }
    });
    // Adopt keys from tabs opened before storage was scoped to the signed-in employee.
    if (this.owner) {
      try {
        for (const name of [bookingKey, collectionKey]) {
          const previous = sessionStorage.getItem(name);
          if (previous && !this.read(name)) sessionStorage.setItem(this.key(name), previous);
          sessionStorage.removeItem(name);
        }
        this.restoreIntent();
      } catch { /* Storage can be disabled. */ }
    }
    this.auth?.sessionChanges?.pipe(takeUntilDestroyed()).subscribe(() => {
      const owner = this.auth?.currentUser?.()?.id ?? '';
      this.clearLookups();
      if (this.owner === owner) return;
      this.owner = owner;
      if (owner) this.restoreIntent();
      else { this.uncertainKey.set(null); this.pendingCollection.set(null); }
    });
  }
  private clearLookups() { this.contextCache.clear(); this.clinicianCache.clear(); }
  private restoreIntent() { this.uncertainKey.set(this.read(bookingKey)); this.pendingCollection.set(this.readCollection()); }
  readonly uncertainKey = signal<string | null>(this.read(bookingKey));
  readonly pendingCollection = signal<{ accountKey: string; key: string; amount?: number; method?: BookingPaymentMethod; expectedAllocationHash?: string } | null>(this.readCollection());
  private readCollection(): { accountKey: string; key: string; amount?: number; method?: BookingPaymentMethod; expectedAllocationHash?: string } | null {
    try { return JSON.parse(this.read(collectionKey) ?? 'null'); } catch { return null; }
  }
  private setCollection(value: { accountKey: string; key: string; amount?: number; method?: BookingPaymentMethod; expectedAllocationHash?: string } | null) {
    this.pendingCollection.set(value);
    try { if (typeof sessionStorage !== 'undefined') value ? sessionStorage.setItem(this.key(collectionKey), JSON.stringify(value)) : sessionStorage.removeItem(this.key(collectionKey)); } catch { /* The in-memory operation key is retained. */ }
  }
  private setKey(key: string | null) {
    this.uncertainKey.set(key);
    // Only an opaque operation key survives reload; patient details and prices are never stored here.
    try { if (typeof sessionStorage !== 'undefined') key ? sessionStorage.setItem(this.key(bookingKey), key) : sessionStorage.removeItem(this.key(bookingKey)); } catch { /* Reconciliation remains available in this tab. */ }
  }
  private readonly contextCache = new Map<number, {expires: number; value: Observable<BookingContext>}>();
  private readonly clinicianCache = new Map<string, {expires: number; value: Observable<BookingClinician[]>}>();
  invalidatePatient(id: number) {
    this.contextCache.delete(id);
    for (const key of this.clinicianCache.keys()) if (key.startsWith(`${id}:`)) this.clinicianCache.delete(key);
  }
  context(id: number) {
    const cached = this.contextCache.get(id);
    if (cached && cached.expires > Date.now()) return cached.value;
    const value: Observable<BookingContext> = this.http.get<BookingContext>(`${this.url}/patients/${numericId(id)}`).pipe(
      tap({ next: result => {
        const entry = this.contextCache.get(id);
        if (entry?.value === value) this.contextCache.set(id, {expires: Date.now() + 30000, value: of(result)});
      }, error: () => {
        if (this.contextCache.get(id)?.value === value) this.contextCache.delete(id);
      }}), shareReplay({bufferSize: 1, refCount: true}));
    this.contextCache.set(id, {expires: Date.now() + 30000, value}); return value;
  }
  directory() {
    return pagedRecords<Patient>(this.http, `${this.url}/patients`, value => {
      const row = value as { id: number; fullName: string; phoneNumber: string; gender: 'Male' | 'Female' };
      if (typeof row?.fullName !== 'string' || typeof row.phoneNumber !== 'string' || !['Male', 'Female'].includes(row.gender)) throw new Error('Invalid patient directory response.');
      return { id: String(numericId(row.id)), nameEn: row.fullName, nameAr: row.fullName, phone: row.phoneNumber,
        gender: row.gender, avatar: row.fullName.split(/\s+/).map(n => n[0]).join('').slice(0, 2), paymentType: null, lastVisit: '',
        documentsKnown: false, documents: { medicalConsent: false, liabilityWaiver: false, idCard: false } };
    });
  }
  workload() { return this.http.get<BookingClinician[]>(`${this.url}/clinicians/workload`); }
  followUpAssessment(id: number) {
    return this.http.post<OpenAssessment[]>(`${this.url}/patients/${numericId(id)}/assessment-follow-up`, {}).pipe(tap(() => this.invalidatePatient(id)));
  }
  checkoutReview() { return this.http.get<CheckoutReview>(`${this.url}/checkout-review`); }
  completeCheckoutReview() { return this.http.post<CheckoutReview>(`${this.url}/checkout-review/complete`, {}); }
  accounts() { return this.http.get<BookingAccount[]>(`${this.url}/accounts`); }
  collectAccount(accountKey: string, amount: number, method: BookingPaymentMethod, expectedAllocationHash?: string) {
    return defer(() => {
      const pending = this.pendingCollection();
      if (pending && pending.accountKey !== accountKey) throw new Error('Reconcile the pending collection first.');
      if (pending?.amount !== undefined && (pending.amount !== amount || pending.method !== method)) throw new ReceptionError('FINANCE_ORIGINAL_RECEIPT_REQUIRED','Recover the original receipt details before making another collection.');
      const key = pending?.key ?? crypto.randomUUID(); expectedAllocationHash=pending?.expectedAllocationHash ?? expectedAllocationHash; this.setCollection({ accountKey, key, amount, method, expectedAllocationHash });
      return this.http.post<BookingReceipt>(`${this.url}/accounts/${encodeURIComponent(accountKey)}/payments`, { idempotencyKey: key, amount, method, ...(expectedAllocationHash ? {expectedAllocationHash} : {}) }).pipe(
        map(value => this.receipt(value)), tap(() => { this.setCollection(null); this.events.changed.next('billing'); }),
        catchError(error => {
          if (!pending && error instanceof HttpErrorResponse && !unknownOutcome(error) && !['Booking.ConcurrentChange', 'Booking.RetryKeyConflict'].includes(error.error?.title)) this.setCollection(null);
          return throwError(() => error);
        })
      );
    });
  }
  reconcileCollection() {
    const pending = this.pendingCollection(); if (!pending) return throwError(() => new Error('No pending collection.'));
    return this.http.get<BookingReceipt>(`${this.url}/accounts/${encodeURIComponent(pending.accountKey)}/payments/${encodeURIComponent(pending.key)}`).pipe(
      map(value => this.receipt(value)), tap(() => this.setCollection(null))
    );
  }
  clinicians(id: number, planId: number | null, treatment = false) {
    const key = `${id}:${planId}:${treatment}`; const cached = this.clinicianCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    const value: Observable<BookingClinician[]> = this.http.get<BookingClinician[]>(`${this.url}/patients/${numericId(id)}/clinicians`, {
      params: { ...(planId == null ? {} : { planId }), ...(treatment ? { treatment: true } : {}) }
    }).pipe(tap({ next: result => {
      const entry = this.clinicianCache.get(key);
      if (entry?.value === value) this.clinicianCache.set(key, {expires: Date.now() + 30000, value: of(result)});
    }, error: () => {
      if (this.clinicianCache.get(key)?.value === value) this.clinicianCache.delete(key);
    }}), shareReplay({bufferSize: 1, refCount: true}));
    this.clinicianCache.set(key, {expires: Date.now() + 30000, value}); return value;
  }
  preview(request: BookingRequest) { return this.http.post<BookingPreview>(`${this.url}/preview`, request).pipe(map(quote => {
    if(!Array.isArray(quote?.appointments) || quote.appointments.length!==request.startsAt.length || !quote.appointments.every((a,index)=>
      new Date(a.startTime).getTime()===new Date(request.startsAt[index]).getTime() && this.validTiming(a, request.treatmentPlanId == null) && Array.isArray(a.conflicts)))
      throw new ReceptionError('BOOKING_QUOTE_UNVERIFIED','Booking rows could not be verified. Review every appointment before confirming.');
    if (!quote || ![quote.totalAmount, quote.patientAmount, quote.insuranceAmount, quote.deposit, quote.remainingAmount, quote.discountAmount].every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0))
      throw new ReceptionError('BOOKING_QUOTE_UNVERIFIED', 'Booking amounts could not be verified. Refresh the booking details or contact your administrator.');
    return quote;
  })); }
  private validTiming(row: { startTime: string; endTime: string; timingMode?: string }, assessment = true) {
    const duration = new Date(row.endTime).getTime() - new Date(row.startTime).getTime();
    return Number.isFinite(duration) && (row.timingMode === 'ApproximateArrival'
      ? assessment && duration >= 0
      : (row.timingMode === undefined || row.timingMode === 'FixedDuration') && duration === 3600000);
  }
  private receipt(value: BookingReceipt, assessment?: boolean): BookingReceipt {
    if (value?.outcome !== 'Committed' || !value.idempotencyKey || !Array.isArray(value.appointments) || !value.appointments.length ||
      !value.appointments.every(a => Number.isSafeInteger(a.id) && a.id > 0 && this.validTiming(a, assessment ?? a.treatmentPlanSessionId == null)) ||
      !Array.isArray(value.invoiceIds) || value.invoiceIds.length !== value.appointments.length || !value.invoiceIds.every(id => Number.isSafeInteger(id) && id > 0) ||
      ![value.totalAmount, value.patientAmount, value.insuranceAmount, value.paidAmount, value.remainingAmount].every(amount => Number.isFinite(amount) && amount >= 0) ||
      Math.abs(value.totalAmount - value.patientAmount - value.insuranceAmount) > 0.001 || Math.abs(value.remainingAmount - value.patientAmount + value.paidAmount) > 0.001) {
      throw new Error('Booking outcome could not be verified. Reconcile before retrying.');
    }
    return value;
  }
  create(request: BookingRequest) {
    return defer(() => {
      const wasUncertain = !!this.uncertainKey();
      if (this.uncertainKey() && this.uncertainKey() !== request.idempotencyKey) throw new Error('Reconcile the pending booking first.');
      this.setKey(request.idempotencyKey);
      return this.http.post<BookingReceipt>(this.url, request).pipe(
        map(value => { if (value?.idempotencyKey !== request.idempotencyKey) throw new Error('Booking outcome could not be verified: returned identity mismatch.'); return this.receipt(value, request.treatmentPlanId == null); }),
        tap(() => { this.invalidatePatient(request.patientId); this.setKey(null); this.events.changed.next('appointments'); }),
        catchError(error => {
          // A confirmed validation rejection rolled back the transaction. Timeouts and unreadable success responses remain unknown.
          if (!wasUncertain && error instanceof HttpErrorResponse && !unknownOutcome(error) && !['Booking.ConcurrentChange', 'Booking.RetryKeyConflict'].includes(error.error?.title)) this.setKey(null);
          return throwError(() => error);
        })
      );
    });
  }
  reconcile() {
    const key = this.uncertainKey();
    if (!key) return throwError(() => new Error('No pending booking to reconcile.'));
    return this.http.get<BookingReceipt>(`${this.url}/operations/${encodeURIComponent(key)}`).pipe(
      map(value => { if (value?.idempotencyKey !== key) throw new Error('Booking outcome could not be verified.'); return this.receipt(value); }), tap(() => this.setKey(null))
    );
  }
  completeAssessment(request: { appointmentId: number; diagnosis: string; numberOfSessions: number; frequencyPerWeek: number; doctorId: string; treatmentType: string; exercises: string | null }) {
    return this.http.post<BookingPlan>(`${this.url}/assessments/complete`, request).pipe(map(plan => {
      if (!Number.isSafeInteger(plan?.id) || plan.id <= 0 || plan.doctorId !== request.doctorId || plan.plannedSessions !== request.numberOfSessions)
        throw new Error('Assessment outcome could not be verified. Check the saved assessment before retrying.');
      return plan;
    }));
  }
  assessmentWorkspace(id: number) {
    return this.http.get<AssessmentWorkspace>(`${this.url}/assessments/appointments/${numericId(id)}`);
  }
  saveAssessmentDraft(request: { appointmentId: number; diagnosis: string; numberOfSessions: number; frequencyPerWeek: number; doctorId: string; treatmentType: string; exercises: string | null }) {
    return this.http.put<AssessmentWorkspace>(`${this.url}/assessments/draft`, request);
  }
}

export interface AssessmentWorkspace {
  appointmentId: number; patientId: number; startTime: string; arrivedAt: string|null; departedAt: string|null; completedAt: string|null;
  diagnosis: string; notes: string|null; numberOfSessions: number; frequencyPerWeek: number; doctorId: string|null;
  exercises: string|null; treatmentType: string;
}
