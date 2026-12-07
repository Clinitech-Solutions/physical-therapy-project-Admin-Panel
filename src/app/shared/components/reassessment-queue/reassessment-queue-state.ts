import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { ReassessmentRequest } from '../../../core/models/doctor-workspace.model';
import { DoctorWorkspaceService, clinicalError } from '../../../core/services/doctor-workspace.service';
import { watchClinic } from '../../../core/services/live-refresh';

/** One view-owned read, shared by Reception's summary and its lazily mounted queue. */
@Injectable()
export class ReassessmentQueueState {
  private readonly api = inject(DoctorWorkspaceService);
  private readonly translate = inject(TranslateService);
  private readonly destroy = inject(DestroyRef);
  readonly loading = signal(false);
  readonly hasLoaded = signal(false);
  readonly error = signal('');
  readonly rows = signal<ReassessmentRequest[]>([]);
  readonly count = signal<number | null>(null);
  readonly pending = computed(() => this.rows().filter(r => ['Requested', 'InReview'].includes(r.state)).length);
  private refreshQueued = false;
  private readonly clinicRefresh = watchClinic(['reassessments'], () => this.load(true),
    { busy: this.loading, reads: [/^reassessmentrequests$/i] });

  constructor() {
    this.api.reassessmentChanged.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (this.loading()) this.refreshQueued = true;
      else void this.load(true);
    });
  }

  async load(background = false) {
    if (this.loading() || this.destroy.destroyed) return;
    this.loading.set(true);
    this.error.set('');
    if (!background) this.count.set(null);
    try {
      const rows = await firstValueFrom(this.api.requests().pipe(takeUntilDestroyed(this.destroy)));
      if (this.destroy.destroyed) return;
      this.rows.set(rows);
      this.hasLoaded.set(true);
      this.count.set(this.pending());
    } catch (error) {
      if (this.destroy.destroyed) return;
      this.error.set(clinicalError(error, this.translate));
      this.count.set(null);
    } finally {
      if (!this.destroy.destroyed) {
        this.loading.set(false);
        if (this.refreshQueued) {
          this.refreshQueued = false;
          void this.load(true);
        }
      }
    }
  }
}
