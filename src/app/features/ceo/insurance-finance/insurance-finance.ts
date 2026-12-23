import { filterScope, lastResultPage } from '../../../shared/table-ui/filter-scope';
import { FilterPanelComponent } from '../../../shared/table-ui/filter-panel';
import { watchClinic } from '../../../core/services/live-refresh';
import { TranslateModule } from '@ngx-translate/core';
import { TableLoadingComponent } from '../../../shared/table-ui/table-ui';
import { ActionButtonDirective } from '../../../shared/action-ui/action-button';
import { TableEmptyComponent, TablePagerComponent, TablePresentationDirective, TableRegionDirective } from '../../../shared/table-ui/table-ui';
import { PrintService } from '../../../shared/printing/print.service';
import { PrintButtonComponent } from '../../../shared/printing/print-button.component';
import { firstValueFrom as printValue } from 'rxjs';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, firstValueFrom, forkJoin } from 'rxjs';
import { InsuranceFinanceService, InsuranceFilters, CompanyPage, MonthAccount, InsurerPatient, InsurerSession, InsurerSessionPage, ChequeDraft, ChequePreview, ChequeReceipt, ReceiptHistory } from '../../../core/services/insurance-finance.service';
import { FinancialIntent } from '../../../core/services/course-finance.service';
import { GroupedBillingService, BillingOptions, BillingInvoice } from '../../../core/services/grouped-billing.service';
import { ReceptionContracts } from '../../../core/services/reception-contracts';
import { ReceptionistLocale } from '../../../shared/receptionist-locale';
import { billingArabic } from '../../receptionist/billing/billing-text';
import { insuranceArabic } from './insurance-text';

