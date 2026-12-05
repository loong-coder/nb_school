import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { User } from '../../../core/models';
import { AdminUserCenterPage } from './user-center';

const user: User = {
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

describe('AdminUserCenterPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminUserCenterPage],
      providers: [
        provideNoopAnimations(),
        { provide: AuthService, useValue: { user: signal<User | null>(user) } },
        { provide: ApiService, useValue: { post: () => of(true) } },
        { provide: NzMessageService, useValue: { success: () => undefined } },
      ],
    }).compileComponents();
  });

  it('shows user name and password form', () => {
    const fixture = TestBed.createComponent(AdminUserCenterPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(user.name);
    expect(fixture.nativeElement.querySelector('app-password-form')).toBeTruthy();
  });
});
