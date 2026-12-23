import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { MessageService } from 'primeng/api';
import { BookingsComponent } from '../../features/receptionist/bookings/bookings';
import { BookingService } from './booking.service';
import { PatientService } from './patient.service';
import { ClinicianService } from './clinician.service';
import { BookingContext, BookingPreview, BookingReceipt } from '../models/booking.model';
import { environment } from '../../../environments/environment';
import { LiveRefresh } from './live-refresh';

const url = environment.apiUrl;
const context: BookingContext = { patientId: 1, patientName: 'Test patient', gender: 'Male', paymentType: 'Cash', hasCompletedAssessment: false,
  isInsurance: false, insuranceApproved: false, remainingApprovedSessions: null, copayPercentage: null, insuranceCompanyName: null, assessments: [], plans: [] };
const plan = { id: 5, doctorId: 'doctor', doctorName: 'Doctor', treatmentType: 'Physio', plannedSessions: 6, bookedSessions: 1, completedSessions: 0, remainingSessions: 5, frequencyPerWeek:2,bookedStartsAt:[] };
const quote: BookingPreview = { canSave: true, appointments: [{ startTime: '2030-02-04T10:00:00Z', endTime: '2030-02-04T11:00:00Z', conflicts: [] }],
  errors: [], totalAmount: 100, patientAmount: 100, insuranceAmount: 0, deposit: 0, remainingAmount: 100, waiverReason: null, discountAmount: 0 };
const receipt = (key: string): BookingReceipt => ({ idempotencyKey: key, patientId: 1, outcome: 'Committed',
  appointments: [{ id: 10, treatmentPlanSessionId: null, startTime: quote.appointments[0].startTime, endTime: quote.appointments[0].endTime }],
  invoiceIds: [20], totalAmount: 100, patientAmount: 100, insuranceAmount: 0, paidAmount: 0, remainingAmount: 100, waiverReason: null, installments: [] });