@Component({selector:'app-insurance-finance',standalone:true,imports: [TranslateModule, FilterPanelComponent, TableLoadingComponent, ActionButtonDirective, TableEmptyComponent, TablePagerComponent, TablePresentationDirective, TableRegionDirective, CommonModule,FormsModule,RouterLink,PrintButtonComponent],templateUrl:'./insurance-finance.html',styleUrls:['./insurance-finance.css','./insurance-finance-tables.css','./insurance-finance-dialogs.css','./insurance-finance-responsive.css','./insurance-finance-mobile.css','../workspace/company-lists.css','../workspace/ceo-tables.css']})
export class InsuranceFinanceComponent implements OnInit,OnDestroy {
  readonly printer=inject(PrintService);
  readonly prepareInvoicePrint=async()=>{
    const selected=this.details;if(!selected)throw new Error('Invoice unavailable');
    const invoice=await printValue(this.grouped.context(selected.id));
    if(invoice.id!==selected.id||invoice.patientId!==selected.patientId)throw new Error('Invoice changed');
    const a=invoice.amounts;
    return {title:this.t('Invoice details'),subtitle:invoice.reference+' · '+invoice.patientName,scope:[this.printer.t('Service period')+': '+this.date(invoice.deliveredAt,true),'EGP · Africa/Cairo'],sections:[
      {title:this.t('Invoice details'),fields:[[this.t('Company'),invoice.company],[this.t('Actual treating clinician'),invoice.clinicianName],[this.t('Pricing mode'),this.t(invoice.pricingMode)],[this.t('Invoice status'),this.contracts.label('invoiceStatus',invoice.status)]] as [string,string|null][]},
      {title:this.printer.t('Patient financial summary'),fields:[[this.printer.t('Patient amount'),this.money(a.patientLiability)],[this.printer.t('Patient paid'),this.money(a.patientReceipts)],[this.printer.t('Patient balance'),this.money(a.patientRemaining)]] as [string,string][]},
      {title:this.t('Insurer share'),fields:[[this.t('Planned insurer liability'),this.money(a.insurerPlanned)],[this.t('Earned insurer liability'),this.money(a.insurerEarned)],[this.t('Actual insurer receipts'),this.money(a.insurerReceipts)],[this.t('Remaining insurer balance'),this.money(a.insurerEarnedOutstanding)]] as [string,string][]}
    ]};
  };
  readonly prepareStatementPrint=async()=>{
    const account=this.account();if(!account)throw new Error('Account unavailable');
    this.printer.limit(account.matchingInvoices);
    const scope={...this.applied,serviceMonth:account.serviceMonth};
    const [rows,fresh]=await Promise.all([printValue(this.api.statementData(account.companyId,scope)),printValue(this.api.account(account.companyId,scope))]);
    this.printer.limit(rows.length);
    const sum=(pick:(row:InsurerSession)=>number)=>rows.reduce((n,r)=>n+pick(r),0);
    if(rows.length!==fresh.matchingInvoices || Math.abs(sum(r=>r.invoice.amounts.insurerEarned)-fresh.totals.earned)>.01 || Math.abs(sum(r=>r.invoice.amounts.insurerReceipts)-fresh.totals.receipts)>.01 || Math.abs(sum(r=>r.invoice.amounts.insurerEarnedOutstanding)-fresh.totals.remaining)>.01)throw new Error('Statement changed; retry');
    return {title:this.t('Monthly statement'),subtitle:account.company,scope:[this.printer.t('Service period')+': '+account.serviceMonth,this.printer.t('Lifetime insurer receipts against the selected services. Receipt-date filters apply only to receipt history.'),...this.chips.map(c=>c.key==='clinicianId'?this.t('Actual treating clinician')+': '+(this.options().clinicians.find(x=>x.id===this.applied.clinicianId)?.name ?? this.t('Unavailable')):c.label),'EGP · Africa/Cairo'],landscape:true,sections:[
      {title:this.t('Delivered sessions'),columns:['Patient','Service date','Invoice','Claim reference','Insurer share','Actual insurer receipts','Remaining insurer balance'].map(s=>this.t(s)),rows:rows.map(r=>[r.invoice.patientName,this.date(r.invoice.deliveredAt),r.invoice.reference,r.claimReference ?? this.t('Unsubmitted'),this.money(r.invoice.amounts.insurerEarned),this.money(r.invoice.amounts.insurerReceipts),this.money(r.invoice.amounts.insurerEarnedOutstanding)]),totals:[[this.t('Earned insurer liability'),this.money(fresh.totals.earned)],[this.t('Actual insurer receipts'),this.money(fresh.totals.receipts)],[this.t('Remaining insurer balance'),this.money(fresh.totals.remaining)]] as [string,string][]}
    ]};
  };
  readonly MathCeil=(value:number)=>Math.max(1,Math.ceil(value));
  chipsText(){return this.chips.map(chip=>chip.label).join(' / ');}
  private readonly cdr=inject(ChangeDetectorRef);readonly api=inject(InsuranceFinanceService);private readonly grouped=inject(GroupedBillingService);readonly contracts=inject(ReceptionContracts);
  readonly locale=new ReceptionistLocale();private readonly route=inject(ActivatedRoute);private readonly router=inject(Router);private readonly element:ElementRef<HTMLElement>=inject(ElementRef);
  readonly companies=signal<CompanyPage|null>(null);readonly account=signal<MonthAccount|null>(null);readonly history=signal<ReceiptHistory|null>(null);
  readonly loading=signal(false);readonly error=signal('');readonly historyError=signal('');readonly historyLoading=signal(false);
  readonly options=signal<BillingOptions>({companies:[],plans:[],clinicians:[]});readonly optionsError=signal('');
  readonly expansions=signal<Record<number,{loading:boolean;error:string;data?:InsurerSessionPage}>>({});expanded=new Set<number>();
  private routeScope='';private routePage=1;private routeHistory=1;private routeHistorySize=20;historySize=20;private sessionSizes=new Map<number,number>();dialogPage=1;dialogSize=10;private correctedPage='';
  draft:InsuranceFilters={};applied:InsuranceFilters={};page=1;historyPage=1;filtersOpen=false;
  sessionPatient:InsurerPatient|null=null;
  dialog:'sessions'|'cheque'|'claims'|'receipt'|'statement'|'details'|null=null;dialogError='';dialogLoading=false;saving=false;previewLoading=false;preview:ChequePreview|null=null;
  cheque:ChequeDraft={companyId:0,serviceMonths:[],claimIds:[],chequeNumber:'',bankName:'',amount:0,receivedOn:this.today()};operationKey='';
  candidates:InsurerSession[]=[];selectedInvoices=new Set<number>();claimReference='';receipt:ChequeReceipt|null=null;details:BillingInvoice|null=null;claimDetails:InsurerSession|null=null;statementRows:InsurerSession[]=[];statementTime='';
  duplicateReceiptId=0;readonly recoveryBusy=signal(false);readonly recoveryMessage=signal('');retryAllowed=new Set<string>();
  private readonly subscriptions=new Subscription();private summaryRequest?:Subscription;private historyRequest?:Subscription;private previewRequest?:Subscription;private selectionRequest?:Subscription;
  private requests=new Map<number,Subscription>();private focusBefore:HTMLElement|null=null;private selectionGeneration=0;private reviewedDraft:ChequeDraft|null=null;
  readonly financeChanged = watchClinic(['insuranceFinance', 'billing', 'sessions', 'appointments', 'companies', 'patients'],
    () => this.refresh(), {
      busy: computed(() => this.loading() || this.historyLoading()),
      notice: () => this.dialog === 'cheque' || this.dialog === 'claims',
      reads: () => this.companyId != null
        ? [new RegExp(`^finance/insurance/companies/${this.companyId}/account$`, 'i'), /^finance\/insurance\/receipts$/i]
        : [/^finance\/insurance\/companies$/i],
    });
  private readonly liveOptions = watchClinic(['companies', 'staff', 'booking'], () => this.loadOptions());
  get companyId(){return this.applied.companyId;}
  get totals(){return this.account()?.totals ?? this.companies()?.totals;}
  get canRecordCheque(){const a=this.account();return !!a && a.companyId>0 && a.totals.remaining>0 && a.totals.submitted>a.totals.receipts;}
  get pending(){return this.api.operations.pendingCompanyFinance();}
  get legacyPending(){return this.api.operations.pendingInsurance();}
  get locked(){return this.saving || this.recoveryBusy() || this.pending.length>0 || this.legacyPending.length>0;}
  get chips(){return Object.entries(this.applied).filter(([key,value])=>key!=='companyId' && key!=='pageSize' && (key!=='serviceMonth' || this.companyId==null) && value!=='' && value!=null).map(([key,value])=>({key,label:this.t(this.filterLabel(key))+': '+this.t(String(value))}));}
  t(value:string){return this.locale.language==='ar-EG'?insuranceArabic[value] ?? billingArabic[value] ?? this.locale.label(value):value;}
  money(value:number){return this.locale.money(value);}
  initials(name:string){return name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();}
  month(value:string){return new Date(value+'-15T12:00:00Z').toLocaleDateString(this.locale.language,{month:'long',year:'numeric',timeZone:'Africa/Cairo'});}
  today(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(type=>parts.find(p=>p.type===type)?.value).join('-');}
  date(value:string|null,withTime=false){return this.locale.date(value,withTime);}
  filterLabel(key:string){const labels:Record<string,string>={serviceMonth:'Service month',companySearch:'Company search',search:'Patient search',paymentState:'Payment state',claimReference:'Claim reference',claimStatus:'Claim status',from:'Receipt from',to:'Receipt to',type:'Invoice type',status:'Invoice status',pricingMode:'Pricing mode',planId:'Treatment plan',clinicianId:'Actual treating clinician',appointmentStatus:'Appointment status',sessionStatus:'Session status'};return labels[key] ?? key;}
  enumOptions(kind:'invoiceType'|'invoiceStatus'|'appointmentStatus'|'sessionStatus'){return Object.entries(this.contracts.enums[kind] ?? {});}
  ngOnInit(){this.loadOptions();let linkedReceipt=0;this.subscriptions.add(this.route.queryParamMap.subscribe(params=>{
    const q:InsuranceFilters={};for(const key of ['pageSize','companyId','serviceMonth','companySearch','search','paymentState','claimReference','claimStatus','from','to','type','status','pricingMode','planId','clinicianId','appointmentStatus','sessionStatus']){const value=params.get(key);if(value!=null && value!=='')(q as Record<string,unknown>)[key]=['companyId','pageSize'].includes(key)?Number(value):value;}
    const scope=filterScope(q),nextPage=Math.max(1,Number(params.get('page'))||1),nextHistory=Math.max(1,Number(params.get('historyPage'))||1),nextHistorySize=Math.max(1,Math.min(100,Number(params.get('historyPageSize'))||20));
    const scopeChanged=scope!==this.routeScope,pageChanged=nextPage!==this.routePage,historyChanged=nextHistory!==this.routeHistory || nextHistorySize!==this.routeHistorySize;
    if(scopeChanged)this.draft={companySearch:'',search:'',paymentState:'',claimReference:'',claimStatus:'',from:'',to:'',type:'',status:'',pricingMode:'',planId:'',clinicianId:'',appointmentStatus:'',sessionStatus:'',...structuredClone(q)};
    this.routeScope=scope;this.routePage=nextPage;this.routeHistory=nextHistory;this.routeHistorySize=nextHistorySize;this.historySize=nextHistorySize;this.applied=q;this.page=nextPage;this.historyPage=nextHistory;
    if(!scopeChanged && !pageChanged && historyChanged && this.account())this.loadHistory();
    else this.refresh(scopeChanged || pageChanged,!scopeChanged);
    const receipt = Number(params.get('receiptId'));
    if(Number.isInteger(receipt) && receipt>0 && receipt<=2147483647 && receipt!==linkedReceipt)this.openReceipt(receipt);
    linkedReceipt=receipt;
  }));}

