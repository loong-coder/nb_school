import { Routes } from '@angular/router';

import { adminGuard, adminOnlyGuard, authGuard } from '../core/auth.guard';
import { AdminLayout } from '../layout/admin-layout/admin-layout';
import { AdminHomeRedirect } from '../pages/admin/admin-home-redirect';
import { AdminCoursesPage } from '../pages/admin/courses/courses';
import { AdminDashboardPage } from '../pages/admin/dashboard/dashboard';
import { AdminLoginPage } from '../pages/admin/login/login';
import { AdminSubjectsPage } from '../pages/admin/subjects/subjects';
import { AdminUserCenterPage } from '../pages/admin/user-center/user-center';
import { AdminUsersPage } from '../pages/admin/users/users';
import { AdminVideosPage } from '../pages/admin/videos/videos';

export const adminRoutes: Routes = [
  { path: 'login', component: AdminLoginPage },
  {
    path: '',
    component: AdminLayout,
    canActivate: [adminGuard],
    children: [
      { path: '', component: AdminHomeRedirect },
      { path: 'dashboard', component: AdminDashboardPage, canActivate: [adminOnlyGuard] },
      { path: 'users', component: AdminUsersPage, canActivate: [adminOnlyGuard] },
      { path: 'subjects', component: AdminSubjectsPage },
      { path: 'courses', component: AdminCoursesPage },
      { path: 'courses/:courseId/videos', component: AdminVideosPage },
      { path: 'me', component: AdminUserCenterPage, canActivate: [authGuard] },
    ],
  },
];
