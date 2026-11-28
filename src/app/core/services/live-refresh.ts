import { DOCUMENT } from '@angular/common';
import { DestroyRef, ErrorHandler, Injectable, Signal, effect, inject, signal, untracked } from '@angular/core';
import { Subject } from 'rxjs';

export type ClinicResource = 'appointments' | 'sessions' | 'capacity' | 'rooms' | 'patients' | 'documents' |
  'booking' | 'clinical' | 'reassessments' | 'absences' | 'billing' | 'paymentGate' |
  'insuranceFinance' | 'staff' | 'companies' | 'settings';

export interface ClinicChange {
  resource: ClinicResource;
  patientIds?: number[] | null;
}

interface BatchedChange extends ClinicChange { afterWrite?: number; }

export interface ClinicInvalidation {
  eventId: string;
  operationId?: string | null;
  committedAt: string;
  changes: ClinicChange[];
}

type RefreshOptions = {
  busy?: Signal<boolean>;
  enabled?: Signal<boolean>;
  patient?: () => number | null | undefined;
  protect?: () => boolean;
  notice?: () => boolean;
  reads?: readonly RegExp[] | (() => readonly RegExp[]);
};

interface LocalWrite {
  afterWrite?: number;
  waiting: ClinicInvalidation[];
  deadline?: ReturnType<typeof setTimeout>;
}

@Injectable({ providedIn: 'root' })
export class LiveRefresh {
  private readonly document = inject(DOCUMENT);
  private readonly seen = new Set<string>();
  private readonly pending = new Map<ClinicResource, { patients: Set<number> | null; afterWrite?: number }>();
  private readonly notifications = new Subject<readonly BatchedChange[] | null>();
  private readonly resetNotification = new Subject<void>();
  private readonly operations = new Map<string, LocalWrite>();
  private readonly reads = new Map<string, number>();
  private sequence = 0;
  readonly changes = this.notifications.asObservable();
  readonly sessionReset = this.resetNotification.asObservable();
  private timer?: ReturnType<typeof setTimeout>;
  private reconcile = false;

  receive(event: ClinicInvalidation) {
    if (this.seen.has(event.eventId)) return;
    this.seen.add(event.eventId);
    if (this.seen.size > 512) this.seen.delete(this.seen.values().next().value!);
    const local = event.operationId ? this.operations.get(event.operationId) : undefined;
    if (local && local.afterWrite === undefined) {
      local.waiting.push(event);
      // A committed write can outlive an interrupted HTTP response.
      local.deadline ??= setTimeout(() => {
        for (const queued of local.waiting.splice(0)) this.invalidate(queued.changes);
      }, 1000);
    } else {
      this.invalidate(event.changes, local?.afterWrite);
    }
  }

  beginWrite(id: string) {
    if (this.operations.size >= 256) {
      const oldest = this.operations.keys().next().value!;
      const write = this.operations.get(oldest)!;
      clearTimeout(write.deadline);
      for (const event of write.waiting) this.invalidate(event.changes, write.afterWrite);
      this.operations.delete(oldest);
    }
    this.operations.set(id, { waiting: [] });
  }

  endWrite(id: string, confirmed: boolean) {
    const write = this.operations.get(id);
    if (!write || write.afterWrite !== undefined) return;
    clearTimeout(write.deadline);
    if (confirmed) write.afterWrite = ++this.sequence;
    else this.operations.delete(id);
    for (const event of write.waiting.splice(0)) this.invalidate(event.changes, write.afterWrite);
  }

  beginRead() { return ++this.sequence; }

  completeRead(path: string, began: number) {
    if ((this.reads.get(path) ?? 0) >= began) return;
    this.reads.delete(path);
    this.reads.set(path, began);
    if (this.reads.size > 512) this.reads.delete(this.reads.keys().next().value!);
  }

  hasReadAfter(paths: readonly RegExp[], afterWrite: number) {
    return paths.length > 0 && paths.every(path =>
      [...this.reads].some(([url, started]) => started > afterWrite && path.test(url)));
  }

