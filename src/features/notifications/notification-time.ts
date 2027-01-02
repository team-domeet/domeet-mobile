const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// 목록용: 방금·N분 전·N시간 전·어제·M월 D일(올해가 아니면 연도 포함)
export function formatNotificationAge(value: string, now = new Date()) {
  const date = new Date(value);
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) return '방금';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}분 전`;
  const days = Math.round((startOfDay(now) - startOfDay(date)) / (24 * HOUR));
  if (days === 0) return `${Math.floor(elapsed / HOUR)}시간 전`;
  if (days === 1) return '어제';
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return date.getFullYear() === now.getFullYear() ? day : `${date.getFullYear()}년 ${day}`;
}

// 상세용: M월 D일 오전/오후 H:MM
export function formatNotificationDate(value: string, now = new Date()) {
  const date = new Date(value);
  const hours = date.getHours();
  const time = `${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return `${date.getFullYear() === now.getFullYear() ? day : `${date.getFullYear()}년 ${day}`} ${time}`;
}
