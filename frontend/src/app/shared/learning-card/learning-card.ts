import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzProgressModule } from 'ng-zorro-antd/progress';

import { formatMillis } from '../../core/format';
import { MyLearningCourse } from '../../core/models';

@Component({
  selector: 'app-learning-card',
  imports: [RouterLink, NzButtonModule, NzProgressModule],
  templateUrl: './learning-card.html',
  styleUrl: './learning-card.scss',
})
export class LearningCardComponent {
  @Input({ required: true }) course!: MyLearningCourse;
  readonly formatMillis = formatMillis;
}
