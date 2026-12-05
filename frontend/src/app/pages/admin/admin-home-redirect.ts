import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-admin-home-redirect',
  template: '',
})
export class AdminHomeRedirect implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.router.navigateByUrl(
      this.auth.user()?.role === 1 ? '/admin/dashboard' : '/admin/courses',
    );
  }
}
