import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import * as echarts from 'echarts';

@Component({
  selector: 'app-chart',
  template: '<div #host class="chart-host"></div>',
  styles: [
    `
      :host,
      .chart-host {
        display: block;
        width: 100%;
        height: 100%;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() option: echarts.EChartsOption | null = null;
  @ViewChild('host', { static: true }) host!: ElementRef<HTMLDivElement>;

  private chart: echarts.ECharts | null = null;
  private observer: ResizeObserver | null = null;

  ngAfterViewInit(): void {
    this.chart = echarts.init(this.host.nativeElement);
    if (this.option) {
      this.chart.setOption(this.option);
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.chart?.resize());
      this.observer.observe(this.host.nativeElement);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['option'] && this.chart && this.option) {
      this.chart.setOption(this.option, true);
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.chart?.dispose();
    this.chart = null;
  }
}
