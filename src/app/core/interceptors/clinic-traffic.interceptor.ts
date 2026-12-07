import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LiveRefresh } from '../services/live-refresh';

export const clinicTrafficInterceptor: HttpInterceptorFn = (request, next) => {
  const base = environment.apiUrl.replace(/\/$/, '') + '/';
  if (!request.url.startsWith(base) || !request.headers.has('Authorization')) return next(request);
  const path = request.url.slice(base.length).split('?')[0];
  if (/^auth\//i.test(path)) return next(request);

  const refresh = inject(LiveRefresh);
  if (request.method === 'GET') {
    const began = refresh.beginRead();
    return next(request).pipe(tap(event => {
      if (event instanceof HttpResponse) refresh.completeRead(path, began);
    }));
  }

  // The operation UUID correlates transport echoes. Existing business idempotency keys remain authoritative.
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) || !globalThis.crypto?.randomUUID) return next(request);
  const id = globalThis.crypto.randomUUID();
  refresh.beginWrite(id);
  return next(request.clone({ setHeaders: { 'X-Clinic-Operation': id } })).pipe(
    tap(event => { if (event instanceof HttpResponse) refresh.endWrite(id, true); }),
    finalize(() => refresh.endWrite(id, false)),
  );
};
