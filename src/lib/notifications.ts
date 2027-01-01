import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import type { AppNotification, NotificationType, Role } from '../types/database';
import { formatDueShort } from './format';

export const TYPE_META: Record<NotificationType, { label: string; dot: string }> = {
  overdue: { label: '逾期', dot: 'bg-red-500' },
  deadline_reminder: { label: '截止提醒', dot: 'bg-amber-500' },
  assigned: { label: '新指派', dot: 'bg-blue-500' },
  need_more_time: { label: '申请延期', dot: 'bg-amber-400' },
  completed: { label: '已完成', dot: 'bg-emerald-500' },
  encouraged: { label: '鼓励', dot: 'bg-pink-500' },
  deadline_changed: { label: '改期', dot: 'bg-violet-500' },
};

/** 历史旧命名（后端已清理大部分，前端兜底显示中文）。 */
const LEGACY_TYPE_META: Record<string, { label: string; dot: string }> = {
  task_assigned: { label: '新指派', dot: 'bg-blue-500' },
  task_completed: { label: '已完成', dot: 'bg-emerald-500' },
  task_delayed: { label: '申请延期', dot: 'bg-amber-400' },
  deadline_update: { label: '改期', dot: 'bg-violet-500' },
};

export function typeLabel(type: string): string {
  return TYPE_META[type as NotificationType]?.label ?? LEGACY_TYPE_META[type]?.label ?? '通知';
}

export function typeDot(type: string): string {
  return TYPE_META[type as NotificationType]?.dot ?? LEGACY_TYPE_META[type]?.dot ?? 'bg-gray-400';
}

export const isTimerType = (t: string) => t === 'overdue' || t === 'deadline_reminder';

/** 任务表里与通知展示/相关性判断有关的字段。 */
export interface NotificationTaskInfo {
  due_at: string | null;
  status: 'open' | 'done';
  target_user_id: string | null;
  target_group_id: string | null;
  /** 被指派个人所在组 id；指派给组/全员时为 null */
  target_user_group_id: string | null;
  /** 组任务的目标组名（用于通知里写明「指派给「某组」全组」） */
  target_group_name?: string | null;
  /** 重要任务：通知卡片高亮强调（字段未部署时恒为 false） */
  is_important?: boolean;
}

/** 任务仍是未完成的重要任务 → 通知高亮 / 重要筛选命中（已完成任务不再强调）。 */
export function isImportantTaskInfo(
  info: NotificationTaskInfo | undefined | null,
): boolean {
  return !!info?.is_important && info.status !== 'done';
}

export interface NotifViewer {
  id: string;
  group_id: string | null;
  role: Role;
}

/**
 * 按已确认模板生成小字（任务名已是标题，不重复）。viewer 为接收人，用于把"自己"渲染成"你"。
 * info 为任务当前关系（可选）：用于区分「指派给你」与「指派给本组」。
 */
