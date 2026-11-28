import { watchClinic } from '../../../core/services/live-refresh';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { TableLoadingComponent } from '../../../shared/table-ui/table-ui';
import { ActionButtonDirective } from '../../../shared/action-ui/action-button';
import { CeoNotifications } from "../../../core/services/ceo-notifications";
import { Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { FormsModule, NgForm } from "@angular/forms";
import {
  CeoWorkspaceService,
  ClinicIdentity,
} from "../../../core/services/ceo-workspace.service";
import { CeoLocale } from "../workspace/ceo-locale";

@Component({
  selector: "app-ceo-settings",
  standalone: true,
  imports: [TableLoadingComponent, ActionButtonDirective, FormsModule, TranslateModule],
  templateUrl: "./settings.html",
  styleUrl: "../workspace/workspace.css",
})
export class Settings {
  readonly api = inject(CeoWorkspaceService);
  readonly locale = new CeoLocale();
  readonly notices = inject(CeoNotifications);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal("");
  readonly saved = signal(false);
  model: ClinicIdentity | null = null;
  private initial = '';
  private readonly destroy = inject(DestroyRef);
  readonly settingsChanged = watchClinic(['settings'], () => this.load(),
    { busy: computed(() => this.loading() || this.saving()), protect: () => !!this.model && JSON.stringify(this.model) !== this.initial });
  constructor() {
    this.load();
  }
  t(s: string) {
    return this.locale.t(s);
  }
  load() {
    this.loading.set(true);
    this.error.set("");
    this.api.settings().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (x) => {
        this.model = x;
        this.initial = JSON.stringify(x);
        this.settingsChanged.set(false);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(this.locale.failure(e, "Could not load data. Retry."));
      },
    });
  }
  save(form: NgForm) {
    if (this.saving()) return;
    this.saved.set(false);
    if (form.invalid || !this.model?.name.trim()) {
      form.control.markAllAsTouched();
      this.error.set(this.t("Enter the required fields."));
      return;
    }
    this.saving.set(true);
    this.error.set("");
    this.api.saveSettings(this.model).subscribe({
      next: (x) => {
        this.model = x;
        this.initial = JSON.stringify(x);
        this.settingsChanged.set(false);
        this.api.identity.set(x);
        this.saving.set(false);
        this.saved.set(true);
        form.form.markAsPristine();
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(this.locale.failure(e));
        this.notices.show(this.error());
      },
    });
  }
}
