import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../app/core/auth.service';
import { User } from '../../../../app/core/models';
import { StudentLayout } from '../../../../app/layout/student-layout/student-layout';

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
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('shows login link when anonymous', () => {
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('登录/注册');
  });

  it('shows user name when logged in and refreshes from the backend', () => {
    localStorage.setItem('token', 't');
    userSignal.set(user);
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(user.name);
    expect(auth.refreshUser).toHaveBeenCalled();
  });

  it('offers the admin area only to admins and teachers', () => {
    userSignal.set(user);
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    expect(fixture.componentInstance.canManage()).toBe(false);

    userSignal.set({ ...user, role: 1 });
    expect(fixture.componentInstance.canManage()).toBe(true);
    userSignal.set({ ...user, role: 2 });
    expect(fixture.componentInstance.canManage()).toBe(true);
  });

  it('renders a single header search box', () => {
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.search-box input').length).toBe(1);
  });

  it('submits the header search to the courses page', () => {
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture.componentInstance.keyword = 'java';
    fixture.componentInstance.search();

    expect(navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { title: 'java' } });
  });

  it('submits the header search when Enter is pressed in the input', () => {
    const fixture = TestBed.createComponent(StudentLayout);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const input: HTMLInputElement = fixture.nativeElement.querySelector('.search-box input');
    input.value = 'java';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));

    expect(navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { title: 'java' } });
  });
});