export function buildDetail(
  n: AppNotification,
  viewerId: string,
  info?: NotificationTaskInfo | null,
): string {
  const p = n.payload ?? {};
  const rawActor = p.actor_name ?? '有人';
  const rawOwner = p.owner_name ?? '';
  const actor = p.actor_id === viewerId ? '你' : rawActor;
  const owner = p.owner_id === viewerId ? '你' : rawOwner;
  switch (n.type) {
    case 'assigned': {
      // 任务关系（全员 / 「某组」全组 / 个人）由卡片上的关系徽标展示；查不到任务关系时才用载荷里的截止时间兜底
      const due = !info && p.due_at ? ` · 截止 ${formatDueShort(p.due_at)}` : '';
      if (info?.target_group_id) {
        const target = info.target_group_name
          ? `「${info.target_group_name}」全组`
          : '全组';
        return `${actor} 指派给${target}${due}`;
      }
      if (info && !info.target_user_id) return `${actor} 指派给全员${due}`;
      return `${actor} 指派给你${due}`;
    }
    case 'completed': {
      if (!owner) return `${actor} 完成了这个任务`;
      // 操作人 = 负责人：自己完成自己的任务
      if (p.actor_id === p.owner_id) {
        return p.actor_id === viewerId ? '你完成了自己的任务' : `${rawActor} 完成了自己的任务`;
      }
      if (p.owner_id === viewerId) return `${actor} 完成了你的任务`;
      if (p.actor_id === viewerId) return `你完成了 ${rawOwner} 的任务`;
      return `${actor} 完成了 ${owner} 的任务`;
    }
    case 'encouraged': {
      const emoji = p.emoji ?? '👍';
      const target = p.owner_id ? owner : '这个任务';
      const people = p.people_count ?? 1;
      const times = p.times_count ?? 1;
      if (people > 1) return `${actor} 等 ${people} 人给${target}点了 ${emoji}`;
      if (times > 1) return `${actor} 给${target}点了 ${emoji}×${times}`;
      return `${actor} 给${target}点了 ${emoji}`;
    }
    case 'need_more_time':
      return `${actor} 申请了更多时间，请调整截止日期`;
    case 'deadline_changed': {
      const oldD = p.old_due_at ? formatDueShort(p.old_due_at) : '';
      const newD = p.new_due_at ? formatDueShort(p.new_due_at) : '';
      return oldD && newD
        ? `截止时间已调整：${oldD} → ${newD}（${actor}）`
        : `${actor} 调整了任务截止时间`;
    }
    case 'overdue': {
      // 优先按任务当前截止时间实时计算，避免载荷里的旧文案与卡片倒计时不一致
      if (info?.due_at && info.status !== 'done') {
        const diff = Date.now() - new Date(info.due_at).getTime();
        if (diff > 0) return `已逾期 ${humanDuration(diff)}，请尽快处理`;
      }
      return p.overdue_text ? `已逾期 ${p.overdue_text}，请尽快处理` : '已逾期，请尽快处理';
    }
    case 'deadline_reminder': {
      if (info?.due_at && info.status !== 'done') {
        const diff = new Date(info.due_at).getTime() - Date.now();
        if (diff > 0) return `还有 ${humanDuration(diff)} 到期`;
        return `已逾期 ${humanDuration(-diff)}，请尽快处理`;
      }
      return p.remain_text ? `还有 ${p.remain_text} 到期` : '即将到期';
    }
    default:
      return '有新的任务动态';
  }
}

/**
 * 只保留「与我相关」的通知（兜底过滤，根因由后端接收人规则修正）：
 * - 个人任务：负责人是我；同事的任务仅组长/管理员可见（后端只发给相关组长）。
 * - 组任务：目标组是我所在组。
 * - 全员任务：所有人可见。
 * - 计时类（逾期/提醒）：任务已完成即失效，不再打扰。
 * - 任务查不到（已删除或关系表未加载）：保留，避免误隐藏。
 */
export function isNotificationRelevant(
  n: AppNotification,
  info: NotificationTaskInfo | undefined,
  me: NotifViewer,
): boolean {
  if (!n.task_id) return true;
  if (!info) return true;
  if (isTimerType(n.type) && info.status === 'done') return false;
  if (info.target_user_id === me.id) return true;
  if (!info.target_user_id && !info.target_group_id) return true;
  if (me.group_id && info.target_group_id === me.group_id) return true;
  if (me.group_id && info.target_user_id && info.target_user_group_id === me.group_id) {
    return me.role !== 'L3_member';
  }
  return false;
}

export function filterRelevantNotifications(
  list: AppNotification[],
  dueMap: Map<string, NotificationTaskInfo> | undefined,
  me: NotifViewer,
): AppNotification[] {
  return list.filter((n) => isNotificationRelevant(n, n.task_id ? dueMap?.get(n.task_id) : undefined, me));
}

