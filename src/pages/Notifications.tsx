import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { ChevronDown, Mail, MailOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  useNotifications,
  useMarkNotificationRead,
  useMarkAllRead,
  useSetNotificationsRead,
  useTaskDueMap,
  type TaskDueInfo,
} from '../hooks/queries/useNotifications';
import { cn } from '../components/ui/cn';
import { deriveColor, COLOR_META } from '../lib/deriveColor';
import { formatDueShort } from '../lib/format';
import type { AppNotification, NotificationType } from '../types/database';

const TYPE_META: Record<NotificationType, { label: string; dot: string }> = {
  overdue: { label: '任务逾期', dot: 'bg-red-500' },
  deadline_reminder: { label: '截止提醒', dot: 'bg-amber-500' },
  assigned: { label: '新任务分配', dot: 'bg-blue-500' },
  need_more_time: { label: '需要更多时间', dot: 'bg-amber-400' },
  completed: { label: '任务已完成', dot: 'bg-emerald-500' },
  encouraged: { label: '收到鼓励', dot: 'bg-pink-500' },
  deadline_changed: { label: '截止日期变更', dot: 'bg-violet-500' },
};

/** 按已确认模板生成小字（任务名已是标题，不重复）。viewer 为接收人，用于把"自己"渲染成"你"。 */
function buildDetail(n: AppNotification, viewerId: string): string {
  const p = n.payload ?? {};
  const rawActor = p.actor_name ?? '有人';
  const rawOwner = p.owner_name ?? '';
  const actor = p.actor_id === viewerId ? '你' : rawActor;
  const owner = p.owner_id === viewerId ? '你' : rawOwner;
  switch (n.type) {
    case 'assigned':
      return `${actor} 指派给你${p.due_at ? ` · 截止 ${formatDueShort(p.due_at)}` : ''}`;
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
      if (p.times_count && p.times_count > 1) return `${actor} 等给你点了 ${emoji}×${p.times_count}`;
      if (p.people_count && p.people_count > 1) return `${actor} 等 ${p.people_count} 人给你点了 ${emoji}`;
      return `${actor} 给你点了 ${emoji}`;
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
    case 'overdue':
      return '已逾期，请尽快处理';
    case 'deadline_reminder':
      return '即将到期';
    default:
      return '';
  }
}

const isTimerType = (t: string) => t === 'overdue' || t === 'deadline_reminder';

/**
 * 解析任务当前截止日期与状态：优先取任务表真实值（改过截止也是最新的），
 * 任务表查不到时回退到通知载荷里的日期快照。
 */
function resolveDue(
  group: NotifGroup,
  dueMap: Map<string, TaskDueInfo> | undefined,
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
function humanDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60_000)); // 分钟
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
  return `${Math.max(1, minutes)} 分钟`;
}

/** 收起态：紧跟任务名的短倒计时徽标。 */
function dueBadge(iso: string, done: boolean): { text: string; cls: string } {
  if (done) return { text: '已完成', cls: 'text-emerald-500' };
  const diff = Date.now() - new Date(iso).getTime();
  if (diff > 0) {
    return { text: `逾期 ${humanDuration(diff)}`, cls: 'text-red-500' };
  }
  return { text: `剩 ${humanDuration(-diff)}`, cls: 'text-amber-500' };
}

/** 一条通知的"发生时间"：计时类看最新刷新，其余看创建时间。 */
function eventTs(n: AppNotification): number {
  const iso = isTimerType(n.type) ? n.updated_at ?? n.created_at : n.created_at;
  return new Date(iso).getTime();
}

function eventLabel(n: AppNotification): string {
  const ts = eventTs(n);
  return isTimerType(n.type)
    ? `更新于 ${formatDistanceToNow(ts, { locale: zhCN })}`
    : `${formatDistanceToNow(ts, { locale: zhCN, addSuffix: true })}`;
}

interface NotifGroup {
  key: string;
  taskId: string | null;
  /** 组内按时间倒序，[0] 为最新一条。 */
  items: AppNotification[];
  hasUnread: boolean;
  lastTs: number;
}

