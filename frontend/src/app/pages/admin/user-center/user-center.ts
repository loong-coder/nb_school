import { Component, inject } from '@angular/core';

import { AuthService } from '../../../core/auth.service';
import { PasswordFormComponent } from '../../../shared/password-form/password-form';

@Component({
  selector: 'app-admin-user-center',
  imports: [PasswordFormComponent],
  templateUrl: './user-center.html',
  styleUrl: './user-center.scss',
})
export class AdminUserCenterPage {
  readonly auth = inject(AuthService);
}
