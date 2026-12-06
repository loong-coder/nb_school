import { Component, OnInit, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzMenuModule } from 'ng-zorro-antd/menu';

import { AuthService } from '../../core/auth.service';
import { getToken } from '../../core/session';

@Component({
  selector: 'app-student-layout',
  imports: [
    FormsModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    NzAvatarModule,
    NzDropdownModule,
    NzIconModule,
    NzInputModule,
    NzLayoutModule,
    NzMenuModule,
  ],
  templateUrl: './student-layout.html',
  styleUrl: './student-layout.scss',
})
export class StudentLayout implements OnInit {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly canManage = computed(() => {
    const role = this.auth.user()?.role;
    return role === 1 || role === 2;
  });

  keyword = '';

  ngOnInit(): void {
    if (getToken()) {
      this.auth.refreshUser().subscribe({ error: () => undefined });
    }
  }

  search(): void {
    const title = this.keyword.trim();
    this.router.navigate(['/courses'], {
      queryParams: title ? { title } : {},
    });
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
