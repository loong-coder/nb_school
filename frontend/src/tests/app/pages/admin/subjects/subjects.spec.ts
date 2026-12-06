import { TestBed } from '@angular/core/testing';
import {
  EditOutline,
  FolderOpenOutline,
  InboxOutline,
  PlusOutline,
  SearchOutline,
} from '@ant-design/icons-angular/icons';
import { NzContextMenuService } from 'ng-zorro-antd/dropdown';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Subject as RxSubject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { Page, Subject, SubjectCascader } from '../../../../../app/core/models';
import { AdminSubjectsPage } from '../../../../../app/pages/admin/subjects/subjects';

const backend: Subject = {
  id: 1,
  parentId: -1,
  title: '后端',
  sort: 1,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
  hasChildren: true,
};
const frontend: Subject = {
  id: 4,
  parentId: -1,
  title: '前端',
  sort: 3,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
  hasChildren: true,
};
const database: Subject = {
  id: 8,
  parentId: -1,
  title: '数据库',
  sort: 2,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
  hasChildren: true,
};
const java: Subject = {
  id: 2,
  parentId: 1,
  parentName: '后端',
  title: 'Java',
  sort: 1,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
};
const vue: Subject = {
  id: 6,
  parentId: 4,
  parentName: '前端',
  title: 'Vue',
  sort: 2,
  createUserName: '管理员',
  createDate: Date.UTC(2022, 2, 1),
};