  ngOnDestroy(){this.subscriptions.unsubscribe();this.summaryRequest?.unsubscribe();this.historyRequest?.unsubscribe();this.previewRequest?.unsubscribe();this.selectionRequest?.unsubscribe();for(const request of this.requests.values())request.unsubscribe();}
  loadOptions(){this.optionsError.set('');this.subscriptions.add(this.grouped.options().subscribe({next:value=>this.options.set(value),error:e=>this.optionsError.set(this.message(e))}));}
  message(e:unknown){if(e instanceof HttpErrorResponse)return e.error?.detail || (e.status===403?this.t('Finance access required'):this.t('Request failed. Retry the saved scope.'));return e instanceof Error?e.message:this.t('Request failed. Retry the saved scope.');}
  apply(){if(this.loading())return;if(this.draft.from && this.draft.to && this.draft.from>this.draft.to){this.error.set(this.t('Choose an ordered receipt date range.'));return;}this.applied=structuredClone(this.draft);this.page=1;this.historyPage=1;this.closeFilters();this.navigate();}
  clear(){this.draft={companyId:this.companyId,serviceMonth:this.account()?.serviceMonth ?? this.applied.serviceMonth};this.apply();}
  remove(key:string){this.draft=structuredClone(this.applied);delete (this.draft as Record<string,unknown>)[key];this.apply();}
  navigate(){void this.router.navigate([],{relativeTo:this.route,queryParams:{...this.applied,page:this.page,historyPage:this.historyPage,historyPageSize:this.historySize},replaceUrl:true});}
  openAccount(id:number){this.applied={...this.applied,companyId:id};delete this.applied.companySearch;delete this.applied.serviceMonth;this.page=1;this.historyPage=1;this.navigate();}
  overview(){this.applied={};this.page=1;this.historyPage=1;this.navigate();}
  changeMonth(value:string){this.draft={...this.applied,serviceMonth:value};this.apply();}
  stepMonth(step:number){const current=this.account()?.serviceMonth;if(!current)return;const date=new Date(current+'-15T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+step);this.changeMonth(date.toISOString().slice(0,7));}
  turn(page:number){if(this.loading())return;if(page===this.page){if(this.error())this.refresh();return;}void this.router.navigate([],{relativeTo:this.route,queryParams:{...this.applied,page,historyPage:this.historyPage,historyPageSize:this.historySize},replaceUrl:true});}
  refresh(reset=false,keepData=false){
    const preserveHistory=reset && keepData;
    const month=!reset?this.account()?.serviceMonth:undefined;
    const filters=month?{...this.applied,serviceMonth:month}:this.applied;
    this.summaryRequest?.unsubscribe();if(!preserveHistory){this.historyRequest?.unsubscribe();this.historyLoading.set(false);}for(const request of this.requests.values())request.unsubscribe();this.requests.clear();
    if(reset){if(this.sessionPatient)this.closeDialog();if(!preserveHistory)this.history.set(null);this.expanded.clear();this.expansions.set({});if(!keepData){this.account.set(null);this.companies.set(null);}}
    this.error.set('');this.loading.set(true);
    const recover=(total:number,size:number)=>{const last=lastResultPage(total,size);if(this.page<=last)return false;const key=this.routeScope+':'+this.page+':'+total;if(this.correctedPage===key)return false;this.correctedPage=key;this.loading.set(false);this.page=last;this.navigate();return true;};
    if(this.companyId!=null)this.summaryRequest=this.api.account(this.companyId,filters,this.page).subscribe({next:value=>{
      if(recover(value.matchingPatients,value.pageSize))return;
      this.account.set(value);this.loading.set(false);if(!preserveHistory || (!this.history() && !this.historyLoading()))this.loadHistory();
      if(!reset){for(const patient of [...this.expanded]){const updated=value.patients.find(row=>row.patientId===patient);if(updated){if(this.sessionPatient?.patientId===patient)this.sessionPatient=updated;this.loadSessions(patient,this.expansions()[patient]?.data?.page??1);}else if(this.sessionPatient?.patientId===patient)this.closeDialog();else this.expanded.delete(patient);}}
    },error:e=>{this.error.set(this.message(e));this.loading.set(false);}});
    else this.summaryRequest=this.api.companies(filters,this.page).subscribe({next:value=>{if(recover(value.matchingCompanies,value.pageSize))return;this.companies.set(value);this.loading.set(false);},error:e=>{this.error.set(this.message(e));this.loading.set(false);}});
  }
  loadHistory(page=this.historyPage,recovered=false){this.historyPage=page;this.historyRequest?.unsubscribe();this.historyLoading.set(true);this.historyError.set('');const account=this.account();if(!account)return;this.historyRequest=this.api.history({...this.applied,serviceMonth:account.serviceMonth},page,this.historySize).subscribe({next:value=>{const last=lastResultPage(value.matchingReceipts,value.pageSize);if(!recovered && page>last){this.loadHistory(last,true);return;}this.history.set(value);this.historyLoading.set(false);},error:e=>{this.historyError.set(this.message(e));this.historyLoading.set(false);}});}
  openSessions(patient:InsurerPatient){
    if(!this.account() || this.saving || this.recoveryBusy())return;
    this.sessionPatient=patient;this.expanded.clear();this.expanded.add(patient.patientId);
    this.show('sessions');this.dialogLoading=false;
    this.loadSessions(patient.patientId,this.expansions()[patient.patientId]?.data?.page??1);
  }
  backToSessions(){if(!this.sessionPatient)return;this.show('sessions');this.dialogLoading=false;}
  loadSessions(patient:number,page=1,recovered=false){this.requests.get(patient)?.unsubscribe();this.expansions.update(value=>({...value,[patient]:{...value[patient],loading:true,error:''}}));this.requests.set(patient,this.api.sessions(this.companyId!,patient,{...this.applied,serviceMonth:this.account()!.serviceMonth},page,this.sessionSizes.get(patient) ?? 10).subscribe({next:data=>{const last=lastResultPage(data.matchingInvoices,data.pageSize);if(!recovered && page>last){this.loadSessions(patient,last,true);return;}this.expansions.update(value=>({...value,[patient]:{loading:false,error:'',data}}));},error:e=>this.expansions.update(value=>({...value,[patient]:{...value[patient],loading:false,error:this.message(e)}}))}));}
  resize(size:number){if(this.loading())return;this.applied={...this.applied,pageSize:size};this.page=1;this.navigate();}
  resizeHistory(size:number){if(this.historyLoading())return;this.historySize=size;this.historyPage=1;this.navigate();}
  resizeSessions(patient:number,size:number){this.sessionSizes.set(patient,size);this.loadSessions(patient,1);}
  resizeDialog(size:number){this.dialogSize=size;this.dialogPage=1;}
  get advancedCount(){return this.chips.filter(chip=>!['companySearch',...(this.companyId!=null?['search']:[])].includes(chip.key)).length;}
  toggleFilters(){this.filtersOpen=!this.filtersOpen;}
  closeFilters(){this.filtersOpen=false;this.element.nativeElement.querySelector<HTMLElement>('.ui-filter-toggle')?.focus();}
  turnHistory(page:number){if(this.historyLoading())return;if(page===this.historyPage){if(this.historyError())this.loadHistory();return;}void this.router.navigate([],{relativeTo:this.route,queryParams:{...this.applied,page:this.page,historyPage:page,historyPageSize:this.historySize},replaceUrl:true});}
  dialogKeys(event:KeyboardEvent,id:string){
    if(event.key==='Escape'){event.preventDefault();if(id==='insurance-filters')this.closeFilters();else this.closeDialog();return;}
    const panel=this.element.nativeElement.querySelector<HTMLDialogElement>('#'+id);if(event.key!=='Tab' || !panel?.matches(':modal'))return;
    const controls=Array.from(panel.querySelectorAll<HTMLElement>('button,input,select,textarea,summary,a[href]')).filter(control=>!control.matches(':disabled') && control.getClientRects().length>0);
    const first=controls[0],last=controls.at(-1);if(!first){event.preventDefault();return;}
    if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
  }
  private show(kind:NonNullable<typeof this.dialog>){this.financeChanged.set(false);if(!this.dialog)this.focusBefore=document.activeElement as HTMLElement;this.dialog=kind;this.dialogPage=1;this.dialogError='';this.duplicateReceiptId=0;setTimeout(()=>{if(this.dialog!==kind)return;const panel=this.element.nativeElement.querySelector<HTMLDialogElement>('#finance-dialog');if(!panel)return;if(!panel.open)panel.showModal();else panel.querySelector<HTMLButtonElement>('header button')?.focus();});}
  closeDialog(){if(this.saving || this.recoveryBusy())return;this.selectionGeneration++;this.selectionRequest?.unsubscribe();this.previewRequest?.unsubscribe();if(this.sessionPatient){const patient=this.sessionPatient.patientId;this.requests.get(patient)?.unsubscribe();this.requests.delete(patient);this.expanded.delete(patient);this.expansions.update(value=>({...value,[patient]:{...value[patient],loading:false}}));this.sessionPatient=null;}this.element.nativeElement.querySelector<HTMLDialogElement>('#finance-dialog')?.close();this.dialog=null;this.focusBefore?.focus();}
  sessionsBackdrop(event:MouseEvent){if(this.dialog!=='sessions')return;const panel=event.currentTarget as HTMLDialogElement,bounds=panel.getBoundingClientRect();if(event.target===panel && (event.clientX<bounds.left || event.clientX>bounds.right || event.clientY<bounds.top || event.clientY>bounds.bottom))this.closeDialog();}
  cancelDialog(event:Event){event.preventDefault();this.closeDialog();}
  openClaims(){if(this.locked)return;this.selectedInvoices.clear();this.claimReference='';this.operationKey=crypto.randomUUID();this.show('claims');this.dialogLoading=true;const generation=++this.selectionGeneration;this.selectionRequest?.unsubscribe();this.selectionRequest=this.api.selection(this.companyId!,{...this.applied,serviceMonth:this.account()!.serviceMonth}).subscribe({next:rows=>{if(generation!==this.selectionGeneration)return;this.candidates=rows;this.selectedInvoices=new Set(rows.filter(row=>row.canSubmitClaim).map(row=>row.invoice.id));this.dialogLoading=false;this.cdr.markForCheck();},error:e=>{if(generation!==this.selectionGeneration)return;this.dialogError=this.message(e);this.dialogLoading=false;this.cdr.markForCheck();}});}
  selectInvoice(id:number,event:Event){if((event.target as HTMLInputElement).checked)this.selectedInvoices.add(id);else this.selectedInvoices.delete(id);}
  async submitClaims(){if(this.locked || !this.selectedInvoices.size || !this.claimReference.trim())return;this.saving=true;this.dialogError='';try{await firstValueFrom(this.api.submit({companyId:this.companyId!,serviceMonth:this.account()!.serviceMonth,invoiceIds:[...this.selectedInvoices],reference:this.claimReference},this.operationKey));this.saving=false;this.closeDialog();this.refresh();}catch(e){this.dialogError=this.message(e);}finally{this.saving=false;this.cdr.markForCheck();}}
  openCheque(){if(this.locked || !this.canRecordCheque)return;this.cheque={companyId:this.companyId!,serviceMonths:[this.account()!.serviceMonth],claimIds:[],chequeNumber:'',bankName:'',amount:0,receivedOn:this.today()};this.operationKey=crypto.randomUUID();this.preview=null;this.show('cheque');this.loadCandidates();}
  loadCandidates(){this.invalidatePreview();const generation=++this.selectionGeneration;this.selectionRequest?.unsubscribe();this.dialogLoading=true;this.candidates=[];this.cheque.claimIds=[];this.selectionRequest=forkJoin(this.cheque.serviceMonths.map(serviceMonth=>this.api.selection(this.companyId!,{...this.applied,serviceMonth}))).subscribe({next:groups=>{if(generation!==this.selectionGeneration)return;this.candidates=groups.flat().filter(row=>row.claimId!=null && row.invoice.amounts.insurerEarnedOutstanding>0);this.dialogLoading=false;this.cdr.markForCheck();},error:e=>{this.dialogError=this.message(e);this.dialogLoading=false;this.cdr.markForCheck();}});}
  selectMonth(month:string,event:Event){this.cheque.serviceMonths=(event.target as HTMLInputElement).checked?[...this.cheque.serviceMonths,month]:this.cheque.serviceMonths.filter(value=>value!==month);if(this.cheque.serviceMonths.length)this.loadCandidates();else{this.candidates=[];this.invalidatePreview();}}
  selectClaim(id:number,event:Event){this.cheque.claimIds=(event.target as HTMLInputElement).checked?[...this.cheque.claimIds,id]:this.cheque.claimIds.filter(value=>value!==id);this.invalidatePreview();}
  invalidatePreview(){this.previewRequest?.unsubscribe();this.previewLoading=false;this.preview=null;this.reviewedDraft=null;this.dialogError='';this.duplicateReceiptId=0;this.cheque.expectedAllocationHash=null;}
  reviewCheque(){if(this.locked || this.previewLoading)return;this.dialogError='';this.previewLoading=true;const draft=structuredClone(this.cheque);if(!draft.claimIds.length)draft.claimIds=this.candidates.map(row=>row.claimId!);this.previewRequest=this.api.preview(draft,this.operationKey).subscribe({next:value=>{this.dialogPage=1;this.preview=value;this.cheque.expectedAllocationHash=value.hash;this.reviewedDraft={...draft,expectedAllocationHash:value.hash};this.previewLoading=false;this.cdr.markForCheck();},error:e=>{this.handleChequeError(e);this.previewLoading=false;this.cdr.markForCheck();}});}
  private handleChequeError(e:unknown){this.dialogError=this.message(e);if(e instanceof HttpErrorResponse)this.duplicateReceiptId=e.error?.details?.receiptId ?? 0;this.preview=null;}
  async recordCheque(){if(this.locked || !this.preview || !this.reviewedDraft)return;this.saving=true;this.dialogError='';try{const receipt=await firstValueFrom(this.api.record(structuredClone(this.reviewedDraft),this.operationKey));this.dialogPage=1;this.receipt=receipt;this.dialog='receipt';this.refresh();}catch(e){this.handleChequeError(e);}finally{this.saving=false;this.cdr.markForCheck();}}
  openReceipt(id:number){this.dialogPage=1;if(!this.dialog)this.show('receipt');else this.dialog='receipt';this.dialogLoading=true;this.dialogError='';this.receipt=null;const generation=++this.selectionGeneration;this.selectionRequest?.unsubscribe();this.selectionRequest=this.api.receipt(id).subscribe({next:receipt=>{if(generation!==this.selectionGeneration)return;this.receipt=receipt;this.dialogLoading=false;this.cdr.markForCheck();},error:e=>{if(generation!==this.selectionGeneration)return;this.dialogError=this.message(e);this.dialogLoading=false;this.cdr.markForCheck();}});}
  async reconcile(operation:FinancialIntent){if(this.recoveryBusy() || this.saving)return;this.recoveryBusy.set(true);this.recoveryMessage.set('');try{const value=await firstValueFrom(this.api.reconcile(operation));if('allocations' in value){this.receipt=value;if(!this.dialog)this.show('receipt');else this.dialog='receipt';}this.refresh();}catch(e){this.recoveryMessage.set(this.message(e));if(e instanceof HttpErrorResponse && e.status===404)this.retryAllowed.add(operation.key);}finally{this.recoveryBusy.set(false);}}
  async retry(operation:FinancialIntent){if(this.recoveryBusy() || !this.retryAllowed.has(operation.key))return;this.retryAllowed.delete(operation.key);this.recoveryBusy.set(true);try{const value=operation.scope.startsWith('cheque-')?await firstValueFrom(this.api.record(JSON.parse(String(operation.body['request'])),operation.key)):await firstValueFrom(this.api.submit(JSON.parse(String(operation.body['request'])),operation.key));if('allocations' in value){this.receipt=value;if(!this.dialog)this.show('receipt');else this.dialog='receipt';}this.refresh();}catch(e){this.recoveryMessage.set(this.message(e));}finally{this.recoveryBusy.set(false);}}
  viewDetails(row:InsurerSession){this.claimDetails=row;this.details=row.invoice;this.show('details');}
  openStatement(){this.show('statement');this.dialogLoading=true;this.statementRows=[];const generation=++this.selectionGeneration;this.selectionRequest?.unsubscribe();this.selectionRequest=this.api.statementData(this.companyId!,{...this.applied,serviceMonth:this.account()!.serviceMonth}).subscribe({next:rows=>{if(generation!==this.selectionGeneration)return;this.statementRows=rows;this.statementTime=new Date().toISOString();this.dialogLoading=false;this.cdr.markForCheck();},error:e=>{if(generation!==this.selectionGeneration)return;this.dialogError=this.message(e);this.dialogLoading=false;this.cdr.markForCheck();}});}
  async export(){this.dialogError='';try{const blob=await firstValueFrom(this.api.statement(this.companyId!,{...this.applied,serviceMonth:this.account()!.serviceMonth}));const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`insurance-${this.companyId}-${this.account()!.serviceMonth}.csv`;link.click();URL.revokeObjectURL(url);}catch(e){this.dialogError=this.message(e);}}

}
