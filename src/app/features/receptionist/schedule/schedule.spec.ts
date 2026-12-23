import { RoomService } from '../../../core/services/room.service';
import { ClinicianService } from '../../../core/services/clinician.service';
import { AppointmentWorkflowService } from '../../../core/services/appointment-workflow.service';
import { signal } from '@angular/core';
import '@angular/compiler';
import { describe, it, expect, beforeEach } from 'vitest';
import { ScheduleComponent } from './schedule';
import { AbsenceRecovery } from '../../../shared/components/absence-recovery/absence-recovery';
import { ReceptionistService } from '../../../core/services/receptionist.service';
import { BillingService } from '../../../core/services/billing.service';
import { MessageService } from 'primeng/api';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

describe('ScheduleComponent API Unit Tests', () => {
  let component: ScheduleComponent;
  let receptionistService: ReceptionistService;
  let billingService: BillingService;
  let messageService: MessageService;

  beforeEach(() => {
    messageService = new MessageService();

    const baseInjector = Injector.create({
      providers: [{ provide: MessageService, useValue: messageService }]
    });

    receptionistService = runInInjectionContext(baseInjector, () => new ReceptionistService());
    billingService = runInInjectionContext(baseInjector, () => new BillingService());

    // Populate API signal state on ReceptionistService
    receptionistService.todaySessions.set([
      {
        id: 101,
        patientId: 1,
        patientName: 'Ahmed Fathy',
        doctorId: '10',
        doctorName: 'Dr. Omar',
        roomId: 1,
        roomName: 'Room 1',
        appointmentType: 'Session',
        startTime: '2026-10-23T09:00:00',
        status: 'In Progress'
      },
      {
        id: 102,
        patientId: 2,
        patientName: 'Mona Zaki',
        doctorId: '11',
        doctorName: 'Dr. Sarah',
        roomId: 2,
        roomName: 'Room 2',
        appointmentType: 'Assessment',
        startTime: '2026-10-23T11:00:00',
        status: 'Confirmed'
      },
      {
        id: 103,
        patientId: 3,
        patientName: 'Omar Hassan',
        doctorId: '10',
        doctorName: 'Dr. Omar',
        roomId: 1,
        roomName: 'Room 1',
        appointmentType: 'Session',
        startTime: '2026-10-23T08:00:00',
        status: 'Completed'
      }
    ]);

    TestBed.configureTestingModule({
      providers: [
        { provide: ReceptionistService, useValue: receptionistService },
        { provide: BillingService, useValue: billingService },
        { provide: MessageService, useValue: messageService },
        { provide: RoomService, useValue: {rooms:signal([])} },
        { provide: ClinicianService, useValue: {clinicians:signal([])} },
        { provide: AppointmentWorkflowService, useValue: {mutation:{busy:()=>false},transition:vi.fn(()=>of(null)),noShow:vi.fn(()=>of(null)),cancel:vi.fn(()=>of(null))} }
      ]
    });

    component = TestBed.runInInjectionContext(() => new ScheduleComponent());
  });

  it('should filter today sessions from ReceptionistService by status and calculate KPI counts', () => {
    expect(component.totalTodayCount).toBe(3);
    expect(component.inProgressCount).toBe(1);
    expect(component.upcomingCount).toBe(1);
    expect(component.completedCount).toBe(1);

    component.selectedFilter = 'In Progress';
    const inProgressSlots = component.filteredSchedule;
    const inProgressCount = inProgressSlots.reduce((acc, slot) => acc + slot.sessions.length, 0);
    expect(inProgressCount).toBe(1);
    inProgressSlots.forEach((slot) => {
      slot.sessions.forEach((s) => expect(component.getMappedStatus(s.status)).toBe('In Progress'));
    });

    component.selectedFilter = 'Upcoming';
    const upcomingSlots = component.filteredSchedule;
    const upcomingCount = upcomingSlots.reduce((acc, slot) => acc + slot.sessions.length, 0);
    expect(upcomingCount).toBe(1);
    upcomingSlots.forEach((slot) => {
      slot.sessions.forEach((s) => {
        expect(['Pending', 'Confirmed']).toContain(component.getMappedStatus(s.status));
      });
    });
  });

  it('should map distinct CSS classes based on numeric or string session status', () => {
    expect(component.getStatusClass('Completed')).toBe('status-completed');
    expect(component.getStatusClass(3)).toBe('status-unknown');
    expect(component.getStatusClass('In Progress')).toBe('status-in-progress');
    expect(component.getStatusClass(2)).toBe('status-unknown');
    expect(component.getStatusClass('Pending')).toBe('status-pending');
    expect(component.getStatusClass(0)).toBe('status-unknown');
    expect(component.getStatusClass('Confirmed')).toBe('status-confirmed');
    expect(component.getStatusClass(1)).toBe('status-unknown');
    expect(component.getStatusClass('Cancelled')).toBe('status-cancelled');
    expect(component.getStatusClass(4)).toBe('status-unknown');
  });

  it('starts with a chronological agenda and hides unused timeline hours', () => {
    expect(component.viewMode()).toBe('Agenda');
    expect(component.filteredSessions.map(session => session.id)).toEqual([103, 101, 102]);
    expect(component.filteredSchedule.every(slot => slot.sessions.length > 0)).toBe(true);
    component.showEmptyHours = true;
    expect(component.filteredSchedule.some(slot => slot.sessions.length === 0)).toBe(true);
    expect(component.filteredSchedule.flatMap(slot => slot.sessions).map(session => session.id)).toEqual([103, 101, 102]);
  });

  it('sorts out-of-hours sessions in Cairo time without losing sessions with missing times', () => {
    const session = receptionistService.todaySessions()[0];
    receptionistService.todaySessions.set([
      {...session, id: 1, startTime: '2026-12-18T18:00:00Z'},
      {...session, id: 2, startTime: '2026-12-18T03:00:00Z'},
      {...session, id: 3, startTime: ''}
    ]);
    expect(component.filteredSessions.map(s => s.id)).toEqual([2, 1, 3]);
    expect(component.filteredSchedule.map(slot => slot.time)).toEqual(['05:00 AM', '08:00 PM', '-']);
    expect(component.filteredSchedule.flatMap(slot => slot.sessions)).toHaveLength(3);
  });

  it('uses the same combined filters for agenda and timeline, with no empty results rows', () => {
    component.selectedFilter = 'Upcoming';
    component.selectedDoctorFilter = '11';
    component.selectedRoomFilter = '2';
    component.searchQuery = 'Mona';
    expect(component.hasActiveFilters).toBe(true);
    expect(component.filteredSessions.map(s => s.id)).toEqual([102]);
    expect(component.filteredSchedule.flatMap(slot => slot.sessions).map(s => s.id)).toEqual([102]);
    component.searchQuery = 'No matching patient';
    expect(component.filteredSessions).toEqual([]);
    expect(component.filteredSchedule).toEqual([]);
  });

  it('keeps a single session expanded and allows closing it', () => {
    component.toggleSessionDetails(101);
    expect(component.expandedSessionId()).toBe(101);
    component.toggleSessionDetails(102);
    expect(component.expandedSessionId()).toBe(102);
    component.toggleSessionDetails(102);
    expect(component.expandedSessionId()).toBeNull();
  });

  it('delegates check-in and check-out to the same workflow as the dashboard', async () => {
    await component.checkInSession(102);
    expect(component.workflow.transition).toHaveBeenCalledWith(102,'In Progress');
    await component.checkoutSession(101);
    expect(component.workflow.transition).toHaveBeenCalledWith(101,'Completed');
  });
  it('records absence through the separate no-show workflow', async () => {
    await component.markPatientAbsent(102);
    expect(component.workflow.noShow).toHaveBeenCalledWith(102);
  });

  it('should reset filters cleanly', () => {
    component.searchQuery = 'Ahmed';
    component.selectedDoctorFilter = '10';
    component.selectedRoomFilter = '1';
    component.selectedFilter = 'Completed';

    component.resetFilters();

    expect(component.searchQuery).toBe('');
    expect(component.selectedDoctorFilter).toBe('');
    expect(component.selectedRoomFilter).toBe('');
    expect(component.selectedFilter).toBe('All');
  });
  it('refreshes the filtered schedule, summary and absence queue together', () => {
    const sessions = vi.spyOn(receptionistService, 'getTodaySessions').mockImplementation(() => {});
    const stats = vi.spyOn(receptionistService, 'getDashboardStats').mockImplementation(() => {});
    const refresh = vi.fn(async () => {});
    vi.spyOn(component, 'absenceRecovery').mockReturnValue({ refresh } as unknown as AbsenceRecovery);
    component.searchQuery = 'Ahmed';
    component.selectedDoctorFilter = '10';
    component.selectedRoomFilter = '1';

    component.refreshSchedule();

    expect(sessions).toHaveBeenCalledWith({ search: 'Ahmed', doctorId: '10', roomId: '1' });
    expect(stats).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });
  it('opens the Needs Attention modal through the existing recovery component', () => {
    const toggleQueue=vi.fn();
    vi.spyOn(component,'absenceRecovery').mockReturnValue({toggleQueue} as unknown as AbsenceRecovery);
    component.toggleAttention();expect(toggleQueue).toHaveBeenCalledOnce();
  });
  it('uses Cairo dates for arrival and waits for end before exposing no-show', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-06T22:30:00Z'));
      const visit = {id: 700, patientId: 1, patientName: 'UAT Cairo', appointmentType: 'Session', status: 'Pending', startTime: '2026-11-07T08:00:00Z', endTime: '2026-11-07T09:00:00Z'};
      expect(component.canArrive(visit)).toBe(true);
      expect(component.canArrive({...visit,startTime:'2026-11-06T08:00:00Z'})).toBe(false);
      expect(component.canArrive({...visit,startTime:'2026-11-08T08:00:00Z'})).toBe(false);
      expect(component.canRecordNoShow(visit)).toBe(false);
      vi.setSystemTime(new Date(visit.endTime));
      expect(component.canRecordNoShow(visit)).toBe(false);
      vi.setSystemTime(new Date('2026-11-07T09:01:00Z'));
      expect(component.canRecordNoShow(visit)).toBe(true);
      expect(component.canRecordNoShow({...visit,actualCheckIn:'2026-11-07T08:00:00Z'})).toBe(false);
      expect(component.canRecordNoShow({...visit,treatmentStartedAt:'2026-11-07T08:00:00Z'})).toBe(false);
      expect(component.canRecordNoShow({...visit,status:'NoShow'})).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it('uses server eligibility for assessment no-show instead of the approximate time or device clock', () => {
    const visit = { id: 701, patientId: 1, appointmentType: 'Assessment', status: 'Pending', startTime: '2000-01-01T08:00:00Z', endTime: '2000-01-01T08:00:00Z' };
    expect(component.canRecordNoShow(visit)).toBe(false);
    expect(component.canRecordNoShow({ ...visit, canMarkNoShow: false })).toBe(false);
    expect(component.canRecordNoShow({ ...visit, canMarkNoShow: true })).toBe(true);
    expect(component.canRecordNoShow({ ...visit, canMarkNoShow: true, actualCheckIn: visit.startTime })).toBe(false);
  });

});
