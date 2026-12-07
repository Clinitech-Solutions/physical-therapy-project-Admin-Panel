import { RouterLink } from '@angular/router';
import { PageContext } from '../../core/services/page-context';
import { watchClinic } from '../../core/services/live-refresh';
import { ActionButtonDirective } from '../../shared/action-ui/action-button';
import { Component, computed, inject, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ThemeService } from '../../core/services/theme';
import { LanguageService } from '../../core/services/language';
import { AuthService } from '../../core/services/auth';
import { ThemeToggle } from '../../shared/components/theme-toggle/theme-toggle';
import { LanguageSelector } from '../../shared/components/language-selector/language-selector';
import { TranslateModule } from '@ngx-translate/core';
import { CeoWorkspaceService } from '../../core/services/ceo-workspace.service';
import { InboxBell } from '../../features/notifications/inbox-bell';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [RouterLink, ActionButtonDirective, CommonModule, ThemeToggle, LanguageSelector, TranslateModule, InboxBell],
  templateUrl: './topbar.html',
  styleUrl: './topbar.css',
})
export class Topbar {
  readonly clinic = inject(CeoWorkspaceService);
  readonly page = inject(PageContext);
  private readonly identityRefresh = watchClinic(['settings'], () => this.clinic.loadIdentity());
  constructor(){ this.clinic.loadIdentity(); }
  @Input() menuOpen = false;
  @Output() menuToggle = new EventEmitter<void>();
  themeService = inject(ThemeService);
  langService = inject(LanguageService);
  authService = inject(AuthService);
  readonly showInbox = computed(() => ['Receptionist', 'Senior', 'Doctor', 'Ceo', 'Admin', 'Owner']
    .some(role => this.authService.hasRole(role)));

  getRoleKey(role: string | null): string {
    if (!role) return '';
    if (role === 'Senior Therapist') return 'ROLES.SENIOR';
    return `ROLES.${role.toUpperCase()}`;
  }
}
