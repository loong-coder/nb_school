import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';
import { NzSwitchModule } from 'ng-zorro-antd/switch';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { Course, Page, Subject } from '../../../core/models';
import { CourseCardComponent } from '../../../shared/course-card/course-card';

@Component({
  selector: 'app-student-courses',
  imports: [
    FormsModule,
    NzEmptyModule,
    NzPaginationModule,
    NzSwitchModule,
    CourseCardComponent,
  ],
  templateUrl: './courses.html',
  styleUrl: './courses.scss',
})
export class StudentCoursesPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly subjects = signal<Subject[]>([]);
  readonly courses = signal<Course[]>([]);
  readonly total = signal(0);
  readonly pageNum = signal(1);
  readonly pageSize = 12;

  readonly queryForm = {
    pageNum: 1,
    size: 12,
    status: 1,
    subjectParentId: null as number | null,
    title: '',
    queryCollect: false,
  };

  ngOnInit(): void {
    this.loadSubjects();
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.applyQueryParams(params));
  }

  private applyQueryParams(params: Params): void {
    this.queryForm.title = params['title'] || '';
    const collect = params['collect'] === '1' || params['collect'] === true;
    this.queryForm.queryCollect = collect && this.auth.isLoggedIn();
    this.pageNum.set(1);
    this.query();
  }

  loadSubjects(): void {
    this.api.get<Subject[]>('/subject/queryAllFirstLevel').subscribe({
      next: (subjects) => this.subjects.set(subjects ?? []),
      error: () => this.subjects.set([]),
    });
  }

  query(): void {
    this.queryForm.pageNum = this.pageNum();
    this.api.post<Page<Course[]>>('/course/pageCourseList', { ...this.queryForm }).subscribe({
      next: (page) => {
        this.courses.set((page.list ?? []).flat());
        this.total.set(page.total ?? 0);
        this.pageNum.set(page.pageNum ?? 1);
      },
      error: () => {
        this.courses.set([]);
        this.total.set(0);
      },
    });
  }

  selectSubject(subjectParentId: number | null): void {
    this.queryForm.subjectParentId = subjectParentId;
    this.pageNum.set(1);
    this.query();
  }

  onPage(page: number): void {
    this.pageNum.set(page);
    this.query();
  }

  onMyCollectChange(value: boolean): void {
    this.queryForm.queryCollect = value;
    this.pageNum.set(1);
    this.query();
  }

  toggleCollect(course: Course): void {
    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    const next = !course.isCollect;
    this.api
      .post<boolean>('/collect', { courseId: course.id, isCollect: next })
      .subscribe(() => {
        this.courses.update((list) =>
          list.map((item) => (item.id === course.id ? { ...item, isCollect: next } : item)),
        );
      });
  }
}
