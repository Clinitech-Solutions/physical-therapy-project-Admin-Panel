import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../../environments/environment';
import { MessageService } from 'primeng/api';
import { BookingsComponent } from './bookings';
import { PatientService } from '../../../core/services/patient.service';
import { ClinicianService } from '../../../core/services/clinician.service';

describe('Bookings backend workflow presentation',()=>{
  let component:BookingsComponent;
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting(),MessageService]});
    component=TestBed.runInInjectionContext(()=>new BookingsComponent());
  });
  it('does not infer a new-patient or insurance-approval gate from an empty cache',()=>{
    component.selectedPatientId='1';
    expect(component.isNewPatient).toBe(false);expect(component.isInsurancePending).toBe(false);
  });
  it('blocks preview and confirmation for an open assessment, even with an older completed assessment', async()=>{
    component.bookingContext.set({patientId:1,hasCompletedAssessment:true,openAssessments:[{appointmentId:42,requiresSeniorResponse:true}]} as never);
    component.preview.set({canSave:true} as never);
    const spy=vi.spyOn(component.bookingApi,'preview');
    expect(component.hasOpenAssessment).toBe(true);
    expect(component.canPreview).toBe(false);expect(component.canConfirm).toBe(false);
    await component.previewBooking();expect(spy).not.toHaveBeenCalled();
  });
  it('loads the existing assessment alert and notifies its senior without loading new booking options', async()=>{
    const http=TestBed.inject(HttpTestingController);
    const loaded=component.onPatientChange('1');
    const open={appointmentId:42,assessmentId:null,startTime:'2026-12-15T10:00:00Z',seniorId:'senior',seniorName:'Senior',status:'Completed',needsCheckout:false,requiresSeniorResponse:true,notificationSent:false};
    http.expectOne(`${environment.apiUrl}/Bookings/patients/1`).flush({patientId:1,patientName:'Mina',hasCompletedAssessment:false,plans:[],openAssessments:[open]});
    await Promise.resolve();
    http.expectOne(`${environment.apiUrl}/Bookings/patients/1/assessment-follow-up`).flush([{...open,notificationSent:true}]);
    await loaded;
    expect(component.bookingContext()?.openAssessments?.[0].notificationSent).toBe(true);
    expect(component.canPreview).toBe(false);expect(component.contextLoading()).toBe(false);
    http.expectNone(r=>r.url.includes('/clinicians'));http.verify();
  });
  it('keeps booking blocked and offers reminder retry if notifying the senior fails', async()=>{
    const http=TestBed.inject(HttpTestingController);
    component.bookingContext.set({patientId:1,openAssessments:[{appointmentId:42,requiresSeniorResponse:true}]} as never);
    const sent=component.followUpOpenAssessment();
    http.expectOne(`${environment.apiUrl}/Bookings/patients/1/assessment-follow-up`).flush({}, {status:503,statusText:'Unavailable'});
    await sent;
    expect(component.assessmentReminderError()).toBeTruthy();expect(component.hasOpenAssessment).toBe(true);
    expect(component.canPreview).toBe(false);expect(component.canConfirm).toBe(false);http.verify();
  });
  it('cancels the previous patient reminder without overwriting a newly selected patient', async()=>{
    const http=TestBed.inject(HttpTestingController);
    const first=component.onPatientChange('1');
    http.expectOne(`${environment.apiUrl}/Bookings/patients/1`).flush({patientId:1,hasCompletedAssessment:false,plans:[],openAssessments:[{appointmentId:42,requiresSeniorResponse:true,notificationSent:false}]});
    await Promise.resolve();
    const reminder=http.expectOne(`${environment.apiUrl}/Bookings/patients/1/assessment-follow-up`);
    const second=component.onPatientChange('2');
    expect(reminder.cancelled).toBe(true);
    http.expectOne(`${environment.apiUrl}/Bookings/patients/2`).flush({patientId:2,hasCompletedAssessment:true,plans:[],assessments:[],openAssessments:[]});
    await Promise.all([first,second]);
    expect(component.bookingContext()?.patientId).toBe(2);expect(component.hasOpenAssessment).toBe(false);
    expect(component.assessmentReminderLoading()).toBe(false);expect(component.assessmentReminderError()).toBe('');http.verify();
  });
  it('keeps a failed patient directory distinct from a successfully loaded empty list',()=>{
    const http=TestBed.inject(HttpTestingController);
    component.refreshPatients();
    http.expectOne(r=>r.url===`${environment.apiUrl}/Bookings/patients`).flush({}, {status:403,statusText:'Forbidden'});
    expect(component.directoryError()).toBeTruthy();expect(component.directoryLoading()).toBe(false);
    expect(component.bookingError()).toBe('');
    component.refreshPatients();
    http.expectOne(r=>r.url===`${environment.apiUrl}/Bookings/patients`).flush({items:[],pageNumber:1,totalPages:1,hasNextPage:false});
    expect(component.directoryError()).toBe('');expect(component.allPatients()).toEqual([]);http.verify();
  });
  it('keeps real directory IDs, including an unidentified clinician gender',()=>{
    TestBed.inject(PatientService).patients.set([{id:'1'} as never]);
    TestBed.inject(ClinicianService).clinicians.set([{id:'doctor-guid',name:'Doctor',roles:['Doctor']}]);
    component.selectedPatientId='1';
    expect(component.filteredDoctors).toEqual([]);
    expect(component.getDoctorGender('doctor-guid')).toBe('');
  });
  it('never manufactures a nearest slot from room records',()=>{
    const spy=vi.spyOn(component.messageService,'add');
    component.handleWalkInNearestSlot();
    expect(component.selectedDoctorId).toBe('');expect(component.selectedRoomId).toBe('');
    expect(spy.mock.lastCall?.[0].severity).toBe('warn');
  });
  it('does not simulate staff absence persistence',()=>{
    const spy=vi.spyOn(component.messageService,'add');
    component.confirmAbsence();
    expect(spy.mock.lastCall?.[0].severity).toBe('warn');
  });
  it('rejects recurring-date inputs that cannot advance',()=>{
    component.planSessionCount=1;component.selectedDays=[99];
    expect(component.generateBulkDates()).toEqual([]);
    component.selectedDays=[0];component.planSessionCount=1.5;
    expect(component.generateBulkDates()).toEqual([]);
  });
  it('shows only backend appointments and never clinic-state session fallbacks',()=>{
    expect(component.todaySessions).toEqual([]);
    expect(component.getSessionBadge({id:1} as never)).toBe('');
  });
  it('formats the generated time range and weekday in Cairo time',()=>{
    expect(component.formatTime('2026-12-19T12:22:00Z').replace(/\s/g,'')).toBe('02:22PM');
    expect(component.formatWeekday('2026-12-18T22:30:00Z')).toBe('Sat');
  });
  it('allows direct time entry without discarding the selected day when the field is cleared',()=>{
    component.scheduledDate=new Date(2030,1,4,18,30);
    component.onTimeInputChange('');
    expect(component.bookingTimeValue).toBe('');expect(component.bookingDates).toEqual([]);
    expect(component.bookingDate?.getDate()).toBe(4);
    component.onTimeInputChange('19:07');
    expect(component.bookingTimeValue).toBe('19:07');expect(component.bookingDate?.getDate()).toBe(4);
    expect(component.bookingDates).toHaveLength(1);
  });
  it('advances single and recurring start times across midnight with the date',()=>{
    component.scheduledDate=new Date(2030,1,4,23,45);component.adjustBookingTime(30);
    expect(component.bookingDate?.getDate()).toBe(5);expect(component.bookingTimeValue).toBe('00:15');
    component.bookingMode='plan';component.planStartDate=new Date(2030,1,8);component.planPreferredTime=new Date(2030,1,4,23,50);
    component.adjustBookingTime(15);
    expect(component.bookingDate?.getDate()).toBe(9);expect(component.bookingTimeValue).toBe('00:05');
  });
  it('refreshes the suggested future start when cancelling an old draft',()=>{
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-19T10:53:00Z'));
      component.resetBookingForm();
      expect(component.bookingTimeValue).toBe('13:15');expect(component.hasPastBookingStart).toBe(false);
    } finally {vi.useRealTimers();}
  });
});
