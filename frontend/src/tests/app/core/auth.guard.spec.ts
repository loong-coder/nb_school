import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { adminGuard, adminOnlyGuard, authGuard } from '../../../app/core/auth.guard';
import { AuthService } from '../../../app/core/auth.service';
import { User } from '../../../app/core/models';

const teacher: User = {
  id: 2,
  name: '老师',
  email: 'teacher@test.com',
  gender: true,
  role: 2,
  phoneNo: '1',
  disable: false,
  avatar: null,
  registerDate: null,
  lastLoginDate: null,
  updateDate: null,
};

describe('auth guards', () => {
  const user = signal<User | null>(null);
  const auth = {
    isLoggedIn: vi.fn(),
    user,
    ensureUser: vi.fn(() => of(null)),
  };
  const router = {
    url: '/',
    createUrlTree: vi.fn((commands: unknown[]) => commands),
    navigate: vi.fn(),
  };

  beforeEach(() => {
    auth.isLoggedIn.mockReset();
    auth.ensureUser.mockReset();
    auth.ensureUser.mockReturnValue(of(null));
    user.set(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
      ],
    });
  });

  const run = (guard: CanActivateFn) =>
    TestBed.runInInjectionContext(() => guard({} as never, {} as never));

  it('authGuard redirects anonymous to /login', () => {
    auth.isLoggedIn.mockReturnValue(false);
    expect(run(authGuard)).toEqual(['/login']);
  });

  it('authGuard allows logged-in user', () => {
    auth.isLoggedIn.mockReturnValue(true);
    expect(run(authGuard)).toBe(true);
  });

  it('adminGuard redirects anonymous to /login', () => {
    auth.isLoggedIn.mockReturnValue(false);
    expect(run(adminGuard)).toEqual(['/login']);
  });

  it('adminGuard redirects student to /', () => {
    auth.isLoggedIn.mockReturnValue(true);
    user.set({ ...teacher, id: 3, role: 3 });
    expect(run(adminGuard)).toEqual(['/']);
  });

  it('adminGuard allows teacher', () => {
    auth.isLoggedIn.mockReturnValue(true);
    user.set(teacher);
    expect(run(adminGuard)).toBe(true);
  });

  it('adminOnlyGuard redirects teacher to /admin/courses', () => {
    user.set(teacher);
    expect(run(adminOnlyGuard)).toEqual(['/admin/courses']);
  });

  it('adminOnlyGuard allows admin', () => {
    user.set({ ...teacher, role: 1 });
    expect(run(adminOnlyGuard)).toBe(true);
  });
});
