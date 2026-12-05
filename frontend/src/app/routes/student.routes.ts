import { Routes } from '@angular/router';

import { authGuard } from '../core/auth.guard';
import { StudentLayout } from '../layout/student-layout/student-layout';
import { StudentCoursesPage } from '../pages/student/courses/courses';
import { StudentIndexPage } from '../pages/student/index/index';
import { StudentLoginPage } from '../pages/student/login/login';
import { StudentUserCenterPage } from '../pages/student/user-center/user-center';
import { StudentVideoPage } from '../pages/student/video/video';

export const studentRoutes: Routes = [
  {
    path: '',
    component: StudentLayout,
    children: [
      { path: '', component: StudentIndexPage },
      { path: 'courses', component: StudentCoursesPage },
      { path: 'course/:courseId', component: StudentVideoPage, canActivate: [authGuard] },
      { path: 'login', component: StudentLoginPage },
      { path: 'me', component: StudentUserCenterPage, canActivate: [authGuard] },
    ],
  },
];
