import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import {
  AppstoreOutline,
  BarChartOutline,
  CheckCircleOutline,
  DashboardOutline,
  DeleteOutline,
  EditOutline,
  EyeOutline,
  FolderOpenOutline,
  HomeOutline,
  InboxOutline,
  LikeOutline,
  LockOutline,
  LoginOutline,
  LogoutOutline,
  MenuFoldOutline,
  MessageOutline,
  PlayCircleOutline,
  PlusOutline,
  ReadOutline,
  SearchOutline,
  SettingOutline,
  StarOutline,
  TagsOutline,
  TeamOutline,
  UploadOutline,
  UserOutline,
  VideoCameraOutline,
} from '@ant-design/icons-angular/icons';
import { provideNzI18n, zh_CN } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';

import { authInterceptor } from './core/auth.interceptor';
import { routes } from './app.routes';

const icons = [
  AppstoreOutline,
  BarChartOutline,
  CheckCircleOutline,
  DashboardOutline,
  DeleteOutline,
  EditOutline,
  EyeOutline,
  FolderOpenOutline,
  HomeOutline,
  InboxOutline,
  LikeOutline,
  LockOutline,
  LoginOutline,
  LogoutOutline,
  MenuFoldOutline,
  MessageOutline,
  PlayCircleOutline,
  PlusOutline,
  ReadOutline,
  SearchOutline,
  SettingOutline,
  StarOutline,
  TagsOutline,
  TeamOutline,
  UploadOutline,
  UserOutline,
  VideoCameraOutline,
];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideNzI18n(zh_CN),
    provideNzIcons(icons),
  ],
};
