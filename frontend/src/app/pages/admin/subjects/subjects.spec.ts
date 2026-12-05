import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../core/api.service';
import { Page, Subject } from '../../../core/models';
import { AdminSubjectsPage } from './subjects';

const parent: Subject = {
  id: 1,
  parentId: -1,
  title: '后端',
  sort: 1,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
  hasChildren: true,
};

const child: Subject = {
  id: 2,
  parentId: 1,
  parentName: '后端',
  title: 'Java',
  sort: 1,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
  hasChildren: false,
};

const page: Page<Subject> = {
  total: 1,
  list: [parent],
  pageNum: 1,
  pageSize: 10,
  size: 1,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

describe('AdminSubjectsPage', () => {
  const api = {
    get: vi.fn((path: string) => {
      if (path === '/subject/queryAllFirstLevel') {
        return of([parent]);
      }
      return of([child]);
    }),
    post: vi.fn((path: string, _payload: unknown) =>
      path === '/subject/list' ? of(page) : of(true),
    ),
  };
  const message = { success: vi.fn() };

  beforeEach(async () => {
    api.get.mockReset();
    api.get.mockImplementation((path: string) => {
      if (path === '/subject/queryAllFirstLevel') {
        return of([parent]);
      }
      return of([child]);
    });
    api.post.mockReset();
    api.post.mockImplementation((path: string, _payload: unknown) =>
      path === '/subject/list' ? of(page) : of(true),
    );
    message.success.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminSubjectsPage],
      providers: [
        provideNoopAnimations(),
        { provide: ApiService, useValue: api },
        { provide: NzMessageService, useValue: message },
      ],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AdminSubjectsPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('loads first-level subjects', () => {
    const fixture = render();
    expect(api.post).toHaveBeenCalledWith('/subject/list', {
      title: '',
      pageNum: 1,
      size: 10,
    });
    expect(fixture.componentInstance.subjects().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('后端');
  });

  it('lazily loads children when a row is expanded', () => {
    const fixture = render();
    fixture.componentInstance.toggleExpand(parent);

    expect(api.get).toHaveBeenCalledWith('/subject/querySubject/1');
    expect(fixture.componentInstance.children()[1]).toEqual([child]);
    expect(fixture.componentInstance.expanded()[1]).toBe(true);
  });

  it('creates a first-level subject', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.subjectLevel = 1;
    fixture.componentInstance.form.firstLevelName = '前端';
    fixture.componentInstance.form.sort = 3;

    fixture.componentInstance.save();

    expect(api.post).toHaveBeenCalledWith(
      '/subject/saveOrUpdate',
      expect.objectContaining({
        subjectLevel: 1,
        firstLevelName: '前端',
        sort: 3,
      }),
    );
  });

  it('creates a second-level subject after loading first levels', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.subjectLevel = 2;
    fixture.componentInstance.form.firstLevel = 1;
    fixture.componentInstance.form.secondLevelName = 'Vue';

    fixture.componentInstance.save();

    expect(api.get).toHaveBeenCalledWith('/subject/queryAllFirstLevel');
    expect(api.post).toHaveBeenCalledWith(
      '/subject/saveOrUpdate',
      expect.objectContaining({
        subjectLevel: 2,
        firstLevel: 1,
        secondLevelName: 'Vue',
      }),
    );
  });

  it('edits a second-level subject with its parent locked', () => {
    const fixture = render();
    fixture.componentInstance.openEdit(child);

    expect(fixture.componentInstance.editing).toBe(true);
    expect(fixture.componentInstance.form.subjectLevel).toBe(2);
    expect(fixture.componentInstance.form.firstLevel).toBe(1);
    expect(fixture.componentInstance.form.firstLevelName).toBe('后端');
    expect(fixture.componentInstance.form.secondLevelName).toBe('Java');

    fixture.componentInstance.form.secondLevelName = 'Java 进阶';
    fixture.componentInstance.save();

    expect(api.post).toHaveBeenCalledWith(
      '/subject/saveOrUpdate',
      expect.objectContaining({ id: 2, subjectLevel: 2, secondLevelName: 'Java 进阶' }),
    );
  });

  it('shows an empty state', () => {
    api.post.mockImplementation((path: string) =>
      path === '/subject/list'
        ? of({ ...page, total: 0, list: [] })
        : of(true),
    );
    const fixture = render();
    expect(fixture.nativeElement.textContent).toContain('暂无分类');
  });
});
