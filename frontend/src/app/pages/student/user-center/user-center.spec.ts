import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { User } from '../../../core/models';
import { StudentUserCenterPage } from './user-center';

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

describe('StudentUserCenterPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StudentUserCenterPage],
      providers: [
        provideNoopAnimations(),
        { provide: AuthService, useValue: { user: signal<User | null>(user) } },
        { provide: ApiService, useValue: { post: () => of(true) } },
        { provide: NzMessageService, useValue: { success: () => undefined } },
      ],
    }).compileComponents();
  });

  it('shows user name and password form', () => {
    const fixture = TestBed.createComponent(StudentUserCenterPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(user.name);
    expect(fixture.nativeElement.querySelector('app-password-form')).toBeTruthy();
  });
});
