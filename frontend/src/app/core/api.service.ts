import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiResponse } from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api';

  get<T>(path: string): Observable<T> {
    return this.http
      .get<ApiResponse<T>>(this.base + path)
      .pipe(map((response) => response.data));
  }

  post<T>(path: string, data: unknown = {}): Observable<T> {
    return this.http
      .post<ApiResponse<T>>(this.base + path, { data })
      .pipe(map((response) => response.data));
  }

  put<T>(path: string, data: unknown = {}): Observable<T> {
    return this.http
      .put<ApiResponse<T>>(this.base + path, { data })
      .pipe(map((response) => response.data));
  }

  delete<T>(path: string): Observable<T> {
    return this.http
      .delete<ApiResponse<T>>(this.base + path)
      .pipe(map((response) => response.data));
  }
}
