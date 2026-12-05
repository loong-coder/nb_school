import {
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { catchError, map, throwError } from 'rxjs';

import { ApiResponse } from './models';
import { clearSession, getToken } from './session';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const router = inject(Router);
  const message = inject(NzMessageService);
  const token = getToken();
  const authorized = token
    ? request.clone({ setHeaders: { Authorization: token } })
    : request;

  return next(authorized).pipe(
    map((event) => {
      if (event instanceof HttpResponse) {
        const body = event.body as ApiResponse<unknown> | null;
        if (body && typeof body === 'object' && body.code !== 200) {
          throw new HttpErrorResponse({ status: body.code, error: body });
        }
      }
      return event;
    }),
    catchError((error: HttpErrorResponse) => {
      const body = error.error as ApiResponse<unknown> | null;
      const code = body && typeof body === 'object' && 'code' in body ? body.code : error.status;

      if (code === 401) {
        clearSession();
        router.navigate([
          router.url.startsWith('/admin') ? '/admin/login' : '/login',
        ]);
      } else if (code !== 0) {
        message.error(body?.message || '系统异常');
      }
      return throwError(() => error);
    }),
  );
};