describe('Patient-first booking workflow', () => {
  let http: HttpTestingController; let component: BookingsComponent;
  beforeEach(() => {
    sessionStorage.removeItem('ptcenter.pending-booking-key'); sessionStorage.removeItem('ptcenter.pending-collection-key');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), MessageService] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(PatientService).patients.set([{ id: '1', nameEn: 'Test patient', nameAr: '', avatar: 'TP', phone: '010', gender: 'Male', paymentType: 'Cash', lastVisit: '', documents: { medicalConsent: false, liabilityWaiver: false, idCard: false } }]);
    component = TestBed.runInInjectionContext(() => new BookingsComponent());
  });
  afterEach(() => { http.match(r=>r.url.endsWith('/Bookings/patients')).forEach(r=>r.flush({items:[],pageNumber:1,totalPages:1,hasNextPage:false})); http.verify(); sessionStorage.removeItem('ptcenter.pending-booking-key'); sessionStorage.removeItem('ptcenter.pending-collection-key'); });
  async function select(value = context) {
    const loading = component.onPatientChange('1');
    http.expectOne(`${url}/Bookings/patients/1`).flush(value); await Promise.resolve();
    http.expectOne(`${url}/Rooms/availability`).flush([{ id: 1, name: 'Room', capacity: 1, isActive: true, status: 'Available' }]);
    http.expectOne(request => request.url === `${url}/Bookings/patients/1/clinicians`).flush([
      { id: value.hasCompletedAssessment ? 'doctor' : 'senior', name: 'Clinician', gender: 'Male', role: value.hasCompletedAssessment ? 'Doctor' : 'Senior', preferred: value.hasCompletedAssessment, currentLoad: 0 }
    ]);
    await loading;
    component.selectedDoctorId = value.hasCompletedAssessment ? 'doctor' : 'senior'; component.selectedRoomId = '1'; component.scheduledDate = new Date('2030-02-04T10:00:00Z');
  }
  async function preview() {
    http.match(`${url}/Rooms/availability`).forEach(request => request.flush([{ id: 1, name: 'Room', capacity: 1, isActive: true, status: 'Available' }]));
    const pending = component.previewBooking(); const request = http.expectOne(`${url}/Bookings/preview`); request.flush({...quote,appointments:request.request.body.startsAt.map((time:string)=>({startTime:time,endTime:new Date(new Date(time).getTime()+(request.request.body.treatmentPlanId == null ? 0 : 3600000)).toISOString(),timingMode:request.request.body.treatmentPlanId == null ? 'ApproximateArrival' : 'FixedDuration',conflicts:[]}))}); await pending; return request;
  }
  it('loads only the patient directory before selection', () => {
    component.ngOnInit(); http.expectOne(r => r.url.endsWith('/Bookings/patients')).flush({ items: [], pageNumber: 1, totalPages: 1, hasNextPage: false });
    http.expectNone(r => /Bookings|Users|Insurance|TreatmentPlan|Assessments|Billing|Rooms|Appointments/.test(r.url));
  });
  it('clears a selected room when an occupancy refresh removes it from availability', async () => {
    await select(); component.refreshRoomAvailability(true);
    const request = http.expectOne(`${url}/Rooms/availability`);
    expect(request.request.body).toEqual({ startsAt: ['2030-02-04T10:00:00.000Z'], appointmentType: 'Assessment' });
    request.flush([{ id: 2, name: 'Free', capacity: 1, isActive: true, status: 'Available' }]);
    expect(component.availableRooms().map(room => room.id)).toEqual(['2']);
    expect(component.selectedRoomId).toBe('');
    expect(component.canPreview).toBe(false); expect(component.canConfirm).toBe(false);
  });
  it('retains a selected room when it is still available after a background refresh', async () => {
    await select(); component.refreshRoomAvailability(true);
    http.expectOne(`${url}/Rooms/availability`).flush([{ id: 1, name: 'Room', capacity: 1, isActive: true, status: 'Available' }]);
    expect(component.selectedRoomId).toBe('1'); expect(component.selectedRoomAvailable).toBe(true);
  });
  it('allows a future available slot in a room occupied now while preserving its physical occupancy', async () => {
    await select(); component.refreshRoomAvailability(true);
    http.expectOne(`${url}/Rooms/availability`).flush([{ id: 1, name: 'Room', capacity: 1, isActive: true,
      status: 'Occupied', availableForRequestedTimes: true, currentLoad: 1,
      occupants: [{ appointmentId: 9, patientName: 'Current patient', clinicianName: 'Clinician', state: 'Treating' }] }]);
    expect(component.selectedRoomId).toBe('1'); expect(component.selectedRoomAvailable).toBe(true);
    expect(component.selectedBookingRoom).toMatchObject({ status: 'Occupied', currentLoad: 1 });
    component.assessmentCharge = 'Paid'; component.unitPrice = 100;
    await preview(); expect(component.canConfirm).toBe(true);
  });
  it('rejects unavailable times even in empty rooms and never offers inactive or maintenance rooms', async () => {
    await select(); component.refreshRoomAvailability(true);
    http.expectOne(`${url}/Rooms/availability`).flush([
      { id: 1, name: 'Reserved', capacity: 1, isActive: true, status: 'Available', availableForRequestedTimes: false, currentLoad: 0 },
      { id: 2, name: 'Maintenance', capacity: 1, isActive: true, status: 'Maintenance', availableForRequestedTimes: true },
      { id: 3, name: 'Inactive', capacity: 1, isActive: false, status: 'Available', availableForRequestedTimes: true }
    ]);
    expect(component.availableRooms()).toEqual([]); expect(component.selectedRoomId).toBe('');
  });
  it('blocks a stale selection and clears its preview while availability is loading or fails', async () => {
    await select(); component.assessmentCharge = 'Paid'; component.unitPrice = 100; await preview();
    expect(component.canConfirm).toBe(true);
    component.refreshRoomAvailability(true);
    expect(component.preview()).toBeNull(); expect(component.canPreview).toBe(false); expect(component.canConfirm).toBe(false);
    http.expectOne(`${url}/Rooms/availability`).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(component.selectedRoomId).toBe(''); expect(component.canPreview).toBe(false); expect(component.canConfirm).toBe(false);
  });
  it('cannot preview or confirm a room that is no longer available even if its ID is retained', async () => {
    await select(); component.assessmentCharge = 'Paid'; component.unitPrice = 100; await preview();
    component.refreshRoomAvailability(true);
    http.expectOne(`${url}/Rooms/availability`).flush([]);
    component.selectedRoomId = '1';
    expect(component.canPreview).toBe(false); expect(component.canConfirm).toBe(false);
    await component.previewBooking(); await component.submitBooking();
    http.expectNone(`${url}/Bookings/preview`); http.expectNone(`${url}/Bookings`);
  });
  it('ignores an older room-availability request when the chosen time changes', async () => {
    await select(); component.refreshRoomAvailability();
    const older = http.expectOne(`${url}/Rooms/availability`);
    component.scheduledDate = new Date('2030-02-05T10:00:00Z'); component.refreshRoomAvailability();
    expect(older.cancelled).toBe(true);
    http.expectOne(`${url}/Rooms/availability`).flush([]);
    expect(component.availableRooms()).toEqual([]); expect(component.selectedRoomId).toBe('');
  });
  it('refreshes only booking availability after a committed occupancy change', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    await select(); component.refreshRoomAvailability(); http.expectOne(`${url}/Rooms/availability`).flush([]);
    TestBed.inject(LiveRefresh).receive({eventId: 'checkout', committedAt: new Date().toISOString(),
      changes: [{ resource: 'appointments', patientIds: [1] }, { resource: 'capacity' }]});
    await new Promise(resolve => setTimeout(resolve, 180));
    TestBed.tick();
    await Promise.resolve();
    http.expectOne(`${url}/Rooms/availability`).flush([{ id: 1, name: 'Room', capacity: 1, isActive: true, status: 'Available' }]);
    expect(component.availableRooms().map(room => room.id)).toEqual(['1']);
    http.expectNone(r => /\/Appointments|\/Billing|\/Receptionist/.test(r.url));
  });
  it('uses completed-assessment evidence and matching Seniors, rather than an empty cache or a guessed status', async () => {
    await select(); expect(component.isNewPatient).toBe(true); expect(component.sessionTypeOptions.map(o => o.value)).toEqual(['Assessment']);
    expect(component.filteredDoctors.map(d => d.id)).toEqual(['senior']); component.setBookingMode('plan'); expect(component.bookingMode).toBe('single');
    TestBed.inject(ClinicianService).clinicians.update(list => [...list, { id: 'wrong-gender', name: 'Wrong', gender: 'Female', roles: ['Senior'] }, { id: 'wrong-role', name: 'Wrong', gender: 'Male', roles: ['Doctor'] }]);
    expect(component.filteredDoctors.map(d => d.id)).toEqual(['senior']);
  });
  it('offers a cash assessment choice and approximate arrival without a fixed end', async () => {
    await select(); expect(component.assessmentCharge).toBeNull(); expect(component.unitPrice).toBeNull();
    expect(component.scheduledEndDate).toBeNull();
    expect(component.appointmentRows[0].endTime).toBe(component.appointmentRows[0].startTime);
    component.assessmentCharge = 'Paid'; component.unitPrice = 150;
    const request = await preview(); expect(request.request.body).toMatchObject({ assessmentCharge: 'Paid', unitPrice: 150, deposit: 0 });
    expect(request.request.body).not.toHaveProperty('endTime');
    expect(component.preview()?.appointments[0].timingMode).toBe('ApproximateArrival');
  });
  it('accepts and reconciles an assessment receipt with an approximate arrival and no reserved duration', async () => {
    const api = TestBed.inject(BookingService);
    const result = firstValueFrom(api.create({ idempotencyKey: 'approximate-assessment' } as never));
    http.expectOne(`${url}/Bookings`).flush({ ...receipt('approximate-assessment'), appointments: [{ id: 10, treatmentPlanSessionId: null,
      startTime: '2030-02-04T10:00:00Z', endTime: '2030-02-04T10:00:00Z', timingMode: 'ApproximateArrival' }] });
    expect((await result).appointments[0].timingMode).toBe('ApproximateArrival'); expect(api.uncertainKey()).toBeNull();
  });
  it('rejects an approximate or shortened treatment preview', async () => {
    const api = TestBed.inject(BookingService);
    const result = firstValueFrom(api.preview({ treatmentPlanId: 5, startsAt: ['2030-02-04T10:00:00Z'] } as never));
    const rejected = expect(result).rejects.toThrow('verified');
    http.expectOne(`${url}/Bookings/preview`).flush({ ...quote, appointments: [{ startTime: '2030-02-04T10:00:00Z', endTime: '2030-02-04T10:00:00Z', timingMode: 'ApproximateArrival', conflicts: [] }] });
    await rejected;
  });
  it('does not accept an approximate arrival receipt for a treatment booking', async () => {
    const api = TestBed.inject(BookingService);
    const result = firstValueFrom(api.create({ idempotencyKey: 'fixed-treatment', treatmentPlanId: 5 } as never));
    const rejected = expect(result).rejects.toThrow('verified');
    http.expectOne(`${url}/Bookings`).flush({ ...receipt('fixed-treatment'), appointments: [{ id: 10, treatmentPlanSessionId: null,
      startTime: '2030-02-04T10:00:00Z', endTime: '2030-02-04T10:00:00Z', timingMode: 'ApproximateArrival' }] });
    await rejected; expect(api.uncertainKey()).toBe('fixed-treatment');
  });
  it('allows a pending-insurance assessment as a waived zero-liability appointment', async () => {
    await select({ ...context, isInsurance: true, paymentType: 'Insurance' });
    expect(component.isInsurancePending).toBe(false); expect(component.isWaivedAssessment).toBe(true);
    const request = await preview(); expect(request.request.body).toMatchObject({ assessmentCharge: 'Free', unitPrice: null, packagePrice: null, deposit: 0, discount: 0, installments: [] });
  });
  it('requires a saved plan for treatment and prefers its assigned doctor while allowing eligible alternatives', async () => {
    await select({ ...context, hasCompletedAssessment: true, plans: [plan] });
    expect(component.sessionType).toBe('Session'); expect(component.selectedPlanId).toBe(5); expect(component.selectedDoctorId).toBe('doctor');
    expect(component.chosenPlan).toMatchObject({ plannedSessions: 6, bookedSessions: 1, completedSessions: 0 });
    component.unitPrice = 100; expect((await preview()).request.body.treatmentPlanId).toBe(5);
  });
  it('previews every bulk slot, package agreement and installment before saving', async () => {
    await select({ ...context, hasCompletedAssessment: true, plans: [plan] }); component.setBookingMode('plan');
    component.planSessionCount = 3; component.planStartDate = new Date(2030, 1, 4); component.planPreferredTime = new Date(2030, 1, 4, 10); component.selectedDays = [1, 3];
    component.pricingMode = 'Package'; component.unitPrice = 150; component.discountType = 'Fixed'; component.discountValue = 100; component.deposit = 100; component.paymentMethod = 'Cash'; component.installments = [{ dueDate: '2030-03-01', amount: 700 }];
    const request = await preview(); expect(request.request.body.startsAt).toHaveLength(3);
    expect(request.request.body).toMatchObject({ pricingMode: 'Package', unitPrice: 150, packagePrice: null, discount: 0, discountType: 'Fixed', discountValue: 100, deposit: 100, paymentMethod: 'Cash', installments: [{ dueDate: '2030-03-01', amount: 700 }] });
  });
  it('requires a fresh valid preview, prevents duplicate clicks, and does not POST invoices separately', async () => {
    await select(); component.assessmentCharge = 'Paid'; component.unitPrice = 100; await preview();
    component.unitPrice = 101; expect(component.canConfirm).toBe(false); component.unitPrice = 100;
    const saving = component.submitBooking(); await component.submitBooking(); const request = http.expectOne(`${url}/Bookings`);
    expect(request.request.body.idempotencyKey).toBeTruthy(); request.flush(receipt(request.request.body.idempotencyKey)); await Promise.resolve();
    http.expectOne(`${url}/Bookings/patients/1`).flush(context); await saving;
    http.expectNone(`${url}/Billing/invoices`); expect(component.lastReceipt()?.paidAmount).toBe(0); expect(component.preview()).toBeNull();
  });
  it('retains the same request and key after an unknown outcome and reconciles before a new booking', async () => {
    await select(); component.assessmentCharge = 'Paid'; component.unitPrice = 100; await preview();
    const saving = component.submitBooking(); const request = http.expectOne(`${url}/Bookings`); const key = request.request.body.idempotencyKey;
    request.error(new ProgressEvent('error')); await saving;
    expect(component.bookingApi.uncertainKey()).toBe(key); expect(component.canConfirm).toBe(false);
    const reconciliation = component.reconcileBooking(); http.expectOne(`${url}/Bookings/operations/${key}`).flush(receipt(key)); await reconciliation;
    expect(component.bookingApi.uncertainKey()).toBeNull(); expect(component.lastReceipt()?.appointments[0].id).toBe(10);
    http.expectNone(`${url}/Bookings`);
  });
  it('retries an unconfirmed request with the original identity and body', async () => {
    await select(); component.assessmentCharge = 'Paid'; component.unitPrice = 100; await preview();
    const saving = component.submitBooking(); const original = http.expectOne(`${url}/Bookings`); original.error(new ProgressEvent('error')); await saving;
    const retry = component.retryPendingBooking(); const repeated = http.expectOne(`${url}/Bookings`); expect(repeated.request.body).toEqual(original.request.body);
    repeated.flush(receipt(repeated.request.body.idempotencyKey)); await Promise.resolve(); http.expectOne(`${url}/Bookings/patients/1`).flush(context); await retry;
  });
  it('does not report success for a malformed booking response or clear its reconciliation key', async () => {
    const api = TestBed.inject(BookingService); const result = firstValueFrom(api.create({ idempotencyKey: 'test-key' } as never)); const rejection = expect(result).rejects.toThrow('verified');
    http.expectOne(`${url}/Bookings`).flush(null); await rejection; expect(api.uncertainKey()).toBe('test-key');
  });
  it('retains an unresolved key if a retry receives a validation rejection', async () => {
    const api=TestBed.inject(BookingService);const request={idempotencyKey:'unresolved-key'} as never;
    const first=firstValueFrom(api.create(request)).catch(error=>error);http.expectOne(`${url}/Bookings`).error(new ProgressEvent('error'));await first;
    const retry=firstValueFrom(api.create(request)).catch(error=>error);http.expectOne(`${url}/Bookings`).flush({title:'Validation failed'},{status:400,statusText:'Bad Request'});await retry;
    expect(api.uncertainKey()).toBe('unresolved-key');
  });
  it('reuses the collection identity after a network failure and reconciles the saved collection', async () => {
    const api=TestBed.inject(BookingService);
    const first=firstValueFrom(api.collectAccount('account-key',50,'Cash','reviewed-allocation')).catch(error=>error);
    const original=http.expectOne(`${url}/Bookings/accounts/account-key/payments`);original.error(new ProgressEvent('error'));await first;
    const key=api.pendingCollection()!.key;expect(api.pendingCollection()?.expectedAllocationHash).toBe('reviewed-allocation');
    const retry=firstValueFrom(api.collectAccount('account-key',50,'Cash')).catch(error=>error);
    const repeated=http.expectOne(`${url}/Bookings/accounts/account-key/payments`);expect(repeated.request.body).toEqual(original.request.body);
    repeated.flush({title:'Booking.ConcurrentChange'},{status:409,statusText:'Conflict'});await retry;
    expect(api.pendingCollection()?.key).toBe(key);
    const reconciliation=firstValueFrom(api.reconcileCollection());
    http.expectOne(`${url}/Bookings/accounts/account-key/payments/${key}`).flush({...receipt('account-key'),paidAmount:50,remainingAmount:50});await reconciliation;
    expect(api.pendingCollection()).toBeNull();
  });
});
