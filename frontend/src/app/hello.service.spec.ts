import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { HelloService, HelloResponse } from './hello.service';

describe('HelloService', () => {
  let service: HelloService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(HelloService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('GET /api/hello 并返回 message', () => {
    let result: HelloResponse | undefined;
    service.getHello().subscribe(r => (result = r));
    const req = httpMock.expectOne('/api/hello');
    expect(req.request.method).toBe('GET');
    req.flush({ message: 'Hello from Flask!' });
    expect(result).toEqual({ message: 'Hello from Flask!' });
  });
});
