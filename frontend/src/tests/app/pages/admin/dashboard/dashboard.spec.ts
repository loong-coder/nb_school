import { Component, Input } from '@angular/core';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ApiService } from '../../../../../app/core/api.service';
import { ChartComponent } from '../../../../../app/shared/chart/chart';
import { AdminDashboardPage } from '../../../../../app/pages/admin/dashboard/dashboard';

@Component({
  selector: 'app-chart',
  standalone: true,
  template: '',
})
class MockChartComponent {
  // Deliberately loose: the test reads ECharts option shapes.
  @Input() option: any = null;
}

describe('AdminDashboardPage', () => {
  const api = { get: vi.fn() };

  beforeEach(async () => {
    api.get.mockReset();
    TestBed.configureTestingModule({
      imports: [AdminDashboardPage],
      providers: [{ provide: ApiService, useValue: api }],
    });
    TestBed.overrideComponent(AdminDashboardPage, {
      remove: { imports: [ChartComponent] },
      add: { imports: [MockChartComponent] },
    });
    await TestBed.compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AdminDashboardPage);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  };

  it('maps stats into three chart options', () => {
    api.get.mockImplementation((path: string) => {
      if (path === '/user/userGrowth') {
        return of({ times: ['2022-03-01'], series: [2] });
      }
      if (path === '/course/subjectPip') {
        return of([{ value: 2, name: 'Java' }]);
      }
      return of({ titles: ['课程A'], counts: [3] });
    });

    const fixture = render();
    const charts = fixture.debugElement.queryAll(By.directive(MockChartComponent));
    expect(charts.length).toBe(3);

    const options = charts.map((chart) => chart.componentInstance.option);
    expect((options[0]?.xAxis as { data: string[] }).data).toEqual(['2022-03-01']);
    expect((options[1]?.series as Array<{ data: unknown }>)[0].data).toEqual([
      { value: 2, name: 'Java' },
    ]);
    expect((options[2]?.yAxis as { data: string[] }).data).toEqual(['课程A']);
  });

  it('renders safely with empty stats', () => {
    api.get.mockImplementation((path: string) => {
      if (path === '/user/userGrowth') {
        return of({ times: [], series: [] });
      }
      if (path === '/course/subjectPip') {
        return of([]);
      }
      return of({ titles: [], counts: [] });
    });

    const fixture = render();
    const charts = fixture.debugElement.queryAll(By.directive(MockChartComponent));
    expect(charts.length).toBe(3);
    const options = charts.map((chart) => chart.componentInstance.option);
    expect((options[0]?.xAxis as { data: string[] }).data).toEqual([]);
    expect((options[1]?.series as Array<{ data: unknown }>)[0].data).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('数据看板');
  });
});
