import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { EyeOutline, StarOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { vi } from 'vitest';

import { Course } from '../../core/models';
import { CourseCardComponent } from './course-card';

const course: Course = {
  id: 1,
  teacherId: 2,
  subjectId: 1,
  subjectParentId: -1,
  title: 'Java 入门',
  lessonNum: 10,
  cover: null,
  viewCount: 12,
  status: 1,
  createDate: null,
  updateDate: null,
  isCollect: false,
};

describe('CourseCardComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CourseCardComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNzIcons([EyeOutline, StarOutline]),
      ],
    }).compileComponents();
  });

  it('uses placeholder when cover is missing', () => {
    const fixture = TestBed.createComponent(CourseCardComponent);
    fixture.componentRef.setInput('course', course);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/course-placeholder.svg');
    expect(fixture.nativeElement.textContent).toContain('Java 入门');
  });

  it('emits course when collect is clicked', () => {
    const fixture = TestBed.createComponent(CourseCardComponent);
    fixture.componentRef.setInput('course', course);
    fixture.componentRef.setInput('showCollect', true);
    fixture.detectChanges();

    const emit = vi.spyOn(fixture.componentInstance.collectChange, 'emit');
    (fixture.nativeElement.querySelector('.collect') as HTMLButtonElement).click();

    expect(emit).toHaveBeenCalledWith(course);
  });
});
