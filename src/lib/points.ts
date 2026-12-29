import { addMonths, format, parse } from 'date-fns';

/** 积分数字格式化：整数不带小数，非整数保留 1 位（如 1.5）。 */
export function fmtPoints(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return '0';
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}

/** 当前月份 key：'YYYY-MM'（本地时区）。 */
export function currentMonthKey(d: Date = new Date()): string {
  return format(d, 'yyyy-MM');
}

/** 上个月 key：'YYYY-MM'。 */
export function prevMonthKey(d: Date = new Date()): string {
  return format(addMonths(d, -1), 'yyyy-MM');
}

/** '2026-12' → '2026 年 12 月' */
export function monthLabel(monthKey: string): string {
  try {
    return format(parse(monthKey, 'yyyy-MM', new Date()), 'yyyy 年 M 月');
  } catch {
    return monthKey;
  }
}

/** 距本月结束（下月 1 日 0 点）还剩几天（至少 1）。 */
export function daysLeftInMonth(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 86_400_000));
}

export interface PointRuleGroup {
  title: string;
  rows: { label: string; points: string; note: string }[];
}

/** 积分规则（与后端实现一致，展示在积分榜页） */
export const POINT_RULE_GROUPS: PointRuleGroup[] = [
  {
    title: '出勤（打卡）',
    rows: [
      { label: '每日打卡', points: '+3', note: '每天 1 次，不可补卡，没有连续加成' },
      { label: '有效打卡', points: '+2', note: '当天有完成任务、回复想法或有效聊天任一' },
      { label: '本周活跃', points: '+5', note: '一周打卡满 3 天即得，每周 1 次' },
    ],
  },
  {
    title: '任务（公平均分）',
    rows: [
      {
        label: '完成任务',
        points: '共 6 分，参与者均分',
        note: '单人任务 +6；多人任务按参与者人数均分；只派活不执行的创建人不参与分分；每人每天最多 2 个任务计分',
      },
    ],
  },
  {
    title: '互动与想法',
    rows: [
      { label: '有效聊天消息', points: '+1 / 条', note: '每天最多 3 条（文本 ≥ 2 字或表情）' },
      { label: '@ 队友且对方回应', points: '+2', note: '对方 24 小时内在同会话回复；每天最多 1 次' },
      { label: '回应别人的 @', points: '+1', note: '每天最多 2 次' },
      { label: '给队友任务 / 想法点鼓励', points: '+1', note: '每天最多 2 次，同一对象每天 1 次' },
      { label: '更新「我的时间状态」', points: '+1', note: '每天 1 次' },
      { label: '发布想法', points: '+3', note: '每天最多 1 条' },
      { label: '回复想法', points: '+2', note: '每天最多 1 条' },
      { label: '想法被采纳转为任务', points: '+5', note: '每天最多 1 次' },
    ],
  },
];

export const POINT_CAP_RULES: { label: string; value: string }[] = [
  { label: '每日封顶', value: '基础分最多 25 分 / 天' },
  { label: '每周封顶', value: '基础分最多 80 分 / 周（含本周活跃 +5）' },
  { label: '月赛榜', value: '每月 1 日 0 点清零，按当月基础分排名；前三名获得月赛冠军 / 亚军 / 季军贴纸' },
  { label: '总榜追赶', value: '非榜首每次加分 ×1.15，落后榜首超过 20% 时 ×1.3（加成单独记流水，不占封顶）' },
  { label: '休眠衰减', value: '连续 30 天没有参与，之后每周总积分 -3%，回来一次即恢复' },
];