/**
 * 解析任务当前截止日期与状态：优先取任务表真实值（改过截止也是最新的），
 * 任务表查不到时回退到通知载荷里的日期快照。
 */
export function resolveDue(
  group: NotifGroup,
  dueMap: Map<string, NotificationTaskInfo> | undefined,
): { iso: string; done: boolean } | null {
  if (group.taskId && dueMap?.has(group.taskId)) {
    const info = dueMap.get(group.taskId)!;
    if (info.due_at) return { iso: info.due_at, done: info.status === 'done' };
  }
  for (const n of group.items) {
    const p = n.payload ?? {};
    const d = p.new_due_at ?? p.due_at;
    if (d) return { iso: d, done: false };
  }
  return null;
}

/**
 * 中文时长：按需逐级补精度。
 * 不足 1 小时只显示分钟；1 小时~1 天显示「X 小时 X 分钟」；1 天以上显示「X 天 X 小时」。
 * 整点/整天时省略为 0 的那一级，避免出现「3 天 0 小时」。
 */
export function humanDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60_000)); // 分钟
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
  return `${Math.max(1, minutes)} 分钟`;
}

/** 收起态：紧跟任务名的短倒计时徽标。 */
export function dueBadge(iso: string, done: boolean): { text: string; cls: string } {
  if (done) return { text: '已完成', cls: 'text-emerald-500' };
  const diff = Date.now() - new Date(iso).getTime();
  if (diff > 0) {
    return { text: `逾期 ${humanDuration(diff)}`, cls: 'text-red-500' };
  }
  return { text: `剩 ${humanDuration(-diff)}`, cls: 'text-amber-500' };
}

/** 一条通知的"发生时间"：计时类看最新刷新，其余看创建时间。 */
export function eventTs(n: AppNotification): number {
  const iso = isTimerType(n.type) ? n.updated_at ?? n.created_at : n.created_at;
  return new Date(iso).getTime();
}

export function eventLabel(n: AppNotification): string {
  const ts = eventTs(n);
  const rel = formatDistanceToNow(ts, { locale: zhCN, addSuffix: true });
  return isTimerType(n.type) ? `更新于 ${rel}` : rel;
}

export interface NotifGroup {
  key: string;
  taskId: string | null;
  /** 去重后的展示条目，按时间倒序，[0] 为最新一条。 */
  items: AppNotification[];
  /** 原始条目（含被计时类去重掉的），用于整组已读/未读切换与未读判断。 */
  allIds: string[];
  unreadIds: string[];
  hasUnread: boolean;
  lastTs: number;
}

export function buildGroups(list: AppNotification[]): NotifGroup[] {
  const byTask = new Map<string, AppNotification[]>();
  for (const n of list) {
    const key = n.task_id ?? n.id;
    const arr = byTask.get(key) ?? [];
    arr.push(n);
    byTask.set(key, arr);
  }
  const out: NotifGroup[] = [];
  for (const [key, items] of byTask) {
    const sorted = [...items].sort((a, b) => eventTs(b) - eventTs(a));
    // 计时类（逾期/提醒）同一任务只保留最新一条，避免"逾期1天/2天/3天"刷屏
    const seenTimer = new Set<string>();
    const deduped = sorted.filter((n) => {
      if (!isTimerType(n.type)) return true;
      if (seenTimer.has(n.type)) return false;
      seenTimer.add(n.type);
      return true;
    });
    out.push({
      key,
      taskId: deduped[0]?.task_id ?? null,
      items: deduped,
      allIds: items.map((n) => n.id),
      unreadIds: items.filter((n) => !n.read).map((n) => n.id),
      hasUnread: items.some((n) => !n.read),
      lastTs: deduped.length ? eventTs(deduped[0]) : 0,
    });
  }
  // 未读组优先，组间按最新动态时间倒序
  return out.sort((a, b) => {
    if (a.hasUnread !== b.hasUnread) return a.hasUnread ? -1 : 1;
    return b.lastTs - a.lastTs;
  });
}
