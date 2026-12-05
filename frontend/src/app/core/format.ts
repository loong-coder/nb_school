function pad(value: number): string {
  return value < 10 ? `0${value}` : `${value}`;
}

export function formatMillis(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) {
    return '';
  }
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function roleText(role: number): string {
  if (role === 1) {
    return '管理员';
  }
  if (role === 2) {
    return '老师';
  }
  if (role === 3) {
    return '学生';
  }
  return '';
}

export function statusText(status: number): string {
  if (status === 1) {
    return '已发布';
  }
  if (status === 2) {
    return '未发布';
  }
  return '';
}

export function genderText(gender: boolean | null | undefined): string {
  if (gender === true) {
    return '男';
  }
  if (gender === false) {
    return '女';
  }
  return '';
}
