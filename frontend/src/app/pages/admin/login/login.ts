import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';

import { AuthService } from '../../../core/auth.service';
import { CaptchaComponent } from '../../../shared/captcha/captcha';

@Component({
  selector: 'app-admin-login',
  imports: [ReactiveFormsModule, NzButtonModule, NzInputModule, CaptchaComponent],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class AdminLoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);

  submitting = false;

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    passWord: ['', Validators.required],
    code: ['', Validators.required],
    randomCode: ['', Validators.required],
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting = true;
    this.auth.login(this.form.getRawValue(), 'admin').subscribe({
      next: (user) => {
        this.submitting = false;
        if (user.role === 3) {
          this.auth.logout();
          this.message.error('仅管理员/教师可登录');
          return;
        }
        this.router.navigate([
          user.role === 1 ? '/admin/dashboard' : '/admin/courses',
        ]);
      },
      error: () => {
        this.submitting = false;
      },
    });
  }
}
