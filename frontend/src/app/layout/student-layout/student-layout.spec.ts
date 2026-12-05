import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../core/auth.service';
import { User } from '../../core/models';
import { StudentLayout } from './student-layout';

const user: User = {
  id: 3,
  name: '学生甲',
  email: 'student@test.com',
  gender: true,
  role: 3,
  phoneNo: '1',
  disable: false,
  avatar: null,
  registerDate: null,
  lastLoginDate: null,
  updateDate: null,
};

describe('StudentLayout', () => {
  const userSignal = signal<User | null>(null);
  const auth = {
    user: userSignal,
    refreshUser: vi.fn(() => of(user)),
    logout: vi.fn(),
  };

  beforeEach(async () => {
    localStorage.clear();
    userSignal.set(null);
    auth.refreshUser.mockClear();
    auth.logout.mockClear();
    await TestBed.configureTestingModule({
      imports: [StudentLayout],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('shows login link when anonymous', () => {
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('登录/注册');
  });

  it('shows user name when logged in', () => {
    localStorage.setItem('token', 't');
    userSignal.set(user);
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(user.name);
  });
});
