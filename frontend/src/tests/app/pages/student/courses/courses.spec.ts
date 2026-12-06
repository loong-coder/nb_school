import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router, provideRouter } from '@angular/router';
import { EyeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { Course, Page, Subject } from '../../../../../app/core/models';
import { StudentCoursesPage } from '../../../../../app/pages/student/courses/courses';

const course = (id: number): Course => ({
  id,
  teacherId: 2,
  subjectId: 1,
  subjectParentId: -1,
  title: `课程${id}`,
  lessonNum: 10,
  cover: null,
  viewCount: id,
  status: 1,
  createDate: null,
  updateDate: null,
  isCollect: false,
});

const page: Page<Course[]> = {
  total: 2,
  list: [[course(1)], [course(2)]],
  pageNum: 1,
  pageSize: 12,
  size: 2,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

describe('StudentCoursesPage', () => {
  const api = {
    get: vi.fn(() => of<Subject[]>([{ id: 1, parentId: -1, title: '后端', sort: 1 }])),
    post: vi.fn((path: string) => (path === '/course/pageCourseList' ? of(page) : of(true))),
  };
  const auth = {
    isLoggedIn: vi.fn(() => false),
    user: signal(null),
  };
  const route = { queryParams: new BehaviorSubject<Params>({}) };

  beforeEach(async () => {
    route.queryParams = new BehaviorSubject<Params>({});
    api.get.mockReset();
    api.get.mockReturnValue(
      of<Subject[]>([{ id: 1, parentId: -1, title: '后端', sort: 1 }]),
    );
    api.post.mockReset();
    api.post.mockImplementation((path: string) =>
      path === '/course/pageCourseList' ? of(page) : of(true),
    );
    auth.isLoggedIn.mockReset();
    auth.isLoggedIn.mockReturnValue(false);
    await TestBed.configureTestingModule({
      imports: [StudentCoursesPage],
      providers: [
        provideRouter([]),
        provideNzIcons([EyeOutline, StarOutline]),
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: route },
      ],
    }).compileComponents();
  });

  it('loads subjects and flattened courses', () => {
    const fixture = TestBed.createComponent(StudentCoursesPage);
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/subject/queryAllFirstLevel');
    expect(api.post).toHaveBeenCalledWith(
      '/course/pageCourseList',
      expect.objectContaining({ status: 1, pageNum: 1, size: 12 }),
    );
    expect(fixture.nativeElement.querySelectorAll('app-course-card').length).toBe(2);
  });

  it('re-queries when the header search changes the title query param', () => {
    const fixture = TestBed.createComponent(StudentCoursesPage);
    fixture.detectChanges();
    api.post.mockClear();

    route.queryParams.next({ title: 'java' });

    expect(api.post).toHaveBeenCalledWith(
      '/course/pageCourseList',
      expect.objectContaining({ title: 'java', pageNum: 1 }),
    );
  });

  it('queries by subject and page', () => {
    const fixture = TestBed.createComponent(StudentCoursesPage);
    fixture.detectChanges();
    api.post.mockClear();

    fixture.componentInstance.selectSubject(1);
    expect(api.post).toHaveBeenLastCalledWith(
      '/course/pageCourseList',
      expect.objectContaining({ subjectParentId: 1, pageNum: 1 }),
    );

    fixture.componentInstance.onPage(2);
    expect(api.post).toHaveBeenLastCalledWith(
      '/course/pageCourseList',
      expect.objectContaining({ pageNum: 2 }),
    );
  });

  it('redirects anonymous collect clicks to login', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StudentCoursesPage);
    fixture.detectChanges();

    fixture.componentInstance.toggleCollect(course(1));

    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(api.post).not.toHaveBeenCalledWith('/collect', expect.anything());
  });

  it('collects for logged-in users and updates the card', () => {
    auth.isLoggedIn.mockReturnValue(true);
    const fixture = TestBed.createComponent(StudentCoursesPage);
    fixture.detectChanges();

    fixture.componentInstance.toggleCollect(course(1));

    expect(api.post).toHaveBeenCalledWith('/collect', { courseId: 1, isCollect: true });
    expect(fixture.componentInstance.courses()[0].isCollect).toBe(true);
  });

  it('keeps an empty list when the public request fails', () => {
    api.post.mockImplementation((path: string) =>
      path === '/course/pageCourseList'
        ? throwError(() => new HttpErrorResponse({ status: 401, error: { code: 401 } }))
        : of(true),
    );
    const fixture = TestBed.createComponent(StudentCoursesPage);
    fixture.detectChanges();

    expect(fixture.componentInstance.courses()).toEqual([]);
    expect(fixture.componentInstance.total()).toBe(0);
  });
});
