import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ApiService } from '../../../app/core/api.service';
import { Page, User } from '../../../app/core/models';

describe('ApiService', () => {
  let service: ApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('post wraps data and unwraps response data', () => {
    let result: Page<User> | undefined;
    service.post<Page<User>>('/user/list', { pageNum: 1 }).subscribe((r) => (result = r));

    const req = httpMock.expectOne('/api/user/list');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ data: { pageNum: 1 } });
    req.flush({ code: 200, message: 'success', data: { total: 0, list: [] } });

    expect(result?.total).toBe(0);
  });

  it('get unwraps response data', () => {
    let result: User | undefined;
    service.get<User>('/user/detail').subscribe((r) => (result = r));

    const req = httpMock.expectOne('/api/user/detail');
    expect(req.request.method).toBe('GET');
    req.flush({
      code: 200,
      message: 'success',
      data: { id: 1, name: '管理员', email: 'a@x.com' },
    });

    expect(result?.id).toBe(1);
  });
});
