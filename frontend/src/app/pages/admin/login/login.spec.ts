import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { User } from '../../../core/models';
import { AdminLoginPage } from './login';

const baseUser: User = {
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

describe('AdminLoginPage', () => {
  const auth = { login: vi.fn(() => of(baseUser)), logout: vi.fn() };
  const api = {
    get: vi.fn(() => of({ captchaImg: 'data:image/jpeg;base64,x', randomCode: 'r1' })),
  };
  const router = { navigate: vi.fn() };
  const message = { error: vi.fn() };

  beforeEach(async () => {
    auth.login.mockReset();
    auth.login.mockReturnValue(of(baseUser));
    auth.logout.mockClear();
    api.get.mockClear();
    router.navigate.mockClear();
    message.error.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminLoginPage],
      providers: [
        provideNoopAnimations(),
        { provide: AuthService, useValue: auth },
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: NzMessageService, useValue: message },
      ],
    }).compileComponents();
  });

  const submit = () => {
    const fixture = TestBed.createComponent(AdminLoginPage);
    fixture.detectChanges();
    fixture.componentInstance.form.setValue({
      email: 'admin@test.com',
      passWord: 'admin123',
      code: 'abcde',
      randomCode: 'r1',
    });
    fixture.componentInstance.submit();
  };

  it('routes admins to the dashboard', () => {
    submit();
    expect(auth.login).toHaveBeenCalledWith(
      {
        email: 'admin@test.com',
        passWord: 'admin123',
        code: 'abcde',
        randomCode: 'r1',
      },
      'admin',
    );
    expect(router.navigate).toHaveBeenCalledWith(['/admin/dashboard']);
  });

  it('routes teachers to courses', () => {
    auth.login.mockReturnValue(of({ ...baseUser, id: 2, role: 2, name: '老师' }));
    submit();
    expect(router.navigate).toHaveBeenCalledWith(['/admin/courses']);
  });

  it('rejects students', () => {
    auth.login.mockReturnValue(of({ ...baseUser, id: 3, role: 3, name: '学生' }));
    submit();
    expect(auth.logout).toHaveBeenCalled();
    expect(message.error).toHaveBeenCalledWith('仅管理员/教师可登录');
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
