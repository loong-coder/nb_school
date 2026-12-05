import { Component, ViewChild, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzTabsModule } from 'ng-zorro-antd/tabs';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { CaptchaComponent } from '../../../shared/captcha/captcha';

@Component({
  selector: 'app-student-login',
  imports: [
    ReactiveFormsModule,
    NzButtonModule,
    NzInputModule,
    NzRadioModule,
    NzTabsModule,
    CaptchaComponent,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class StudentLoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  @ViewChild('registerCaptcha') registerCaptcha?: CaptchaComponent;

  tabIndex = 0;
  submitting = false;

  readonly loginForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    passWord: ['', Validators.required],
    code: ['', Validators.required],
    randomCode: ['', Validators.required],
  });

  readonly registerForm = this.fb.nonNullable.group(
    {
      email: ['', [Validators.required, Validators.email]],
      phoneNo: ['', Validators.required],
      name: ['', Validators.required],
      gender: [true],
      passWord: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(12)]],
      checkPass: ['', Validators.required],
      code: ['', Validators.required],
      randomCode: ['', Validators.required],
    },
    { validators: StudentLoginPage.matchPasswords },
  );

  static matchPasswords(group: AbstractControl): ValidationErrors | null {
    const password = group.get('passWord')?.value;
    const checkPass = group.get('checkPass')?.value;
    return password === checkPass ? null : { mismatch: true };
  }

  submitLogin(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.submitting = true;
    this.auth.login(this.loginForm.getRawValue(), 'student').subscribe({
      next: () => {
        this.submitting = false;
        this.router.navigate(['/']);
      },
      error: () => {
        this.submitting = false;
      },
    });
  }

  submitRegister(): void {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    const value = this.registerForm.getRawValue();
    this.submitting = true;
    this.api.put<boolean>('/user/signIn', value).subscribe({
      next: () => {
        this.submitting = false;
        this.loginForm.controls.email.setValue(value.email);
        this.registerForm.reset({
          email: '',
          phoneNo: '',
          name: '',
          gender: true,
          passWord: '',
          checkPass: '',
          code: '',
          randomCode: '',
        });
        this.tabIndex = 0;
        this.registerCaptcha?.refresh();
      },
      error: () => {
        this.submitting = false;
      },
    });
  }
}
