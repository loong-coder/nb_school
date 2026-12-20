import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { formatMillis } from '../../../../app/core/format';
import { MyLearningCourse } from '../../../../app/core/models';
import { LearningCardComponent } from '../../../../app/shared/learning-card/learning-card';

const item: MyLearningCourse = {
  courseId: 23,
  title: 'Java Tomcat',
  cover: null,
  teacherName: '武欢',
  finishedCount: 1,
  total: 3,
  percent: 33,
  lastVideoId: 102,
  lastVideoTitle: '第二节 Java泛型',
  lastLearnDate: Date.UTC(2022, 2, 1, 12, 0),
};

describe('LearningCardComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LearningCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders progress, teacher and fallback cover', () => {
    const fixture = TestBed.createComponent(LearningCardComponent);
    fixture.componentRef.setInput('course', item);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/course-placeholder.svg');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Java Tomcat');
    expect(text).toContain('武欢');
    expect(text).toContain('已学完 1/3 集 · 33%');
    expect(text).toContain(
      `上次学到：第二节 Java泛型 · ${formatMillis(item.lastLearnDate)}`,
    );
  });

  it('links continue button to the last learned chapter with cover', () => {
    const fixture = TestBed.createComponent(LearningCardComponent);
    fixture.componentRef.setInput('course', { ...item, cover: 'http://c/1.png' });
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('http://c/1.png');
    const link = fixture.nativeElement.querySelector(
      'a.continue',
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/course/23?videoId=102');
  });
});
