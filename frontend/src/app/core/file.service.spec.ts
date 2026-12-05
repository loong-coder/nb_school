import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { FileService } from './file.service';

describe('FileService', () => {
  let service: FileService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FileService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('uploads file as multipart and returns url', () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    let result: string | undefined;
    service.upload(file).subscribe((url) => (result = url));

    const req = httpMock.expectOne('/api/file');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body.get('file')).toBe(file);
    req.flush({ code: 200, message: 'success', data: 'http://x/y' });

    expect(result).toBe('http://x/y');
  });
});
