import { filterScope, lastResultPage } from '../../../shared/table-ui/filter-scope';
import { FilterPanelComponent } from '../../../shared/table-ui/filter-panel';
import { watchClinic } from '../../../core/services/live-refresh';
import { TableLoadingComponent } from '../../../shared/table-ui/table-ui';
import { ActionButtonDirective } from '../../../shared/action-ui/action-button';
import { TableEmptyComponent, TablePagerComponent, TablePresentationDirective } from '../../../shared/table-ui/table-ui';
import { PrintService } from '../../../shared/printing/print.service';
import { PrintButtonComponent } from '../../../shared/printing/print-button.component';
import { firstValueFrom as printValue } from 'rxjs';
import { Component, OnDestroy, OnInit, Output, EventEmitter, Input, computed, inject, signal, ElementRef, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { GroupedBillingService, BillingFilters, BillingPage, BillingPatient, BillingInvoice, BillingOptions } from '../../../core/services/grouped-billing.service';
import { ReceptionistLocale } from '../../../shared/receptionist-locale';
import { ReceptionContracts } from '../../../core/services/reception-contracts';
import { AuthService } from '../../../core/services/auth';
import { apiError } from '../../../core/services/reception-api';
import { billingArabic } from './billing-text';

@Component({ selector: 'app-grouped-billing', standalone: true, imports: [FilterPanelComponent, TableLoadingComponent, ActionButtonDirective, TableEmptyComponent, TablePagerComponent, TablePresentationDirective, CommonModule, FormsModule, PrintButtonComponent], templateUrl: './grouped-billing.html', styleUrls: ['./grouped-billing.css', './grouped-billing-filters.css', './grouped-billing-table.css', './grouped-billing-responsive.css', './grouped-billing-dialog.css'] })
export class GroupedBillingComponent implements OnInit, OnDestroy {
  readonly printer = inject(PrintService);
  readonly preparePrint = async () => {
    const filters=structuredClone(this.applied), kind=this.exportKind;
    this.printer.limit(kind==='patients'?(this.result()?.matchingPatients??0):(this.result()?.matchingInvoices??0));
    const scope=[this.t('Date basis')+': '+this.t(filters.dateBasis),...this.chips.map(c=>c.key==='clinicianId'?this.t('Actual treating clinician')+': '+(this.options().clinicians.find(x=>x.id===c.value)?.name ?? this.t('Unavailable')):c.label)];
    return this.printer.csv(await printValue(this.api.export(filters,kind)),this.t(kind==='patients'?'Patient summaries':'Invoice detail'),scope);
  };
  readonly api = inject(GroupedBillingService); readonly locale = new ReceptionistLocale();
  readonly contracts = inject(ReceptionContracts); private readonly auth = inject(AuthService, { optional: true });
  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly route = inject(ActivatedRoute, { optional: true }); private readonly router = inject(Router, { optional: true });
  @Input() collectionLocked = false;
  @Output() invoiceAction = new EventEmitter<{id: number; collect: boolean}>();
  @Output() profile = new EventEmitter<number>();
  readonly result = signal<BillingPage<BillingPatient> | null>(null); readonly error = signal(''); readonly loading = signal(false);
  readonly options = signal<BillingOptions>({ companies: [], plans: [], clinicians: [] }); readonly optionsError = signal('');
  readonly expansions = signal<Record<number, { loading: boolean; error: string; data?: BillingPage<BillingInvoice> }>>({});
  readonly invoiceDialog = viewChild<ElementRef<HTMLDialogElement>>('invoiceDialog');
  readonly selectedPatientId = signal<number | null>(null);
  readonly selectedPatient = computed(() => this.result()?.items.find(patient => patient.patientId === this.selectedPatientId()) ?? null);
  private requests = new Map<number, Subscription>(); private request?: Subscription; private optionRequest?: Subscription; private routeRequest?: Subscription; private exportRequest?: Subscription;
  private resultScope = ''; private routeScope = ''; private previousDataScope=''; private routePage=1; private correctedPage='';
  private defaults(): BillingFilters { return {dateBasis:'Invoice',companyIds:[],search:'',funding:'',patientStatus:'',type:'',pricingMode:'',status:'',appointmentStatus:'',sessionStatus:'',planId:'',clinicianId:'',method:'',claimStatus:''}; }
  draft: BillingFilters = this.defaults(); applied: BillingFilters = { ...this.draft }; page = 1; advanced = false; filtersOpen = false; exporting = false; exportKind = 'patients';
  private readonly backgroundLoading = signal(false);
  private readonly liveQueries = watchClinic(['billing', 'insuranceFinance', 'appointments', 'sessions', 'patients', 'companies', 'booking'],
    () => this.refresh(), { busy: computed(() => this.loading() || this.backgroundLoading()), reads: [/^billing\/patients$/i] });
  private readonly liveOptions = watchClinic(['companies', 'staff', 'booking'], () => this.loadOptions());
  get finance() { return ['Ceo', 'Admin', 'Owner', 'SuperAdmin'].some(role=>this.auth?.hasRole(role)); }
  get mobile() { return typeof window !== 'undefined' && window.innerWidth<=600; }
  toggleAdvanced() { this.advanced=!this.advanced; }
  closeAdvanced() { this.advanced=false;this.element.nativeElement.querySelector<HTMLButtonElement>('.ui-filter-toggle')?.focus(); }
  filterKeys(event:KeyboardEvent) { if(event.key==='Escape'){event.preventDefault();this.closeAdvanced();} }
  get advancedCount() { return this.chips.filter(chip=>!['search','funding'].includes(chip.key)).length; }
  t(text: string): string { const english: Record<string,string>={SelfPay:'Self-pay',PerSession:'Per session',Unpaid:'Outstanding',Partial:'Partially paid',Settled:'Patient share settled',NonCollectible:'Non-collectible',Invoice:'Invoice date',Service:'Service delivery date',Collection:'Collection date'};return this.locale.language === 'ar-EG' ? billingArabic[text] ?? this.locale.label(text) : english[text] ?? text; }
  companyLabel(companies:string[]) { const known=companies.filter(name=>name!=='Historical company unavailable');return known.length>1?this.t('Multiple companies'):known[0] || this.t('Historical company unavailable'); }
  get selectedCompanies() { return this.options().companies.filter(company=>this.draft.companyIds?.includes(+company.id)).map(c=>c.name).join(', ') || this.t('All'); }
  setCompany(id:number,event:Event) { const selected=(event.target as HTMLInputElement).checked;this.draft.companyIds=selected?[...(this.draft.companyIds ?? []),id]:(this.draft.companyIds ?? []).filter(value=>value!==id); }
  money(amount: number) { return this.locale.money(amount); }
  initials(name: string) { return name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase(); }
  enumOptions(kind: 'invoiceType'|'invoiceStatus'|'appointmentStatus'|'sessionStatus'|'paymentMethod') { return Object.entries(this.contracts.enums[kind] ?? {}).filter(([name])=>kind!=='paymentMethod'||name!=='Insurance'); }
  ngOnInit() {
    this.loadOptions();
    if(this.route) this.routeRequest=this.route.queryParamMap.subscribe(params=>{
      const filters: BillingFilters={...this.defaults(),dateBasis:params.get('dateBasis') || 'Invoice',companyIds:params.getAll('companyIds').map(Number)};
      for(const key of ['search','funding','from','to','patientStatus','type','pricingMode','status','appointmentStatus','sessionStatus','planId','clinicianId','method','claimStatus'] as const) { const value=params.get(key); if(value) filters[key]=value; }
      const scope=filterScope(filters), nextPage=Math.max(1,Number(params.get('page'))||1);
      const reset=scope!==this.routeScope || nextPage!==this.routePage;
      if(scope!==this.routeScope)this.draft=structuredClone(filters);
      this.routeScope=scope;this.routePage=nextPage;this.applied=filters;this.page=nextPage;this.refresh(reset,scope===this.previousDataScope);this.previousDataScope=scope;
    }); else this.refresh();
  }
  ngOnDestroy() { this.closeInvoices();this.request?.unsubscribe();this.optionRequest?.unsubscribe();this.routeRequest?.unsubscribe();this.exportRequest?.unsubscribe();for(const request of this.requests.values()) request.unsubscribe(); }
  loadOptions() { this.optionRequest?.unsubscribe();this.optionsError.set('');this.optionRequest=this.api.options().subscribe({next:options=>this.options.set(options),error:e=>this.optionsError.set(apiError(e))}); }
  apply() { if(this.loading() && filterScope(this.draft)===filterScope(this.applied))return; if(this.draft.from && this.draft.to && this.draft.from>this.draft.to) {this.error.set(this.t('From')+' ≤ '+this.t('To'));return;} this.applied=structuredClone(this.draft);this.page=1;this.closeAdvanced();this.element.nativeElement.querySelectorAll<HTMLDetailsElement>('.company-picker details').forEach(el=>el.open=false);this.navigate(); }
  clear() { this.draft=this.defaults();this.apply(); }
  navigate() { if(this.router && this.route) void this.router.navigate([], {relativeTo:this.route,queryParams:{...this.applied,page:this.page},replaceUrl:true});else this.refresh(true,this.resultScope===filterScope(this.applied)); }
  refresh(reset=false,keepData=false) {
    const background=!reset && !!this.result();
    this.request?.unsubscribe();for(const request of this.requests.values()) request.unsubscribe();this.requests.clear();
    if(reset){this.closeInvoices();this.expansions.set({});if(!keepData)this.result.set(null);}
    this.loading.set(!background);this.backgroundLoading.set(background);this.error.set('');
    const done=()=>{this.loading.set(false);this.backgroundLoading.set(false);};
    this.request=this.api.patients(this.applied,this.page).subscribe({next:data=>{
      const last=lastResultPage(data.matchingPatients,data.pageSize);
      if(this.page>last){const key=this.routeScope+':'+this.page+':'+data.matchingPatients;if(this.correctedPage!==key){this.correctedPage=key;done();this.page=last;this.navigate();return;}}
      this.resultScope=filterScope(this.applied);this.result.set(data);done();
      if(!reset){const patient=this.selectedPatientId();if(patient!==null){if(data.items.some(row=>row.patientId===patient))this.loadInvoices(patient,this.expansions()[patient]?.data?.page??1);else this.closeInvoices();}}
    },error:e=>{this.error.set(apiError(e));done();}});
  }
  turn(page: number) { if(this.loading())return; if(page===this.page){if(this.error())this.refresh();return;} this.page=page;this.navigate(); }
  openInvoices(patientId: number) {
    if (!this.result()?.items.some(patient => patient.patientId === patientId)) return;
    this.selectedPatientId.set(patientId);
    const dialog = this.invoiceDialog()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    const cached = this.expansions()[patientId];
    if (!cached || cached.error || cached.loading) this.loadInvoices(patientId, cached?.data?.page ?? 1);
  }
  closeInvoices() {
    const dialog = this.invoiceDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.selectedPatientId.set(null);
  }
  invoiceDialogClosed() {
    if (!this.invoiceDialog()?.nativeElement.open) this.selectedPatientId.set(null);
  }
  chooseInvoice(patientId: number) { this.openInvoices(patientId); }
  selectInvoice(invoice: BillingInvoice, collect: boolean) {
    if (collect && (this.collectionLocked || invoice.collectionBlockedReason)) return;
    this.closeInvoices();
    this.invoiceAction.emit({id: invoice.id, collect});
  }
  loadInvoices(patientId: number,page=1,recovered=false) {
    this.requests.get(patientId)?.unsubscribe();this.expansions.update(value=>({...value,[patientId]:{...value[patientId],loading:true,error:''}}));
    this.requests.set(patientId,this.api.invoices(patientId,this.applied,page).subscribe({next:data=>{const last=lastResultPage(data.matchingInvoices,data.pageSize);if(!recovered && page>last){this.loadInvoices(patientId,last,true);return;}this.expansions.update(value=>({...value,[patientId]:{loading:false,error:'',data}}));},error:e=>this.expansions.update(value=>({...value,[patientId]:{...value[patientId],loading:false,error:apiError(e)}}))}));
  }
  get chips() { return Object.entries(this.applied).filter(([key,value])=>(key!=='dateBasis' || value!=='Invoice') && value!=null && value!=='' && (!Array.isArray(value)||value.length)).flatMap(([key,value])=>Array.isArray(value)?value.map(id=>({key,value:id,label:this.t('Insurance companies')+': '+(this.options().companies.find(c=>Number(c.id)===id)?.name ?? id)})):[{key,value,label:this.chipLabel(key,String(value))}]); }
  private chipLabel(key:string,value:string) { const label:Record<string,string>={dateBasis:'Date basis',search:'Search name or phone',funding:'Funding',from:'From',to:'To',patientStatus:'Patient payment status',type:'Invoice type',pricingMode:'Pricing mode',status:'Invoice status',appointmentStatus:'Appointment status',sessionStatus:'Session status',planId:'Treatment plan',clinicianId:'Actual treating clinician',method:'Collection method',claimStatus:'Claim status'};
    const enums: Record<string,'invoiceType'|'invoiceStatus'|'appointmentStatus'|'sessionStatus'|'paymentMethod'>={type:'invoiceType',status:'invoiceStatus',appointmentStatus:'appointmentStatus',sessionStatus:'sessionStatus',method:'paymentMethod'};
    return this.t(label[key] ?? key)+': '+this.t(enums[key]?this.contracts.label(enums[key],value):value); }
  remove(key:string,value:unknown) { this.draft=structuredClone(this.applied);if(key==='dateBasis')this.draft.dateBasis='Invoice';else if(key==='companyIds')this.draft.companyIds=this.draft.companyIds?.filter(id=>id!==value);else delete (this.draft as unknown as Record<string,unknown>)[key];this.apply(); }
  export() { if(this.exporting)return;this.exporting=true;this.error.set('');this.exportRequest=this.api.export(this.applied,this.exportKind).subscribe({next:blob=>{const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`billing-${this.exportKind}.csv`;link.click();URL.revokeObjectURL(url);this.exporting=false;},error:e=>{this.error.set(apiError(e));this.exporting=false;}}); }
}
