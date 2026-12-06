import { Injectable, Signal, inject, signal } from '@angular/core';
import { Observable, catchError, of, switchMap, tap } from 'rxjs';

import { ApiService } from './api.service';
import { LoginPayload, LoginResult, User } from './models';
import {
  UserType,
  clearCachedMenus,
  clearSession as clearStoredSession,
  getToken,
  getStoredUser,
  getUserType,
  saveToken,
  saveUser,
  saveUserType,
} from './session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly userState = signal<User | null>(getStoredUser());
  private readonly userTypeState = signal<UserType | null>(getUserType());

  readonly user: Signal<User | null> = this.userState.asReadonly();
  readonly userType: Signal<UserType | null> = this.userTypeState.asReadonly();

  isLoggedIn(): boolean {
    return !!getToken();
  }

  isAdmin(): boolean {
    const user = this.userState();
    return !!user && (user.role === 1 || user.role === 2);
  }

  isSuperAdmin(): boolean {
    return this.userState()?.role === 1;
  }

  login(payload: LoginPayload): Observable<User> {
    return this.api.post<LoginResult>('/user/login', payload).pipe(
      switchMap((result) => {
        saveToken(result.token);
        return this.api.get<User>('/user/detail');
      }),
      tap((user) => {
        const userType: UserType = user.role === 3 ? 'student' : 'admin';
        saveUserType(userType);
        saveUser(user);
        this.userTypeState.set(userType);
        this.userState.set(user);
      }),
    );
  }

  logout(): void {
    if (getToken()) {
      this.api.post<boolean>('/user/logout', {}).subscribe({
        next: () => undefined,
        error: () => undefined,
      });
    }
    this.clearSession();
  }

  refreshUser(): Observable<User> {
    return this.api.get<User>('/user/detail').pipe(
      tap((user) => {
        saveUser(user);
        this.userState.set(user);
      }),
    );
  }

  ensureUser(): Observable<User | null> {
    const current = this.userState();
    if (current) {
      return of(current);
    }
    if (!getToken()) {
      return of(null);
    }
    return this.refreshUser().pipe(catchError(() => of(null)));
  }

  clearSession(): void {
    clearStoredSession();
    clearCachedMenus();
    this.userState.set(null);
    this.userTypeState.set(null);
  }
}
