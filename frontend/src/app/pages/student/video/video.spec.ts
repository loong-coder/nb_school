import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { LikeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../core/api.service';
import { AuthService } from '../../../core/auth.service';
import { Comment, Course, Page, Video } from '../../../core/models';
import { StudentVideoPage } from './video';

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

const defaultGet = (path: string) => {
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

const defaultPost = (path: string) => {
  if (path === '/comment/listPageInfo') {
    return of(page);
  }
  if (path === '/thumbUp/queryThumbUp') {
    return of({ count: 5, thumbUp: false });
  }
  return of(true);
};

describe('StudentVideoPage', () => {
  const api = { get: vi.fn(defaultGet), post: vi.fn(defaultPost) };
  const auth = { isLoggedIn: vi.fn(() => true) };
  const route = { snapshot: { params: { courseId: '1' } } };

  beforeEach(async () => {
    api.get.mockReset();
    api.get.mockImplementation(defaultGet);
    api.post.mockReset();
    api.post.mockImplementation(defaultPost);
    auth.isLoggedIn.mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [StudentVideoPage],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNzIcons([LikeOutline, StarOutline]),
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
});
