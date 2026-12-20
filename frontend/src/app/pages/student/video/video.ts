import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';
import { NzProgressModule } from 'ng-zorro-antd/progress';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { formatMillis } from '../../../core/format';
import {
  Comment,
  Course,
  CourseProgress,
  LearnRecord,
  Page,
  Video,
} from '../../../core/models';
import { getToken } from '../../../core/session';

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
    NzProgressModule,
  ],
  templateUrl: './video.html',
  styleUrl: './video.scss',
})
export class StudentVideoPage implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  @ViewChild('player') private playerRef?: ElementRef<HTMLVideoElement>;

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
  readonly progressMap = signal<Record<number, LearnRecord>>({});
  readonly courseProgress = computed<CourseProgress>(() => {
    const videos = this.videos();
    const map = this.progressMap();
    const total = videos.length;
    const finishedCount = videos.filter((video) => map[video.id]?.finished).length;
    const percent = total ? Math.floor((finishedCount * 100) / total) : 0;
    return {
      courseId: this.courseId,
      finishedCount,
      total,
      percent,
      records: Object.values(map),
    };
  });
  readonly formatMillis = formatMillis;

  private videosLoaded = false;
  private progressLoaded = false;
  private selectionInitialized = false;
  private lastReportAt = 0;

  courseId = 0;
  commentText = '';

  ngOnInit(): void {
    this.courseId = Number(this.route.snapshot.params['courseId']);
    this.loadCourse();
    this.loadVideos();
    this.loadProgress();
    this.loadComments();
    this.loadThumb();
    this.loadCollect();
    this.incrementView();
    window.addEventListener('beforeunload', this.beforeUnloadHandler);
  }

  ngOnDestroy(): void {
    this.flushCurrent();
    window.removeEventListener('beforeunload', this.beforeUnloadHandler);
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
          this.videosLoaded = true;
          this.initSelection();
        },
        error: () => {
          this.videos.set([]);
          this.videosLoaded = true;
          this.initSelection();
        },
      });
  }

  loadProgress(): void {
    this.api
      .get<CourseProgress>(`/learn/courseProgress/${this.courseId}`)
      .subscribe({
        next: (progress) => {
          const map: Record<number, LearnRecord> = {};
          for (const record of progress?.records ?? []) {
            map[record.videoId] = record;
          }
          this.progressMap.set(map);
          this.progressLoaded = true;
          this.initSelection();
        },
        error: () => {
          this.progressLoaded = true;
          this.initSelection();
        },
      });
  }

  private initSelection(): void {
    if (
      this.selectionInitialized ||
      !this.videosLoaded ||
      !this.progressLoaded ||
      this.selected()
    ) {
      return;
    }
    this.selectionInitialized = true;
    const videos = this.videos();
    if (!videos.length) {
      return;
    }

    const param = this.route.snapshot.queryParamMap.get('videoId');
    const queryVideoId = param ? Number(param) : Number.NaN;
    let chosen = videos.find((video) => video.id === queryVideoId);

    if (!chosen) {
      const map = this.progressMap();
      const latestUnfinished = videos
        .filter((video) => {
          const record = map[video.id];
          return record && !record.finished;
        })
        .sort(
          (a, b) =>
            (map[b.id]?.lastLearnDate ?? 0) - (map[a.id]?.lastLearnDate ?? 0),
        )[0];
      chosen = latestUnfinished;
    }

    if (!chosen) {
      chosen = videos.find((video) => !this.progressMap()[video.id]?.finished);
    }

    this.selectVideo(chosen ?? videos[0]);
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
    if (this.selected()?.id === video.id) {
      return;
    }
    this.flushCurrent();
    this.selected.set(video);
    this.lastReportAt = 0;
    this.router.navigate(['/course', this.courseId], {
      queryParams: { videoId: video.id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onMetadataLoaded(): void {
    const player = this.currentPlayer();
    const video = this.selected();
    if (!player || !video) {
      return;
    }
    const record = this.progressMap()[video.id];
    if (!record || record.finished || record.progress <= 0) {
      return;
    }
    if (Number.isFinite(player.duration) && record.progress < player.duration) {
      player.currentTime = record.progress;
    }
  }

  onTimeUpdate(): void {
    const player = this.currentPlayer();
    const video = this.selected();
    if (!player || !video) {
      return;
    }
    const progress = Math.floor(player.currentTime);
    if (progress <= 0) {
      return;
    }
    const now = Date.now();
    if (now - this.lastReportAt < 10000) {
      return;
    }
    this.lastReportAt = now;
    this.reportProgress(video.id, progress, false);
  }

  onPause(): void {
    this.flushCurrent();
  }

  onEnded(): void {
    const player = this.currentPlayer();
    const video = this.selected();
    if (!player || !video) {
      return;
    }
    this.reportProgress(
      video.id,
      Math.max(0, Math.floor(player.currentTime)),
      true,
    );
    this.lastReportAt = Date.now();
  }

  private readonly beforeUnloadHandler = (): void => {
    const player = this.currentPlayer();
    const video = this.selected();
    if (!player || !video) {
      return;
    }
    const progress = Math.floor(player.currentTime);
    if (progress <= 0) {
      return;
    }
    void fetch('/api/learn/report', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: getToken() ?? '',
      },
      body: JSON.stringify({
        data: { videoId: video.id, progress, finished: false },
      }),
    });
  };

  private currentPlayer(): HTMLVideoElement | null {
    return this.playerRef?.nativeElement ?? null;
  }

  private flushCurrent(): void {
    const player = this.currentPlayer();
    const video = this.selected();
    if (!player || !video) {
      return;
    }
    const progress = Math.floor(player.currentTime);
    if (progress <= 0) {
      return;
    }
    this.reportProgress(video.id, progress, false);
  }

  private reportProgress(videoId: number, progress: number, finished: boolean): void {
    this.api
      .post<{ videoId: number; progress: number; finished: boolean }>(
        '/learn/report',
        { videoId, progress, finished },
      )
      .subscribe({
        next: (state) => this.mergeProgress(state),
        error: () => undefined,
      });
  }

  private mergeProgress(state: {
    videoId: number;
    progress: number;
    finished: boolean;
  }): void {
    if (!state || state.videoId === undefined) {
      return;
    }
    this.progressMap.update((map) => {
      const previous = map[state.videoId];
      return {
        ...map,
        [state.videoId]: {
          videoId: state.videoId,
          progress: Math.max(previous?.progress ?? 0, state.progress),
          finished: Boolean(previous?.finished) || Boolean(state.finished),
          lastLearnDate: Date.now(),
        },
      };
    });
  }

  progressLabel(video: Video): string | null {
    const record = this.progressMap()[video.id];
    if (!record) {
      return null;
    }
    if (record.finished) {
      return '已学完';
    }
    if (record.progress <= 0) {
      return null;
    }
    const duration = video.duration;
    if (duration !== null && duration !== undefined && duration > 0) {
      const percent = Math.min(99, Math.floor((record.progress / duration) * 100));
      return `学习中 ${percent}%`;
    }
    return '学习中';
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
