import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../app/core/api.service';
import { Captcha } from '../../../../app/core/models';
import { CaptchaComponent } from '../../../../app/shared/captcha/captcha';

describe('CaptchaComponent', () => {
  const captcha: Captcha = {
    captchaImg: 'data:image/jpeg;base64,x',
    randomCode: 'r1',
  };
  const api = { get: vi.fn(() => of(captcha)) };

  beforeEach(async () => {
    api.get.mockClear();
    await TestBed.configureTestingModule({
      imports: [CaptchaComponent],
      providers: [{ provide: ApiService, useValue: api }],
    }).compileComponents();
  });

  it('fetches captcha on init and emits randomCode', () => {
    const fixture = TestBed.createComponent(CaptchaComponent);
    const randomEmit = vi.spyOn(fixture.componentInstance.randomCodeChange, 'emit');
    const codeEmit = vi.spyOn(fixture.componentInstance.codeChange, 'emit');

    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/captcha');
    expect(randomEmit).toHaveBeenCalledWith('r1');
    expect(codeEmit).toHaveBeenCalledWith('');
    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.src).toBe(captcha.captchaImg);
  });

  it('refreshes when the image is clicked', () => {
    const fixture = TestBed.createComponent(CaptchaComponent);
    fixture.detectChanges();
    api.get.mockClear();

    (fixture.nativeElement.querySelector('img') as HTMLImageElement).click();

    expect(api.get).toHaveBeenCalledWith('/captcha');
  });
});
