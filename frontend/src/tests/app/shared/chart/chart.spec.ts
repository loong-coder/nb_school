import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

vi.mock('echarts', () => {
  const chart = {
    setOption: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  };
  return {
    init: vi.fn(() => chart),
    __mockChart: chart,
  };
});

import * as echarts from 'echarts';

import { ChartComponent } from '../../../../app/shared/chart/chart';

describe('ChartComponent', () => {
  beforeEach(async () => {
    vi.mocked(echarts.init).mockClear();
    (echarts as unknown as { __mockChart: { setOption: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> } }).__mockChart.setOption.mockClear();
    (echarts as unknown as { __mockChart: { dispose: ReturnType<typeof vi.fn> } }).__mockChart.dispose.mockClear();
    await TestBed.configureTestingModule({
      imports: [ChartComponent],
    }).compileComponents();
  });

  it('initializes echarts, applies option and disposes', () => {
    const fixture = TestBed.createComponent(ChartComponent);
    const option = { series: [] };
    fixture.componentRef.setInput('option', option);
    fixture.detectChanges();

    const chart = (echarts as unknown as { __mockChart: { setOption: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> } }).__mockChart;
    expect(echarts.init).toHaveBeenCalled();
    expect(chart.setOption).toHaveBeenCalledWith(option);

    fixture.destroy();
    expect(chart.dispose).toHaveBeenCalled();
  });
});
