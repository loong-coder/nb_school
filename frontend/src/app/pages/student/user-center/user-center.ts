import { Component, inject } from '@angular/core';

import { AuthService } from '../../../core/auth.service';
import { PasswordFormComponent } from '../../../shared/password-form/password-form';

@Component({
  selector: 'app-student-user-center',
  imports: [PasswordFormComponent],
  templateUrl: './user-center.html',
  styleUrl: './user-center.scss',
})
export class StudentUserCenterPage {
  readonly auth = inject(AuthService);
}
