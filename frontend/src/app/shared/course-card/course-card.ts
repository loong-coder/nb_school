import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { Course } from '../../core/models';

@Component({
  selector: 'app-course-card',
  imports: [RouterLink, NzButtonModule, NzIconModule],
  templateUrl: './course-card.html',
  styleUrl: './course-card.scss',
})
export class CourseCardComponent {
  @Input({ required: true }) course!: Course;
  @Input() showCollect = false;
  @Output() collectChange = new EventEmitter<Course>();
}
