import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController,provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute,Router,convertToParamMap } from '@angular/router';
import { BehaviorSubject,firstValueFrom } from 'rxjs';
import { TranslateModule,TranslateService } from '@ngx-translate/core';
import { InsuranceFinanceComponent } from './insurance-finance';
import { InsuranceFinanceService,ChequeDraft } from '../../../core/services/insurance-finance.service';
import { LiveRefresh } from '../../../core/services/live-refresh';

const amounts={sessions:3,earned:240,submitted:240,receipts:100,remaining:140,receiptCount:1};
const account={companyId:1,company:'Saved AXA',serviceMonth:'2026-10',months:[{month:'2026-10',amounts},{month:'2026-09',amounts}],patients:[{patientId:1,name:'Same Name',phone:'010',amounts,state:'Partial'}],matchingPatients:1,matchingInvoices:3,page:1,pageSize:20,totals:amounts,unavailableEvidenceInvoices:0};
const draft:ChequeDraft={companyId:1,serviceMonths:['2026-10'],claimIds:[11],chequeNumber:'CHQ-1',bankName:'Bank',amount:100,receivedOn:'2026-11-06',expectedAllocationHash:'original-review'};
const receipt={id:1,idempotencyKey:'stable-key',companyId:1,company:'Saved AXA',chequeNumber:'CHQ-1',bankName:'Bank',amount:100,receivedOn:'2026-11-06',chequeDate:null,notes:null,recordedBy:'ceo',recordedAt:'2026-11-06T12:00:00Z',allocations:[{paymentId:21,claimId:11,invoiceId:31,invoiceReference:'I-31',patientId:1,patientName:'Same Name',serviceMonth:'2026-10',serviceDate:'2026-10-01T12:00:00Z',claimReference:'C-11',before:140,amount:100,after:40}]};
describe('Company and month insurance finance',()=>{
  function setup(){sessionStorage.clear();const params=new BehaviorSubject(convertToParamMap({companyId:'1',serviceMonth:'2026-10'}));const router={navigate:vi.fn().mockResolvedValue(true),createUrlTree:vi.fn(),serializeUrl:()=>'',events:new BehaviorSubject(null)};
    TestBed.configureTestingModule({imports:[InsuranceFinanceComponent,TranslateModule.forRoot()],providers:[provideHttpClient(),provideHttpClientTesting(),{provide:ActivatedRoute,useValue:{queryParamMap:params,snapshot:{queryParams:{}}}},{provide:Router,useValue:router}]});
    const fixture=TestBed.createComponent(InsuranceFinanceComponent),http=TestBed.inject(HttpTestingController);fixture.detectChanges();http.expectOne(r=>r.url.endsWith('/filter-options')).flush({companies:[{id:'1',name:'Saved AXA'}],plans:[],clinicians:[]});http.expectOne(r=>r.url.endsWith('/1/account')).flush(account);http.expectOne(r=>r.url.endsWith('/receipts')).flush({items:[receipt],matchingReceipts:1,page:1,pageSize:20,actualReceiptTotal:100,allocatedToScope:100,legacyReceipts:[],legacyReceiptTotal:0});fixture.detectChanges();return{fixture,http,c:fixture.componentInstance,params,router};}
  it('renders company/month insurer totals separately from patient collection',()=>{const{fixture,c,http}=setup();expect(c.account()?.totals.remaining).toBe(140);expect(fixture.nativeElement.textContent).toContain('Saved AXA');expect(fixture.nativeElement.textContent).toContain('Record cheque');expect(fixture.nativeElement.textContent).toContain('Full receipt amounts');expect(fixture.nativeElement.textContent).not.toContain('Collect patient');fixture.destroy();http.verify();});
  it('opens delivered sessions in a modal and cancels a pending child read on close',async()=>{
    const {fixture,c,http}=setup();
    const trigger:HTMLButtonElement=fixture.nativeElement.querySelector('.patient-account button');
    trigger.focus();trigger.click();fixture.detectChanges();
    const dialog:HTMLDialogElement=fixture.nativeElement.querySelector('#finance-dialog');
    dialog.showModal=()=>dialog.setAttribute('open','');dialog.close=()=>dialog.removeAttribute('open');
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(dialog.open).toBe(true);expect(c.dialog).toBe('sessions');
    const read=http.expectOne(r=>r.url.endsWith('/1/sessions'));
    expect(read.request.params.get('serviceMonth')).toBe('2026-10');
    read.flush({items:[],matchingInvoices:60,page:1,pageSize:10,totals:amounts});fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ceo-patients-table table')).toBeNull();
    expect(dialog.querySelector('.ceo-sessions-table')).not.toBeNull();
    expect(dialog.textContent).toContain('Same Name');
    c.resizeSessions(1,25);const pending=http.expectOne(r=>r.url.endsWith('/1/sessions'));
    c.closeDialog();expect(pending.cancelled).toBe(true);expect(dialog.open).toBe(false);
    expect(c.sessionPatient).toBeNull();expect(c.expanded.has(1)).toBe(false);
    expect(document.activeElement).toBe(trigger);expect(c.account()?.totals.remaining).toBe(140);
    fixture.destroy();http.verify();
  });
  it('closes patient sessions when changing the company/month scope',()=>{
    const {fixture,c,http,params}=setup();c.openSessions(account.patients[0]);
    const sessions=http.expectOne(r=>r.url.endsWith('/1/sessions'));
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-09'}));
    expect(sessions.cancelled).toBe(true);expect(c.dialog).toBeNull();expect(c.sessionPatient).toBeNull();
    http.expectOne(r=>r.url.endsWith('/1/account')).flush({...account,serviceMonth:'2026-09'});
    http.expectOne(r=>r.url.endsWith('/receipts')).flush({items:[],matchingReceipts:0,page:1,pageSize:20});
    fixture.destroy();http.verify();
  });
  it('keeps account, history and delivered-session page sizes independent',()=>{
    const {fixture,c,http,params,router}=setup();
    c.resize(50);expect(router.navigate.mock.calls.at(-1)![1].queryParams).toMatchObject({page:1,pageSize:50});
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-10',pageSize:'50'}));
    const parent=http.expectOne(r=>r.url.endsWith('/1/account'));expect(parent.request.params.get('pageSize')).toBe('50');parent.flush({...account,pageSize:50});
    const history=http.expectOne(r=>r.url.endsWith('/receipts'));expect(history.request.params.get('pageSize')).toBe('20');history.flush({items:[],matchingReceipts:60,page:1,pageSize:20});
    c.draft.search='Unsaved';c.expanded.add(1);c.resizeSessions(1,25);
    const sessions=http.expectOne(r=>r.url.endsWith('/1/sessions'));expect(sessions.request.params.get('pageSize')).toBe('25');expect(sessions.request.params.get('page')).toBe('1');sessions.flush({items:[],matchingInvoices:60,page:1,pageSize:25});
    c.resizeHistory(10);expect(router.navigate.mock.calls.at(-1)![1].queryParams).toMatchObject({pageSize:50,historyPage:1,historyPageSize:10});
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-10',pageSize:'50',historyPageSize:'10'}));
    const resized=http.expectOne(r=>r.url.endsWith('/receipts'));expect(resized.request.params.get('pageSize')).toBe('10');resized.flush({items:[],matchingReceipts:60,page:1,pageSize:10});
    http.expectNone(r=>r.url.endsWith('/1/account'));expect(c.expanded.has(1)).toBe(true);expect(c.draft.search).toBe('Unsaved');
    c.resizeDialog(25);expect(c.dialogPage).toBe(1);expect(c.dialogSize).toBe(25);expect(c.chips.some(chip=>chip.key==='pageSize')).toBe(false);fixture.destroy();http.verify();
  });
  it('keeps receipt pagination on the last successful page after a failed next request',()=>{
    const {fixture,c,http,params}=setup();
    c.history.set({...c.history()!,matchingReceipts:45});
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-10',historyPage:'2'}));
    http.expectOne(r=>r.url.endsWith('/receipts')).flush({detail:'Unavailable'},{status:503,statusText:'Unavailable'});
    fixture.changeDetectorRef.markForCheck();fixture.detectChanges();
    const pager=fixture.nativeElement.querySelector('.receipt-history app-table-pager');
    expect(pager.querySelector('[aria-current=page]').textContent.trim()).toBe('1');
    c.turnHistory(2);const retry=http.expectOne(r=>r.url.endsWith('/receipts'));expect(retry.request.params.get('page')).toBe('2');
    retry.flush({...c.history()!,page:2});expect(c.historyError()).toBe('');http.expectNone(r=>r.url.endsWith('/1/account'));fixture.destroy();http.verify();
  });
  it('loads receipt history after correcting an out-of-range initial account page',()=>{
    const {fixture,c,http,params}=setup();c.history.set(null);
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-10',page:'8',pageSize:'10'}));
    http.expectOne(r=>r.url.endsWith('/1/account')).flush({...account,patients:[],page:8,pageSize:10});
    http.expectNone(r=>r.url.endsWith('/receipts'));
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-10',page:'1',pageSize:'10'}));
    http.expectOne(r=>r.url.endsWith('/1/account')).flush({...account,pageSize:10});
    http.expectOne(r=>r.url.endsWith('/receipts')).flush({items:[receipt],matchingReceipts:1,page:1,pageSize:20});
    expect(c.history()?.items).toHaveLength(1);fixture.destroy();http.verify();
  });
  it('defers filters, preserves service month and URL scope and keeps applied chips visible',()=>{const{fixture,c,http,router}=setup();c.draft.claimReference='OCT-CLAIM';c.draft.from='2026-12-01';http.expectNone(r=>r.url.endsWith('/account'));c.apply();expect(router.navigate.mock.calls[0][1].queryParams).toMatchObject({companyId:1,serviceMonth:'2026-10',claimReference:'OCT-CLAIM',from:'2026-12-01',page:1});expect(c.chips.some(chip=>chip.key==='claimReference')).toBe(true);expect(c.filtersOpen).toBe(false);fixture.destroy();http.verify();});
  it('cancels superseded account, expansion and history requests',()=>{const{fixture,c,http}=setup();c.loadSessions(1);const detail=http.expectOne(r=>r.url.endsWith('/1/sessions'));c.loadHistory();const history=http.expectOne(r=>r.url.endsWith('/receipts'));c.refresh();const old=http.expectOne(r=>r.url.endsWith('/1/account'));c.refresh();expect(detail.cancelled).toBe(true);expect(history.cancelled).toBe(true);expect(old.cancelled).toBe(true);http.expectOne(r=>r.url.endsWith('/1/account')).flush(account);http.expectOne(r=>r.url.endsWith('/receipts')).flush({items:[],matchingReceipts:0});fixture.destroy();http.verify();});
  it('passes matching month/claim scope to independently paged sessions and retains readable errors',()=>{const{fixture,c,http}=setup();c.applied.claimReference='CLAIM-1';c.loadSessions(1,2);const request=http.expectOne(r=>r.url.endsWith('/1/sessions'));expect(request.request.params.get('serviceMonth')).toBe('2026-10');expect(request.request.params.get('claimReference')).toBe('CLAIM-1');expect(request.request.params.get('page')).toBe('2');request.flush({detail:'Try the saved scope'},{status:503,statusText:'Unavailable'});expect(c.account()?.totals.remaining).toBe(140);expect(c.expansions()[1].error).toBe('Try the saved scope');fixture.destroy();http.verify();});
  it('pages receipt history without refetching the account or erasing filter drafts and expansion',()=>{
    const {fixture,c,http,params}=setup();c.draft.search='Unsubmitted name';c.expanded.add(1);
    params.next(convertToParamMap({companyId:'1',serviceMonth:'2026-10',historyPage:'2'}));
    http.expectNone(r=>r.url.endsWith('/1/account'));
    const history=http.expectOne(r=>r.url.endsWith('/receipts'));expect(history.request.params.get('page')).toBe('2');
    history.flush({items:[],matchingReceipts:45,page:2,pageSize:20,actualReceiptTotal:100,allocatedToScope:100,legacyReceipts:[],legacyReceiptTotal:0});
    expect(c.draft.search).toBe('Unsubmitted name');expect(c.expanded.has(1)).toBe(true);expect(c.account()?.totals.remaining).toBe(140);fixture.destroy();http.verify();
  });
  it('localizes the distinct finance screen into Arabic RTL',()=>{const{fixture,c,http}=setup();TestBed.inject(TranslateService).use('ar');fixture.changeDetectorRef.markForCheck();fixture.detectChanges();expect(fixture.nativeElement.querySelector('.insurance-finance').dir).toBe('rtl');expect(c.t('Record cheque')).toBe('تسجيل شيك');expect(c.t('Remaining insurer balance')).toBe('رصيد التأمين المتبقي');fixture.destroy();http.verify();});
  it('keeps the resolved service month, draft and child pages during a live refresh',async()=>{
    const {fixture,c,http}=setup();vi.spyOn(document,'hidden','get').mockReturnValue(false);
    delete c.applied.serviceMonth;c.draft.search='Unsubmitted search';c.historyPage=2;
    c.expanded.add(1);c.loadSessions(1,2);
    const sessions={items:[],matchingInvoices:45,page:2,pageSize:20};
    http.expectOne(r=>r.url.endsWith('/1/sessions')).flush(sessions);
    TestBed.inject(LiveRefresh).receive({eventId:'finance-merge',committedAt:'2026-12-07T12:00:00Z',changes:[{resource:'insuranceFinance'}]});
    await new Promise(resolve=>setTimeout(resolve,180));TestBed.tick();await Promise.resolve();
    const summary=http.expectOne(r=>r.url.endsWith('/1/account'));
    expect(summary.request.params.get('serviceMonth')).toBe('2026-10');expect(c.account()).toEqual(account);summary.flush(account);
    const history=http.expectOne(r=>r.url.endsWith('/receipts'));
    expect(history.request.params.get('page')).toBe('2');history.flush({items:[],matchingReceipts:45,page:2,pageSize:20});
    const detail=http.expectOne(r=>r.url.endsWith('/1/sessions'));
    expect(detail.request.params.get('page')).toBe('2');detail.flush(sessions);
    expect(c.draft.search).toBe('Unsubmitted search');expect(c.expanded.has(1)).toBe(true);
    fixture.destroy();http.verify();
  });
  it('confines the default oldest-first preview to claims matching the applied scope',()=>{const{fixture,c,http}=setup();c.applied.claimReference='OCT-ONLY';c.openCheque();const selection=http.expectOne(r=>r.url.endsWith('/selection'));expect(selection.request.params.get('claimReference')).toBe('OCT-ONLY');selection.flush([{claimId:11,invoice:{id:31,amounts:{insurerEarnedOutstanding:80}}},{claimId:12,invoice:{id:32,amounts:{insurerEarnedOutstanding:80}}}]);c.cheque={...draft,claimIds:[]};c.reviewCheque();const preview=http.expectOne(r=>r.url.endsWith('/cheques/preview'));expect(preview.request.body.claimIds).toEqual([11,12]);c.cheque.amount=50;c.invalidatePreview();expect(preview.cancelled).toBe(true);expect(c.preview).toBeNull();fixture.destroy();http.verify();});
  it('cancels a statement read when its dialog is closed and leaves account data intact',()=>{const{fixture,c,http}=setup();c.openStatement();const read=http.expectOne(r=>r.url.endsWith('/statement-data'));expect(read.request.params.get('serviceMonth')).toBe('2026-10');c.closeDialog();expect(read.cancelled).toBe(true);expect(c.account()?.totals.earned).toBe(240);fixture.destroy();http.verify();});
});
describe('Cheque operation recovery',()=>{
  function setup(){sessionStorage.clear();TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});return{api:TestBed.inject(InsuranceFinanceService),http:TestBed.inject(HttpTestingController)};}
  it('retains the original review and intent after a lost response and reconciles the same receipt',async()=>{const{api,http}=setup();const first=firstValueFrom(api.record(draft,'stable-key'));const assertion=expect(first).rejects.toBeTruthy();const request=http.expectOne(r=>r.url.endsWith('/cheques'));expect(request.request.body.expectedAllocationHash).toBe('original-review');request.error(new ProgressEvent('error'));await assertion;const pending=api.operations.pendingCompanyFinance()[0];expect(pending.key).toBe('stable-key');expect(JSON.parse(String(pending.body['request'])).expectedAllocationHash).toBe('original-review');const found=firstValueFrom(api.reconcile(pending));const lookup=http.expectOne(r=>r.url.endsWith('/cheques/operations/stable-key'));lookup.flush(receipt);expect((await found).id).toBe(1);expect(api.operations.pendingCompanyFinance()).toEqual([]);http.verify();});
  it('rejects competing changed intent and retries the original body and key',async()=>{const{api,http}=setup();let result=firstValueFrom(api.record(draft,'stable-key'));let rejected=expect(result).rejects.toBeTruthy();http.expectOne(r=>r.url.endsWith('/cheques')).flush({},{status:503,statusText:'Unavailable'});await rejected;await expect(firstValueFrom(api.record({...draft,amount:50},'replacement-key'))).rejects.toBeTruthy();http.expectNone(r=>r.url.endsWith('/cheques'));result=firstValueFrom(api.record(draft,'replacement-key'));const request=http.expectOne(r=>r.url.endsWith('/cheques'));expect(request.request.body.idempotencyKey).toBe('stable-key');expect(request.request.body.amount).toBe(100);request.flush(receipt);await result;expect(api.operations.pendingCompanyFinance()).toEqual([]);http.verify();});
  it('treats an inconsistent successful receipt as unresolved and does not clear its identity',async()=>{const{api,http}=setup();const result=firstValueFrom(api.record(draft,'stable-key'));const rejected=expect(result).rejects.toBeTruthy();http.expectOne(r=>r.url.endsWith('/cheques')).flush({...receipt,amount:200});await rejected;expect(api.operations.pendingCompanyFinance()[0].key).toBe('stable-key');http.verify();});
});
