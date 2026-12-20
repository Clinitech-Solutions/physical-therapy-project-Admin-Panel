import { filterScope, lastResultPage } from '../../../shared/table-ui/filter-scope';
import { FilterPanelComponent } from '../../../shared/table-ui/filter-panel';
import { ClinicResource, watchClinic } from '../../../core/services/live-refresh';
import { merge, Subject } from 'rxjs';
import { TableLoadingComponent } from '../../../shared/table-ui/table-ui';
import { ActionButtonDirective } from '../../../shared/action-ui/action-button';
import { TableEmptyComponent, TablePagerComponent, TablePresentationDirective, TableRegionDirective } from '../../../shared/table-ui/table-ui';
import { PrintService } from '../../../shared/printing/print.service';
import { PrintButtonComponent } from '../../../shared/printing/print-button.component';
import { firstValueFrom as printValue } from 'rxjs';
import { Component, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { catchError, of, switchMap, tap } from "rxjs";
import {
  CeoReport,
  CeoWorkspaceService,
  Filters,
  ReportRow,
} from "../../../core/services/ceo-workspace.service";
import { CeoLocale } from "../workspace/ceo-locale";

@Component({
  selector: "app-ceo-reports",
  standalone: true,
  imports: [FilterPanelComponent, TableLoadingComponent, ActionButtonDirective, TableEmptyComponent, TablePagerComponent, TablePresentationDirective, TableRegionDirective, FormsModule, RouterLink, PrintButtonComponent],
  templateUrl: "./reports.html",
  styleUrls: ["../workspace/workspace.css", "../workspace/ceo-tables.css"],
})
export class Reports {
  readonly printer = inject(PrintService);
  readonly preparePrint = async () => {
    const kind=this.kind, filters={...this.applied}, data=this.data();
    this.printer.limit(data?.total ?? 0);
    const scope=[this.printer.t(data?.dateBasis ?? ''),this.printer.t(data?.scope ?? ''),...this.chips.map(([k,v])=>this.label(k)+': '+(k==='clinicianId'?(this.options().clinicians.find(c=>c.id===v)?.name ?? this.t('Unavailable')):k==='companyId'?(this.options().companies.find(c=>c.id===Number(v))?.name ?? String(v)):this.t(String(v))))];
    return this.printer.csv(await printValue(this.api.export(kind,filters)),this.t(this.kinds.find(k=>k[0]===kind)?.[1] ?? 'Reports'),scope,kind);
  };
  readonly api = inject(CeoWorkspaceService);
  readonly locale = new CeoLocale();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly data = signal<CeoReport | null>(null);
  readonly loading = signal(false);
  readonly error = signal("");
  readonly exporting = signal(false);
  readonly options = signal<{
    companies: { id: number; name: string }[];
    clinicians: { id: string; name: string }[];
  }>({ companies: [], clinicians: [] });
  readonly optionsError = signal("");
  kinds = [
    ["patient-collections", "Patient collections"],
    ["insurer-collections", "Insurer collections"],
    ["patient-outstanding", "Patient outstanding"],
    ["insurer-receivables", "Earned insurer receivables"],
    ["activity", "Appointment activity"],
    ["workload", "Clinician workload"],
    ["statements", "Monthly insurer statements"],
  ];
  kind = "patient-collections";
  filtersOpen = false;
  private routeScope = '';
  private previousDataScope = '';
  private correctedPage = '';
  applied: Filters = {};
  draft: Filters = {};
  detail: ReportRow | null = null;
  private readonly reload = new Subject<void>();
  private readonly optionsRefresh = watchClinic(['companies', 'staff'], () => this.loadOptions());
  private readonly reportRefresh = watchClinic((): ClinicResource[] => {
    if (this.statement) return [];
    if (this.activity) return ['appointments', 'sessions', 'staff', 'rooms', 'absences', 'patients'];
    return ['billing', 'insuranceFinance', 'sessions', 'companies', 'patients'];
  }, () => this.retry(), { busy: this.loading });
  constructor() {
    this.loadOptions();
    merge(this.route.queryParamMap.pipe(tap(p => {
          this.kind = p.get("kind") ?? "patient-collections";
          this.applied = {};
          for (const k of p.keys) {
            const v = p.get(k);
            if (k !== "kind" && k !== "retry" && v) this.applied[k] = v;
          }
          if (!this.balance && !this.statement) {
            this.applied["to"] ??= this.locale.today();
            this.applied["from"] ??=
              String(this.applied["to"]).slice(0, 7) + "-01";
          }
          const scope = filterScope({kind:this.kind,...this.applied});
          if(scope!==this.routeScope) this.draft = { search:'',patientId:'',companyId:'',clinicianId:'',funding:'',status:'',method:'', ...this.applied };
          this.routeScope=scope;
          if(scope!==this.previousDataScope)this.data.set(null);
          this.previousDataScope=scope;
          this.detail = null;
        })), this.reload).pipe(
        tap(() => {
          this.error.set("");
          this.loading.set(!this.statement);
        }),
        switchMap(() =>
          this.statement
            ? of(null)
            : this.api.report(this.kind, this.applied).pipe(
                catchError((e) => {
                  this.error.set(
                    this.locale.failure(e, "Could not load data. Retry."),
                  );
                  return of(null);
                }),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((x) => {
        if(x && x.page>lastResultPage(x.total,x.pageSize)) {
          const correction=this.routeScope+':'+x.page+':'+x.total;
          if(this.correctedPage!==correction){this.correctedPage=correction;this.loading.set(false);this.navigate({page:lastResultPage(x.total,x.pageSize)});return;}
        }
        this.data.set(x);
        this.loading.set(false);
      });
  }
  t(s: string) {
    return this.locale.t(s);
  }
  get tableTitle() { return this.t(this.kinds.find(k=>k[0]===this.kind)?.[1] ?? 'Reports'); }
  get balance() {
    return (
      this.kind === "patient-outstanding" || this.kind === "insurer-receivables"
    );
  }
  get activity() {
    return this.kind === "activity" || this.kind === "workload";
  }
  get statement() {
    return this.kind === "statements";
  }
  loadOptions() {
    this.optionsError.set("");
    this.api
      .reportOptions()
      .subscribe({
        next: (x) => this.options.set(x),
        error: (e) =>
          this.optionsError.set(
            this.locale.failure(e, "Could not load data. Retry."),
          ),
      });
  }
  get chips() {
    return Object.entries(this.applied).filter(
      ([k, v]) => k !== "page" && k !== "pageSize" && v !== "" && v != null,
    );
  }
  get advancedCount() { return this.chips.filter(([key])=>!['from','to'].includes(key)).length; }
  label(k: string) {
    return this.t(
      (
        {
          from: "From",
          to: "To",
          search: "Search",
          patientId: "Patient ID",
          companyId: "Company ID",
          clinicianId: "Clinician ID",
          funding: "Funding",
          status: "Status",
          method: "Method",
        } as Record<string, string>
      )[k] ?? k,
    );
  }
  changeKind() {
    this.applied = {};
    this.draft = {};
    this.navigate();
  }
  navigate(extra: Filters = {}) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { kind: this.kind, ...this.applied, ...extra },
    });
  }
  retry() {
    this.reload.next();
  }
  apply() {
    if(this.loading()) return;
    if(this.draft['from'] && this.draft['to'] && String(this.draft['from'])>String(this.draft['to'])) { this.error.set(this.t('From')+' ≤ '+this.t('To')); return; }
    this.applied = { ...this.draft, page: 1 };
    this.filtersOpen = false;
    this.navigate();
  }
  clear() {
    this.draft = !this.balance && !this.statement ? {from:this.locale.today().slice(0,7)+'-01',to:this.locale.today()} : {};
    this.applied = {};
    this.navigate();
  }
  remove(key: string) {
    delete this.applied[key];
    this.navigate({ page: 1 });
  }
  resize(size: number) {
    if (!this.loading()) this.navigate({page: 1, pageSize: size});
  }
  page(step: number) {
    if(this.loading() || !step) return;
    this.navigate({ page: (this.data()?.page ?? 1) + step });
  }
  export() {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.error.set("");
    this.api.export(this.kind, this.applied).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "ceo-" + this.kind + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.exporting.set(false);
      },
      error: (e) => {
        this.error.set(this.locale.failure(e, "Could not load data. Retry."));
        this.exporting.set(false);
      },
    });
  }
  get pageCount() {
    return Math.max(
      1,
      Math.ceil((this.data()?.total ?? 0) / (this.data()?.pageSize ?? 20)),
    );
  }
}
