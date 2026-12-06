import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EyeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { Course, CourseIndex } from '../../../../../app/core/models';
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

describe('StudentIndexPage', () => {
  const api = { get: vi.fn(() => of({ popularEduCourseDtos: [] as Course[][], newestEduCourseDtos: [] as Course[][] })) };

  beforeEach(async () => {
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
});
