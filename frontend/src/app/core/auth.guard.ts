import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isLoggedIn() ? true : router.createUrlTree(['/login']);
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/login']);
  }

  const user = auth.user();
  if (user) {
    return user.role === 1 || user.role === 2
      ? true
      : router.createUrlTree(['/']);
  }

  return auth.ensureUser().pipe(
    map((loaded) =>
      loaded && (loaded.role === 1 || loaded.role === 2)
        ? true
        : router.createUrlTree([loaded ? '/' : '/login']),
    ),
    catchError(() => of(router.createUrlTree(['/login']))),
  );
};

export const adminOnlyGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const user = auth.user();
  if (user) {
    if (user.role === 1) {
      return true;
    }
    if (user.role === 2) {
      return router.createUrlTree(['/admin/courses']);
    }
    return router.createUrlTree(['/']);
  }

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/login']);
  }

  return auth.ensureUser().pipe(
    map((loaded) => {
      if (loaded?.role === 1) {
        return true;
      }
      return router.createUrlTree([
        loaded?.role === 2 ? '/admin/courses' : loaded ? '/' : '/login',
      ]);
    }),
    catchError(() => of(router.createUrlTree(['/login']))),
  );
};
