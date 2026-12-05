import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { formatMillis } from '../../../core/format';
import { Comment, Course, Page, Video } from '../../../core/models';

@Component({
  selector: 'app-student-video',
  imports: [
    FormsModule,
    RouterLink,
    NzAvatarModule,
    NzButtonModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzPaginationModule,
  ],
  templateUrl: './video.html',
  styleUrl: './video.scss',
})
export class StudentVideoPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly course = signal<Course | null>(null);
  readonly videos = signal<Video[]>([]);
  readonly selected = signal<Video | null>(null);
  readonly comments = signal<Comment[]>([]);
  readonly commentTotal = signal(0);
  readonly commentPage = signal(1);
  readonly commentSize = 10;
  readonly submittingComment = signal(false);
  readonly thumbUp = signal(false);
  readonly thumbCount = signal(0);
  readonly collected = signal(false);
  readonly formatMillis = formatMillis;

  courseId = 0;
  commentText = '';

  ngOnInit(): void {
    this.courseId = Number(this.route.snapshot.params['courseId']);
    this.loadCourse();
    this.loadVideos();
    this.loadComments();
    this.loadThumb();
    this.loadCollect();
    this.incrementView();
  }

  loadCourse(): void {
    this.api.get<Course>(`/course/queryCourseById/${this.courseId}`).subscribe({
      next: (course) => this.course.set(course),
      error: () => this.course.set(null),
    });
  }

  loadVideos(): void {
    this.api
      .get<Video[]>(`/video/listVideoByCourseId/${this.courseId}`)
      .subscribe({
        next: (videos) => {
          this.videos.set(videos ?? []);
          if (videos.length) {
            this.selected.set(videos[0]);
          }
        },
        error: () => {
          this.videos.set([]);
          this.selected.set(null);
        },
      });
  }

  loadComments(): void {
    this.api
      .post<Page<Comment>>('/comment/listPageInfo', {
        courseId: this.courseId,
        pageNum: this.commentPage(),
        size: this.commentSize,
      })
      .subscribe({
        next: (page) => {
          this.comments.set(page.list ?? []);
          this.commentTotal.set(page.total ?? 0);
          this.commentPage.set(page.pageNum ?? 1);
        },
        error: () => {
          this.comments.set([]);
          this.commentTotal.set(0);
        },
      });
  }

  loadThumb(): void {
    this.api
      .post<{ count: number; thumbUp: boolean }>('/thumbUp/queryThumbUp', {
        businessType: 1,
        businessId: this.courseId,
      })
      .subscribe({
        next: (state) => {
          this.thumbUp.set(!!state.thumbUp);
          this.thumbCount.set(state.count ?? 0);
        },
        error: () => undefined,
      });
  }

  loadCollect(): void {
    this.api.get<boolean>(`/collect/${this.courseId}`).subscribe({
      next: (collected) => this.collected.set(!!collected),
      error: () => this.collected.set(false),
    });
  }

  incrementView(): void {
    this.api.get<boolean>(`/course/viewCountIncr/${this.courseId}`).subscribe({
      next: () => undefined,
      error: () => undefined,
    });
  }

  selectVideo(video: Video): void {
    this.selected.set(video);
  }

  toggleLike(): void {
    const previousState = this.thumbUp();
    const previousCount = this.thumbCount();
    const next = !previousState;
    this.thumbUp.set(next);
    this.thumbCount.set(previousCount + (next ? 1 : -1));

    this.api
      .post<boolean>('/thumbUp/add', {
        businessType: 1,
        businessId: this.courseId,
        thumbUp: next,
      })
      .subscribe({
        next: () => undefined,
        error: () => {
          this.thumbUp.set(previousState);
          this.thumbCount.set(previousCount);
        },
      });
  }

  toggleCollect(): void {
    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    const next = !this.collected();
    this.api
      .post<boolean>('/collect', { courseId: this.courseId, isCollect: next })
      .subscribe(() => this.collected.set(next));
  }

  submitComment(): void {
    const text = this.commentText.trim();
    if (!text || text.length > 500) {
      return;
    }

    this.submittingComment.set(true);
    this.api
      .post<boolean>('/comment/add', { comment: text, courseId: this.courseId })
      .subscribe({
        next: () => {
          this.submittingComment.set(false);
          this.commentText = '';
          this.commentPage.set(1);
          this.loadComments();
        },
        error: () => this.submittingComment.set(false),
      });
  }

  onCommentPage(page: number): void {
    this.commentPage.set(page);
    this.loadComments();
  }
}
