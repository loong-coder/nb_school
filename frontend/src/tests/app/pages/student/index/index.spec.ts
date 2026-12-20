import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EyeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { AuthService } from '../../../../../app/core/auth.service';
import { Course, CourseIndex, MyLearningCourse } from '../../../../../app/core/models';
import { StudentIndexPage } from '../../../../../app/pages/student/index/index';

const course = (id: number): Course => ({
  id,
  teacherId: 2,
  subjectId: 1,
  subjectParentId: -1,
  title: `课程${id}`,
  lessonNum: 10,
  cover: null,
  viewCount: id,
  status: 1,
  createDate: null,
  updateDate: null,
});

const learning = (
  courseId: number,
  percent: number,
  title = `学习${courseId}`,
): MyLearningCourse => ({
  courseId,
  title,
  cover: null,
  teacherName: '武欢',
  finishedCount: 1,
  total: 3,
  percent,
  lastVideoId: courseId * 10 + 2,
  lastVideoTitle: '第二节',
  lastLearnDate: Date.UTC(2022, 2, 1, 12, 0),
});

describe('StudentIndexPage', () => {
  const api = {
    get: vi.fn(
      (path: string): Observable<unknown> =>
        of({ popularEduCourseDtos: [] as Course[][], newestEduCourseDtos: [] as Course[][] }),
    ),
  };
  const auth = { isLoggedIn: vi.fn(() => false) };

  beforeEach(async () => {
    auth.isLoggedIn.mockReturnValue(false);
    api.get.mockReset();
    api.get.mockReturnValue(
      of({ popularEduCourseDtos: [] as Course[][], newestEduCourseDtos: [] as Course[][] }),
    );
    await TestBed.configureTestingModule({
      imports: [StudentIndexPage],
      providers: [
        provideRouter([]),
        provideNzIcons([EyeOutline, StarOutline]),
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('flattens and renders all courses', () => {
    const data: CourseIndex = {
      popularEduCourseDtos: [[course(1), course(2)], [course(3), course(4)]],
      newestEduCourseDtos: [[course(5), course(6)], [course(7), course(8)]],
    };
    api.get.mockReturnValue(of(data));

    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/course/pageIndexQuery');
    expect(fixture.nativeElement.querySelectorAll('app-course-card').length).toBe(8);
  });

  it('shows empty state when there are no courses', () => {
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('暂无课程');
  });

  it('removes the duplicate home search', () => {
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.search-row')).toBeNull();
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });

  it('renders one grid per section and keeps course order', () => {
    const data: CourseIndex = {
      popularEduCourseDtos: [[course(1), course(2)], [course(3), course(4)]],
      newestEduCourseDtos: [[course(5), course(6)], [course(7), course(8)]],
    };
    api.get.mockReturnValue(of(data));

    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();

    const grids = Array.from(
      fixture.nativeElement.querySelectorAll('.course-grid'),
    ) as Element[];
    expect(grids.length).toBe(2);

    const gridTitles = grids.map((grid) =>
      Array.from(grid.querySelectorAll('app-course-card .title')).map((el) =>
        el.textContent?.trim(),
      ),
    );
    expect(gridTitles).toEqual([
      ['课程1', '课程2', '课程3', '课程4'],
      ['课程5', '课程6', '课程7', '课程8'],
    ]);

    const titles = Array.from(
      fixture.nativeElement.querySelectorAll('app-course-card .title'),
    ).map((el) => (el as Element).textContent?.trim());
    expect(titles).toEqual([
      '课程1',
      '课程2',
      '课程3',
      '课程4',
      '课程5',
      '课程6',
      '课程7',
      '课程8',
    ]);
  });

  it('does not request my courses when logged out', () => {
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();
    expect(api.get).not.toHaveBeenCalledWith('/learn/myCourses');
    expect(fixture.nativeElement.querySelector('.continuing-section')).toBeNull();
  });

  it('shows up to four unfinished courses in continue learning section', () => {
    auth.isLoggedIn.mockReturnValue(true);
    const items = [
      learning(1, 33),
      learning(2, 100),
      learning(3, 50),
      learning(4, 10),
      learning(5, 20),
      learning(6, 70),
    ];
    api.get.mockImplementation((path: string) =>
      path === '/learn/myCourses'
        ? of(items)
        : of({ popularEduCourseDtos: [] as Course[][], newestEduCourseDtos: [] as Course[][] }),
    );
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();

    const section = fixture.nativeElement.querySelector('.continuing-section') as Element;
    expect(section).toBeTruthy();
    expect(section.textContent).toContain('继续学习');
    const cards = Array.from(section.querySelectorAll('app-learning-card .title')).map(
      (el) => el.textContent?.trim(),
    );
    expect(cards).toEqual(['学习1', '学习3', '学习4', '学习5']);
  });

  it('hides continue learning section when all courses are finished', () => {
    auth.isLoggedIn.mockReturnValue(true);
    api.get.mockImplementation((path: string) =>
      path === '/learn/myCourses'
        ? of([learning(1, 100)])
        : of({ popularEduCourseDtos: [], newestEduCourseDtos: [] }),
    );
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.continuing-section')).toBeNull();
  });

  it('hides continue learning section when the request fails', () => {
    auth.isLoggedIn.mockReturnValue(true);
    api.get.mockImplementation((path: string) =>
      path === '/learn/myCourses'
        ? throwError(() => new Error('fail'))
        : of({ popularEduCourseDtos: [], newestEduCourseDtos: [] }),
    );
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.continuing-section')).toBeNull();
  });
});
