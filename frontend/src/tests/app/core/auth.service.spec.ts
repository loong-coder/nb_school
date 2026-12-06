import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from '../../../app/core/auth.service';
import { User } from '../../../app/core/models';

const admin: User = {
  id: 1,
  name: '管理员',
  email: 'admin@test.com',
  gender: true,
  role: 1,
  phoneNo: '1',
  disable: false,
  avatar: null,
  registerDate: null,
  lastLoginDate: null,
  updateDate: null,
};

const student: User = { ...admin, id: 3, name: '学生', role: 3 };

const payload = {
  email: 'admin@test.com',
  passWord: 'pass1234',
  randomCode: 'r1',
  code: 'abcde',
};

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('login stores token then fetches and stores user', () => {
    let result: User | undefined;
    service.login(payload).subscribe((r) => (result = r));

    const login = httpMock.expectOne('/api/user/login');
    expect(login.request.method).toBe('POST');
    expect(login.request.body).toEqual({ data: payload });
    login.flush({ code: 200, message: 'success', data: { token: 't1' } });

    const detail = httpMock.expectOne('/api/user/detail');
    expect(localStorage.getItem('token')).toBe('t1');
    detail.flush({ code: 200, message: 'success', data: admin });

    expect(result).toEqual(admin);
    expect(localStorage.getItem('userType')).toBe('admin');
    expect(JSON.parse(localStorage.getItem('user') ?? 'null')).toEqual(admin);
    expect(service.isAdmin()).toBe(true);
  });

  it('student is not admin', () => {
    service.login({ ...payload, email: 'student@test.com' }).subscribe();
    httpMock.expectOne('/api/user/login').flush({ code: 200, message: 'success', data: { token: 't2' } });
    httpMock.expectOne('/api/user/detail').flush({ code: 200, message: 'success', data: student });

    expect(service.isAdmin()).toBe(false);
    expect(service.isSuperAdmin()).toBe(false);
    expect(localStorage.getItem('userType')).toBe('student');
  });

  it('logout clears session', () => {
    localStorage.setItem('token', 't1');
    localStorage.setItem('userType', 'admin');
    service.logout();

    const req = httpMock.expectOne('/api/user/logout');
    expect(req.request.method).toBe('POST');
    req.flush({ code: 200, message: 'success', data: true });

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('userType')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });
});
