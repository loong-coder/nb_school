import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';

import { ApiService } from '../../core/api.service';
import { Captcha } from '../../core/models';

@Component({
  selector: 'app-captcha',
  imports: [FormsModule, NzInputModule],
  templateUrl: './captcha.html',
  styleUrl: './captcha.scss',
})
export class CaptchaComponent implements OnInit {
  private readonly api = inject(ApiService);

  @Input() code = '';
  @Input() randomCode = '';
  @Output() codeChange = new EventEmitter<string>();
  @Output() randomCodeChange = new EventEmitter<string>();

  captchaImg = '';

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.api.get<Captcha>('/captcha').subscribe((data) => {
      this.captchaImg = data.captchaImg;
      this.randomCode = data.randomCode;
      this.randomCodeChange.emit(data.randomCode);
      this.code = '';
      this.codeChange.emit('');
    });
  }

  onCodeInput(value: string): void {
    this.code = value;
    this.codeChange.emit(value);
  }
}