  invalidate(changes: readonly ClinicChange[], afterWrite?: number) {
    for (const change of changes) {
      const current = this.pending.get(change.resource);
      const patients = current ? current.patients : new Set<number>();
      if (patients && change.patientIds) for (const id of change.patientIds) patients.add(id);
      const combinedStamp = !current ? afterWrite :
        current.afterWrite === undefined || afterWrite === undefined ? undefined : Math.max(current.afterWrite, afterWrite);
      this.pending.set(change.resource, {
        patients: !change.patientIds?.length || (patients && patients.size > 256) ? null : patients,
        afterWrite: combinedStamp,
      });
    }
    this.flushSoon();
  }

  recover() {
    this.reconcile = true;
    this.flushSoon();
  }

  reset() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.reconcile = false;
    this.pending.clear();
    this.seen.clear();
    for (const write of this.operations.values()) clearTimeout(write.deadline);
    this.operations.clear();
    this.reads.clear();
    this.resetNotification.next();
  }

  flushSoon() {
    if (this.timer || this.document.hidden || (!this.reconcile && !this.pending.size)) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.document.hidden) return;
      const changes = [...this.pending].map(([resource, change]) => ({
        resource, patientIds: change.patients ? [...change.patients] : null, afterWrite: change.afterWrite,
      }));
      const reconcile = this.reconcile;
      this.pending.clear();
      this.reconcile = false;
      this.notifications.next(reconcile ? null : changes);
    }, 160);
  }
}

/** Register a query at its view. One pending invalidation survives a busy or inactive view. */
export function watchClinic(resources: readonly ClinicResource[] | (() => readonly ClinicResource[]), refresh: () => void | Promise<void>, options: RefreshOptions = {}) {
  const live = inject(LiveRefresh);
  const destroy = inject(DestroyRef);
  const errors = inject(ErrorHandler);
  const savedDataChanged = signal(false);
  const pending = signal(false);
  const running = signal(false);
  let afterWrite: number | undefined;
  let session = 0;
  const reset = live.sessionReset.subscribe(() => {
    session++;
    pending.set(false);
    running.set(false);
    savedDataChanged.set(false);
    afterWrite = undefined;
  });
  const subscription = live.changes.subscribe(changes => {
    const patient = options.patient?.();
    const topics = typeof resources === 'function' ? resources() : resources;
    const matching = changes?.filter(change => topics.includes(change.resource) &&
        (patient == null || !change.patientIds || change.patientIds.includes(patient)));
    if (!topics.length || matching?.length === 0) return;
    const stamp = matching?.every(change => change.afterWrite !== undefined)
      ? Math.max(...matching.map(change => change.afterWrite!)) : undefined;
    afterWrite = pending() && (afterWrite === undefined || stamp === undefined) ? undefined : Math.max(afterWrite ?? 0, stamp ?? 0) || undefined;
    pending.set(true);
    if (stamp === undefined && (options.protect?.() || options.notice?.())) savedDataChanged.set(true);
  });
  destroy.onDestroy(() => { subscription.unsubscribe(); reset.unsubscribe(); });
  effect(() => {
    if (!pending() || running() || options.enabled?.() === false || options.busy?.()) return;
    const reads = typeof options.reads === 'function' ? options.reads() : options.reads;
    if (afterWrite !== undefined && reads && live.hasReadAfter(reads, afterWrite)) {
      pending.set(false);
      afterWrite = undefined;
      return;
    }
    if (options.protect?.()) {
      savedDataChanged.set(true);
      return;
    }
    untracked(() => {
      pending.set(false);
      afterWrite = undefined;
      if (!options.notice?.()) savedDataChanged.set(false);
      running.set(true);
      const activeSession = session;
      Promise.resolve().then(() => {
        if (!destroy.destroyed && activeSession === session) return refresh();
        return undefined;
      }).catch(error => errors.handleError(error)).finally(() => {
        if (activeSession === session) running.set(false);
      });
    });
  });
  return savedDataChanged;
}
