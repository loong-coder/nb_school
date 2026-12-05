import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { User } from '../../../core/models';
import { StudentLoginPage } from './login';

const user: User = {
  id: 3,
  name: '学生',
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

describe('StudentLoginPage', () => {
  const auth = { login: vi.fn(() => of(user)) };
  const api = {
    get: vi.fn(() => of({ captchaImg: 'data:image/jpeg;base64,x', randomCode: 'r1' })),
    put: vi.fn(() => of(true)),
  };
  const router = { navigate: vi.fn() };

  beforeEach(async () => {
    auth.login.mockClear();
    api.get.mockClear();
    api.put.mockClear();
    router.navigate.mockClear();
    await TestBed.configureTestingModule({
      imports: [StudentLoginPage],
      providers: [
        provideNoopAnimations(),
        { provide: AuthService, useValue: auth },
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
  });

  it('logs in and navigates home', () => {
    const fixture = TestBed.createComponent(StudentLoginPage);
    fixture.detectChanges();

    fixture.componentInstance.loginForm.setValue({
      email: 'student@test.com',
      passWord: 'pass1234',
      code: 'abcde',
      randomCode: 'r1',
    });
    fixture.componentInstance.submitLogin();

    expect(auth.login).toHaveBeenCalledWith(
      {
        email: 'student@test.com',
        passWord: 'pass1234',
        code: 'abcde',
        randomCode: 'r1',
      },
      'student',
    );
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('registers then switches to login with email prefilled', () => {
    const fixture = TestBed.createComponent(StudentLoginPage);
    fixture.detectChanges();
    fixture.componentInstance.tabIndex = 1;
    fixture.detectChanges();

    fixture.componentInstance.registerForm.setValue({
      email: 'new@test.com',
      phoneNo: '13800000000',
      name: '新同学',
      gender: true,
      passWord: 'newpass1',
      checkPass: 'newpass1',
      code: 'abcde',
      randomCode: 'r1',
    });
    fixture.componentInstance.submitRegister();

    expect(api.put).toHaveBeenCalledWith('/user/signIn', {
      email: 'new@test.com',
      phoneNo: '13800000000',
      name: '新同学',
      gender: true,
      passWord: 'newpass1',
      checkPass: 'newpass1',
      code: 'abcde',
      randomCode: 'r1',
    });
    expect(fixture.componentInstance.tabIndex).toBe(0);
    expect(fixture.componentInstance.loginForm.controls.email.value).toBe('new@test.com');
  });

  it('does not register when passwords differ', () => {
    const fixture = TestBed.createComponent(StudentLoginPage);
    fixture.detectChanges();
    fixture.componentInstance.tabIndex = 1;
    fixture.detectChanges();

    fixture.componentInstance.registerForm.setValue({
      email: 'new@test.com',
      phoneNo: '13800000000',
      name: '新同学',
      gender: true,
      passWord: 'newpass1',
      checkPass: 'different',
      code: 'abcde',
      randomCode: 'r1',
    });
    fixture.componentInstance.submitRegister();

    expect(api.put).not.toHaveBeenCalled();
  });
});
