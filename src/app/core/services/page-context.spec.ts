import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { routes as applicationRoutes } from '../../app.routes';
import { AuthService } from './auth';
import { CeoWorkspaceService } from './ceo-workspace.service';
import { PageContext, PageContextData } from './page-context';

@Component({ template: '<input aria-label="Draft" value="unsaved">' })
class Screen {}

describe('Shared page context', () => {
  const role = signal('Receptionist');
  const identity = signal<{ name: string } | null>({ name: 'Configured clinic / العيادة' });
  let harness: RouterTestingHarness;
  let page: PageContext;
  let translate: TranslateService;
  const parent = { labelKey: 'role', destination: '/home' };
  const routes: Routes = [
    { path: 'home', component: Screen, data: { roles: ['Ceo'], pageContext: { titleKey: 'home' } } },
    { path: 'patients', component: Screen, data: { pageContext: { titleKey: 'patients', parents: [parent] } } },
    { path: 'old', redirectTo: 'patients', pathMatch: 'full' },
    { path: 'lazy', loadChildren: async () => [{ path: '', children: [
      { path: 'record/:id', loadComponent: async () => Screen, data: { pageContext: {
        titleKey: 'record', parents: [parent], queryContext: { parameter: 'tab', titleKey: 'tab' },
      } } },
    ] }] },
    { path: 'guarded', component: Screen, canDeactivate: [() => false], data: { pageContext: { titleKey: 'record' } } },
    { path: 'login', component: Screen },
  ];

  beforeEach(async () => {
    role.set('Receptionist');
    identity.set({ name: 'Configured clinic / العيادة' });
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideRouter(routes),
        { provide: AuthService, useValue: { isAuthenticated: () => true, hasRole: (expected: string) => role() === expected } },
        { provide: CeoWorkspaceService, useValue: { identity } },
      ],
    }).compileComponents();
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { role: 'CEO', home: 'Overview', patients: 'Patients', record: 'Patient profile', tab: 'Documents' });
    translate.setTranslation('ar', { role: 'الإدارة', home: 'نظرة عامة', patients: 'المرضى', record: 'ملف المريض', tab: 'المستندات' });
    translate.use('en');
    harness = await RouterTestingHarness.create();
    page = TestBed.inject(PageContext);
  });

  it('uses final redirected metadata and configured branding for the document title', async () => {
    await harness.navigateByUrl('/old');
    expect(page.title()).toBe('Patients');
    expect(page.crumbs().map(c => c.label)).toEqual(['CEO', 'Patients']);
    expect(TestBed.inject(Title).getTitle()).toBe('Patients | Configured clinic / العيادة');
    identity.set({ name: 'Renamed clinic' });
    TestBed.tick();
    expect(TestBed.inject(Title).getTitle()).toBe('Patients | Renamed clinic');
  });

  it('resolves lazy nested routes, parameters and existing query navigation', async () => {
    await harness.navigateByUrl('/lazy/record/123?tab=documents');
    expect(page.crumbs().map(c => c.label)).toEqual(['CEO', 'Patient profile', 'Documents']);
    expect(page.crumbs().at(-1)).toMatchObject({ current: true, destination: null });
    await harness.navigateByUrl('/lazy/record/456');
    expect(page.title()).toBe('Patient profile');
    expect(page.crumbs().filter(c => c.current)).toHaveLength(1);
  });

  it('translates without replacing the routed screen or its unsaved draft', async () => {
    const component = await harness.navigateByUrl('/patients', Screen);
    const input = harness.routeNativeElement!.querySelector('input')!;
    input.value = 'Preserve this draft';
    translate.use('ar');
    await harness.fixture.whenStable();
    expect(page.title()).toBe('المرضى');
    expect(TestBed.inject(Title).getTitle()).toBe('المرضى | Configured clinic / العيادة');
    expect(harness.routeDebugElement!.componentInstance).toBe(component);
    expect(harness.routeNativeElement!.querySelector('input')).toBe(input);
    expect(input.value).toBe('Preserve this draft');
  });

  it('only links existing authorized ancestors, including Admin and SuperAdmin access', async () => {
    await harness.navigateByUrl('/patients');
    expect(page.crumbs()[0].destination).toBeNull();
    for (const authorized of ['Ceo', 'Admin', 'SuperAdmin']) {
      role.set(authorized);
      expect(page.crumbs()[0].destination).toBe('/home');
    }
    role.set('Owner');
    expect(page.crumbs()[0].destination).toBeNull();
  });

  it('leaves context intact when an unsaved-form guard cancels navigation', async () => {
    await harness.navigateByUrl('/guarded');
    await harness.navigateByUrl('/patients');
    expect(TestBed.inject(Router).url).toBe('/guarded');
    expect(page.title()).toBe('Patient profile');
  });

  it('can initialize after a direct navigation and clears context outside the shell', async () => {
    await harness.navigateByUrl('/lazy/record/1');
    const fresh = TestBed.runInInjectionContext(() => new PageContext());
    expect(fresh.title()).toBe('Patient profile');
    await harness.navigateByUrl('/login');
    expect(page.crumbs()).toEqual([]);
  });

  it('explicitly covers every authenticated screen with translated route metadata', () => {
    const shell = applicationRoutes.find(route => route.children)!;
    const screens = shell.children!.filter(route => route.loadComponent || route.component);
    expect(screens).toHaveLength(23);
    for (const route of screens) {
      const context = route.data?.['pageContext'] as PageContextData;
      expect(context?.titleKey, route.path).toBeTruthy();
      expect(route.data?.['roles'], route.path).toBeTruthy();
    }
  });
});
