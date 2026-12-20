export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

export interface Page<T> {
  total: number;
  list: T[];
  pageNum: number;
  pageSize: number;
  size: number;
  pages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  isFirstPage: boolean;
  isLastPage: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string;
  gender: boolean;
  role: number;
  phoneNo: string;
  disable: boolean;
  avatar: string | null;
  registerDate: number | null;
  lastLoginDate: number | null;
  updateDate: number | null;
}

export interface Captcha {
  captchaImg: string;
  randomCode: string;
}

export interface LoginPayload {
  email: string;
  passWord: string;
  randomCode: string;
  code: string;
}

export interface LoginResult {
  token: string;
}

export interface Subject {
  id: number;
  parentId: number;
  parentName?: string;
  title: string;
  sort: number;
  createUserId?: number;
  createUserName?: string;
  createDate?: number;
  updateUserId?: number;
  updateUserName?: string;
  updateDate?: number;
  hasChildren?: boolean;
}

export interface SubjectCascader {
  value: number;
  label: string;
  isLeaf?: boolean;
  children?: SubjectCascader[];
}

export interface Course {
  id: number;
  teacherId: number;
  subjectId: number;
  subjectParentId: number;
  title: string;
  price?: number | null;
  lessonNum: number | null;
  cover: string | null;
  viewCount: number | null;
  status: number;
  createDate: number | null;
  updateDate: number | null;
  teacherName?: string;
  subjectName?: string;
  subjectParentName?: string;
  createUserName?: string;
  isCollect?: boolean;
}

export interface CourseIndex {
  popularEduCourseDtos: Course[][];
  newestEduCourseDtos: Course[][];
}

export interface Video {
  id: number;
  courseId: number;
  title: string;
  videoSource: string | null;
  videoOriginalName: string | null;
  sort: number | null;
  playCount: number | null;
  duration: number | null;
  size: number | null;
  deleted?: boolean;
  createDate?: number | null;
  updateDate?: number | null;
}

export interface Comment {
  id: number;
  courseId: number;
  userId: number;
  userName: string;
  comment: string;
  createDate: number | null;
}

export interface Menu {
  id: number;
  parentId: number;
  index: string;
  layer: number;
  title: string;
  path: string | null;
  icon: string | null;
  disable: boolean;
  children: Menu[];
}

export interface TeacherOption {
  id: number;
  value: string;
}

export interface UserGrowth {
  times: string[];
  series: number[];
}

export interface SubjectPip {
  value: number;
  name: string;
}

export interface CourseViewCount {
  titles: string[];
  counts: number[];
}

export interface LearnRecord {
  videoId: number;
  progress: number;
  finished: boolean;
  lastLearnDate?: number | null;
}

export interface CourseProgress {
  courseId: number;
  finishedCount: number;
  total: number;
  percent: number;
  records: LearnRecord[];
}

export interface MyLearningCourse {
  courseId: number;
  title: string;
  cover: string | null;
  teacherName: string;
  finishedCount: number;
  total: number;
  percent: number;
  lastVideoId: number;
  lastVideoTitle: string;
  lastLearnDate: number | null;
}
