import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, concatMap, from, map, switchMap, toArray } from 'rxjs';

import { ApiService } from './api.service';
import { ApiResponse } from './models';

export const SIMPLE_UPLOAD_LIMIT = 5 * 1024 * 1024;

export interface UploadSession {
  uploadId: string;
  key: string;
  chunkSize: number;
  totalChunks: number;
}

@Injectable({ providedIn: 'root' })
export class FileService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);

  upload(file: File): Observable<string> {
    return file.size <= SIMPLE_UPLOAD_LIMIT
      ? this.uploadSimple(file)
      : this.uploadChunked(file);
  }

  private uploadSimple(file: File): Observable<string> {
    const form = new FormData();
    form.append('file', file);
    return this.http
      .post<ApiResponse<string>>('/api/file', form)
      .pipe(map((response) => response.data));
  }

  private uploadChunked(file: File): Observable<string> {
    return this.api
      .post<UploadSession>('/file/upload/init', {
        fileName: file.name,
        size: file.size,
      })
      .pipe(
        switchMap((session) =>
          from(
            Array.from(
              { length: session.totalChunks },
              (_, index) => index + 1,
            ),
          ).pipe(
            concatMap((partNumber) => this.uploadChunk(file, session, partNumber)),
            toArray(),
            switchMap(() => this.mergeUpload(session.uploadId)),
          ),
        ),
      );
  }

  private uploadChunk(
    file: File,
    session: UploadSession,
    partNumber: number,
  ): Observable<unknown> {
    const start = (partNumber - 1) * session.chunkSize;
    const end = Math.min(start + session.chunkSize, file.size);
    const form = new FormData();
    form.append('file', file.slice(start, end));
    form.append('uploadId', session.uploadId);
    form.append('partNumber', String(partNumber));
    return this.http.post<ApiResponse<unknown>>('/api/file/upload/chunk', form);
  }

  private mergeUpload(uploadId: string): Observable<string> {
    return this.api.post<string>('/file/upload/merge', { uploadId });
  }
}
