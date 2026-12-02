import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth';
import { ClinicInvalidation, LiveRefresh } from './live-refresh';
import { ReceptionEvents } from './reception-api';
import { Subject } from 'rxjs';

const retryDelays = [0, 1500, 5000, 15000, 30000];

function denied(error: unknown) {
  return /\b(401|403)\b/.test(error instanceof Error ? error.message : '');
}

@Injectable({ providedIn: 'root' })
export class ClinicConnection {
  private readonly auth = inject(AuthService);
  private readonly refresh = inject(LiveRefresh);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private connection?: HubConnection;
  private token: string | null = null;
  private retry?: ReturnType<typeof setTimeout>;
  private statusDelay?: ReturnType<typeof setTimeout>;
  private attempt = 0;
  private starting = false;
  private permanent = false;
  private serial = Promise.resolve();
  private hiddenAt = 0;
  private wasOffline = false;
  private readonly inboxWake = new Subject<void>();
  readonly inboxChanges = this.inboxWake.asObservable();
  readonly stale = signal(false);
  refreshActive() { this.refresh.recover(); }

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    inject(ReceptionEvents).changed.pipe(takeUntilDestroyed()).subscribe(resource => {
      if (this.connection?.state === HubConnectionState.Connected) return;
      const related = resource === 'appointments' ? [{ resource: 'capacity' as const }, { resource: 'billing' as const }] : [];
      this.refresh.invalidate([{ resource }, ...related]);
    });
    const browser = this.document.defaultView!;
    const offline = () => {
      this.wasOffline = true;
      if (this.connection) this.markStale();
    };
    const wake = () => {
      if (this.document.hidden || this.permanent) return;
      this.refresh.flushSoon();
      if (this.wasOffline && this.connection?.state === HubConnectionState.Connected) this.connected();
      if (this.connection?.state === HubConnectionState.Disconnected) {
        if (!this.starting) this.attempt = 0;
        void this.start();
      }
    };
    const visibility = () => {
      if (this.document.hidden) this.hiddenAt = Date.now();
      else {
        if (this.hiddenAt && Date.now() - this.hiddenAt >= 60000 && this.connection?.state === HubConnectionState.Connected) {
          this.refresh.recover();
          this.inboxWake.next();
        }
        this.hiddenAt = 0;
        wake();
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key === 'mediqova-token' || event.key === null) {
        // A different tab changed the session. Route through logout before reading under another identity.
        if (this.token && (event.key === null || event.newValue !== this.token)) this.auth.endLocalSession();
      }
    };
    this.document.addEventListener('visibilitychange', visibility);
    browser.addEventListener('online', wake);
    browser.addEventListener('offline', offline);
    browser.addEventListener('storage', storage);
    const connect = () => this.switchSession(this.auth.currentUser() ? this.auth.getToken() : null);
    this.auth.sessionChanges.pipe(takeUntilDestroyed()).subscribe(connect);
    connect();
    this.destroy.onDestroy(() => {
      this.document.removeEventListener('visibilitychange', visibility);
      browser.removeEventListener('online', wake);
      browser.removeEventListener('offline', offline);
      browser.removeEventListener('storage', storage);
      this.switchSession(null);
    });
  }

  private switchSession(token: string | null) {
    if (token === this.token) return;
    this.token = token;
    this.permanent = false;
    this.wasOffline = false;
    this.attempt = 0;
    clearTimeout(this.retry);
    clearTimeout(this.statusDelay);
    this.statusDelay = undefined;
    this.stale.set(false);
    this.refresh.reset();
    const previous = this.connection;
    this.connection = undefined;
    this.starting = false;
    this.serial = this.serial.then(async () => {
      await previous?.stop().catch(() => undefined);
      if (!token || token !== this.token) return;
      const connection = new HubConnectionBuilder()
        .withUrl(`${environment.apiUrl.replace(/\/$/, '')}/realtime`, {
          accessTokenFactory: () => this.token === token ? token : '',
          withCredentials: false,
        })
        .configureLogging(LogLevel.None)
        .withAutomaticReconnect({ nextRetryDelayInMilliseconds: context =>
          denied(context.retryReason) || context.previousRetryCount >= retryDelays.length ? null :
            retryDelays[context.previousRetryCount] + Math.floor(Math.random() * 400),
        })
        .build();
      this.connection = connection;
      connection.on('ClinicChanged', (event: ClinicInvalidation) => {
        if (this.connection === connection) this.refresh.receive(event);
      });
      connection.on('NotificationsChanged', () => {
        if (this.connection === connection) this.inboxWake.next();
      });
      connection.onreconnecting(() => { if (this.connection === connection) this.markStale(); });
      connection.onreconnected(() => { if (this.connection === connection) this.connected(); });
      connection.onclose(error => {
        if (this.connection !== connection) return;
        this.markStale();
        if (error && denied(error)) this.forbid(error);
        else void this.start();
      });
      this.markStale();
      void this.start();
    });
  }

  private async start() {
    const connection = this.connection;
    if (!connection || this.starting || this.permanent || this.document.hidden ||
        this.document.defaultView?.navigator.onLine === false || connection.state !== HubConnectionState.Disconnected) return;
    clearTimeout(this.retry);
    this.starting = true;
    try {
      await connection.start();
      if (this.connection === connection) this.connected();
    } catch (error) {
      if (this.connection !== connection) return;
      if (denied(error)) this.forbid(error);
      else if (this.attempt < retryDelays.length)
        this.retry = setTimeout(() => void this.start(), retryDelays[this.attempt++] + Math.floor(Math.random() * 400));
    } finally {
      if (this.connection === connection) this.starting = false;
    }
  }

  private connected() {
    this.wasOffline = false;
    this.attempt = 0;
    clearTimeout(this.statusDelay);
    this.statusDelay = undefined;
    this.stale.set(false);
    this.refresh.recover();
    this.inboxWake.next();
  }

  private markStale() {
    if (this.statusDelay) return;
    this.statusDelay = setTimeout(() => {
      this.statusDelay = undefined;
      this.stale.set(true);
    }, 8000);
  }

  private forbid(error: unknown) {
    this.permanent = true;
    clearTimeout(this.statusDelay);
    this.statusDelay = undefined;
    this.stale.set(true);
    if (/\b401\b/.test(error instanceof Error ? error.message : '') && this.auth.getToken() === this.token)
      this.auth.logout();
  }
}
