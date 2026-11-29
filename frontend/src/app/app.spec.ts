import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { App } from './app';
import { HelloService } from './hello.service';

describe('App', () => {
  it('点击按钮后显示后端返回的消息', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: HelloService, useValue: { getHello: () => of({ message: 'Hello from Flask!' }) } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Hello from Flask!');
  });
});
