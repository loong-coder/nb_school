import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { User } from '../../../../../app/core/models';
import { StudentUserCenterPage } from '../../../../../app/pages/student/user-center/user-center';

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
