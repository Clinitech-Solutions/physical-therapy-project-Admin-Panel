import { TableLoadingComponent } from '../../../shared/table-ui/table-ui';
import { TableEmptyComponent } from '../../../shared/table-ui/table-ui';
import { ActionButtonDirective } from '../../../shared/action-ui/action-button';
import { ReassessmentQueue } from "../../../shared/components/reassessment-queue/reassessment-queue";
import { CoveredTreatments } from "../../../shared/components/covered-treatments/covered-treatments";
import {
  Component,
  inject,
  computed,
  signal,
  OnInit,
  DestroyRef,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CommonModule } from "@angular/common";
import { ActivatedRoute, Router } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { watchClinic } from '../../../core/services/live-refresh';
import { AppointmentService } from "../../../core/services/appointment.service";
import { AppointmentWorkflowService } from "../../../core/services/appointment-workflow.service";
import { BookingService } from "../../../core/services/booking.service";
import { BookingClinician } from "../../../core/models/booking.model";
import { AuthService } from "../../../core/services/auth";
import { ReceptionContracts } from "../../../core/services/reception-contracts";
import {
  apiError,
  numericId,
} from "../../../core/services/reception-api";
import {
  ReceptionistLocale,
  ReceptionistTextPipe,
} from "../../../shared/receptionist-locale";

@Component({
  selector: "app-live-dashboard",
  standalone: true,
  imports: [TableLoadingComponent, TableEmptyComponent, ActionButtonDirective,
    ReassessmentQueue,
    CoveredTreatments,
    CommonModule,
    TranslateModule,
    ReceptionistTextPipe,
  ],
  templateUrl: "./live-dashboard.html",
  styleUrl: "./live-dashboard.css",
})
export class LiveDashboard implements OnInit {
  private appointments = inject(AppointmentService);
  private workflow = inject(AppointmentWorkflowService);
  private booking = inject(BookingService);
  private auth = inject(AuthService);
  private contracts = inject(ReceptionContracts);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  readonly locale = new ReceptionistLocale();
  readonly error = signal("");
  readonly busy = signal(false);
  readonly doctors = signal<BookingClinician[]>([]);
  readonly loading = this.appointments.loading;
  readonly appointmentsError = this.appointments.error;
  private destroy = inject(DestroyRef);
  readonly capacityLoading = signal(false);
  readonly capacityError = signal("");
  activeTab = signal<"assessments" | "reassessments">("assessments");
  readonly reviewCount = signal<number | null>(null);
  private readonly taskRefresh = watchClinic(['appointments', 'clinical', 'patients', 'absences'],
    () => this.refreshAssessments(), { busy: this.loading, reads: [/^bookings\/assessments\/tasks$/i] });
  private readonly workloadRefresh = watchClinic(['capacity', 'rooms', 'staff'],
    () => this.refreshCapacity(), { busy: this.capacityLoading });
  ngOnInit() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((params) =>
        this.activeTab.set(
          params.get("taskTab") === "reassessments"
            ? "reassessments"
            : "assessments",
        ),
      );
    this.refreshAssessments();
    this.refreshCapacity();
  }
  refreshCapacity() {
    this.capacityLoading.set(true);
    this.capacityError.set("");
    this.booking.workload().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (doctors) => {
        this.doctors.set(doctors);
        this.capacityLoading.set(false);
      },
      error: (error) => {
        this.capacityError.set(apiError(error));
        this.capacityLoading.set(false);
      },
    });
  }
  refreshAssessments() { this.appointments.getAssessmentTasks(); }
  private tasks(type: string) {
    const user = this.auth.currentUser();
    const supervisor = user?.roles.some((r) => ['Ceo','Admin','Owner','SuperAdmin'].includes(r));
    return this.appointments
      .appointments()
      .filter(
        (a) =>
          a.appointmentType === type &&
          !a.assessmentCompleted &&
          (supervisor || a.seniorId === user?.id) &&
          ["Pending", "In Progress", "Completed"].includes(
            this.contracts.label("appointmentStatus", a.status),
          ),
      )
      .map((a) => ({
        sessionId: String(a.id),
        patientId: String(a.patientId),
        patientName: a.patientName ?? "",
        avatarInitials: (a.patientName ?? "")
          .split(/\s+/)
          .map((n) => n[0])
          .join("")
          .slice(0, 2),
        scheduledTime: new Date(a.startTime).toLocaleTimeString(
          this.locale.language,
          { timeZone:'Africa/Cairo', hour: "2-digit", minute: "2-digit" },
        ),
        scheduledDate: new Date(a.startTime).toLocaleDateString(this.locale.language,{timeZone:'Africa/Cairo',year:'numeric',month:'short',day:'numeric'}),
        departed: !!a.actualCheckOut,
        arrived: !!a.actualCheckIn,
        status: this.contracts.label("appointmentStatus", a.status),
        doctorName: a.doctorName ?? "",
        sessionBadge: "",
        type: type as "Assessment" | "Re-Assessment",
      }));
  }
  todayAssessments = computed(() => this.tasks("Assessment"));
  assessmentCount = computed(() => this.todayAssessments().length);
  totalPendingTasks = computed(() =>
    this.reviewCount() === null || this.loading() || this.error() || this.appointmentsError()
      ? null
      : this.assessmentCount() + this.reviewCount()!,
  );
  activeTasks = this.todayAssessments;
  activeDoctorsWorkload = computed(() =>
    this.doctors().map((d) => ({
      doctorId: d.id,
      name: d.name,
      currentLoad: d.currentLoad,
      maxLoad: 2,
      borderColor:
        d.currentLoad < 2 ? "var(--mq-teal)" : "var(--color-warning)",
      loadClass: "load-" + Math.min(2, d.currentLoad),
      roomId: null,
    })),
  );
  availableDoctorsCount = computed(
    () => this.activeDoctorsWorkload().filter((d) => d.currentLoad < 2).length,
  );
  busyDoctorsCount = computed(
    () => this.activeDoctorsWorkload().filter((d) => d.currentLoad >= 2).length,
  );
  switchTab(tab: "assessments" | "reassessments") {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { taskTab: tab, focusReview: null },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  }
  tabKey(event: KeyboardEvent, current: "assessments" | "reassessments") {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? "assessments"
        : event.key === "End"
          ? "reassessments"
          : current === "assessments"
            ? "reassessments"
            : "assessments";
    this.switchTab(next);
    document.getElementById("senior-task-tab-" + next)?.focus();
  }
  async startTask(task: {
    sessionId: string;
    patientId: string;
    type: "Assessment" | "Re-Assessment";
  }) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    try {
      const appointment = this.appointments
        .appointments()
        .find((a) => String(a.id) === task.sessionId);
      if (!appointment)
        throw new Error(
          this.locale.text(
            "APPOINTMENT_NOT_FOUND",
            "Appointment was not found.",
          ),
        );
      if (
        this.contracts.label("appointmentStatus", appointment.status) ===
        "Pending"
      )
        await firstValueFrom(
          this.workflow.transition(numericId(task.sessionId), "In Progress"),
        );
      await this.router.navigate(
        [
          task.type === "Assessment"
            ? "/senior/assessment-form"
            : "/senior/re-assessment-form",
        ],
        {
          queryParams: { patientId: task.patientId, sessionId: task.sessionId },
        },
      );
    } catch (error) {
      this.error.set(apiError(error));
    } finally {
      this.busy.set(false);
    }
  }
  getStatusBadgeClass(status: string) {
    return status === "In Progress" ? "badge-info" : "badge-warning";
  }
}
