import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { FileService } from '../../../../../app/core/file.service';
import { Page, User } from '../../../../../app/core/models';
import { AdminUsersPage } from '../../../../../app/pages/admin/users/users';

const user = (id: number, name: string, disable = false): User => ({
  id,
  name,
  email: `user${id}@test.com`,
  gender: true,
  role: 2,
  phoneNo: `1380000000${id}`,
  disable,
  avatar: null,
  registerDate: Date.UTC(2022, 2, 1),
  lastLoginDate: null,
  updateDate: null,
});

const page: Page<User> = {
  total: 2,
  list: [user(1, '老师一'), user(2, '老师二', true)],
  pageNum: 1,
  pageSize: 10,
  size: 2,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

describe('AdminUsersPage', () => {
  const api = {
    post: vi.fn((path: string, _payload: unknown) =>
      path === '/user/list' ? of(page) : of(true),
    ),
  };
  const fileService = { upload: vi.fn(() => throwError(() => new Error('fail'))) };
  const message = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  const auth = { user: signal<User | null>(user(1, '管理员')), refreshUser: vi.fn(() => of(user(1, '管理员'))) };

  beforeEach(async () => {
    api.post.mockReset();
    api.post.mockImplementation((path: string, _payload: unknown) =>
      path === '/user/list' ? of(page) : of(true),
    );
    fileService.upload.mockClear();
    message.success.mockClear();
    message.warning.mockClear();
    auth.refreshUser.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminUsersPage],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: FileService, useValue: fileService },
        { provide: NzMessageService, useValue: message },
      ],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AdminUsersPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('loads the first page of users', () => {
    const fixture = render();
    expect(api.post).toHaveBeenCalledWith('/user/list', {
      name: '',
      email: '',
      pageNum: 1,
      size: 10,
    });
    expect(fixture.componentInstance.users().length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('老师一');
  });

  it('searches with filters and resets to page one', () => {
    const fixture = render();
    api.post.mockClear();

    fixture.componentInstance.queryName = '老师';
    fixture.componentInstance.queryEmail = 'test.com';
    fixture.componentInstance.search();

    expect(api.post).toHaveBeenCalledWith('/user/list', {
      name: '老师',
      email: 'test.com',
      pageNum: 1,
      size: 10,
    });
  });

  it('adds a user and reloads', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.setValue({
      name: '新老师',
      gender: true,
      role: 2,
      email: 'new@test.com',
      phoneNo: '13900000000',
      passWord: 'newpass1',
      avatar: '',
    });
    const listCallsBefore = api.post.mock.calls.filter((call) => call[0] === '/user/list').length;

    fixture.componentInstance.save();

    expect(api.post).toHaveBeenCalledWith(
      '/user/add',
      expect.objectContaining({
        email: 'new@test.com',
        passWord: 'newpass1',
        role: 2,
      }),
    );
    expect(fixture.componentInstance.modalVisible).toBe(false);
    const listCallsAfter = api.post.mock.calls.filter((call) => call[0] === '/user/list').length;
    expect(listCallsAfter).toBe(listCallsBefore + 1);
  });

  it('warns with the reason instead of ignoring an invalid form', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.patchValue({
      name: '新老师',
      email: 'new@test.com',
      phoneNo: '13900000000',
      passWord: 'root',
    });
    api.post.mockClear();

    fixture.componentInstance.save();

    expect(message.warning).toHaveBeenCalledWith('密码长度需为 6-12 位');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('edits a user without sending email or password', () => {
    const fixture = render();
    fixture.componentInstance.openEdit(page.list[0]);
    expect(fixture.componentInstance.form.controls.email.disabled).toBe(true);

    fixture.componentInstance.form.patchValue({ name: '改名' });
    fixture.componentInstance.save();

    const updateCall = api.post.mock.calls.find((call) => call[0] === '/user/update');
    expect(updateCall?.[1]).toEqual(
      expect.objectContaining({ id: 1, name: '改名' }),
    );
    expect(updateCall?.[1]).not.toHaveProperty('email');
    expect(updateCall?.[1]).not.toHaveProperty('passWord');
    expect(auth.refreshUser).toHaveBeenCalled();
  });

  it('toggles disable state optimistically after success', () => {
    const fixture = render();
    fixture.componentInstance.toggleDisable(page.list[0]);

    expect(api.post).toHaveBeenCalledWith('/user/update', { id: 1, disable: true });
    expect(fixture.componentInstance.users()[0].disable).toBe(true);
  });

  it('keeps the old avatar when upload fails', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.controls.avatar.setValue('old-avatar.png');
    const onError = vi.fn();

    (fixture.componentInstance.uploadAvatar as Function).call(
      {},
      {
        file: { originFileObj: new File(['x'], 'a.png') },
        onError,
        onSuccess: vi.fn(),
      } as never,
    );

    expect(onError).toHaveBeenCalled();
    expect(fixture.componentInstance.form.controls.avatar.value).toBe('old-avatar.png');
  });
});