const page: Page<Subject> = {
  total: 3,
  list: [backend, frontend, database],
  pageNum: 1,
  pageSize: 1000,
  size: 3,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

const tree: SubjectCascader[] = [
  { value: 1, label: '后端', children: [{ value: 2, label: 'Java' }] },
  { value: 4, label: '前端', children: [{ value: 6, label: 'Vue' }] },
  { value: 8, label: '数据库', children: [] },
];

describe('AdminSubjectsPage', () => {
  const api = { get: vi.fn(), post: vi.fn() };
  const message = { success: vi.fn() };

  beforeEach(async () => {
    api.get.mockReset();
    api.post.mockReset();
    message.success.mockClear();

    api.get.mockImplementation((path: string) => {
      if (path === '/subject/cascader') return of(tree);
      if (path === '/subject/querySubject/1') return of([java]);
      if (path === '/subject/querySubject/4') return of([vue]);
      return of([]);
    });
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? of(page) : of(true),
    );

    await TestBed.configureTestingModule({
      imports: [AdminSubjectsPage],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: NzMessageService, useValue: message },
        provideNzIcons([
          EditOutline,
          FolderOpenOutline,
          InboxOutline,
          PlusOutline,
          SearchOutline,
        ]),
      ],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AdminSubjectsPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('loads parents and auto-selects the first one', () => {
    const fixture = render();

    expect(api.post).toHaveBeenCalledWith('/subject/list', {
      title: '',
      pageNum: 1,
      size: 1000,
    });
    expect(fixture.componentInstance.parents().length).toBe(3);
    expect(fixture.componentInstance.selectedId()).toBe(1);
    expect(api.get).toHaveBeenCalledWith('/subject/querySubject/1');
    expect(fixture.nativeElement.textContent).toContain('后端');
    expect(fixture.nativeElement.textContent).toContain('Java');
  });

  it('filters parents and clears the selection when nothing matches', () => {
    const fixture = render();

    fixture.componentInstance.onQueryChange('数据');
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredParents().map((item) => item.id)).toEqual([8]);
    expect(fixture.componentInstance.selectedId()).toBe(8);
    expect(api.get).toHaveBeenCalledWith('/subject/querySubject/8');

    fixture.componentInstance.onQueryChange('不存在');
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredParents()).toEqual([]);
    expect(fixture.componentInstance.selectedId()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('没有匹配的分类');

    const childPane = fixture.nativeElement.querySelector('.child-pane') as HTMLElement;
    expect(childPane.textContent).toContain('没有匹配的分类');
    expect(childPane.textContent).not.toContain('Java');
  });

  it('caches children per parent while switching', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.selectParent(frontend);
    component.selectParent(backend);

    const backendCalls = api.get.mock.calls.filter(
      ([path]) => path === '/subject/querySubject/1',
    );
    expect(backendCalls.length).toBe(1);
    expect(component.selectedId()).toBe(1);
    expect(component.selectedChildren()).toEqual([java]);
  });

  it('shows the empty state when there are no parents', () => {
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? of({ ...page, total: 0, list: [] }) : of(true),
    );

    const fixture = render();

    expect(fixture.componentInstance.parents()).toEqual([]);
    expect(fixture.componentInstance.selectedId()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('暂无一级分类');
  });

  it('requires a name before saving', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openAddParent();
    component.form.title = '   ';
    component.save();

    expect(component.formValid).toBe(false);
    expect(api.post).not.toHaveBeenCalledWith('/subject/saveOrUpdate', expect.anything());
  });

  it('creates a first-level category', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openAddParent();
    component.form.title = ' 人工智能 ';
    component.form.sort = 2;
    component.save();

    expect(api.post).toHaveBeenCalledWith('/subject/saveOrUpdate', {
      subjectLevel: 1,
      firstLevel: null,
      firstLevelName: '人工智能',
      secondLevelName: '',
      sort: 2,
    });
    expect(message.success).toHaveBeenCalledWith('新增成功');
  });

  it('adds a second-level topic under the given parent', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openAddChild(backend);
    expect(component.form.level).toBe(2);
    expect(component.form.parentId).toBe(1);
    component.form.title = 'Golang';
    component.save();

    expect(api.post).toHaveBeenCalledWith('/subject/saveOrUpdate', {
      subjectLevel: 2,
      firstLevel: 1,
      firstLevelName: '后端',
      secondLevelName: 'Golang',
      sort: 0,
    });
  });

  it('edits a second-level topic with its parent context', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openEdit(java);
    expect(component.modalTitle).toBe('编辑二级主题');
    expect(component.form.id).toBe(2);
    expect(component.form.level).toBe(2);
    expect(component.form.parentTitle).toBe('后端');

    component.form.title = 'Java 进阶';
    component.save();

    expect(api.post).toHaveBeenCalledWith('/subject/saveOrUpdate', {
      id: 2,
      subjectLevel: 2,
      firstLevel: 1,
      firstLevelName: '后端',
      secondLevelName: 'Java 进阶',
      sort: 1,
    });
  });

  it('treats a cleared sort as zero', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openAddParent();
    component.form.title = '大数据';
    component.form.sort = null;
    component.save();

    expect(api.post).toHaveBeenCalledWith(
      '/subject/saveOrUpdate',
      expect.objectContaining({ sort: 0 }),
    );
  });

  it('keeps the selection and refreshes children after saving', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.selectParent(frontend);
    api.get.mockClear();
    api.post.mockClear();

    component.openAddChild(frontend);
    component.form.title = 'React';
    component.save();

    expect(api.post).toHaveBeenCalledWith('/subject/list', {
      title: '',
      pageNum: 1,
      size: 1000,
    });
    expect(api.get).toHaveBeenCalledWith('/subject/querySubject/4');
    expect(component.selectedId()).toBe(4);
  });

  it('keeps the modal open when saving fails', () => {
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? of(page) : throwError(() => new Error('duplicate')),
    );
    const fixture = render();
    const component = fixture.componentInstance;

    component.openAddParent();
    component.form.title = '后端';
    component.save();

    expect(component.modalVisible).toBe(true);
    expect(component.saving()).toBe(false);
  });

  it('loads child counts and renders the page stats', () => {
    const fixture = render();

    expect(api.get).toHaveBeenCalledWith('/subject/cascader');
    expect(fixture.componentInstance.childCount(1)).toBe(1);
    expect(fixture.componentInstance.childCount(8)).toBe(0);

    const stats = fixture.nativeElement.querySelectorAll('.page-stats strong');
    expect(stats.length).toBe(2);
    expect(stats[0].textContent?.trim()).toBe('3');
    expect(stats[1].textContent?.trim()).toBe('2');

    const badges = Array.from(
      fixture.nativeElement.querySelectorAll('.count-badge'),
    ).map((el) => (el as Element).textContent?.trim());
    expect(badges).toEqual(['1', '1', '0']);
  });

  it('marks the selected parent for assistive technology', () => {
    const fixture = render();

    const active = fixture.nativeElement.querySelector('.parent-select.active');
    expect(active?.textContent).toContain('后端');
    expect(active?.getAttribute('aria-current')).toBe('true');
  });

  it('shows skeletons while parents load', () => {
    const pending = new RxSubject<Page<Subject>>();
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? pending.asObservable() : of(true),
    );

    const fixture = render();
    expect(fixture.nativeElement.querySelector('.skeleton-list')).toBeTruthy();
    pending.complete();
  });

  it('does not dismiss the modal while saving', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openAddParent();
    component.saving.set(true);
    component.closeModal();
    expect(component.modalVisible).toBe(true);

    component.saving.set(false);
    component.closeModal();
    expect(component.modalVisible).toBe(false);
  });

  it('uses the submitted context when the save response arrives late', () => {
    const saveResponse = new RxSubject<boolean>();
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? of(page) : saveResponse.asObservable(),
    );
    const fixture = render();
    api.get.mockClear();
    const component = fixture.componentInstance;

    component.openEdit(java);
    component.form.title = 'Java 进阶';
    component.save();

    component.openAddChild(frontend);
    expect(component.form.id).toBe(2);

    saveResponse.next(true);
    saveResponse.complete();

    expect(message.success).toHaveBeenCalledWith('保存成功');
    expect(api.get).toHaveBeenCalledWith('/subject/querySubject/1');
  });

  it('marks the name field as the modal initial focus target', async () => {
    const fixture = render();
    try {
      fixture.componentInstance.openAddParent();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const input = document.querySelector('.subject-form input');
      expect(input?.hasAttribute('cdkFocusInitial')).toBe(true);
    } finally {
      fixture.destroy();
    }
  });

  it('shows a retryable error instead of an empty state when children fail', () => {
    api.get.mockImplementation((path: string) => {
      if (path === '/subject/cascader') return of(tree);
      if (path === '/subject/querySubject/1') return of([java]);
      if (path === '/subject/querySubject/4') {
        return throwError(() => new Error('network'));
      }
      return of([]);
    });
    const fixture = render();
    const component = fixture.componentInstance;

    component.selectParent(frontend);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('二级主题加载失败');
    expect(fixture.nativeElement.textContent).not.toContain('还没有二级主题');

    api.get.mockImplementation((path: string) => {
      if (path === '/subject/cascader') return of(tree);
      if (path === '/subject/querySubject/1') return of([java]);
      if (path === '/subject/querySubject/4') return of([vue]);
      return of([]);
    });
    component.retryChildren(frontend);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Vue');
  });

  it('does not duplicate in-flight child requests', () => {
    const pending = new RxSubject<Subject[]>();
    api.get.mockImplementation((path: string) => {
      if (path === '/subject/cascader') return of(tree);
      if (path === '/subject/querySubject/1') return of([java]);
      if (path === '/subject/querySubject/4') return pending.asObservable();
      return of([]);
    });
    const fixture = render();
    const component = fixture.componentInstance;

    component.selectParent(frontend);
    component.selectParent(frontend);

    const calls = api.get.mock.calls.filter(
      ([path]) => path === '/subject/querySubject/4',
    );
    expect(calls.length).toBe(1);
    pending.complete();
  });

  it('shows a loading state while children refresh after saving', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    component.selectParent(frontend);

    const listReload = new RxSubject<Page<Subject>>();
    const childReload = new RxSubject<Subject[]>();
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? listReload.asObservable() : of(true),
    );
    api.get.mockImplementation((path: string) => {
      if (path === '/subject/cascader') return of(tree);
      if (path === '/subject/querySubject/1') return of([java]);
      if (path === '/subject/querySubject/4') return childReload.asObservable();
      return of([]);
    });

    component.openAddChild(frontend);
    component.form.title = 'React';
    component.save();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.skeleton-rows')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('还没有二级主题');

    childReload.next([vue]);
    childReload.complete();
    listReload.next(page);
    listReload.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Vue');
  });

  it('edits a first-level category', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.openEdit(backend);
    expect(component.modalTitle).toBe('编辑一级分类');
    expect(component.form.level).toBe(1);
    expect(component.form.parentTitle).toBe('');

    component.form.title = '服务端';
    component.save();

    expect(api.post).toHaveBeenCalledWith('/subject/saveOrUpdate', {
      id: 1,
      subjectLevel: 1,
      firstLevel: null,
      firstLevelName: '服务端',
      secondLevelName: '',
      sort: 1,
    });
    expect(message.success).toHaveBeenCalledWith('保存成功');
  });

  it('shows skeleton rows while children load', () => {
    const pending = new RxSubject<Subject[]>();
    api.get.mockImplementation((path: string) => {
      if (path === '/subject/cascader') return of(tree);
      if (path === '/subject/querySubject/1') return pending.asObservable();
      return of([]);
    });
    const fixture = render();

    expect(fixture.nativeElement.querySelector('.skeleton-rows')).toBeTruthy();

    pending.next([java]);
    pending.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Java');
  });

  it('removes the inline add and edit entry points', () => {
    const fixture = render();

    expect(fixture.nativeElement.querySelector('.card-toolbar button')).toBeNull();
    expect(fixture.nativeElement.querySelector('.child-actions')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.parent-row .row-edit').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.child-row .row-edit').length).toBe(1);
  });

  it('opens the first-level menu when the parent pane is right-clicked', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    const contextMenu = fixture.debugElement.injector.get(NzContextMenuService);
    const create = vi.spyOn(contextMenu, 'create').mockImplementation(() => undefined as never);
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 120,
      clientY: 80,
    });

    const pane = fixture.nativeElement.querySelector('.parent-pane') as HTMLElement;
    pane.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toBe(event);

    component.addParentFromMenu();
    expect(component.modalVisible).toBe(true);
    expect(component.modalTitle).toBe('新增一级分类');
    expect(component.form.level).toBe(1);
  });

  it('selects the row and offers second-level actions on right-click', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    const contextMenu = fixture.debugElement.injector.get(NzContextMenuService);
    const create = vi.spyOn(contextMenu, 'create').mockImplementation(() => undefined as never);
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 200,
      clientY: 120,
    });

    const rows = fixture.nativeElement.querySelectorAll('.parent-row');
    (rows[1] as HTMLElement).dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(component.selectedId()).toBe(4);
    expect(api.get).toHaveBeenCalledWith('/subject/querySubject/4');
    expect(create).toHaveBeenCalledTimes(1);

    component.addChildFromMenu();
    expect(component.modalVisible).toBe(true);
    expect(component.modalTitle).toBe('添加二级主题');
    expect(component.form).toMatchObject({
      level: 2,
      parentId: 4,
      parentTitle: '前端',
    });
  });

  it('edits the right-clicked category from the row menu', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    const contextMenu = fixture.debugElement.injector.get(NzContextMenuService);
    vi.spyOn(contextMenu, 'create').mockImplementation(() => undefined as never);

    const row = fixture.nativeElement.querySelector('.parent-row') as HTMLElement;
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    component.editFromMenu();

    expect(component.modalVisible).toBe(true);
    expect(component.modalTitle).toBe('编辑一级分类');
    expect(component.form.id).toBe(1);
    expect(component.form.title).toBe('后端');
  });

  it('keeps the first-level menu available when there are no parents', () => {
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? of({ ...page, total: 0, list: [] }) : of(true),
    );
    const fixture = render();
    const component = fixture.componentInstance;
    const contextMenu = fixture.debugElement.injector.get(NzContextMenuService);
    const create = vi.spyOn(contextMenu, 'create').mockImplementation(() => undefined as never);

    const pane = fixture.nativeElement.querySelector('.parent-pane') as HTMLElement;
    pane.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(create).toHaveBeenCalledTimes(1);
    component.addParentFromMenu();
    expect(component.modalVisible).toBe(true);
    expect(component.form.level).toBe(1);
  });

  it('guides users to right-click when there are no parents', () => {
    api.post.mockImplementation((path: string) =>
      path === '/subject/list' ? of({ ...page, total: 0, list: [] }) : of(true),
    );

    const fixture = render();

    expect(fixture.nativeElement.textContent).toContain('暂无一级分类，右键空白处新增');
    expect(fixture.nativeElement.querySelector('.pane-empty button')).toBeNull();
  });

  it('guides users to right-click when a category has no children', () => {
    const fixture = render();
    const component = fixture.componentInstance;

    component.selectParent(database);
    fixture.detectChanges();

    expect(component.selectedId()).toBe(8);
    expect(fixture.nativeElement.textContent).toContain('还没有二级主题');
    expect(fixture.nativeElement.textContent).toContain('右键左侧分类，新增二级主题');
    expect(fixture.nativeElement.querySelector('.child-empty button')).toBeNull();
  });

  it('wires the blank-area menu to the first-level action', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    const pane = fixture.nativeElement.querySelector('.parent-pane') as HTMLElement;
    pane.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 30 }),
    );
    fixture.detectChanges();

    const items = Array.from(
      document.querySelectorAll('.ant-dropdown-menu-item'),
    ) as HTMLElement[];
    expect(items.map((item) => item.textContent?.trim())).toEqual(['新增一级分类']);

    items[0].click();
    fixture.detectChanges();

    expect(component.modalVisible).toBe(true);
    expect(component.modalTitle).toBe('新增一级分类');
  });

  it('wires the row menu labels and add action', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    const row = fixture.nativeElement.querySelector('.parent-row') as HTMLElement;
    row.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 40 }),
    );
    fixture.detectChanges();

    const items = Array.from(
      document.querySelectorAll('.ant-dropdown-menu-item'),
    ) as HTMLElement[];
    expect(items.map((item) => item.textContent?.trim())).toEqual(['新增二级主题', '编辑分类']);

    items[0].click();
    fixture.detectChanges();

    expect(component.modalVisible).toBe(true);
    expect(component.form.level).toBe(2);
    expect(component.form.parentId).toBe(1);
  });

  it('wires the row menu edit action', () => {
    const fixture = render();
    const component = fixture.componentInstance;
    const row = fixture.nativeElement.querySelector('.parent-row') as HTMLElement;
    row.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 40 }),
    );
    fixture.detectChanges();

    const items = Array.from(
      document.querySelectorAll('.ant-dropdown-menu-item'),
    ) as HTMLElement[];
    items[1].click();
    fixture.detectChanges();

    expect(component.modalVisible).toBe(true);
    expect(component.modalTitle).toBe('编辑一级分类');
    expect(component.form.id).toBe(1);
  });
});
