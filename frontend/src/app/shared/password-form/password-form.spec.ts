import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../core/api.service';
import { PasswordFormComponent } from './password-form';

describe('PasswordFormComponent', () => {
  const api = { post: vi.fn(() => of(true)) };
  const message = { success: vi.fn() };

  beforeEach(async () => {
    api.post.mockClear();
    message.success.mockClear();
    await TestBed.configureTestingModule({
      imports: [PasswordFormComponent],
      providers: [
        provideNoopAnimations(),
        { provide: ApiService, useValue: api },
        { provide: NzMessageService, useValue: message },
      ],
    }).compileComponents();
  });

  it('does not submit invalid forms', () => {
    const fixture = TestBed.createComponent(PasswordFormComponent);
    fixture.detectChanges();

    fixture.componentInstance.form.setValue({
      currentPass: '',
      password: '12345',
      checkPass: '54321',
    });
    fixture.componentInstance.submit();

    expect(api.post).not.toHaveBeenCalled();
  });

  it('submits valid form and resets', () => {
    const fixture = TestBed.createComponent(PasswordFormComponent);
    fixture.detectChanges();

    fixture.componentInstance.form.setValue({
      currentPass: 'oldpass',
      password: 'newpass1',
      checkPass: 'newpass1',
    });
    fixture.componentInstance.submit();

    expect(api.post).toHaveBeenCalledWith('/user/updatePassWord', {
      currentPass: 'oldpass',
      password: 'newpass1',
    });
    expect(message.success).toHaveBeenCalledWith('修改成功');
    expect(fixture.componentInstance.form.value.currentPass).toBeNull();
  });
});
