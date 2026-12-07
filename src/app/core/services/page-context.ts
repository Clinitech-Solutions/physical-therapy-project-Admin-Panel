import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, PRIMARY_OUTLET, Route, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { filter, merge } from 'rxjs';
import { AuthService } from './auth';
import { CeoWorkspaceService } from './ceo-workspace.service';

export interface PageCrumb {
  labelKey: string;
  destination?: string;
}

export interface PageContextData {
  titleKey: string;
  parents?: PageCrumb[];
  /** Existing query-based navigation can add a stable context without fetching records. */
  queryContext?: { parameter: string; titleKey: string };
}

export const receptionContext: PageCrumb = { labelKey: 'NAVIGATION.RECEPTION', destination: '/receptionist/dashboard' };
export const seniorContext: PageCrumb = { labelKey: 'ROLES.SENIOR', destination: '/senior/dashboard' };
export const doctorContext: PageCrumb = { labelKey: 'ROLES.DOCTOR', destination: '/doctor/dashboard' };
export const ceoContext: PageCrumb = { labelKey: 'ROLES.CEO', destination: '/ceo' };
export const insuranceContext: PageCrumb = { labelKey: 'NAVIGATION.INSURANCE_FINANCE', destination: '/ceo/insurance' };

/** Metadata belongs to routes; components never infer labels from URL segments. */
@Injectable({ providedIn: 'root' })
export class PageContext {
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly auth = inject(AuthService);
  private readonly clinic = inject(CeoWorkspaceService);
  private readonly documentTitle = inject(Title);
  private readonly active = signal<PageCrumb[]>([]);
  private readonly translationRevision = signal(0);

  readonly crumbs = computed(() => {
    this.translationRevision();
    return this.active().map((crumb, index, all) => ({
      label: this.translate.instant(crumb.labelKey) as string,
      destination: index < all.length - 1 && crumb.destination && this.canVisit(crumb.destination)
        ? crumb.destination : null,
      current: index === all.length - 1,
    }));
  });
  readonly title = computed(() => this.crumbs().at(-1)?.label ?? '');

  constructor() {
    this.update(this.router.routerState.snapshot.root);
    this.router.events.pipe(filter(event => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.update(this.router.routerState.snapshot.root));
    merge(this.translate.onLangChange, this.translate.onTranslationChange, this.translate.onDefaultLangChange)
      .pipe(takeUntilDestroyed()).subscribe(() => this.translationRevision.update(value => value + 1));
    effect(() => {
      const title = this.title();
      const clinicName = this.clinic.identity()?.name;
      if (title) this.documentTitle.setTitle(clinicName ? `${title} | ${clinicName}` : title);
    });
  }

  private update(root: ActivatedRouteSnapshot) {
    const crumbs: PageCrumb[] = [];
    let snapshot: ActivatedRouteSnapshot | undefined = root;
    while (snapshot) {
      // Read own metadata only: Angular can inherit data from componentless parents.
      const context = snapshot.routeConfig?.data?.['pageContext'] as PageContextData | undefined;
      if (context) {
        crumbs.push(...(context.parents ?? []), { labelKey: context.titleKey });
        if (context.queryContext && snapshot.queryParamMap.get(context.queryContext.parameter)) {
          crumbs.push({ labelKey: context.queryContext.titleKey });
        }
      }
      snapshot = snapshot.children.find(child => child.outlet === PRIMARY_OUTLET);
    }
    this.active.set(crumbs);
  }

  private canVisit(destination: string): boolean {
    const find = (routes: Route[], prefix = '', ancestorAllowed = true): boolean => routes.some(route => {
      const path = `${prefix}/${route.path ?? ''}`.replace(/\/+/g, '/').replace(/\/$/, '');
      const roles = route.data?.['roles'] as string[] | undefined;
      const allowed = ancestorAllowed && (!roles || roles.some(role => this.auth.hasRole(role))
        || this.auth.hasRole('Admin') || this.auth.hasRole('SuperAdmin'));
      if (path === destination && !route.redirectTo && (route.component || route.loadComponent)) return allowed;
      // Includes lazy route configuration once Angular has loaded it.
      const children = route.children ?? (route as Route & { _loadedRoutes?: Route[] })._loadedRoutes ?? [];
      return find(children, path, allowed);
    });
    return this.auth.isAuthenticated() && find(this.router.config);
  }
}
