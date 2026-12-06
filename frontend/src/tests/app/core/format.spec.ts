import { formatMillis, genderText, roleText, statusText } from '../../../app/core/format';

describe('format', () => {
  it('formats millis and null', () => {
    expect(formatMillis(null)).toBe('');
    expect(formatMillis(Date.UTC(2022, 2, 1, 12, 0))).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it('maps role/status/gender text', () => {
    expect(roleText(1)).toBe('管理员');
    expect(roleText(2)).toBe('老师');
    expect(roleText(3)).toBe('学生');
    expect(statusText(1)).toBe('已发布');
    expect(statusText(2)).toBe('未发布');
    expect(genderText(true)).toBe('男');
    expect(genderText(false)).toBe('女');
    expect(genderText(null)).toBe('');
  });
});
