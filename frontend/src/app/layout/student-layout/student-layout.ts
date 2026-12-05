import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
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
    RouterOutlet,
    NzAvatarModule,
    NzButtonModule,
    NzDropdownModule,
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

  keyword = '';

  ngOnInit(): void {
    if (getToken() && !this.auth.user()) {
      this.auth.refreshUser().subscribe();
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
