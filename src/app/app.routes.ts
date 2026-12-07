import { Routes } from '@angular/router';
import { AppLayoutComponent } from './layout/app-layout/app-layout';
import { authGuard } from './core/guards/auth-guard';
import { roleGuard } from './core/guards/role-guard';
import { receptionContext, seniorContext, doctorContext, ceoContext, insuranceContext, PageContextData } from './core/services/page-context';

const page = (titleKey: string, ...parents: NonNullable<PageContextData['parents']>): PageContextData => ({ titleKey, parents });

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./features/auth/login/login').then(m => m.Login) },
  { 
    path: '', 
    component: AppLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: 'notifications/:id', loadComponent: () => import('./features/notifications/inbox-center').then(m => m.InboxDestination), canActivate: [roleGuard], data: { pageContext: page('INBOX.DETAILS', { labelKey: 'INBOX.TITLE', destination: '/notifications' }), roles: ['Receptionist', 'Senior', 'Doctor', 'Ceo', 'Admin', 'Owner'] } },
      { path: 'notifications', loadComponent: () => import('./features/notifications/inbox-center').then(m => m.InboxCenter), canActivate: [roleGuard], data: { pageContext: page('INBOX.TITLE'), roles: ['Receptionist', 'Senior', 'Doctor', 'Ceo', 'Admin', 'Owner'] } },
      { path: 'receptionist/dashboard', loadComponent: () => import('./features/receptionist/dashboard/dashboard').then(m => m.Dashboard), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.DASHBOARD', receptionContext), roles: ['Receptionist', 'Ceo'] } },
      { path: 'receptionist/patients', loadComponent: () => import('./features/receptionist/patients/patients').then(m => m.PatientsComponent), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.PATIENTS', receptionContext), roles: ['Receptionist', 'Ceo'] } },
      { path: 'receptionist/bookings', loadComponent: () => import('./features/receptionist/bookings/bookings').then(m => m.BookingsComponent), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.BOOKINGS', receptionContext), roles: ['Receptionist', 'Ceo'] } },
      { path: 'receptionist/schedule', loadComponent: () => import('./features/receptionist/schedule/schedule').then(m => m.ScheduleComponent), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.TODAYS_SCHEDULE', receptionContext), roles: ['Receptionist', 'Ceo'] } },
      { path: 'receptionist/rooms', loadComponent: () => import('./features/receptionist/rooms/rooms').then(m => m.RoomsComponent), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.ROOMS', receptionContext), roles: ['Receptionist', 'Ceo'] } },
      { path: 'receptionist/insurance', loadComponent: () => import('./features/receptionist/insurance/insurance').then(m => m.InsuranceComponent), canActivate: [roleGuard], data: { pageContext: page('RECEPTIONIST.INSURANCE_TITLE', receptionContext), roles: ['Receptionist', 'Ceo'] } },
      { path: 'receptionist/billing', loadComponent: () => import('./features/receptionist/billing/billing').then(m => m.BillingComponent), canActivate: [roleGuard], data: { pageContext: page('NAVIGATION.PATIENT_BILLING', receptionContext), roles: ['Receptionist', 'Ceo', 'Owner'] } },
      
      // ── Senior Therapist Routes ──
      { path: 'senior/dashboard', loadComponent: () => import('./features/senior/live-dashboard/live-dashboard').then(m => m.LiveDashboard), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.DASHBOARD', seniorContext), roles: ['Senior', 'Ceo'] } },
      { path: 'senior/assessment-form', canDeactivate: [(component: {canLeave:()=>boolean}) => component.canLeave()], loadComponent: () => import('./features/senior/assessment-form/assessment-form').then(m => m.AssessmentForm), canActivate: [roleGuard], data: { pageContext: page('SENIOR.ASSESSMENT_FORM_TITLE', seniorContext), roles: ['Senior', 'Ceo'] } },
      { path: 'senior/re-assessment-form', loadComponent: () => import('./features/senior/re-assessment-form/re-assessment-form').then(m => m.ReAssessmentForm), canActivate: [roleGuard], data: { pageContext: { ...page('DOCTOR.REASSESSMENT_QUEUE', seniorContext), queryContext: { parameter: 'requestId', titleKey: 'DOCTOR.REASSESSMENT' } }, roles: ['Senior', 'Ceo'] } },
      { path: 'senior/absence-coverage', loadComponent: () => import('./features/senior/absence-coverage/absence-coverage').then(m => m.AbsenceCoverage), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.ABSENCE_COVERAGE', seniorContext), roles: ['Senior', 'Ceo'] } },
      { path: 'senior/session-notes/:appointmentId', loadComponent: () => import('./features/doctor/session-workspace/session-workspace').then(m => m.SessionWorkspace), canActivate: [roleGuard], canDeactivate: [(component: {canLeave:()=>boolean}) => component.canLeave()], data: { pageContext: page('DOCTOR.SESSION_NOTES', seniorContext), roles: ['Senior', 'Ceo'] } },
      
      // ── Doctor Routes ──
      { path: 'doctor', redirectTo: 'doctor/dashboard', pathMatch: 'full' },
      { path: 'doctor/dashboard', loadComponent: () => import('./features/doctor/dashboard/dashboard').then(m => m.Dashboard), canActivate: [roleGuard], data: { pageContext: page('DOCTOR.WORKSPACE', doctorContext), roles: ['Doctor', 'Ceo'] } },
      { path: 'doctor/session-notes/:appointmentId', loadComponent: () => import('./features/doctor/session-workspace/session-workspace').then(m => m.SessionWorkspace), canActivate: [roleGuard], canDeactivate: [(component: {canLeave:()=>boolean}) => component.canLeave()], data: { pageContext: page('DOCTOR.SESSION_NOTES', doctorContext), roles: ['Doctor', 'Ceo'] } },
      { path: 'doctor/session-notes', redirectTo:'doctor/dashboard', pathMatch:'full' },
      { path: 'doctor/patients', redirectTo:'doctor/dashboard', pathMatch:'full' },
      
      // ── CEO Routes ──
      { path: 'ceo/reports', loadComponent: () => import('./features/ceo/reports/reports').then(m => m.Reports), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.REPORTS', ceoContext), roles: ['Ceo'] } },
      { path: 'ceo/settings', loadComponent: () => import('./features/ceo/settings/settings').then(m => m.Settings), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.SYSTEM_SETTINGS', ceoContext), roles: ['Ceo'] } },
      { path: 'ceo', loadComponent: () => import('./features/ceo/dashboard/dashboard').then(m => m.Dashboard), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.OVERVIEW', ceoContext), roles: ['Ceo'] } },
      { path: 'ceo/staff', loadComponent: () => import('./features/ceo/staff-management/staff-list/staff-list.component').then(m => m.StaffListComponent), canActivate: [roleGuard], data: { pageContext: page('SIDEBAR.STAFF', ceoContext), roles: ['Ceo'] } },
      { path: 'ceo/insurance/companies', loadComponent: () => import('./features/ceo/insurance-management/insurance-management.component').then(m => m.InsuranceManagementComponent), canActivate: [roleGuard], data: { pageContext: page('CEO.INSURANCE_MANAGEMENT.TITLE', ceoContext, insuranceContext), roles: ['Ceo', 'Owner'] } },
      { path: 'ceo/insurance/legacy-recovery', loadComponent: () => import('./features/ceo/insurance-finance/legacy-recovery').then(m => m.LegacyInsuranceRecovery), canActivate: [roleGuard], data: { pageContext: page('NAVIGATION.LEGACY_RECOVERY', ceoContext, insuranceContext), roles: ['Ceo', 'Owner'] } },
      { path: 'ceo/insurance', loadComponent: () => import('./features/ceo/insurance-finance/insurance-finance').then(m => m.InsuranceFinanceComponent), canActivate: [roleGuard], data: { pageContext: { ...page('NAVIGATION.INSURANCE_FINANCE', ceoContext), queryContext: { parameter: 'companyId', titleKey: 'NAVIGATION.COMPANY_ACCOUNT' } }, roles: ['Ceo', 'Owner'] } },
    ]
  },
  { path: '**', redirectTo: 'login' }
];
