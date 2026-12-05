import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { EyeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../core/api.service';
import { Course, CourseIndex } from '../../../core/models';
import { StudentIndexPage } from './index';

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
        provideNoopAnimations(),
        provideNzIcons([EyeOutline, StarOutline]),
        { provide: ApiService, useValue: api },
      ],
    }).compileComponents();
  });

  it('renders both course groups', () => {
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

  it('navigates to courses on search', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(StudentIndexPage);
    fixture.detectChanges();

    fixture.componentInstance.keyword = 'java';
    fixture.componentInstance.search();

    expect(navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { title: 'java' } });
  });
});
