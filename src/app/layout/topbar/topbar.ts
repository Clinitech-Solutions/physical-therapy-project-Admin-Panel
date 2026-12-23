import { RouterLink } from '@angular/router';
import { PageContext } from '../../core/services/page-context';
import { watchClinic } from '../../core/services/live-refresh';
import { ActionButtonDirective } from '../../shared/action-ui/action-button';
import { afterNextRender, Component, computed, DestroyRef, inject, Input, Output, EventEmitter, signal } from '@angular/core';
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
  private readonly destroyRef = inject(DestroyRef);
  private readonly now = signal(Date.now());
  constructor() {
    this.clinic.loadIdentity();
    afterNextRender(() => {
      this.now.set(Date.now());
      const timer = setInterval(() => this.now.set(Date.now()), 1000);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    });
  }
  @Input() menuOpen = false;
  @Input() overlayNavigation = false;
  @Output() menuToggle = new EventEmitter<HTMLElement>();
  themeService = inject(ThemeService);
  langService = inject(LanguageService);
  authService = inject(AuthService);
  private readonly clockFormatters = computed(() => {
    const locale = this.langService.currentLang() === 'ar' ? 'ar-EG' : 'en-GB';
    const timeZone = 'Africa/Cairo';
    return {
      time: new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h12' }),
      date: new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
      shortDate: new Intl.DateTimeFormat(locale, { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }),
      full: new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'full', timeStyle: 'long' })
    };
  });
  readonly clock = computed(() => {
    const now = this.now();
    const format = this.clockFormatters();
    return {
      iso: new Date(now).toISOString(),
      time: format.time.format(now),
      date: format.date.format(now),
      shortDate: format.shortDate.format(now),
      label: format.full.format(now),
      zone: this.langService.currentLang() === 'ar' ? 'القاهرة' : 'Cairo'
    };
  });
  readonly showInbox = computed(() => ['Receptionist', 'Senior', 'Doctor', 'Ceo', 'Admin', 'Owner']
    .some(role => this.authService.hasRole(role)));

  getRoleKey(role: string | null): string {
    if (!role) return '';
    if (role === 'Senior Therapist') return 'ROLES.SENIOR';
    return `ROLES.${role.toUpperCase()}`;
  }
}
