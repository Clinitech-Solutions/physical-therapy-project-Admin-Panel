import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, untracked, ViewChild, HostListener } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { NavigationStart, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService, UserRole } from '../../core/services/auth';
import { LanguageService } from '../../core/services/language';
import { TranslateModule } from '@ngx-translate/core';

interface NavItem {
  icon: string;
  labelKey: string;
  route: string;
  badge?: number;
}

const ROLE_MENU_MAP: Record<string, NavItem[]> = {
  receptionist: [
    { icon: 'bi bi-grid-1x2', labelKey: 'SIDEBAR.DASHBOARD', route: '/receptionist/dashboard' },
    { icon: 'bi bi-people', labelKey: 'SIDEBAR.PATIENTS', route: '/receptionist/patients', badge: 3 },
    { icon: 'bi bi-calendar3', labelKey: 'SIDEBAR.BOOKINGS', route: '/receptionist/bookings' },
    { icon: 'bi bi-calendar-event', labelKey: 'SIDEBAR.TODAYS_SCHEDULE', route: '/receptionist/schedule' },
    { icon: 'bi bi-building', labelKey: 'SIDEBAR.ROOMS', route: '/receptionist/rooms' },
    { icon: 'bi bi-shield-check', labelKey: 'SIDEBAR.INSURANCE', route: '/receptionist/insurance', badge: 2 },
    { icon: 'bi bi-receipt', labelKey: 'SIDEBAR.BILLING', route: '/receptionist/billing' },
  ],
  senior: [
    { icon: 'bi bi-activity', labelKey: 'SIDEBAR.DASHBOARD', route: '/senior/dashboard' },
    { icon: 'bi bi-clipboard2-pulse', labelKey: 'SIDEBAR.ASSESSMENTS', route: '/senior/assessment-form' },
    { icon: 'bi bi-arrow-repeat', labelKey: 'DOCTOR.REASSESSMENT_QUEUE', route: '/senior/re-assessment-form' },
    { icon: 'bi bi-person-fill-slash', labelKey: 'SIDEBAR.ABSENCE_COVERAGE', route: '/senior/absence-coverage' },
  ],
  doctor: [
    { icon: 'bi bi-activity', labelKey: 'DOCTOR.WORKSPACE', route: '/doctor/dashboard' },
  ],
  ceo: [
    { icon: 'bi bi-grid-1x2', labelKey: 'SIDEBAR.OVERVIEW', route: '/ceo' },
    { icon: 'bi bi-person-badge', labelKey: 'SIDEBAR.STAFF', route: '/ceo/staff' },
    { icon: 'bi bi-shield-check', labelKey: 'SIDEBAR.INSURANCE', route: '/ceo/insurance' },
    { icon: 'bi bi-building', labelKey: 'CEO.INSURANCE_MANAGEMENT.TITLE', route: '/ceo/insurance/companies' },
    { icon: 'bi bi-receipt', labelKey: 'SIDEBAR.BILLING', route: '/receptionist/billing' },
    { icon: 'bi bi-graph-up', labelKey: 'SIDEBAR.REPORTS', route: '/ceo/reports' },
    { icon: 'ti ti-settings-2', labelKey: 'SIDEBAR.SYSTEM_SETTINGS', route: '/ceo/settings' },
  ]
};

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
})
export class Sidebar {
  auth = inject(AuthService);
  langService = inject(LanguageService);
  
