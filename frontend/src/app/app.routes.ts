import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadChildren: () =>
      import('./routes/student.routes').then((m) => m.studentRoutes),
  },
  {
    path: 'admin',
    loadChildren: () =>
      import('./routes/admin.routes').then((m) => m.adminRoutes),
  },
  { path: '**', redirectTo: '' },
];
