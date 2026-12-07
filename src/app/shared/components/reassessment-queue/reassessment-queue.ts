import { ReassessmentQueueState } from './reassessment-queue-state';
import { TableEmptyComponent } from '../../table-ui/table-ui';
import { TableLoadingComponent } from '../../table-ui/table-ui';
import { ActionButtonDirective } from '../../action-ui/action-button';
import {
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  model,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ReassessmentRequest } from "../../../core/models/doctor-workspace.model";
import { ClinicalLocale } from "../../clinical-locale";
import { PatientAvatar } from "../../../features/doctor/patient-avatar";

@Component({
  selector: "app-reassessment-queue",
  standalone: true,
  imports: [TableEmptyComponent, TableLoadingComponent, ActionButtonDirective, CommonModule, RouterLink, TranslateModule, PatientAvatar],
  template: `@if (!review()) {
      <section class="review-queue legacy-queue" [class.embedded]="embedded()">
        <header>
          @if (!embedded()) { <h2>
            {{ "DOCTOR.REASSESSMENT_QUEUE" | translate }}
            @if (hasLoaded() && !error()) {
              <span class="queue-count"
                >{{ pending() }}
                {{ "DOCTOR.PENDING_REVIEWS" | translate }}</span
              >
            }
          </h2> }
          <button appButton="secondary"
            type="button"
            class="btn btn-outline-secondary"
            [disabled]="loading()"
            (click)="load()"
          >
            {{ "DOCTOR.REFRESH" | translate }}
          </button>
        </header>
        @if (!embedded()) { <p>{{ "DOCTOR.REVIEW_NO_FINANCE" | translate }}</p> }
        <label class="history-toggle"
          ><input
            type="checkbox"
            [checked]="includeHistory()"
            (change)="includeHistory.set($any($event.target).checked)"
          />
          {{ "DOCTOR.INCLUDE_REVIEW_HISTORY" | translate }}</label
        >
        @if (loading() && !hasLoaded()) {
          <app-table-loading />
        }
        @if (error()) {
          <p role="alert">
            {{ error() }}
            <button appButton="secondary"
              type="button"
              class="btn btn-outline-secondary"
              (click)="retry()"
            >
              {{ "DOCTOR.RETRY" | translate }}
            </button>
          </p>
        }
        @if (rows().length || (!error() && (hasLoaded() || !loading()))) {
          @for (r of legacyVisible(); track r.id) {
            <article [attr.data-review-id]="r.id">
              <app-patient-avatar [name]="r.patientName" />
              <div class="request-context">
                <strong>{{ r.patientName }}</strong
                ><span class="request-status ui-badge" [attr.data-state]="r.state">{{
                  "DOCTOR.REVIEW_STATES." + r.state | translate
                }}</span>
                <p>
                  {{ "DOCTOR.REASONS." + r.reasonCategory | translate }} ·
                  {{ r.requestedBy }} · {{ locale.date(r.requestedAt, true) }}
                </p>
                <small
                  >{{
                    "DOCTOR.RECOMMENDATIONS." + r.recommendation | translate
                  }}
                  · {{ "DOCTOR.RECOMMENDATION_ONLY" | translate }}</small
                >
              </div>
              @if (review()) {
                <a
                  class="btn btn-primary"
                  routerLink="/senior/re-assessment-form"
                  [queryParams]="{ requestId: r.id }"
                  >{{
                    (r.state === "Completed"
                      ? "DOCTOR.VIEW_REVIEW_RESULT"
                      : "DOCTOR.OPEN_REVIEW"
                    ) | translate
                  }}</a
                >
              }
            </article>
          } @empty {
            <app-table-empty [compact]="true" [hint]="(includeHistory() ? 'DOCTOR.NO_REVIEWS' : 'DOCTOR.NO_PENDING_REVIEWS' ) | translate" />
          }
        }
      </section>
    } @else {
      <section
        class="review-queue"
        [class.embedded]="embedded()"
        [attr.aria-label]="'DOCTOR.REASSESSMENT_QUEUE' | translate"
      >
        @if (!embedded()) {
          <h2>{{ "DOCTOR.REASSESSMENT_QUEUE" | translate }}</h2>
        }
        <div class="queue-toolbar">
          <div
            class="queue-filters"
            role="group"
            [attr.aria-label]="'SENIOR_REVIEW.FILTER_LABEL' | translate"
          >
            @for (value of ["open", "history"]; track value) {
              <button appButton="secondary"
                type="button"
                [class.selected]="filter() === value"
                [attr.aria-pressed]="filter() === value"
                (click)="selectFilter(value === 'history' ? 'history' : 'open')"
              >
                {{
                  (value === "open"
                    ? "SENIOR_REVIEW.OPEN"
                    : "SENIOR_REVIEW.HISTORY"
                  ) | translate
                }}
              </button>
            }
          </div>
          <button appButton="secondary"
            type="button"
            class="btn btn-outline-secondary queue-refresh"
            [disabled]="loading()"
            (click)="load()"
            [attr.aria-label]="'SENIOR_REVIEW.REFRESH_REQUESTS' | translate"
          >
            <i class="bi bi-arrow-clockwise" aria-hidden="true"></i
            ><span>{{ "DOCTOR.REFRESH" | translate }}</span>
          </button>
        </div>
        @if (loading() && !hasLoaded()) {
          <p class="queue-state" role="status">
            {{ "DOCTOR.LOADING" | translate }}
          </p>
        }
        @if (error()) {
          <p class="queue-error" role="alert">
            {{ error() }} {{ "SENIOR_REVIEW.REFRESH_HELP" | translate }}
          </p>
        }
        @if (rows().length || (!error() && (hasLoaded() || !loading()))) {
          @for (r of visible(); track r.id) {
            <article class="request-row" [attr.data-review-id]="r.id">
              <app-patient-avatar [name]="r.patientName" />
              <div class="request-context">
                <div class="request-title">
                  <strong>{{ r.patientName }}</strong
                  ><span class="request-status ui-badge" [attr.data-state]="r.state">{{
                    "DOCTOR.REVIEW_STATES." + r.state | translate
                  }}</span>
                </div>
                <p>{{ "DOCTOR.REASONS." + r.reasonCategory | translate }}</p>
                <small
                  >{{ r.requestedBy }} &middot;
                  <time [attr.datetime]="r.requestedAt">{{
                    locale.date(r.requestedAt, true)
                  }}</time></small
                >
              </div>
              @if (review()) {
                <a
                  class="btn btn-outline-primary request-action"
                  [attr.data-review-link]="r.id"
                  routerLink="/senior/re-assessment-form"
                  [queryParams]="{
                    requestId: r.id,
                    origin: origin(),
                    reviewFilter: filter(),
                  }"
                  [attr.aria-label]="
                    ((r.state === 'Completed' || r.state === 'Cancelled'
                      ? 'DOCTOR.VIEW_REVIEW_RESULT'
                      : 'DOCTOR.OPEN_REVIEW'
                    ) | translate) +
                    ': ' +
                    r.patientName
                  "
                  >{{
                    (r.state === "Completed" || r.state === "Cancelled"
                      ? "DOCTOR.VIEW_REVIEW_RESULT"
                      : "DOCTOR.OPEN_REVIEW"
                    ) | translate
                  }}</a
                >
              }
            </article>
          } @empty {
            <app-table-empty [compact]="embedded()" [hint]="(filter() === 'history' ? 'SENIOR_REVIEW.NO_HISTORY' : 'DOCTOR.NO_PENDING_REVIEWS') | translate" />
          }
        }
      </section>
    }`,
  styleUrl: "./reassessment-queue.css",
})
export class ReassessmentQueue implements OnInit {
  pendingCount = output<number | null>();
  review = input(false);
  embedded = input(false);
  origin = input<"dashboard" | "queue">("queue");
  private readonly state = inject(ReassessmentQueueState, { optional: true }) ?? new ReassessmentQueueState();
  private route = inject(ActivatedRoute, { optional: true });
  private router = inject(Router, { optional: true });
  private host = inject<ElementRef<HTMLElement>>(ElementRef, {
    optional: true,
  });
  private destroy = inject(DestroyRef);
  readonly locale = new ClinicalLocale();
  readonly loading = this.state.loading;
  readonly hasLoaded = this.state.hasLoaded;
  readonly error = this.state.error;
  readonly rows = this.state.rows;
  readonly filter = signal<"open" | "history">("open");
  readonly includeHistory = model(false);
  readonly legacyVisible = computed(() =>
    [...this.rows()]
      .filter(
        (r) =>
          this.includeHistory() || ["Requested", "InReview"].includes(r.state),
      )
      .sort((a, b) => {
        const priority = (r: ReassessmentRequest) =>
          r.state === "InReview" ? 0 : r.state === "Requested" ? 1 : 2;
        return (
          priority(a) - priority(b) ||
          Date.parse(b.requestedAt) - Date.parse(a.requestedAt)
        );
      }),
  );
  readonly pending = this.state.pending;
  readonly visible = computed(() =>
    [...this.rows()]
      .filter((r) =>
        this.filter() === "open"
          ? ["Requested", "InReview"].includes(r.state)
          : ["Completed", "Cancelled"].includes(r.state),
      )
      .sort((a, b) => {
        const priority = (r: ReassessmentRequest) =>
          r.state === "InReview" ? 0 : r.state === "Requested" ? 1 : 2;
        return (
          priority(a) - priority(b) ||
          Date.parse(b.resolvedAt ?? b.requestedAt) -
            Date.parse(a.resolvedAt ?? a.requestedAt)
        );
      }),
  );
  private focusId = 0;
  private focusRestored = false;
  private readonly countChanges = effect(() => this.pendingCount.emit(this.state.count()));
  ngOnInit() {
    this.route?.queryParamMap
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((params) => {
        this.filter.set(
          params.get("reviewFilter") === "history" ? "history" : "open",
        );
        this.focusId = Number(params.get("focusReview")) || 0;
        if (this.rows().length) this.restoreFocus();
      });
    if (!this.hasLoaded() && !this.loading() && !this.error()) void this.load();
  }
  selectFilter(value: "open" | "history") {
    this.filter.set(value);
    if (this.router && this.route)
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { reviewFilter: value },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
  }
  private restoreFocus() {
    if (!this.focusId || this.focusRestored || !this.host) return;
    this.focusRestored = true;
    requestAnimationFrame(() => {
      if (this.destroy.destroyed) return;
      const row = this.host?.nativeElement.querySelector<HTMLElement>(
        '[data-review-link="' + this.focusId + '"]',
      );
      (
        row ?? document.getElementById("senior-task-tab-reassessments")
      )?.focus();
    });
  }
  async load(background = false) {
    await this.state.load(background);
    if (!this.destroy.destroyed) this.restoreFocus();
  }
  retry() {
    // The error (and its focused Retry button) disappears as the read starts.
    if (this.embedded()) this.host?.nativeElement.querySelector<HTMLInputElement>('.history-toggle input')?.focus();
    void this.load();
  }
}
