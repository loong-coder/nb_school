import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { vi } from 'vitest';

import { authInterceptor } from '../../../app/core/auth.interceptor';

describe('authInterceptor', () => {
  let httpMock: HttpTestingController;
  let http: HttpClient;
  const router = {
    url: '/admin/users',
    navigate: vi.fn(),
  };
  const message = { error: vi.fn() };

  beforeEach(() => {
    localStorage.clear();
    router.navigate.mockClear();
    message.error.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
        { provide: NzMessageService, useValue: message },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('adds Authorization header when token exists', () => {
    localStorage.setItem('token', 'abc');
    http.get('/api/user/detail').subscribe();
    const req = httpMock.expectOne('/api/user/detail');
    expect(req.request.headers.get('Authorization')).toBe('abc');
    req.flush({ code: 200, message: 'success', data: {} });
  });

  it('clears session and navigates to login on 401', () => {
    localStorage.setItem('token', 'abc');
    localStorage.setItem('userType', 'admin');
    let error: unknown;
    http.get('/api/user/detail').subscribe({ error: (e) => (error = e) });

    const req = httpMock.expectOne('/api/user/detail');
    req.flush({ code: 401, message: 'Token认证失败' }, { status: 401, statusText: 'Unauthorized' });

    expect(error).toBeTruthy();
    expect(localStorage.getItem('token')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('shows message on 400 and rethrows', () => {
    let error: unknown;
    http.post('/api/user/login', {}).subscribe({ error: (e) => (error = e) });

    const req = httpMock.expectOne('/api/user/login');
    req.flush({ code: 400, message: '验证码错误' }, { status: 400, statusText: 'Bad Request' });

    expect(error).toBeTruthy();
    expect(message.error).toHaveBeenCalledWith('验证码错误');
  });

  it('throws when HTTP 200 body carries a non-200 code', () => {
    let error: unknown;
    http.get('/api/course/pageCourseList').subscribe({ error: (e) => (error = e) });

    const req = httpMock.expectOne('/api/course/pageCourseList');
    req.flush({ code: 400, message: '验证码错误' });

    expect(error).toBeTruthy();
    expect(message.error).toHaveBeenCalledWith('验证码错误');
  });
});
