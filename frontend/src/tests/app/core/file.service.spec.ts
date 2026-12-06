import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { FileService } from '../../../app/core/file.service';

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

  it('uploads small file as multipart and returns url', () => {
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

  it('chunks large files using backend chunk info then merges', () => {
    const chunkSize = 2 * 1024 * 1024;
    const file = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'big.mp4',
      { type: 'video/mp4' },
    );
    let result: string | undefined;
    service.upload(file).subscribe((url) => (result = url));

    const init = httpMock.expectOne('/api/file/upload/init');
    expect(init.request.method).toBe('POST');
    expect(init.request.body).toEqual({
      data: { fileName: 'big.mp4', size: 5 * 1024 * 1024 + 1 },
    });
    init.flush({
      code: 200,
      message: 'success',
      data: { uploadId: 'u1', key: 'k', chunkSize, totalChunks: 3 },
    });

    const chunk1 = httpMock.expectOne(
      (req) =>
        req.url === '/api/file/upload/chunk' &&
        (req.body as FormData).get('partNumber') === '1',
    );
    expect((chunk1.request.body as FormData).get('uploadId')).toBe('u1');
    expect(((chunk1.request.body as FormData).get('file') as Blob).size).toBe(
      chunkSize,
    );
    chunk1.flush({ code: 200, message: 'success', data: { partNumber: 1, etag: 'e1' } });

    const chunk2 = httpMock.expectOne(
      (req) =>
        req.url === '/api/file/upload/chunk' &&
        (req.body as FormData).get('partNumber') === '2',
    );
    expect(((chunk2.request.body as FormData).get('file') as Blob).size).toBe(
      chunkSize,
    );
    chunk2.flush({ code: 200, message: 'success', data: { partNumber: 2, etag: 'e2' } });

    const chunk3 = httpMock.expectOne(
      (req) =>
        req.url === '/api/file/upload/chunk' &&
        (req.body as FormData).get('partNumber') === '3',
    );
    expect(((chunk3.request.body as FormData).get('file') as Blob).size).toBe(
      5 * 1024 * 1024 + 1 - 2 * chunkSize,
    );
    chunk3.flush({ code: 200, message: 'success', data: { partNumber: 3, etag: 'e3' } });

    const merge = httpMock.expectOne('/api/file/upload/merge');
    expect(merge.request.body).toEqual({ data: { uploadId: 'u1' } });
    merge.flush({ code: 200, message: 'success', data: 'http://x/y' });

    expect(result).toBe('http://x/y');
  });

  it('does not upload chunks when init fails', () => {
    const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.mp4');
    let failed = false;
    service.upload(file).subscribe({ error: () => (failed = true) });

    httpMock
      .expectOne('/api/file/upload/init')
      .flush(
        { code: 400, message: '文件过大', data: null },
        { status: 400, statusText: 'Bad Request' },
      );

    httpMock.verify();
    expect(failed).toBe(true);
  });

  it('stops after a chunk failure and does not merge', () => {
    const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.mp4');
    let failed = false;
    service.upload(file).subscribe({ error: () => (failed = true) });

    httpMock.expectOne('/api/file/upload/init').flush({
      code: 200,
      message: 'success',
      data: { uploadId: 'u1', key: 'k', chunkSize: 2 * 1024 * 1024, totalChunks: 3 },
    });
    httpMock
      .expectOne(
        (req) =>
          req.url === '/api/file/upload/chunk' &&
          (req.body as FormData).get('partNumber') === '1',
      )
      .flush(
        { code: 500, message: '系统异常', data: null },
        { status: 500, statusText: 'Server Error' },
      );

    httpMock.verify();
    expect(failed).toBe(true);
  });
});
