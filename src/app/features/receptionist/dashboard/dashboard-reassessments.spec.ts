import { Component, input, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Dashboard } from './dashboard';
import { ReceptionistService } from '../../../core/services/receptionist.service';
import { RoomService } from '../../../core/services/room.service';
import { ClinicianService } from '../../../core/services/clinician.service';
import { AppointmentWorkflowService } from '../../../core/services/appointment-workflow.service';
import { PatientService } from '../../../core/services/patient.service';
import { LanguageService } from '../../../core/services/language';
import { LiveRefresh } from '../../../core/services/live-refresh';
import { PatientProfileComponent } from '../../../shared/components/patient-profile/patient-profile.component';
import { environment } from '../../../../environments/environment';

@Component({selector:'app-patient-profile',template:''})
class ProfileStub {
  visible=input(false);patientId=input<string|null>(null);visibleChange=output<boolean>();
}

describe('Reception reassessment summary and modal',()=>{
  let fixture:ComponentFixture<Dashboard>,http:HttpTestingController;
  let reception:ReturnType<typeof receptionMock>;
  const endpoint=environment.apiUrl+'/ReassessmentRequests';
  const rows=['Requested','InReview','Completed','Cancelled'].map((state,i)=>({id:i+1,patientName:'Saved patient '+i,state,requestedAt:'2026-12-07T08:00:00Z',reasonCategory:'Other',requestedBy:'Saved Doctor',recommendation:'Continue'}));
  function receptionMock(){return {stats:signal(null),todaySessions:signal([]),loading:signal(false),statsLoading:signal(false),sessionsLoading:signal(false),statsError:signal(''),sessionsError:signal(''),getDashboardStats:vi.fn(),getTodaySessions:vi.fn(),mapStatusToString:()=> 'Pending'};}
  beforeEach(()=>{
    reception=receptionMock();
    TestBed.configureTestingModule({imports:[Dashboard,TranslateModule.forRoot()],providers:[
      provideHttpClient(),provideHttpClientTesting(),MessageService,
      {provide:ReceptionistService,useValue:reception},
      {provide:PatientService,useValue:null},
      {provide:RoomService,useValue:{rooms:signal([]),loading:signal(false),error:signal(''),load:vi.fn()}},
      {provide:ClinicianService,useValue:{clinicians:signal([]),loading:signal(false),error:signal(''),load:vi.fn()}},
      {provide:AppointmentWorkflowService,useValue:{mutation:{busy:()=>false},canTransition:()=>true}},
      {provide:LanguageService,useValue:{currentLang:signal('en')}},
    ]});
    TestBed.overrideComponent(Dashboard,{remove:{imports:[PatientProfileComponent]},add:{imports:[ProfileStub]}});
    const translate=TestBed.inject(TranslateService);
    translate.setTranslation('en',{RECEPTIONIST:{REASSESSMENT_SUMMARY:{TITLE:'Reassessments',OPEN:'Open requests',VIEW:'View requests',UNAVAILABLE:'Request count unavailable'}},DOCTOR:{REFRESH:'Refresh',RETRY:'Retry',CLOSE:'Close',NO_PENDING_REVIEWS:'No pending review requests',INCLUDE_REVIEW_HISTORY:'Include completed and cancelled requests'}});
    translate.use('en');
    fixture=TestBed.createComponent(Dashboard);http=TestBed.inject(HttpTestingController);fixture.detectChanges();
  });
  afterEach(()=>{fixture.destroy();http.verify();vi.restoreAllMocks();});
  async function settle(){await fixture.whenStable();fixture.detectChanges();}
  async function loaded(data=rows){http.expectOne(endpoint).flush(data);await settle();}
  async function open(){fixture.nativeElement.querySelector('.reassessment-summary button').click();fixture.detectChanges();await settle();return document.querySelector('.reassessment-modal')!;}
  async function close(){fixture.componentInstance.reassessmentsOpen.set(false);fixture.detectChanges();await settle();}

  it('replaces the standalone section with a matching card and authoritative actionable count',async()=>{
    expect(fixture.nativeElement.querySelectorAll('.dashboard-summary > .stat-card')).toHaveLength(5);
    expect(fixture.nativeElement.querySelector('app-reassessment-queue')).toBeNull();
    expect(fixture.nativeElement.querySelector('.reassessment-summary .stat-value').textContent.trim()).toBe('—');
    await loaded();
    expect(fixture.nativeElement.querySelector('.reassessment-summary .stat-value').textContent.trim()).toBe('2');
    const modal=await open();
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.querySelectorAll('app-reassessment-queue')).toHaveLength(1);
    expect(modal.querySelector('.review-queue h2')).toBeNull();
    expect(modal.querySelectorAll('article')).toHaveLength(2);
    expect(modal.querySelector('[data-review-link]')).toBeNull();
    http.expectNone(endpoint);
  });

  it('keeps history and timeline filters through repeated open/close without duplicate requests',async()=>{
    await loaded();
    const c=fixture.componentInstance;
    c.onSearchChange('Saved search');c.onDoctorFilterChange('doctor-1');c.onRoomFilterChange('1');
    const scheduleReads=reception.getTodaySessions.mock.calls.length;
    let modal=await open();
    const history=modal.querySelector<HTMLInputElement>('input[type=checkbox]')!;history.click();fixture.detectChanges();
    expect(modal.querySelectorAll('article')).toHaveLength(4);
    await close();modal=await open();await close();modal=await open();
    expect(modal.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true);
    expect(modal.querySelectorAll('article')).toHaveLength(4);
    expect(document.querySelectorAll('app-reassessment-queue')).toHaveLength(1);
    expect(c.searchPatient()).toBe('Saved search');expect(c.filterDoctor()).toBe('doctor-1');expect(c.filterRoom()).toBe('1');
    expect(reception.getTodaySessions).toHaveBeenCalledTimes(scheduleReads);http.expectNone(endpoint);
  });

  it('keeps View requests available for zero and failed counts, with retry inside the modal',async()=>{
    http.expectOne(endpoint).flush({},{status:503,statusText:'Unavailable'});await settle();
    const card=fixture.nativeElement.querySelector('.reassessment-summary');
    expect(card.querySelector('.stat-value').textContent.trim()).toBe('—');expect(card.querySelector('[role=alert]')).toBeTruthy();
    const modal=await open();expect(modal.querySelector('[role=alert]')).toBeTruthy();
    const retry=[...modal.querySelectorAll('button')].find(b=>b.textContent.trim()==='Retry')!;retry.focus();retry.click();fixture.detectChanges();
    expect(document.activeElement).toBe(modal.querySelector('input[type=checkbox]'));
    http.expectOne(endpoint).flush([]);await settle();
    expect(card.querySelector('.stat-value').textContent.trim()).toBe('0');expect(card.querySelector('button').disabled).toBe(false);
    expect(modal.querySelector('app-table-empty')).toBeTruthy();await close();await open();http.expectNone(endpoint);
  });

  it('uses one live refresh for summary and open modal after a relevant request transition',async()=>{
    await loaded();await open();vi.spyOn(document,'hidden','get').mockReturnValue(false);
    const c=fixture.componentInstance;
    TestBed.inject(LiveRefresh).invalidate([{resource:'reassessments'}]);
    await new Promise(resolve=>setTimeout(resolve,180));TestBed.tick();await Promise.resolve();
    const refresh=http.expectOne(endpoint);
    refresh.flush(rows.map(r=>({...r,state:'Completed'})));await settle();
    expect(c.reassessments.count()).toBe(0);expect(document.querySelector('.reassessment-modal app-table-empty')).toBeTruthy();
    expect(reception.getTodaySessions).toHaveBeenCalledTimes(1);expect(reception.getDashboardStats).toHaveBeenCalledTimes(1);
    http.expectNone(endpoint);
  });
});
