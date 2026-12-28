import type { TimeStatus } from '../types/database';

const STORAGE_PREFIX = 'yfc-time-status-week-';

/** 按自然周（ISO 周）生成 key，例如 2026-W53；每周一重置。 */
export function currentWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function hasAcknowledgedThisWeek(userId: string): boolean {
  try {
    return localStorage.getItem(STORAGE_PREFIX + userId) === currentWeekKey();
  } catch {
    return false;
  }
}

export function acknowledgeThisWeek(userId: string): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + userId, currentWeekKey());
  } catch {
    /* 本机存储不可用时只影响弹窗提醒频率 */
  }
}

export const TIME_STATUS_HINT: Record<TimeStatus, string> = {
  特别忙: '尽量别安排新任务',
  比较忙: '可接少量紧急任务',
  有时间: '可以正常协作',
  空闲: '欢迎分配新任务',
};
