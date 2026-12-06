import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzUploadModule, NzUploadXHRArgs } from 'ng-zorro-antd/upload';
import { Subscription } from 'rxjs';

import { ApiService } from '../../../core/api.service';
import { FileService } from '../../../core/file.service';
import { formatMillis } from '../../../core/format';
import { Course, Page, Video } from '../../../core/models';

@Component({
  selector: 'app-admin-videos',
  imports: [
    FormsModule,
    RouterLink,
    NzBreadCrumbModule,
    NzButtonModule,
    NzEmptyModule,
    NzInputModule,
    NzModalModule,
    NzPopconfirmModule,
    NzTableModule,
    NzUploadModule,
  ],
  templateUrl: './videos.html',
  styleUrl: './videos.scss',
})
export class AdminVideosPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fileService = inject(FileService);
  private readonly message = inject(NzMessageService);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly videos = signal<Video[]>([]);
  readonly total = signal(0);
  readonly pageNum = signal(1);
  readonly pageSize = 10;
  readonly courseName = signal('');

  readonly formatMillis = formatMillis;

  courseId = 0;
  queryTitle = '';
  modalVisible = false;
  modalTitle = '上传章节';
  editing = false;

  form = {
    id: null as number | null,
    courseId: 0,
    title: '',
    sort: 0,
    videoSource: '',
    videoOriginalName: '',
    size: null as number | null,
    duration: null as number | null,
  };

  ngOnInit(): void {
    this.courseId = Number(this.route.snapshot.params['courseId']);
    this.load();
    this.loadCourse();
  }

  load(): void {
    this.api
      .post<Page<Video>>('/video/list', {
        courseId: this.courseId,
        title: this.queryTitle,
        pageNum: this.pageNum(),
        size: this.pageSize,
      })
      .subscribe({
        next: (page) => {
          this.videos.set(page.list ?? []);
          this.total.set(page.total ?? 0);
          this.pageNum.set(page.pageNum ?? 1);
        },
        error: () => {
          this.videos.set([]);
          this.total.set(0);
        },
      });
  }

  loadCourse(): void {
    this.api.get<Course>(`/course/queryCourseById/${this.courseId}`).subscribe({
      next: (course) => this.courseName.set(course.title),
      error: () => this.courseName.set(''),
    });
  }

  search(): void {
    this.pageNum.set(1);
    this.load();
  }

  clearSearch(): void {
    this.queryTitle = '';
    this.pageNum.set(1);
    this.load();
  }

  onPage(page: number): void {
    this.pageNum.set(page);
    this.load();
  }

  openAdd(): void {
    this.editing = false;
    this.modalTitle = '上传章节';
    this.form = {
      id: null,
      courseId: this.courseId,
      title: '',
      sort: 0,
      videoSource: '',
      videoOriginalName: '',
      size: null,
      duration: null,
    };
    this.modalVisible = true;
  }

  openEdit(video: Video): void {
    this.editing = true;
    this.modalTitle = '编辑章节';
    this.form = {
      id: video.id,
      courseId: video.courseId,
      title: video.title,
      sort: video.sort ?? 0,
      videoSource: video.videoSource ?? '',
      videoOriginalName: video.videoOriginalName ?? '',
      size: video.size,
      duration: video.duration,
    };
    this.modalVisible = true;
  }

  save(): void {
    if (!this.form.title.trim()) {
      return;
    }

    const payload: Record<string, unknown> = {
      courseId: this.courseId,
      title: this.form.title,
      sort: this.form.sort,
      videoSource: this.form.videoSource,
      videoOriginalName: this.form.videoOriginalName,
      size: this.form.size,
      duration: this.form.duration,
    };
    if (this.form.id !== null) {
      payload['id'] = this.form.id;
    }

    this.api.post<boolean>('/video/saveOrUpdate', payload).subscribe({
      next: () => {
        this.modalVisible = false;
        this.message.success(this.editing ? '修改成功' : '新增成功');
        this.load();
      },
      error: () => undefined,
    });
  }

  deleteVideo(video: Video): void {
    this.api.delete<boolean>(`/video/${video.id}`).subscribe({
      next: () => {
        this.message.success('删除成功');
        this.load();
      },
      error: () => undefined,
    });
  }

  uploadVideo = (item: NzUploadXHRArgs): Subscription => {
    const file = item.file.originFileObj ?? (item.postFile as File);
    this.form.videoOriginalName = file.name;
    this.form.size = file.size;
    this.form.duration = null;
    this.cdr.markForCheck();
    this.readDuration(file);

    return this.fileService.upload(file).subscribe({
      next: (url) => {
        this.form.videoSource = url;
        this.cdr.markForCheck();
        item.onSuccess?.(url, item.file, null);
      },
      error: (error) => {
        item.onError?.(error, item.file);
      },
    });
  };

  formatDuration(seconds: number | null | undefined): string {
    return seconds === null || seconds === undefined ? '' : `${seconds.toFixed(1)} 秒`;
  }

  formatSize(bytes: number | null | undefined): string {
    if (bytes === null || bytes === undefined) {
      return '';
    }
    if (bytes >= 1024 * 1024) {
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    }
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  private readDuration(file: File): void {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return;
    }

    const url = URL.createObjectURL(file);
    const element = document.createElement('video');
    let done = false;
    const cleanup = () => {
      if (done) {
        return;
      }
      done = true;
      element.onloadedmetadata = null;
      element.onerror = null;
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    };
    const timer = setTimeout(cleanup, 3000);

    element.onloadedmetadata = () => {
      if (Number.isFinite(element.duration)) {
        this.form.duration = element.duration;
        this.cdr.markForCheck();
      }
      clearTimeout(timer);
      cleanup();
    };
    element.onerror = () => {
      clearTimeout(timer);
      cleanup();
    };
    element.preload = 'metadata';
    element.src = url;
  }
}
