import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NzEmptyModule } from 'ng-zorro-antd/empty';

import { ApiService } from '../../../core/api.service';
import { Course, CourseIndex } from '../../../core/models';
import { CourseCardComponent } from '../../../shared/course-card/course-card';

@Component({
  selector: 'app-student-index',
  imports: [NzEmptyModule, CourseCardComponent],
  templateUrl: './index.html',
  styleUrl: './index.scss',
})
export class StudentIndexPage implements OnInit {
  private readonly api = inject(ApiService);

  readonly popular = signal<Course[]>([]);
  readonly newest = signal<Course[]>([]);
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
  }
}