  isHovered = signal(false);
  isMobileOpen = signal(false);
  readonly isOverlayMode = signal(false);
  readonly hasFocus = signal(false);
  readonly railExpanded = signal<boolean | null>(null);
  readonly canHover = signal(false);
  readonly expanded = computed(() => this.isOverlayMode() ? this.isMobileOpen()
    : this.railExpanded() ?? (this.canHover() && (this.isHovered() || this.hasFocus())));
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private opener?: HTMLElement;
  @ViewChild('drawer', { static: true }) private drawer!: ElementRef<HTMLElement>;

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationStart) this.closeMobileMenu();
    });
    effect(() => {
      this.langService.currentLang();
      untracked(() => this.closeMobileMenu());
    });
    afterNextRender(() => {
      // Phones keep the modal drawer in portrait and landscape; tablets retain their rail.
      const media = this.document.defaultView!.matchMedia('(max-width: 600px), (max-width: 1000px) and (max-height: 500px)');
      const hover = this.document.defaultView!.matchMedia('(hover: hover) and (pointer: fine)');
      const updateMode = () => {
        const leavingDrawer = this.isOverlayMode() && !media.matches;
        this.closeMobileMenu();
        this.isHovered.set(false);
        this.hasFocus.set(false);
        this.railExpanded.set(leavingDrawer ? false : null);
        this.canHover.set(hover.matches);
        this.isOverlayMode.set(media.matches);
      };
      updateMode();
      media.addEventListener('change', updateMode);
      hover.addEventListener('change', updateMode);
      this.destroyRef.onDestroy(() => {
        media.removeEventListener('change', updateMode);
        hover.removeEventListener('change', updateMode);
      });
    });
  }

  toggleSidebar() {
    if (this.isOverlayMode()) { this.closeMobileMenu(); return; }
    this.railExpanded.set(!this.expanded());
  }

  toggleDrawer(trigger: HTMLElement) {
    if (!this.isOverlayMode()) return;
    if (this.isMobileOpen()) { this.closeMobileMenu(); return; }
    this.opener = trigger;
    this.isMobileOpen.set(true);
    this.focusAfterRender(() => {
      if (this.isMobileOpen()) this.drawer.nativeElement.querySelector<HTMLButtonElement>('.navigation-close')?.focus();
    });
  }

  @HostListener('document:keydown.escape')
  closeMobileMenu() {
    if (!this.isMobileOpen()) return;
    this.isMobileOpen.set(false);
    this.focusAfterRender(() => {
      if (this.isMobileOpen()) return;
      if (this.opener?.isConnected && this.opener.getClientRects().length) this.opener.focus();
      else this.drawer.nativeElement.querySelector<HTMLElement>('.sidebar-logo-toggle')?.focus();
    });
  }

  private focusAfterRender(focus: () => void) {
    // Wait for the visibility/inert styles to reach the browser before moving focus.
    afterNextRender(() => {
      this.document.defaultView!.requestAnimationFrame(() => {
        if (!this.destroyRef.destroyed) focus();
      });
    }, { injector: this.injector });
  }

  trapFocus(event: KeyboardEvent) {
    if (!this.isMobileOpen() || event.key !== 'Tab') return;
    const controls = Array.from(this.drawer.nativeElement.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), [tabindex="0"]'))
      .filter(element => element.getClientRects().length && !element.closest('[hidden], [inert]'));
    const first = controls[0], last = controls.at(-1);
    if (!controls.includes(this.document.activeElement as HTMLElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
    else if (event.shiftKey && this.document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && this.document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }

  onFocusOut(event: FocusEvent) {
    if (!this.drawer.nativeElement.contains(event.relatedTarget as Node | null)) this.hasFocus.set(false);
  }

  navItems = computed<NavItem[]>(() => {
    const role = this.auth.currentRole();
    const normalizedRole = role ? role.toLowerCase() : '';
    
    if (normalizedRole === 'admin' || normalizedRole === 'superadmin') {
      return [
        ...ROLE_MENU_MAP['receptionist'],
        ...ROLE_MENU_MAP['senior'],
        ...ROLE_MENU_MAP['doctor'],
        ...ROLE_MENU_MAP['ceo']
      ];
    }
    
    return ROLE_MENU_MAP[normalizedRole === 'owner' ? 'ceo' : normalizedRole] || [];
  });

  onMouseEnter() {
    if (!this.isOverlayMode() && this.canHover()) {
      // A logo collapse lasts for that pointer visit; later hovers still expand the rail.
      if (this.railExpanded() === false) this.railExpanded.set(null);
      this.isHovered.set(true);
    }
  }

  onMouseLeave() {
    this.isHovered.set(false);
    if (!this.document.activeElement?.matches(':focus-visible')) this.hasFocus.set(false);
  }
}
