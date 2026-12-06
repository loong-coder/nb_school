import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzUploadModule, NzUploadXHRArgs } from 'ng-zorro-antd/upload';
import { Subscription } from 'rxjs';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { FileService } from '../../../core/file.service';
import { formatMillis, genderText, roleText } from '../../../core/format';
import { Page, User } from '../../../core/models';

const PASSWORD_VALIDATORS = [
  Validators.required,
  Validators.minLength(6),
  Validators.maxLength(12),
];

@Component({
  selector: 'app-admin-users',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    NzButtonModule,
    NzInputModule,
    NzModalModule,
    NzRadioModule,
    NzTableModule,
    NzTagModule,
    NzUploadModule,
  ],
  templateUrl: './users.html',
  styleUrl: './users.scss',
})
export class AdminUsersPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly message = inject(NzMessageService);
  private readonly fileService = inject(FileService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly users = signal<User[]>([]);
  readonly total = signal(0);
  readonly pageNum = signal(1);
  readonly pageSize = 10;

  readonly formatMillis = formatMillis;
  readonly roleText = roleText;
  readonly genderText = genderText;

  queryName = '';
  queryEmail = '';

  modalVisible = false;
  modalTitle = '新增用户';
  editing = false;
  editingUserId: number | null = null;

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    gender: [true],
    role: [2, Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phoneNo: ['', Validators.required],
    passWord: ['', PASSWORD_VALIDATORS],
    avatar: [''],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api
      .post<Page<User>>('/user/list', {
        name: this.queryName,
        email: this.queryEmail,
        pageNum: this.pageNum(),
        size: this.pageSize,
      })
      .subscribe({
        next: (page) => {
          this.users.set(page.list ?? []);
          this.total.set(page.total ?? 0);
          this.pageNum.set(page.pageNum ?? 1);
        },
        error: () => {
          this.users.set([]);
          this.total.set(0);
        },
      });
  }

  search(): void {
    this.pageNum.set(1);
    this.load();
  }

  onPage(page: number): void {
    this.pageNum.set(page);
    this.load();
  }

  openAdd(): void {
    this.editing = false;
    this.editingUserId = null;
    this.modalTitle = '新增用户';
    this.form.controls.passWord.setValidators(PASSWORD_VALIDATORS);
    this.form.controls.passWord.updateValueAndValidity();
    this.form.controls.email.enable();
    this.form.reset({
      name: '',
      gender: true,
      role: 2,
      email: '',
      phoneNo: '',
      passWord: '',
      avatar: '',
    });
    this.modalVisible = true;
  }

  openEdit(user: User): void {
    this.editing = true;
    this.editingUserId = user.id;
    this.modalTitle = '修改用户';
    this.form.controls.passWord.clearValidators();
    this.form.controls.passWord.updateValueAndValidity();
    this.form.reset({
      name: user.name,
      gender: user.gender,
      role: user.role,
      email: user.email,
      phoneNo: user.phoneNo,
      passWord: '',
      avatar: user.avatar ?? '',
    });
    this.form.controls.email.disable();
    this.modalVisible = true;
  }

  closeModal(): void {
    this.modalVisible = false;
    this.editing = false;
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.message.warning(this.validationMessage());
      return;
    }

    const value = this.form.getRawValue();
    const payload: Record<string, unknown> = {
      name: value.name,
      gender: value.gender,
      role: value.role,
      phoneNo: value.phoneNo,
      avatar: value.avatar || null,
    };

    if (this.editing) {
      payload['id'] = this.editingUserId;
      this.api.post<boolean>('/user/update', payload).subscribe({
        next: () => this.afterSave(),
        error: () => undefined,
      });
      return;
    }

    payload['email'] = value.email;
    payload['passWord'] = value.passWord;
    this.api.post<boolean>('/user/add', payload).subscribe({
      next: () => this.afterSave(),
      error: () => undefined,
    });
  }

  private afterSave(): void {
    const updatedSelf =
      this.editingUserId !== null && this.editingUserId === this.auth.user()?.id;
    this.modalVisible = false;
    this.editing = false;
    this.message.success('保存成功');
    if (updatedSelf) {
      this.auth.refreshUser().subscribe({ error: () => undefined });
    }
    this.load();
  }

  private validationMessage(): string {
    if (this.form.controls.name.invalid) {
      return '请输入姓名';
    }
    if (this.form.controls.email.invalid) {
      return '请输入正确的邮箱';
    }
    if (this.form.controls.phoneNo.invalid) {
      return '请输入手机号';
    }
    if (!this.editing && this.form.controls.passWord.invalid) {
      return '密码长度需为 6-12 位';
    }
    return '请完善表单信息';
  }

  toggleDisable(user: User): void {
    const disable = !user.disable;
    this.api.post<boolean>('/user/update', { id: user.id, disable }).subscribe({
      next: () => {
        this.users.update((list) =>
          list.map((item) => (item.id === user.id ? { ...item, disable } : item)),
        );
        this.message.success(disable ? '禁用成功' : '启用成功');
      },
      error: () => undefined,
    });
  }

  uploadAvatar = (item: NzUploadXHRArgs): Subscription => {
    const file = item.file.originFileObj ?? (item.postFile as File);
    return this.fileService.upload(file).subscribe({
      next: (url) => {
        this.form.controls.avatar.setValue(url);
        this.cdr.markForCheck();
        item.onSuccess?.(url, item.file, null);
      },
      error: (error) => {
        item.onError?.(error, item.file);
      },
    });
  };
}
