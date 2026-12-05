import { Injectable, Signal, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { Menu } from './models';
import {
  clearCachedMenus,
  getCachedMenus,
  saveCachedMenus,
} from './session';

@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly api = inject(ApiService);
  private readonly menuState = signal<Menu[]>(getCachedMenus());

  readonly menus: Signal<Menu[]> = this.menuState.asReadonly();

  load(): void {
    this.api.get<Menu[]>('/menu/listAllMenu').subscribe({
      next: (menus) => {
        this.menuState.set(menus);
        saveCachedMenus(menus);
      },
      error: () => this.loadFromCache(),
    });
  }

  loadFromCache(): void {
    this.menuState.set(getCachedMenus());
  }

  clear(): void {
    this.menuState.set([]);
    clearCachedMenus();
  }
}
