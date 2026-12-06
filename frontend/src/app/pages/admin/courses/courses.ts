import { ChangeDetectorRef, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NzAutocompleteModule } from 'ng-zorro-antd/auto-complete';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCascaderModule } from 'ng-zorro-antd/cascader';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzUploadModule, NzUploadXHRArgs } from 'ng-zorro-antd/upload';
import { Subscription } from 'rxjs';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { FileService } from '../../../core/file.service';
import { formatMillis, statusText } from '../../../core/format';
import { Course, Page, SubjectCascader, TeacherOption } from '../../../core/models';

@Component({
  selector: 'app-admin-courses',
  imports: [
    FormsModule,
    RouterLink,
    NzAutocompleteModule,
    NzButtonModule,
    NzCascaderModule,
    NzEmptyModule,
    NzInputModule,
    NzModalModule,
    NzRadioModule,
    NzSelectModule,
    NzTableModule,
    NzTagModule,
    NzUploadModule,
  ],
  templateUrl: './courses.html',
  styleUrl: './courses.scss',
})
export class AdminCoursesPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly message = inject(NzMessageService);
  private readonly fileService = inject(FileService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly courses = signal<Course[]>([]);
  readonly total = signal(0);
  readonly pageNum = signal(1);
  readonly pageSize = 10;
  readonly cascaderOptions = signal<SubjectCascader[]>([]);
  readonly teacherOptions = signal<Array<{ value: string; label: string }>>([]);
  readonly isTeacher = computed(() => this.auth.user()?.role === 2);

  readonly formatMillis = formatMillis;
  readonly statusText = statusText;

  queryTitle = '';
  queryStatus: number | null = null;

  modalVisible = false;
  modalTitle = '新增课程';
  editing = false;
  cascaderValue: number[] | null = null;

  form = {
    id: null as number | null,
    teacherId: null as number | null,
    teacherName: '',
    subjectParentId: null as number | null,
    subjectId: null as number | null,
    title: '',
    lessonNum: null as number | null,
    cover: '',
    status: 1,
  };

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api
      .post<Page<Course>>('/course/list', {
        title: this.queryTitle,
        status: this.queryStatus,
        pageNum: this.pageNum(),
        size: this.pageSize,
      })
      .subscribe({
        next: (page) => {
          this.courses.set(page.list ?? []);
          this.total.set(page.total ?? 0);
          this.pageNum.set(page.pageNum ?? 1);
        },
        error: () => {
          this.courses.set([]);
          this.total.set(0);
        },
      });
  }

  search(): void {
    this.pageNum.set(1);
    this.load();
  }

  resetFilters(): void {
    this.queryTitle = '';
    this.queryStatus = null;
    this.pageNum.set(1);
    this.load();
  }

  onPage(page: number): void {
    this.pageNum.set(page);
    this.load();
  }

  loadOptions(): void {
    this.api.get<SubjectCascader[]>('/subject/cascader').subscribe({
      next: (options) => this.cascaderOptions.set(this.toCascaderOptions(options ?? [])),
      error: () => this.cascaderOptions.set([]),
    });
    this.api.get<TeacherOption[]>('/user/listAllTeachers').subscribe({
      next: (options) => {
        let mapped = (options ?? []).map((item) => ({
          value: String(item.id),
          label: item.value,
        }));
        const current = this.auth.user();
        if (current?.role === 2) {
          mapped = mapped.filter((item) => item.value === String(current.id));
        }
        this.teacherOptions.set(mapped);
      },
      error: () => this.teacherOptions.set([]),
    });
  }

  openAdd(): void {
    this.editing = false;
    this.modalTitle = '新增课程';
    this.form = {
      id: null,
      teacherId: null,
      teacherName: '',
      subjectParentId: null,
      subjectId: null,
      title: '',
      lessonNum: null,
      cover: '',
      status: 1,
    };
    this.cascaderValue = null;
    const current = this.auth.user();
    if (current?.role === 2) {
      this.form.teacherId = current.id;
      this.form.teacherName = current.name;
    }
    this.loadOptions();
    this.modalVisible = true;
  }

  openEdit(course: Course): void {
    this.editing = true;
    this.modalTitle = '修改课程';
    this.form = {
      id: course.id,
      teacherId: course.teacherId,
      teacherName: course.teacherName ?? '',
      subjectParentId: course.subjectParentId,
      subjectId: course.subjectId,
      title: course.title,
      lessonNum: course.lessonNum,
      cover: course.cover ?? '',
      status: course.status,
    };
    this.cascaderValue = [course.subjectParentId, course.subjectId];
    this.loadOptions();
    this.modalVisible = true;
  }

  onCascaderChange(value: number[] | null): void {
    if (value && value.length >= 2) {
      this.form.subjectParentId = value[0];
      this.form.subjectId = value[1];
    } else {
      this.form.subjectParentId = null;
      this.form.subjectId = null;
    }
  }

  private toCascaderOptions(options: SubjectCascader[]): SubjectCascader[] {
    return options.map((option) => {
      const children = option.children ?? [];
      return {
        ...option,
        children: children.length ? this.toCascaderOptions(children) : [],
        isLeaf: children.length === 0,
      };
    });
  }

  onTeacherSelected(option: { nzValue: number | string }): void {
    const id = Number(option.nzValue);
    this.form.teacherId = id;
    const found = this.teacherOptions().find((item) => item.value === String(id));
    if (found) {
      this.form.teacherName = found.label;
    }
  }

  save(): void {
    if (this.isTeacher()) {
      this.form.teacherId = this.auth.user()?.id ?? this.form.teacherId;
    }
    if (!this.form.title.trim()) {
      this.message.warning('请输入课程名称');
      return;
    }
    if (!this.form.teacherId) {
      this.message.warning('请选择授课讲师');
      return;
    }
    if (!this.form.subjectParentId || !this.form.subjectId) {
      this.message.warning('请选择课程分类');
      return;
    }

    const payload: Record<string, unknown> = {
      teacherId: this.form.teacherId,
      subjectParentId: this.form.subjectParentId,
      subjectId: this.form.subjectId,
      title: this.form.title,
      lessonNum: this.form.lessonNum,
      cover: this.form.cover,
      status: this.form.status,
    };
    if (this.form.id !== null) {
      payload['id'] = this.form.id;
    }

    this.api.post<boolean>('/course/saveOrUpdate', payload).subscribe({
      next: () => {
        this.modalVisible = false;
        this.message.success(this.editing ? '修改成功' : '新增成功');
        this.load();
      },
      error: () => undefined,
    });
  }

  uploadCover = (item: NzUploadXHRArgs): Subscription => {
    const file = item.file.originFileObj ?? (item.postFile as File);
    return this.fileService.upload(file).subscribe({
      next: (url) => {
        this.form.cover = url;
        this.cdr.markForCheck();
        item.onSuccess?.(url, item.file, null);
      },
      error: (error) => {
        item.onError?.(error, item.file);
      },
    });
  };
}
