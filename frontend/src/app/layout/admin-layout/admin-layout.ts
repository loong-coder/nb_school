import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzMenuModule } from 'ng-zorro-antd/menu';

import { AuthService } from '../../core/auth.service';
import { MenuService } from '../../core/menu.service';
import { getToken } from '../../core/session';

@Component({
  selector: 'app-admin-layout',
  imports: [
    RouterLink,
    RouterOutlet,
    NzAvatarModule,
    NzButtonModule,
    NzDropdownModule,
    NzIconModule,
    NzLayoutModule,
    NzMenuModule,
  ],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss',
})
export class AdminLayout implements OnInit {
  readonly auth = inject(AuthService);
  readonly menuService = inject(MenuService);
  private readonly router = inject(Router);

  collapsed = false;

  ngOnInit(): void {
    if (getToken() && !this.auth.user()) {
      this.auth.refreshUser().subscribe();
    }
    this.menuService.load();
  }

  logout(): void {
    this.auth.logout();
    this.menuService.clear();
    this.router.navigate(['/admin/login']);
  }
}
