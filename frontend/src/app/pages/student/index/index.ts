import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputModule } from 'ng-zorro-antd/input';

import { ApiService } from '../../../core/api.service';
import { Course, CourseIndex } from '../../../core/models';
import { CourseCardComponent } from '../../../shared/course-card/course-card';

@Component({
  selector: 'app-student-index',
  imports: [FormsModule, NzButtonModule, NzEmptyModule, NzInputModule, CourseCardComponent],
  templateUrl: './index.html',
  styleUrl: './index.scss',
})
export class StudentIndexPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  keyword = '';
  readonly popular = signal<Course[][]>([]);
  readonly newest = signal<Course[][]>([]);
  readonly hasCourses = computed(
    () => this.popular().length > 0 || this.newest().length > 0,
  );

  ngOnInit(): void {
    this.api.get<CourseIndex>('/course/pageIndexQuery').subscribe({
      next: (data) => {
        this.popular.set(data.popularEduCourseDtos ?? []);
        this.newest.set(data.newestEduCourseDtos ?? []);
      },
      error: () => {
        this.popular.set([]);
        this.newest.set([]);
      },
    });
  }

  search(): void {
    const title = this.keyword.trim();
    this.router.navigate(['/courses'], {
      queryParams: title ? { title } : {},
    });
  }
}
