import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { FileService } from '../../../../../app/core/file.service';
import { Course, Page, SubjectCascader, TeacherOption, User } from '../../../../../app/core/models';
import { AdminCoursesPage } from '../../../../../app/pages/admin/courses/courses';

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

const teacher: User = { ...admin, id: 2, name: '老师', role: 2 };

const course: Course = {
  id: 1,
  teacherId: 2,
  subjectId: 2,
  subjectParentId: 1,
  title: 'Java课程',
  lessonNum: 10,
  cover: null,
  viewCount: 5,
  status: 1,
  createDate: Date.UTC(2022, 2, 1),
  updateDate: null,
  teacherName: '老师',
  subjectName: 'Java',
  subjectParentName: '后端',
};

const page: Page<Course> = {
  total: 1,
  list: [course],
  pageNum: 1,
  pageSize: 10,
  size: 1,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

const cascader: SubjectCascader[] = [
  { value: 1, label: '后端', children: [{ value: 2, label: 'Java' }] },
];
const teachers: TeacherOption[] = [
  { id: 2, value: '老师' },
  { id: 3, value: '另一位' },
];

describe('AdminCoursesPage', () => {
  const auth = { user: signal<User | null>(admin), isLoggedIn: vi.fn(() => true) };
  const api = {
    get: vi.fn((path: string) => {
      if (path === '/subject/cascader') {
        return of(cascader);
      }
      return of(teachers);
    }),
    post: vi.fn((path: string, _payload: unknown) =>
      path === '/course/list' ? of(page) : of(true),
    ),
  };
  const fileService = { upload: vi.fn(() => of('http://cover/new.png')) };
  const message = { success: vi.fn(), warning: vi.fn() };

  beforeEach(async () => {
    auth.user.set(admin);
    api.get.mockReset();
    api.get.mockImplementation((path: string) =>
      path === '/subject/cascader' ? of(cascader) : of(teachers),
    );
    api.post.mockReset();
    api.post.mockImplementation((path: string, _payload: unknown) =>
      path === '/course/list' ? of(page) : of(true),
    );
    fileService.upload.mockReset();
    fileService.upload.mockReturnValue(of('http://cover/new.png'));
    message.success.mockClear();
    message.warning.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminCoursesPage],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: FileService, useValue: fileService },
        { provide: NzMessageService, useValue: message },
      ],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AdminCoursesPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('loads courses with names', () => {
    const fixture = render();
    expect(api.post).toHaveBeenCalledWith('/course/list', {
      title: '',
      status: null,
      pageNum: 1,
      size: 10,
    });
    expect(fixture.nativeElement.textContent).toContain('Java课程');
    expect(fixture.nativeElement.textContent).toContain('后端-Java');
  });

  it('renders the list in a card with status tags and total count', () => {
    const fixture = render();

    expect(fixture.nativeElement.querySelector('nz-table.table-card')).toBeTruthy();
    const tag = fixture.nativeElement.querySelector('.ant-table-tbody nz-tag') as HTMLElement;
    expect(tag.textContent?.trim()).toBe('已发布');
    expect(tag.classList.contains('ant-tag-green')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('共 1 条');
  });

  it('filters, resets and pages', () => {
    const fixture = render();
    api.post.mockClear();

    fixture.componentInstance.queryTitle = 'Java';
    fixture.componentInstance.queryStatus = 2;
    fixture.componentInstance.search();
    expect(api.post).toHaveBeenLastCalledWith(
      '/course/list',
      expect.objectContaining({ title: 'Java', status: 2, pageNum: 1 }),
    );

    fixture.componentInstance.resetFilters();
    expect(fixture.componentInstance.queryTitle).toBe('');
    expect(fixture.componentInstance.queryStatus).toBeNull();
    expect(api.post).toHaveBeenLastCalledWith(
      '/course/list',
      expect.objectContaining({ title: '', status: null, pageNum: 1 }),
    );

    fixture.componentInstance.onPage(2);
    expect(api.post).toHaveBeenLastCalledWith(
      '/course/list',
      expect.objectContaining({ pageNum: 2 }),
    );
  });

  it('opens add form with options and saves', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();

    expect(api.get).toHaveBeenCalledWith('/subject/cascader');
    expect(api.get).toHaveBeenCalledWith('/user/listAllTeachers');

    fixture.componentInstance.onCascaderChange([1, 2]);
    fixture.componentInstance.onTeacherSelected({ nzValue: 2 });
    fixture.componentInstance.form.title = '新课程';
    fixture.componentInstance.form.lessonNum = 12;
    fixture.componentInstance.form.status = 1;
    fixture.componentInstance.save();

    expect(api.post).toHaveBeenCalledWith(
      '/course/saveOrUpdate',
      expect.objectContaining({
        teacherId: 2,
        subjectParentId: 1,
        subjectId: 2,
        title: '新课程',
        status: 1,
        lessonNum: 12,
      }),
    );
  });

  it('selects a category through the cascader menu', async () => {
    const settle = async (fixture: { detectChanges: () => void }) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      fixture.detectChanges();
    };

    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.detectChanges();
    await settle(fixture);

    const trigger = document.querySelector('nz-cascader') as HTMLElement;
    expect(trigger).toBeTruthy();
    trigger.click();
    await settle(fixture);

    const items = () => Array.from(document.querySelectorAll('.ant-cascader-menu-item'));
    (items()[0] as HTMLElement).click();
    await settle(fixture);
    (items()[1] as HTMLElement).click();
    await settle(fixture);

    expect(fixture.componentInstance.cascaderValue).toEqual([1, 2]);
    expect(fixture.componentInstance.form.subjectParentId).toBe(1);
    expect(fixture.componentInstance.form.subjectId).toBe(2);
  });

  it('uploads the cover when invoked by nz-upload with a foreign this', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    const onSuccess = vi.fn();
    fileService.upload.mockReturnValue(of('http://cover/new.png'));

    (fixture.componentInstance.uploadCover as Function).call(
      {},
      {
        file: { originFileObj: new File(['x'], 'c.png') },
        onError: vi.fn(),
        onSuccess,
      } as never,
    );

    expect(fileService.upload).toHaveBeenCalled();
    expect(fixture.componentInstance.form.cover).toBe('http://cover/new.png');
    expect(onSuccess).toHaveBeenCalled();
  });

  it('warns instead of silently ignoring an incomplete form', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    api.post.mockClear();

    fixture.componentInstance.save();

    expect(message.warning).toHaveBeenCalledWith('请输入课程名称');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('keeps the old cover on upload failure', () => {
    fileService.upload.mockReturnValue(throwError(() => new Error('fail')));
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.cover = 'old-cover.png';
    const onError = vi.fn();

    (fixture.componentInstance.uploadCover as Function).call(
      {},
      {
        file: { originFileObj: new File(['x'], 'c.png') },
        onError,
        onSuccess: vi.fn(),
      } as never,
    );

    expect(onError).toHaveBeenCalled();
    expect(fixture.componentInstance.form.cover).toBe('old-cover.png');
  });

  it('locks the teacher for teacher accounts', () => {
    auth.user.set(teacher);
    const fixture = render();
    expect(fixture.componentInstance.isTeacher()).toBe(true);

    fixture.componentInstance.openAdd();
    expect(fixture.componentInstance.form.teacherId).toBe(2);
    expect(fixture.componentInstance.form.teacherName).toBe('老师');
    expect(fixture.componentInstance.teacherOptions()).toEqual([
      { value: '2', label: '老师' },
    ]);
  });

  it('shows an empty state', () => {
    api.post.mockImplementation((path: string) =>
      path === '/course/list' ? of({ ...page, total: 0, list: [] }) : of(true),
    );
    const fixture = render();
    expect(fixture.nativeElement.textContent).toContain('暂无课程');
  });
});
