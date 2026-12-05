import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { AppstoreOutline, HomeOutline, ReadOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../core/auth.service';
import { MenuService } from '../../core/menu.service';
import { Menu, User } from '../../core/models';
import { AdminLayout } from './admin-layout';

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

const menus: Menu[] = [
  {
    id: 3,
    parentId: -1,
    index: '3',
    layer: 1,
    title: '内容管理',
    path: null,
    icon: 'appstore',
    disable: false,
    children: [
      {
        id: 4,
        parentId: 3,
        index: '3-4',
        layer: 2,
        title: '课程主题',
        path: '/admin/subjects',
        icon: 'read',
        disable: false,
        children: [],
      },
    ],
  },
];

describe('AdminLayout', () => {
  const userSignal = signal<User | null>({ ...admin });
  const menusSignal = signal<Menu[]>(menus);
  const auth = {
    user: userSignal,
    refreshUser: vi.fn(() => of(admin)),
    logout: vi.fn(),
  };
  const menuService = {
    menus: menusSignal,
    load: vi.fn(),
    loadFromCache: vi.fn(),
    clear: vi.fn(),
  };

  beforeEach(async () => {
    userSignal.set({ ...admin });
    menusSignal.set(menus);
    auth.logout.mockClear();
    menuService.load.mockClear();
    menuService.clear.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminLayout],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNzIcons([HomeOutline, AppstoreOutline, ReadOutline]),
        { provide: AuthService, useValue: auth },
        { provide: MenuService, useValue: menuService },
      ],
    }).compileComponents();
  });

  it('renders API menus and fixed home for admin', () => {
    const fixture = TestBed.createComponent(AdminLayout);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('内容管理');
    expect(fixture.nativeElement.querySelector('.fixed-home')).toBeTruthy();
  });

  it('hides fixed home for teacher', () => {
    userSignal.set({ ...admin, id: 2, name: '老师', role: 2 });
    const fixture = TestBed.createComponent(AdminLayout);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('内容管理');
    expect(fixture.nativeElement.querySelector('.fixed-home')).toBeNull();
  });

  it('logout clears session and menu cache', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AdminLayout);
    fixture.detectChanges();
    fixture.componentInstance.logout();
    expect(auth.logout).toHaveBeenCalled();
    expect(menuService.clear).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/admin/login']);
  });
});
