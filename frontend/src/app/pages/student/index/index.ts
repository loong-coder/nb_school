import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NzEmptyModule } from 'ng-zorro-antd/empty';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { Course, CourseIndex, MyLearningCourse } from '../../../core/models';
import { CourseCardComponent } from '../../../shared/course-card/course-card';
import { LearningCardComponent } from '../../../shared/learning-card/learning-card';

@Component({
  selector: 'app-student-index',
  imports: [NzEmptyModule, CourseCardComponent, LearningCardComponent],
  templateUrl: './index.html',
  styleUrl: './index.scss',
})
export class StudentIndexPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly popular = signal<Course[]>([]);
  readonly newest = signal<Course[]>([]);
  readonly continuing = signal<MyLearningCourse[]>([]);
  readonly hasCourses = computed(
    () => this.popular().length > 0 || this.newest().length > 0,
  );

  ngOnInit(): void {
    this.api.get<CourseIndex>('/course/pageIndexQuery').subscribe({
      next: (data) => {
        this.popular.set((data.popularEduCourseDtos ?? []).flat());
        this.newest.set((data.newestEduCourseDtos ?? []).flat());
      },
      error: () => {
        this.popular.set([]);
        this.newest.set([]);
      },
    });
    if (this.auth.isLoggedIn()) {
      this.api.get<MyLearningCourse[]>('/learn/myCourses').subscribe({
        next: (items) =>
          this.continuing.set(
            (items ?? []).filter((item) => item.percent < 100).slice(0, 4),
          ),
        error: () => this.continuing.set([]),
      });
    }
  }
}
