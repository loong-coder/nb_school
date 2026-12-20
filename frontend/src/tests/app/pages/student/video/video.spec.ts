import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { CheckCircleOutline, LikeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Observable, Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { Comment, Course, Page, Video } from '../../../../../app/core/models';
import { StudentVideoPage } from '../../../../../app/pages/student/video/video';

const course: Course = {
  id: 1,
  teacherId: 2,
  subjectId: 1,
  subjectParentId: -1,
  title: 'Java 课程',
  lessonNum: 2,
  cover: null,
  viewCount: 10,
  status: 1,
  createDate: null,
  updateDate: null,
  isCollect: false,
};

const videos: Video[] = [
  {
    id: 101,
    courseId: 1,
    title: '第一节',
    videoSource: 'http://v/1.mp4',
    videoOriginalName: '1.mp4',
    sort: 1,
    playCount: 0,
    duration: 10,
    size: 100,
  },
  {
    id: 102,
    courseId: 1,
    title: '第二节',
    videoSource: 'http://v/2.mp4',
    videoOriginalName: '2.mp4',
    sort: 2,
    playCount: 0,
    duration: 10,
    size: 100,
  },
];

const page: Page<Comment> = {
  total: 1,
  list: [
    {
      id: 1,
      courseId: 1,
      userId: 3,
      userName: '学生',
      comment: '讲得好',
      createDate: Date.UTC(2022, 2, 1, 12, 0),
    },
  ],
  pageNum: 1,
  pageSize: 10,
  size: 1,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

const defaultGet = (path: string): Observable<unknown> => {
  if (path.startsWith('/learn/courseProgress')) {
    return of({ courseId: 1, finishedCount: 0, total: 2, percent: 0, records: [] });
  }
  if (path.startsWith('/course/queryCourseById')) {
    return of(course);
  }
  if (path.startsWith('/video/listVideoByCourseId')) {
    return of(videos);
  }
  if (path.startsWith('/collect/')) {
    return of(false);
  }
  return of(true);
};

const defaultPost = (path: string, data?: unknown): Observable<unknown> => {
  if (path === '/comment/listPageInfo') {
    return of(page);
  }
  if (path === '/thumbUp/queryThumbUp') {
    return of({ count: 5, thumbUp: false });
  }
  if (path === '/learn/report') {
    const payload = data as { videoId: number; progress: number; finished: boolean };
    return of({
      videoId: payload.videoId,
      progress: payload.progress,
      finished: payload.finished,
    });
  }
  return of(true);
};

describe('StudentVideoPage', () => {
  const api = { get: vi.fn(defaultGet), post: vi.fn(defaultPost) };
  const auth = { isLoggedIn: vi.fn(() => true) };
  let queryVideoId: string | null = null;
  const route = {
    snapshot: {
      params: { courseId: '1' },
      queryParamMap: {
        get: (key: string) => (key === 'videoId' ? queryVideoId : null),
      },
    },
  };

  beforeEach(async () => {
    queryVideoId = null;
    api.get.mockReset();
    api.get.mockImplementation(defaultGet);
    api.post.mockReset();
    api.post.mockImplementation(defaultPost);
    auth.isLoggedIn.mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [StudentVideoPage],
      providers: [
        provideRouter([{ path: 'course/:courseId', children: [] }]),
        provideNzIcons([LikeOutline, StarOutline, CheckCircleOutline]),
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: route },
      ],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(StudentVideoPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('loads course, videos, comments and auto-selects the first chapter', () => {
    const fixture = render();

    expect(api.get).toHaveBeenCalledWith('/course/queryCourseById/1');
    expect(api.get).toHaveBeenCalledWith('/video/listVideoByCourseId/1');
    expect(api.get).toHaveBeenCalledWith('/learn/courseProgress/1');
    expect(api.post).toHaveBeenCalledWith(
      '/comment/listPageInfo',
      expect.objectContaining({ courseId: 1, pageNum: 1, size: 10 }),
    );
    expect(api.get).toHaveBeenCalledWith('/course/viewCountIncr/1');

    expect(fixture.componentInstance.selected()?.id).toBe(101);
    const video = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    expect(video.getAttribute('src')).toBe('http://v/1.mp4');
    expect(fixture.componentInstance.thumbCount()).toBe(5);
    expect(fixture.componentInstance.comments().length).toBe(1);
  });

  it('shows empty chapter state', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({ courseId: 1, finishedCount: 0, total: 0, percent: 0, records: [] });
      }
      if (path.startsWith('/course/queryCourseById')) {
        return of(course);
      }
      if (path.startsWith('/video/listVideoByCourseId')) {
        return of([]);
      }
      return of(false);
    });
    const fixture = render();

    expect(fixture.nativeElement.textContent).toContain('暂无章节');
    expect(fixture.componentInstance.selected()).toBeNull();
  });

  it('toggles the like on success', () => {
    const fixture = render();
    fixture.componentInstance.toggleLike();
    expect(api.post).toHaveBeenCalledWith('/thumbUp/add', {
      businessType: 1,
      businessId: 1,
      thumbUp: true,
    });
    expect(fixture.componentInstance.thumbUp()).toBe(true);
    expect(fixture.componentInstance.thumbCount()).toBe(6);
  });

  it('rolls back the like on failure', () => {
    const fixture = render();
    api.post.mockImplementation((path: string) =>
      path === '/thumbUp/add' ? throwError(() => new Error('fail')) : of(true),
    );

    fixture.componentInstance.toggleLike();

    expect(fixture.componentInstance.thumbUp()).toBe(false);
    expect(fixture.componentInstance.thumbCount()).toBe(5);
  });

  it('publishes a comment, clears it and reloads the first page', () => {
    const fixture = render();
    const before = api.post.mock.calls.filter((call) => call[0] === '/comment/listPageInfo').length;
    fixture.componentInstance.commentText = '好课程';
    fixture.componentInstance.submitComment();

    expect(api.post).toHaveBeenCalledWith('/comment/add', {
      comment: '好课程',
      courseId: 1,
    });
    expect(fixture.componentInstance.commentText).toBe('');
    expect(fixture.componentInstance.commentPage()).toBe(1);
    const after = api.post.mock.calls.filter((call) => call[0] === '/comment/listPageInfo').length;
    expect(after).toBe(before + 1);
  });

  it('toggles collect state', () => {
    const fixture = render();
    fixture.componentInstance.toggleCollect();

    expect(api.post).toHaveBeenCalledWith('/collect', { courseId: 1, isCollect: true });
    expect(fixture.componentInstance.collected()).toBe(true);
  });

  it('falls back to the first chapter when the progress request fails', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return throwError(() => new Error('fail'));
      }
      return defaultGet(path);
    });
    const fixture = render();
    expect(fixture.componentInstance.selected()?.id).toBe(101);
    expect(fixture.componentInstance.courseProgress().percent).toBe(0);
  });

  it('selects the chapter from the videoId query parameter', () => {
    queryVideoId = '102';
    const fixture = render();
    expect(fixture.componentInstance.selected()?.id).toBe(102);
  });

  it('prefers the most recently learned unfinished chapter', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 0,
          total: 2,
          percent: 0,
          records: [
            { videoId: 101, progress: 3, finished: false, lastLearnDate: 2000 },
            { videoId: 102, progress: 2, finished: false, lastLearnDate: 3000 },
          ],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    expect(fixture.componentInstance.selected()?.id).toBe(102);
  });

  it('keeps a user-selected chapter when progress arrives later', () => {
    const progress$ = new Subject<unknown>();
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return progress$;
      }
      return defaultGet(path);
    });
    const fixture = render();
    fixture.componentInstance.selectVideo(videos[1]);
    progress$.next({
      courseId: 1,
      finishedCount: 0,
      total: 2,
      percent: 0,
      records: [{ videoId: 101, progress: 3, finished: false, lastLearnDate: 3000 }],
    });
    progress$.complete();
    expect(fixture.componentInstance.selected()?.id).toBe(102);
  });

  it('falls back to the first unfinished chapter when the latest learned chapter is finished', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 1,
          total: 2,
          percent: 50,
          records: [{ videoId: 101, progress: 10, finished: true, lastLearnDate: 3000 }],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    expect(fixture.componentInstance.selected()?.id).toBe(102);
  });

  it('falls back to the first chapter when all chapters are finished', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 2,
          total: 2,
          percent: 100,
          records: [
            { videoId: 101, progress: 10, finished: true, lastLearnDate: 2000 },
            { videoId: 102, progress: 10, finished: true, lastLearnDate: 3000 },
          ],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    expect(fixture.componentInstance.selected()?.id).toBe(101);
  });

  it('syncs the selected chapter to the url query', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = render();
    navigate.mockClear();
    fixture.componentInstance.selectVideo(videos[1]);
    expect(navigate).toHaveBeenCalledWith(
      ['/course', 1],
      expect.objectContaining({
        queryParams: { videoId: 102 },
        replaceUrl: true,
      }),
    );
  });

  it('renders course progress and chapter states', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 1,
          total: 2,
          percent: 50,
          records: [
            { videoId: 101, progress: 10, finished: true, lastLearnDate: 2000 },
            { videoId: 102, progress: 5, finished: false, lastLearnDate: 3000 },
          ],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('已学完 1/2 集 · 50%');
    expect(text).toContain('已学完');
    expect(text).toContain('学习中 50%');
    const component = fixture.componentInstance;
    expect(component.progressLabel(videos[0])).toBe('已学完');
    expect(component.progressLabel(videos[1])).toBe('学习中 50%');
    expect(component.courseProgress()).toMatchObject({
      finishedCount: 1,
      total: 2,
      percent: 50,
    });
  });

  it('shows 学习中 without a percent when duration is missing', () => {
    const noDuration = videos.map((video, index) =>
      index === 1 ? { ...video, duration: null } : video,
    );
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/video/listVideoByCourseId')) {
        return of(noDuration);
      }
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 0,
          total: 2,
          percent: 0,
          records: [{ videoId: 102, progress: 5, finished: false, lastLearnDate: 3000 }],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    expect(fixture.componentInstance.progressLabel(noDuration[1])).toBe('学习中');
  });

  it('resumes an unfinished chapter from its saved progress on loadedmetadata', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 0,
          total: 2,
          percent: 0,
          records: [{ videoId: 101, progress: 4, finished: false, lastLearnDate: 2000 }],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(videoEl, 'duration', { configurable: true, value: 10 });
    videoEl.currentTime = 0;
    fixture.componentInstance.onMetadataLoaded();
    expect(videoEl.currentTime).toBe(4);
  });

  it('does not resume a finished chapter', () => {
    api.get.mockImplementation((path: string) => {
      if (path.startsWith('/learn/courseProgress')) {
        return of({
          courseId: 1,
          finishedCount: 1,
          total: 2,
          percent: 50,
          records: [{ videoId: 101, progress: 10, finished: true, lastLearnDate: 2000 }],
        });
      }
      return defaultGet(path);
    });
    const fixture = render();
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(videoEl, 'duration', { configurable: true, value: 10 });
    videoEl.currentTime = 0;
    fixture.componentInstance.onMetadataLoaded();
    expect(videoEl.currentTime).toBe(0);
  });

  it('reports progress when paused', () => {
    const fixture = render();
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    videoEl.currentTime = 5;
    fixture.componentInstance.onPause();
    expect(api.post).toHaveBeenCalledWith('/learn/report', {
      videoId: 101,
      progress: 5,
      finished: false,
    });
    expect(fixture.componentInstance.progressMap()[101]?.progress).toBe(5);
  });

  it('reports finished when the video ends and updates course progress', () => {
    const fixture = render();
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    videoEl.currentTime = 10;
    fixture.componentInstance.onEnded();
    expect(api.post).toHaveBeenCalledWith('/learn/report', {
      videoId: 101,
      progress: 10,
      finished: true,
    });
    expect(fixture.componentInstance.progressMap()[101]?.finished).toBe(true);
    expect(fixture.componentInstance.courseProgress().percent).toBe(50);
  });

  it('throttles timeupdate reports to once every 10 seconds', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    try {
      const fixture = render();
      const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
      const count = () =>
        api.post.mock.calls.filter((call) => call[0] === '/learn/report').length;
      videoEl.currentTime = 2;
      fixture.componentInstance.onTimeUpdate();
      expect(count()).toBe(1);
      vi.advanceTimersByTime(5000);
      videoEl.currentTime = 5;
      fixture.componentInstance.onTimeUpdate();
      expect(count()).toBe(1);
      vi.advanceTimersByTime(5000);
      videoEl.currentTime = 8;
      fixture.componentInstance.onTimeUpdate();
      expect(count()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not report when the player has not started', () => {
    const fixture = render();
    fixture.componentInstance.onTimeUpdate();
    fixture.componentInstance.onPause();
    fixture.componentInstance.selectVideo(videos[1]);
    window.dispatchEvent(new Event('beforeunload'));
    const reports = api.post.mock.calls.filter((call) => call[0] === '/learn/report');
    expect(reports).toEqual([]);
  });

  it('flushes the previous chapter before switching', () => {
    const fixture = render();
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    videoEl.currentTime = 6;
    fixture.componentInstance.selectVideo(videos[1]);
    expect(api.post).toHaveBeenCalledWith('/learn/report', {
      videoId: 101,
      progress: 6,
      finished: false,
    });
    expect(fixture.componentInstance.selected()?.id).toBe(102);
  });

  it('reports current progress when destroyed', () => {
    const fixture = render();
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    videoEl.currentTime = 7;
    fixture.destroy();
    expect(api.post).toHaveBeenCalledWith('/learn/report', {
      videoId: 101,
      progress: 7,
      finished: false,
    });
  });

  it('sends a keepalive report on beforeunload', () => {
    const fetchMock = vi.fn((..._args: unknown[]) => Promise.resolve(undefined));
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem('token', 'token-abc');
    try {
      const fixture = render();
      const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
      videoEl.currentTime = 9;
      window.dispatchEvent(new Event('beforeunload'));
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/learn/report',
        expect.objectContaining({
          method: 'POST',
          keepalive: true,
          headers: expect.objectContaining({ Authorization: 'token-abc' }),
        }),
      );
      const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
      expect(body).toEqual({ data: { videoId: 101, progress: 9, finished: false } });
      fixture.destroy();
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem('token');
    }
  });

  it('ignores report failures', () => {
    const fixture = render();
    api.post.mockImplementation((path: string, data?: unknown) => {
      if (path === '/learn/report') {
        return throwError(() => new Error('fail'));
      }
      return defaultPost(path, data);
    });
    const videoEl = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    videoEl.currentTime = 5;
    expect(() => fixture.componentInstance.onPause()).not.toThrow();
    expect(fixture.componentInstance.progressMap()[101]).toBeUndefined();
  });
});