function buildGroups(list: AppNotification[]): NotifGroup[] {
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

function GroupCard({
  group,
  meId,
  myGroupId,
  expanded,
  onToggle,
  onOpenItem,
  onToggleRead,
  dueMap,
}: {
  group: NotifGroup;
  meId: string;
  myGroupId: string | null;
  expanded: boolean;
  onToggle: () => void;
  onOpenItem: (n: AppNotification) => void;
  onToggleRead: (g: NotifGroup) => void;
  dueMap?: Map<string, TaskDueInfo>;
}) {
  const latest = group.items[0];
  const meta = TYPE_META[latest.type as NotificationType];
  const p = latest.payload ?? {};
  const extra = group.items.length - 1;
  const due = resolveDue(group, dueMap);
  // 圆点用任务分配关系色（与任务墙一致）；查不到任务时退回通知类型色
  const info = group.taskId ? dueMap?.get(group.taskId) : undefined;
  const dotCls = info
    ? COLOR_META[
        deriveColor({
          targetUserId: info.target_user_id,
          targetGroupId: info.target_group_id,
          targetUserGroupId: info.target_user_group_id,
          meId,
          myGroupId,
        })
      ].bar
    : (meta?.dot ?? 'bg-gray-400');

  return (
    <div
      className={cn(
        'tp-surface overflow-hidden rounded-2xl border transition-colors',
        group.hasUnread && 'bg-brand-soft ring-1 ring-brand/30 dark:bg-brand/10',
      )}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          className="min-w-0 flex-1 px-4 py-3.5 text-left"
        >
          <div className="flex items-center gap-2">
            <span
              className={cn('h-2 w-2 shrink-0 rounded-full', dotCls)}
              title={
                info
                  ? COLOR_META[
                      deriveColor({
                        targetUserId: info.target_user_id,
                        targetGroupId: info.target_group_id,
                        targetUserGroupId: info.target_user_group_id,
                        meId,
                        myGroupId,
                      })
                    ].label
                  : (meta?.label ?? latest.type)
              }
            />
            <span
              className="min-w-0 flex-1 truncate font-semibold tp-text"
              title={p.task_title}
            >
              {p.task_title ?? meta?.label ?? latest.type}
            </span>
            {extra > 0 && (
              <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium tp-muted dark:bg-white/10">
                {group.items.length} 条动态
              </span>
            )}
            <span className="shrink-0 text-xs tp-muted" title={new Date(eventTs(latest)).toLocaleString('zh-CN')}>
              {eventLabel(latest)}
            </span>
            <ChevronDown
              className={cn(
                'h-4 w-4 shrink-0 tp-muted transition-transform',
                expanded && 'rotate-180',
              )}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3 pl-4">
            <span className="text-sm tp-muted">{buildDetail(latest, meId)}</span>
            <span className="flex shrink-0 items-center gap-2">
              {due && (
                <span
                  className={cn('text-[11px] font-semibold', dueBadge(due.iso, due.done).cls)}
                  title={`截止 ${formatDueShort(due.iso)}`}
                >
                  ⏰ {dueBadge(due.iso, due.done).text}
                </span>
              )}
              <span className="text-[11px] tp-muted">{meta?.label ?? latest.type}</span>
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => onToggleRead(group)}
          title={group.hasUnread ? '标为已读' : '标为未读'}
          aria-label={group.hasUnread ? '标为已读' : '标为未读'}
          className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tp-muted hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
        >
          {group.hasUnread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div className="tp-border space-y-0.5 border-t px-2 py-2">
          {due && (
            <div className="mb-1 ml-2 text-[11px]">
              <span className="tp-muted">截止：{formatDueShort(due.iso)}</span>
              {due.done ? (
                <span className="ml-1 font-semibold text-emerald-500">（任务已完成）</span>
              ) : Date.now() > new Date(due.iso).getTime() ? (
                <span className="ml-1 font-semibold text-red-500">
                  （已逾期 {humanDuration(Date.now() - new Date(due.iso).getTime())}）
                </span>
              ) : (
                <span className="ml-1 font-semibold text-amber-500">
                  （还剩 {humanDuration(new Date(due.iso).getTime() - Date.now())}）
                </span>
              )}
            </div>
          )}
          {group.items.map((n, idx) => {
            const m = TYPE_META[n.type as NotificationType];
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpenItem(n)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5',
                  idx === 0 && 'opacity-80',
                )}
              >
                <span
                  className={cn('h-1.5 w-1.5 shrink-0 rounded-full', m?.dot ?? 'bg-gray-400')}
                />
                {!n.read && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                )}
                <span className="shrink-0 text-[11px] font-medium tp-muted">
                  {m?.label ?? n.type}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm tp-text">
                  {buildDetail(n, meId)}
                </span>
                <span className="shrink-0 text-[11px] tp-muted">{eventLabel(n)}</span>
              </button>
            );
          })}
          {group.taskId && (
            <button
              type="button"
              onClick={() => onOpenItem(latest)}
              className="mt-1 ml-2 text-xs font-medium text-brand hover:underline"
            >
              在任务墙中查看 →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const SEVEN_DAYS = 7 * 24 * 3600 * 1000;

export default function Notifications() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { data: list = [], isLoading } = useNotifications();
  const { data: dueMap } = useTaskDueMap();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllRead();
  const setNotificationsRead = useSetNotificationsRead();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [olderOpen, setOlderOpen] = useState(false);
  // 每 30 秒推进一次，让"还剩 X / 已逾期 X"随时间变化
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const groups = useMemo(() => buildGroups(list), [list]);
  // 顶部计数按「卡片」口径：同一任务的多条动态合并成一张卡，只算 1
  const unreadCards = groups.filter((g) => g.hasUnread).length;
  const cutoff = Date.now() - SEVEN_DAYS;
  const active = groups.filter((g) => g.hasUnread || g.lastTs >= cutoff);
  const older = groups.filter((g) => !g.hasUnread && g.lastTs < cutoff);

  const toggleGroup = (g: NotifGroup) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(g.key)) next.delete(g.key);
      else next.add(g.key);
      return next;
    });
  };

  const setGroupRead = (g: NotifGroup) => {
    setNotificationsRead.mutate({
      ids: g.items.map((n) => n.id),
      read: !g.hasUnread,
    });
  };

  const openItem = (n: AppNotification) => {
    if (!n.read) markRead.mutate(n.id);
    if (n.task_id) navigate(`/?focus=${n.task_id}`);
  };

  const renderGroup = (g: NotifGroup) => (
    <GroupCard
      key={g.key}
      group={g}
      meId={profile?.id ?? ''}
      myGroupId={profile?.group_id ?? null}
      expanded={expanded.has(g.key)}
      onToggle={() => toggleGroup(g)}
      onOpenItem={openItem}
      onToggleRead={setGroupRead}
      dueMap={dueMap}
    />
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tp-text">通知</h2>
          <p className="text-sm tp-muted">
            {unreadCards > 0 ? `${unreadCards} 条未读` : '没有未读通知'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => markAll.mutate()}
          disabled={!unreadCards}
          className="rounded-lg px-3 py-2 text-sm font-medium text-brand hover:bg-brand/5 disabled:opacity-40"
        >
          全部标为已读
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm tp-muted">加载中…</p>
      ) : list.length === 0 ? (
        <div className="tp-surface rounded-2xl border p-10 text-center tp-muted">
          暂无通知
        </div>
      ) : (
        <div className="space-y-2">
          {active.length === 0 ? (
            <div className="tp-surface rounded-2xl border p-10 text-center tp-muted">
              近期通知都处理完了 ✅
            </div>
          ) : (
            active.map(renderGroup)
          )}

          {older.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setOlderOpen((v) => !v)}
                className="tp-muted mb-2 flex items-center gap-1 text-xs font-medium hover:text-brand"
              >
                <ChevronDown
                  className={cn('h-3.5 w-3.5 transition-transform', olderOpen && 'rotate-180')}
                />
                更早（7 天前 · {older.length} 个任务）
              </button>
              {olderOpen && <div className="space-y-2">{older.map(renderGroup)}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
