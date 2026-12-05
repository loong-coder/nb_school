import { Menu, User } from './models';

const TOKEN_KEY = 'token';
const USER_TYPE_KEY = 'userType';
const USER_KEY = 'user';
const MENUS_KEY = 'adminMenus';

export type UserType = 'student' | 'admin';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUserType(): UserType | null {
  const value = localStorage.getItem(USER_TYPE_KEY);
  return value === 'student' || value === 'admin' ? value : null;
}

export function getStoredUser(): User | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function saveUser(user: User): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function saveSession(token: string, userType: UserType, user?: User): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_TYPE_KEY, userType);
  if (user) {
    saveUser(user);
  }
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_TYPE_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getCachedMenus(): Menu[] {
  const raw = localStorage.getItem(MENUS_KEY);
  if (!raw) {
    return [];
  }
  try {
    return JSON.parse(raw) as Menu[];
  } catch {
    return [];
  }
}

export function saveCachedMenus(menus: Menu[]): void {
  localStorage.setItem(MENUS_KEY, JSON.stringify(menus));
}

export function clearCachedMenus(): void {
  localStorage.removeItem(MENUS_KEY);
}
