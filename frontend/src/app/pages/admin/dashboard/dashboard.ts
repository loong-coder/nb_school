import { Component, OnInit, inject, signal } from '@angular/core';
import { EChartsOption } from 'echarts';
import { forkJoin } from 'rxjs';

import { ApiService } from '../../../core/api.service';
import { CourseViewCount, SubjectPip, UserGrowth } from '../../../core/models';
import { ChartComponent } from '../../../shared/chart/chart';

@Component({
  selector: 'app-admin-dashboard',
  imports: [ChartComponent],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class AdminDashboardPage implements OnInit {
  private readonly api = inject(ApiService);

  readonly growthOption = signal<EChartsOption>({
    title: { text: '用户增长量统计' },
    tooltip: {},
    xAxis: { type: 'category', data: [] },
    yAxis: { type: 'value' },
    series: [{ type: 'line', data: [] }],
  });

  readonly pieOption = signal<EChartsOption>({
    title: { text: '课程分布', subtext: '分类', left: 'right' },
    tooltip: { trigger: 'item' },
    legend: { orient: 'vertical', left: 'left' },
    series: [{ type: 'pie', radius: '55%', data: [] }],
  });

  readonly topOption = signal<EChartsOption>({
    title: { text: 'TOP10 课程（浏览量）' },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'value' },
    yAxis: { type: 'category', data: [] },
    series: [{ type: 'bar', data: [] }],
  });

  ngOnInit(): void {
    forkJoin({
      growth: this.api.get<UserGrowth>('/user/userGrowth'),
      pie: this.api.get<SubjectPip[]>('/course/subjectPip'),
      top: this.api.get<CourseViewCount>('/course/courseViewCount'),
    }).subscribe({
      next: ({ growth, pie, top }) => {
        this.growthOption.set({
          title: { text: '用户增长量统计' },
          tooltip: {},
          xAxis: { type: 'category', data: growth.times ?? [] },
          yAxis: { type: 'value' },
          series: [{ type: 'line', data: growth.series ?? [] }],
        });
        this.pieOption.set({
          title: { text: '课程分布', subtext: '分类', left: 'right' },
          tooltip: { trigger: 'item' },
          legend: { orient: 'vertical', left: 'left' },
          series: [{ type: 'pie', radius: '55%', data: pie ?? [] }],
        });
        this.topOption.set({
          title: { text: 'TOP10 课程（浏览量）' },
          tooltip: { trigger: 'axis' },
          xAxis: { type: 'value' },
          yAxis: { type: 'category', data: top.titles ?? [] },
          series: [{ type: 'bar', data: top.counts ?? [] }],
        });
      },
      error: () => undefined,
    });
  }
}
