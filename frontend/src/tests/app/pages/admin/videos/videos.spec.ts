import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { FileService } from '../../../../../app/core/file.service';
import { Course, Page, Video } from '../../../../../app/core/models';
import { AdminVideosPage } from '../../../../../app/pages/admin/videos/videos';

const course: Course = {
  id: 1,
  teacherId: 2,
  subjectId: 1,
  subjectParentId: -1,
  title: 'Java 课程',
  lessonNum: 1,
  cover: null,
  viewCount: 0,
  status: 1,
  createDate: null,
  updateDate: null,
};

const video: Video = {
  id: 101,
  courseId: 1,
  title: '第一节',
  videoSource: 'http://v/1.mp4',
  videoOriginalName: '1.mp4',
  sort: 1,
  playCount: 0,
  duration: 12.5,
  size: 2048,
  createDate: Date.UTC(2022, 2, 1),
  updateDate: null,
};

const page: Page<Video> = {
  total: 1,
  list: [video],
  pageNum: 1,
  pageSize: 10,
  size: 1,
  pages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  isFirstPage: true,
  isLastPage: true,
};

describe('AdminVideosPage', () => {
  const api = {
    get: vi.fn(() => of(course)),
    post: vi.fn((path: string, _payload: unknown) =>
      path === '/video/list' ? of(page) : of(true),
    ),
    delete: vi.fn((_path: string) => of(true)),
  };
  const fileService = { upload: vi.fn(() => of('http://video/new.mp4')) };
  const message = { success: vi.fn() };
  const route = { snapshot: { params: { courseId: '1' } } };

  beforeEach(async () => {
    api.get.mockReset();
    api.get.mockReturnValue(of(course));
    api.post.mockReset();
    api.post.mockImplementation((path: string, _payload: unknown) =>
      path === '/video/list' ? of(page) : of(true),
    );
    api.delete.mockReset();
    api.delete.mockReturnValue(of(true));
    fileService.upload.mockReset();
    fileService.upload.mockReturnValue(of('http://video/new.mp4'));
    message.success.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminVideosPage],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: api },
        { provide: FileService, useValue: fileService },
        { provide: NzMessageService, useValue: message },
        { provide: ActivatedRoute, useValue: route },
      ],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AdminVideosPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('loads chapters for the route course', () => {
    const fixture = render();
    expect(api.post).toHaveBeenCalledWith('/video/list', {
      courseId: 1,
      title: '',
      pageNum: 1,
      size: 10,
    });
    expect(fixture.nativeElement.textContent).toContain('第一节');
    expect(fixture.componentInstance.courseName()).toBe('Java 课程');
  });

  it('uploads a video, captures metadata and saves', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.title = '新章节';
    fixture.componentInstance.form.sort = 2;

    const file = new File(['x'], 'v.mp4', { type: 'video/mp4' });
    (fixture.componentInstance.uploadVideo as Function).call(
      {},
      {
        file: { originFileObj: file },
        onSuccess: vi.fn(),
        onError: vi.fn(),
      } as never,
    );
    fixture.componentInstance.form.duration = 12.5;
    fixture.componentInstance.save();

    expect(api.post).toHaveBeenCalledWith(
      '/video/saveOrUpdate',
      expect.objectContaining({
        courseId: 1,
        title: '新章节',
        sort: 2,
        videoSource: 'http://video/new.mp4',
        videoOriginalName: 'v.mp4',
        size: file.size,
        duration: 12.5,
      }),
    );
  });

  it('saves with null duration when metadata is unavailable', () => {
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.title = '无时长';

    (fixture.componentInstance.uploadVideo as Function).call(
      {},
      {
        file: { originFileObj: new File(['x'], 'v.mp4', { type: 'video/mp4' }) },
        onSuccess: vi.fn(),
        onError: vi.fn(),
      } as never,
    );
    fixture.componentInstance.save();

    const call = api.post.mock.calls.find((item) => item[0] === '/video/saveOrUpdate');
    expect(call?.[1]).toEqual(expect.objectContaining({ duration: null }));
    expect(call?.[1]).toEqual(expect.objectContaining({ videoOriginalName: 'v.mp4' }));
  });

  it('deletes a chapter and refreshes', () => {
    const fixture = render();
    const listCallsBefore = api.post.mock.calls.filter((call) => call[0] === '/video/list').length;
    fixture.componentInstance.deleteVideo(video);

    expect(api.delete).toHaveBeenCalledWith('/video/101');
    const listCallsAfter = api.post.mock.calls.filter((call) => call[0] === '/video/list').length;
    expect(listCallsAfter).toBe(listCallsBefore + 1);
  });

  it('keeps the old video source on upload failure', () => {
    fileService.upload.mockReturnValue(throwError(() => new Error('fail')));
    const fixture = render();
    fixture.componentInstance.openAdd();
    fixture.componentInstance.form.videoSource = 'old.mp4';
    const onError = vi.fn();

    (fixture.componentInstance.uploadVideo as Function).call(
      {},
      {
        file: { originFileObj: new File(['x'], 'v.mp4') },
        onSuccess: vi.fn(),
        onError,
      } as never,
    );

    expect(onError).toHaveBeenCalled();
    expect(fixture.componentInstance.form.videoSource).toBe('old.mp4');
  });

  it('shows an empty state', () => {
    api.post.mockImplementation((path: string) =>
      path === '/video/list' ? of({ ...page, total: 0, list: [] }) : of(true),
    );
    const fixture = render();
    expect(fixture.nativeElement.textContent).toContain('暂无章节');
  });
});
