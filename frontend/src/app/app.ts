import { Component, inject, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { HelloService } from './hello.service';

@Component({
  imports: [NzButtonModule],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly hello = inject(HelloService);
  readonly message = signal('');

  onFetch(): void {
    this.hello.getHello().subscribe(res => this.message.set(res.message));
  }
}
