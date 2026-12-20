import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { MyLearningCourse, User } from '../../../../../app/core/models';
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

const learning: MyLearningCourse[] = [
  {
    courseId: 23,
    title: 'Java Tomcat',
    cover: null,
    teacherName: '武欢',
    finishedCount: 1,
    total: 3,
    percent: 33,
    lastVideoId: 102,
    lastVideoTitle: '第二节 Java泛型',
    lastLearnDate: Date.UTC(2022, 2, 1, 12, 0),
  },
];

describe('StudentUserCenterPage', () => {
  const api = { get: vi.fn(() => of(learning)), post: vi.fn(() => of(true)) };

  beforeEach(async () => {
    api.get.mockReset();
    api.get.mockReturnValue(of(learning));
    await TestBed.configureTestingModule({
      imports: [StudentUserCenterPage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal<User | null>(user) } },
        { provide: ApiService, useValue: api },
        { provide: NzMessageService, useValue: { success: () => undefined } },
      ],
    }).compileComponents();
  });

  it('shows user name, learning list and password form', () => {
    const fixture = TestBed.createComponent(StudentUserCenterPage);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain(user.name);
    expect(text).toContain('我的学习');
    expect(text).toContain('Java Tomcat');
    expect(text).toContain('已学完 1/3 集 · 33%');
    const link = fixture.nativeElement.querySelector('.learning-list a.continue');
    expect(link?.getAttribute('href')).toBe('/course/23?videoId=102');
    expect(fixture.nativeElement.querySelector('app-password-form')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/learn/myCourses');
  });

  it('shows empty state when there are no learning records', () => {
    api.get.mockReturnValue(of([]));
    const fixture = TestBed.createComponent(StudentUserCenterPage);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('还没有学习记录');
    expect(fixture.nativeElement.querySelector('a[href="/courses"]')).toBeTruthy();
  });

  it('shows empty state when the request fails', () => {
    api.get.mockReturnValue(throwError(() => new Error('fail')));
    const fixture = TestBed.createComponent(StudentUserCenterPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('还没有学习记录');
  });
});
