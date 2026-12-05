import { Component, Input, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';

import { ApiService } from '../../core/api.service';

@Component({
  selector: 'app-password-form',
  imports: [ReactiveFormsModule, NzButtonModule, NzInputModule],
  templateUrl: './password-form.html',
  styleUrl: './password-form.scss',
})
export class PasswordFormComponent {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  private readonly message = inject(NzMessageService);

  @Input() heading = '修改密码';

  readonly form = this.fb.group(
    {
      currentPass: ['', Validators.required],
      password: [
        '',
        [Validators.required, Validators.minLength(6), Validators.maxLength(12)],
      ],
      checkPass: ['', Validators.required],
    },
    { validators: PasswordFormComponent.matchPasswords },
  );

  loading = false;

  static matchPasswords(group: AbstractControl): ValidationErrors | null {
    const password = group.get('password')?.value;
    const checkPass = group.get('checkPass')?.value;
    return password === checkPass ? null : { mismatch: true };
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const { currentPass, password } = this.form.getRawValue();
    this.api
      .post<boolean>('/user/updatePassWord', { currentPass, password })
      .subscribe({
        next: () => {
          this.loading = false;
          this.message.success('修改成功');
          this.form.reset();
        },
        error: () => {
          this.loading = false;
        },
      });
  }
}
