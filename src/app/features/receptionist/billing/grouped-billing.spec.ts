import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { GroupedBillingComponent } from './grouped-billing';
import { AuthService } from '../../../core/services/auth';
import { BillingPage, BillingPatient } from '../../../core/services/grouped-billing.service';
import { environment } from '../../../../environments/environment';
import { LiveRefresh } from '../../../core/services/live-refresh';

const amounts={agreed:200,patientLiability:40,patientReceipts:40,patientRemaining:0,collectedInPeriod:0,insurerPlanned:0,insurerEarned:0,claimsSubmitted:0,insurerReceipts:0,insurerEarnedOutstanding:0,receiptCount:2};
const page:BillingPage<BillingPatient>={items:[{patientId:1,name:'Same Patient',phone:'01000',funding:'Insurance',companies:['Saved insurer'],invoiceCount:2,amounts,patientStatus:'Settled',fullySettled:false}],matchingPatients:1,matchingInvoices:2,page:1,pageSize:20,totals:amounts,dateBasis:'Invoice',timezone:'Africa/Cairo'};
describe('Patient grouped billing report',()=>{
  function setup() {
    TestBed.configureTestingModule({imports:[GroupedBillingComponent,TranslateModule.forRoot()],providers:[provideHttpClient(),provideHttpClientTesting(),{provide:AuthService,useValue:{hasRole:()=>false}}]});
    const fixture=TestBed.createComponent(GroupedBillingComponent),http=TestBed.inject(HttpTestingController);fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    http.expectOne(environment.apiUrl+'/Billing/filter-options').flush({companies:[{id:'1',name:'Saved insurer'}],plans:[],clinicians:[]});
    http.expectOne(r=>r.url.endsWith('/Billing/patients')).flush(page);fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    const dialog=fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    // jsdom does not implement the browser's native dialog methods.
    dialog.showModal=vi.fn(()=>dialog.setAttribute('open',''));
    dialog.close=vi.fn(()=>{dialog.removeAttribute('open');dialog.dispatchEvent(new Event('close'));});
    return {fixture,c:fixture.componentInstance,http,dialog};
  }
  it('shows one patient balance status without inferring an insurer balance from patient settlement',()=>{
    const {fixture,http}=setup();expect(fixture.nativeElement.querySelectorAll('.patient-row')).toHaveLength(1);expect(fixture.nativeElement.textContent).not.toContain('Insurer balance remains');expect(fixture.nativeElement.textContent).toContain('2 invoices');expect(fixture.nativeElement.querySelectorAll('.patient-row .status')).toHaveLength(1);expect(fixture.nativeElement.querySelector('.actions .collect').disabled).toBe(true);expect(fixture.nativeElement.querySelector('.actions .expand').disabled).toBe(false);fixture.destroy();http.verify();
  });
  it('opens a separate invoice dialog while collection is locked and reuses cached detail',()=>{
    const {fixture,c,http,dialog}=setup();c.collectionLocked=true;fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    const row=fixture.nativeElement.querySelector('.patient-row'),expand=row.querySelector('.actions .expand') as HTMLButtonElement,collect=row.querySelector('.collect') as HTMLButtonElement;
    expect(row.querySelector('.identity .expand')).toBeNull();expect(expand.type).toBe('button');expect(collect.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('#'+collect.getAttribute('aria-describedby')).textContent).toContain('Reconcile collection first');
    expand.click();const request=http.expectOne(r=>r.url.endsWith('/patients/1/invoices'));request.flush({...page,items:[]});fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    expect(expand.getAttribute('aria-haspopup')).toBe('dialog');expect(dialog.open).toBe(true);
    expect(expand.textContent).toContain('View invoices');expect(fixture.nativeElement.querySelector('table table')).toBeNull();
    expect(dialog.textContent).toContain('Same Patient');
    dialog.querySelector<HTMLButtonElement>('.invoice-dialog-close')!.click();fixture.detectChanges();expect(dialog.open).toBe(false);expect(c.selectedPatientId()).toBeNull();
    expand.click();fixture.detectChanges();http.expectNone(r=>r.url.endsWith('/patients/1/invoices'));expect(dialog.open).toBe(true);fixture.destroy();http.verify();
  });
  it('preserves profile emission and positive-balance Collect dialog without changing the balance',()=>{
    const {fixture,c,http}=setup(),positive={...amounts,patientRemaining:25,patientReceipts:15};c.result.set({...page,items:[{...page.items[0],amounts:positive,patientStatus:'Partial'}]});fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    const profile=vi.spyOn(c.profile,'emit');fixture.nativeElement.querySelector('.patient-name').click();expect(profile).toHaveBeenCalledWith(1);
    const collect=fixture.nativeElement.querySelector('.patient-row .collect') as HTMLButtonElement;expect(collect.disabled).toBe(false);collect.click();http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,items:[]});expect(c.selectedPatientId()).toBe(1);expect(c.result()?.items[0].amounts).toEqual(positive);fixture.destroy();http.verify();
  });
  it('keeps details accessible and collection disabled when the patient share is paid',()=>{
    const {fixture,c,http}=setup();c.openInvoices(1);http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,items:[{id:11,reference:'I-11',type:'Session',status:'Pending',patientShare:40,insurerShare:160,createdAt:'2026-11-05T22:00:00Z',funding:'Insurance',company:'Saved insurer',amounts,collectionBlockedReason:'Patient share fully paid'}]});fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    const buttons=fixture.nativeElement.querySelectorAll('.invoice-actions button');expect(buttons[0].disabled).toBe(false);expect(buttons[1].disabled).toBe(true);const spy=vi.spyOn(c.invoiceAction,'emit');buttons[0].click();expect(spy).toHaveBeenCalledWith({id:11,collect:false});fixture.destroy();http.verify();
  });
  it('closes the invoice list before emitting a collection action',()=>{
    const {fixture,c,http,dialog}=setup();c.openInvoices(1);
    http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,items:[{id:12,reference:'I-12',createdAt:'2026-12-19T08:00:00Z',status:'Pending',amounts:{...amounts,patientRemaining:25},collectionBlockedReason:null}]});
    fixture.detectChanges();
    const emit=vi.spyOn(c.invoiceAction,'emit').mockImplementation(()=>expect(dialog.open).toBe(false));
    dialog.querySelectorAll<HTMLButtonElement>('.invoice-actions button')[1].click();
    expect(emit).toHaveBeenCalledWith({id:12,collect:true});expect(c.selectedPatientId()).toBeNull();
    fixture.destroy();http.verify();
  });
  it('does not reopen a closed dialog when a pending invoice request finishes',()=>{
    const {fixture,c,http,dialog}=setup();c.openInvoices(1);
    const request=http.expectOne(r=>r.url.endsWith('/patients/1/invoices'));
    c.closeInvoices();request.flush({...page,items:[]});fixture.detectChanges();
    expect(dialog.open).toBe(false);expect(c.selectedPatientId()).toBeNull();expect(c.expansions()[1].data).toBeTruthy();
    fixture.destroy();http.verify();
  });
  it('closes the dialog on a filter reset or when the selected patient leaves the report',()=>{
    const {fixture,c,http,dialog}=setup();c.openInvoices(1);
    http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,items:[]});
    c.draft.search='Other patient';c.apply();expect(dialog.open).toBe(false);
    http.expectOne(r=>r.url.endsWith('/Billing/patients')).flush(page);
    c.openInvoices(1);http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,items:[]});
    c.refresh();http.expectOne(r=>r.url.endsWith('/Billing/patients')).flush({...page,items:[],matchingPatients:0});
    expect(dialog.open).toBe(false);expect(c.selectedPatientId()).toBeNull();
    fixture.destroy();http.verify();
  });
  it('applies a complex range only on Apply and carries it to expansion and pagination',()=>{
    const {fixture,c,http}=setup();c.draft={dateBasis:'Collection',from:'2026-04-24',to:'2026-04-25',companyIds:[1,2],method:'0'};fixture.changeDetectorRef.markForCheck();fixture.detectChanges();http.expectNone(r=>r.url.endsWith('/Billing/patients'));c.apply();
    const req=http.expectOne(r=>r.url.endsWith('/Billing/patients'));expect(req.request.params.getAll('companyIds')).toEqual(['1','2']);expect(req.request.params.get('from')).toBe('2026-04-24');req.flush(page);c.loadInvoices(1,2);const detail=http.expectOne(r=>r.url.endsWith('/patients/1/invoices'));expect(detail.request.params.get('dateBasis')).toBe('Collection');expect(detail.request.params.get('page')).toBe('2');detail.flush({...page,page:2,pageSize:1,items:[]});fixture.destroy();http.verify();
  });
  it('cancels stale summary and expansion requests when the filter scope changes',()=>{
    const {fixture,c,http}=setup();c.loadInvoices(1);const oldDetail=http.expectOne(r=>r.url.endsWith('/patients/1/invoices'));c.refresh();const oldSummary=http.expectOne(r=>r.url.endsWith('/Billing/patients'));c.draft.search='New';c.apply();expect(oldDetail.cancelled).toBe(true);expect(oldSummary.cancelled).toBe(true);http.expectOne(r=>r.url.endsWith('/Billing/patients')).flush({...page,items:[],matchingPatients:0,matchingInvoices:0});expect(c.result()?.items).toHaveLength(0);fixture.destroy();http.verify();
  });
  it('recovers an invalid child page once after totals shrink without requesting the parent',()=>{
    const {fixture,c,http}=setup();c.loadInvoices(1,3);
    http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,page:3,pageSize:10,matchingInvoices:1,items:[]});
    const corrected=http.expectOne(r=>r.url.endsWith('/patients/1/invoices'));expect(corrected.request.params.get('page')).toBe('1');
    corrected.flush({...page,page:1,pageSize:10,matchingInvoices:0,items:[]});
    http.expectNone(r=>r.url.endsWith('/Billing/patients'));expect(c.result()?.matchingInvoices).toBe(2);fixture.destroy();http.verify();
  });
  it('retains drafts, open invoice dialog and their page during a live refresh',async()=>{
    const {fixture,c,http}=setup();
    vi.spyOn(document,'hidden','get').mockReturnValue(false);
    c.draft.search='Unsubmitted search';c.applied={dateBasis:'Service',companyIds:[1]};
    c.openInvoices(1);
    const invoices={...page,items:[],matchingInvoices:45,page:2};
    http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush(invoices);
    TestBed.inject(LiveRefresh).receive({eventId:'billing-merge',committedAt:'2026-12-07T12:00:00Z',changes:[{resource:'billing'}]});
    await new Promise(resolve=>setTimeout(resolve,180));TestBed.tick();await Promise.resolve();
    const summary=http.expectOne(r=>r.url.endsWith('/Billing/patients'));
    expect(summary.request.params.get('dateBasis')).toBe('Service');
    expect(c.result()).toEqual(page);expect(c.selectedPatientId()).toBe(1);expect(c.loading()).toBe(false);
    summary.flush(page);
    const detail=http.expectOne(r=>r.url.endsWith('/patients/1/invoices'));
    expect(detail.request.params.get('page')).toBe('2');detail.flush(invoices);
    expect(c.draft.search).toBe('Unsubmitted search');expect(c.selectedPatientId()).toBe(1);
    fixture.destroy();http.verify();
  });
  it('removes one company chip and resets predictably',()=>{
    const {fixture,c,http}=setup();c.applied={dateBasis:'Service',companyIds:[1,2],funding:'Insurance'};c.remove('companyIds',1);let req=http.expectOne(r=>r.url.endsWith('/Billing/patients'));expect(req.request.params.getAll('companyIds')).toEqual(['2']);req.flush(page);c.clear();req=http.expectOne(r=>r.url.endsWith('/Billing/patients'));expect(req.request.params.get('dateBasis')).toBe('Invoice');expect(req.request.params.has('companyIds')).toBe(false);req.flush(page);fixture.destroy();http.verify();
  });
  it('recovers a failed expansion without hiding the summary',()=>{
    const {fixture,c,http}=setup();c.openInvoices(1);http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({detail:'Unavailable'},{status:503,statusText:'Unavailable'});fixture.changeDetectorRef.markForCheck();fixture.detectChanges();expect(c.result()?.matchingInvoices).toBe(2);expect(fixture.nativeElement.querySelector('.patient-invoices-dialog [role=alert]')).toBeTruthy();c.loadInvoices(1);http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...page,items:[]});expect(c.expansions()[1].error).toBe('');fixture.destroy();http.verify();
  });
  it('keeps the last child page available after failed navigation and allows retry',()=>{
    const {fixture,c,http}=setup();c.loadInvoices(1);
    const detail={...page,items:[],matchingInvoices:30,pageSize:10};
    http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush(detail);
    c.loadInvoices(1,2);
    http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({detail:'Unavailable'},{status:503,statusText:'Unavailable'});
    expect(c.expansions()[1].data?.page).toBe(1);expect(c.expansions()[1].error).toBeTruthy();
    c.loadInvoices(1,2);http.expectOne(r=>r.url.endsWith('/patients/1/invoices')).flush({...detail,page:2});
    expect(c.expansions()[1].data?.page).toBe(2);fixture.destroy();http.verify();
  });
  it('retries a failed parent navigation using its requested page',()=>{
    const {fixture,c,http}=setup();c.turn(2);
    http.expectOne(r=>r.url.endsWith('/Billing/patients')).flush({detail:'Unavailable'},{status:503,statusText:'Unavailable'});
    expect(c.result()?.page).toBe(1);c.turn(2);
    const retry=http.expectOne(r=>r.url.endsWith('/Billing/patients'));expect(retry.request.params.get('page')).toBe('2');
    retry.flush({...page,page:2,matchingPatients:25});expect(c.error()).toBe('');expect(c.result()?.page).toBe(2);fixture.destroy();http.verify();
  });
  it('exports the applied filter scope with a selected detail format',()=>{
    const {fixture,c,http}=setup();c.applied={dateBasis:'Collection',from:'2026-11-06',companyIds:[1]};c.exportKind='invoices';c.export();const req=http.expectOne(r=>r.url.endsWith('/Billing/export'));expect(req.request.params.get('kind')).toBe('invoices');expect(req.request.params.get('dateBasis')).toBe('Collection');expect(req.request.params.get('from')).toBe('2026-11-06');req.flush(new Blob(['Unavailable']), {status:503,statusText:'Unavailable'});expect(c.exporting).toBe(false);fixture.destroy();http.verify();
  });
  it('supports Arabic labels, RTL and keyboard-native expansion controls',()=>{
    const {fixture,c,http}=setup();TestBed.inject(TranslateService).use('ar');fixture.changeDetectorRef.markForCheck();fixture.changeDetectorRef.markForCheck();fixture.detectChanges();expect(fixture.nativeElement.querySelector('section').dir).toBe('rtl');expect(fixture.nativeElement.textContent).toContain('حصة المريض');expect(fixture.nativeElement.querySelector('.expand').tagName).toBe('BUTTON');expect(c.initials('  Mariam Adel Samir ')).toBe('MA');fixture.destroy();http.verify();
  });
});
