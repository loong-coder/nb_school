import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { MyLearningCourse } from '../../../core/models';
import { LearningCardComponent } from '../../../shared/learning-card/learning-card';
import { PasswordFormComponent } from '../../../shared/password-form/password-form';

@Component({
  selector: 'app-student-user-center',
  imports: [
    RouterLink,
    NzButtonModule,
    NzEmptyModule,
    LearningCardComponent,
    PasswordFormComponent,
  ],
  templateUrl: './user-center.html',
  styleUrl: './user-center.scss',
})
export class StudentUserCenterPage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  readonly learning = signal<MyLearningCourse[]>([]);
  readonly loading = signal(true);

  ngOnInit(): void {
    this.api.get<MyLearningCourse[]>('/learn/myCourses').subscribe({
      next: (items) => {
        this.learning.set(items ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.learning.set([]);
        this.loading.set(false);
      },
    });
  }
}
