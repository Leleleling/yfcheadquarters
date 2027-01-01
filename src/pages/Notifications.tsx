import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import {
  AlertTriangle,
  AtSign,
  Bell,
  CheckCheck,
  ChevronDown,
  Clock3,
  LayoutList,
  Mail,
  MailOpen,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { useUnreadMentions } from '../hooks/queries/useMentions';
import { buildConversations } from '../lib/conversation';
import { renderMentions } from '../components/common/MentionText';
import type { Profile } from '../types/database';
import {
  useNotifications,
  useMarkAllRead,
  useSetNotificationsRead,
  useTaskDueMap,
  type TaskDueInfo,
} from '../hooks/queries/useNotifications';
import { cn } from '../components/ui/cn';
import { deriveColor, COLOR_META, relationLabel } from '../lib/deriveColor';
import { formatDueShort } from '../lib/format';
import {
  buildDetail,
  buildGroups,
  dueBadge,
  eventLabel,
  eventTs,
  filterRelevantNotifications,
  humanDuration,
  isImportantTaskInfo,
  isTimerType,
  resolveDue,
  typeLabel,
  typeDot,
  type NotifGroup,
} from '../lib/notifications';
import type { AppNotification } from '../types/database';

type NotifTab = 'all' | 'unread' | 'important' | 'mentions';

const SEVEN_DAYS = 7 * 24 * 3600 * 1000;

function GroupCard({
  group,
  meId,
  myGroupId,
  expanded,
  onToggle,
  onOpenGroup,
  onOpenCalendar,
  onOpenItem,
  onToggleRead,
  dueMap,
}: {
  group: NotifGroup;
  meId: string;
  myGroupId: string | null;
  expanded: boolean;
  onToggle: () => void;
  onOpenGroup: (g: NotifGroup) => void;
  onOpenCalendar: (g: NotifGroup) => void;
  onOpenItem: (n: AppNotification, g: NotifGroup) => void;
  onToggleRead: (g: NotifGroup) => void;
  dueMap?: Map<string, TaskDueInfo>;
}) {
  const latest = group.items[0];
  const p = latest.payload ?? {};
  const extra = group.items.length - 1;
  const due = resolveDue(group, dueMap);
  // 关系色与任务墙一致（红=指派给我、蓝=全员/本组全组、绿=组内同事、灰=其他组）；查不到任务时退回通知类型色
  const info = group.taskId ? dueMap?.get(group.taskId) : undefined;
  const color = info
    ? deriveColor({
        targetUserId: info.target_user_id,
        targetGroupId: info.target_group_id,
        targetUserGroupId: info.target_user_group_id,
        meId,
        myGroupId,
      })
    : null;
  const relation =
    color && info
      ? relationLabel(
          { target_user_id: info.target_user_id, target_group_id: info.target_group_id },
          color,
          info.target_group_name,
        )
      : null;
  const important = isImportantTaskInfo(info);
  const timer = isTimerType(latest.type);
  const overdueNow = !!due && !due.done && Date.now() > new Date(due.iso).getTime();
  const detail = buildDetail(latest, meId, info);
  // 计时类（逾期/截止提醒）详情本身就是实时倒计时；已完成任务不再显示倒计时，避免重复
  const dueInfo = due && !timer && !due.done ? dueBadge(due.iso, due.done) : null;
  const detailCls = timer
    ? latest.type === 'overdue' || overdueNow
      ? 'font-semibold text-red-600 dark:text-red-400'
      : 'font-medium text-amber-600 dark:text-amber-400'
    : '';
  const accentCls = important
    ? 'w-1.5 bg-rose-600'
    : cn('w-1', color ? COLOR_META[color].bar : typeDot(latest.type));

  return (
    <div
      data-testid={important ? 'notif-important-card' : 'notif-card'}
      data-unread={group.hasUnread ? 'true' : 'false'}
      data-task-id={group.taskId ?? undefined}
      className={cn(
        'tp-surface relative overflow-hidden rounded-2xl border transition-colors',
        important
          ? cn(
              'border-rose-500/80 bg-rose-100/70 shadow-sm shadow-rose-500/10 dark:border-rose-500/50 dark:bg-rose-500/15',
              group.hasUnread ? 'ring-2 ring-rose-500/50' : 'ring-1 ring-rose-400/50',
            )
          : group.hasUnread
            ? 'bg-brand-soft ring-1 ring-brand/30 dark:bg-brand/10'
            : 'border-black/5',
      )}
    >
      <span
        className={cn('absolute bottom-2 left-0 top-2 rounded-full', accentCls)}
        aria-hidden="true"
      />
      <div className="flex items-start">
        <button
          type="button"
          onClick={() => onOpenGroup(group)}
          className="min-w-0 flex-1 py-3 pl-4 pr-1 text-left"
          title={group.taskId ? '在任务墙中查看' : '展开通知'}
        >
          <div className="flex items-center gap-1.5">
            {group.hasUnread && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" title="未读" aria-label="未读" />
            )}
            {important && (
              <span
                data-testid="notif-important-badge"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
                title="重要任务"
              >
                <AlertTriangle className="h-2.5 w-2.5" />
                重要
              </span>
            )}
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                group.hasUnread ? 'font-semibold tp-text' : 'font-medium tp-muted',
              )}
              title={p.task_title}
            >
              {p.task_title ?? typeLabel(latest.type)}
            </span>
            {extra > 0 && (
              <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium tp-muted dark:bg-white/10">
                {group.items.length} 条动态
              </span>
            )}
            <span
              className="shrink-0 text-xs tp-muted"
              title={new Date(eventTs(latest)).toLocaleString('zh-CN')}
            >
              {eventLabel(latest)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              {!timer && (
                <span className="shrink-0 rounded-md bg-black/[0.04] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-gray-500 dark:bg-white/10 dark:text-gray-300">
                  {typeLabel(latest.type)}
                </span>
              )}
              <span className={cn('min-w-0 truncate text-[13px]', timer ? detailCls : 'tp-muted')}>
                {detail}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {relation && (
                <span
                  data-testid="notif-relation-chip"
                  className={cn(
                    'hidden shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none sm:inline-flex',
                    color ? COLOR_META[color].soft : 'bg-black/5 text-gray-500',
                    color ? COLOR_META[color].softText : '',
                  )}
                  title={relation}
                >
                  {relation}
                </span>
              )}
              {dueInfo && (
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold',
                    dueInfo.cls,
                  )}
                  title={due ? `截止 ${formatDueShort(due.iso)}` : undefined}
                >
                  <Clock3 className="h-3 w-3" />
                  {dueInfo.text}
                </span>
              )}
            </span>
          </div>
        </button>
        <button
          type="button"
          data-testid="notif-expand"
          onClick={onToggle}
          title={expanded ? '收起动态' : '展开动态'}
          aria-label={expanded ? '收起动态' : '展开动态'}
          aria-expanded={expanded}
          className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tp-muted hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
        >
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', expanded && 'rotate-180')}
          />
        </button>
        <button
          type="button"
          data-testid="notif-read-toggle"
          onClick={() => onToggleRead(group)}
          title={group.hasUnread ? '标为已读' : '标为未读'}
          aria-label={group.hasUnread ? '标为已读' : '标为未读'}
          className="mr-2 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tp-muted hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
        >
          {group.hasUnread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div className="tp-border border-t px-3 py-2">
          {due && (
            <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1 text-[11px] tp-muted">
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3 w-3" />
                截止 {formatDueShort(due.iso)}
              </span>
              {due.done ? (
                <span className="font-semibold text-emerald-500">任务已完成</span>
              ) : overdueNow ? (
                <span className="font-semibold text-red-500">
                  已逾期 {humanDuration(Date.now() - new Date(due.iso).getTime())}
                </span>
              ) : (
                <span className="font-semibold text-amber-500">
                  还剩 {humanDuration(new Date(due.iso).getTime() - Date.now())}
                </span>
              )}
            </div>
          )}
          <div className="space-y-0.5">
            {group.items.map((n) => (
              <button
                key={n.id}
                type="button"
                data-testid="notif-item"
                data-read={n.read ? 'true' : 'false'}
                onClick={() => onOpenItem(n, group)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5',
                  !n.read && 'bg-brand/[0.05] dark:bg-brand/10',
                )}
              >
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', typeDot(n.type))} />
                {!n.read && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" title="未读" />
                )}
                {important && (
                  <span
                    className="shrink-0 text-[11px] font-black leading-none text-rose-600"
                    title="重要任务"
                    aria-label="重要任务"
                  >
                    !
                  </span>
                )}
                <span className="shrink-0 text-[11px] font-medium tp-muted">
                  {typeLabel(n.type)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] tp-text">
                  {buildDetail(n, meId, info)}
                </span>
                <span className="shrink-0 text-[11px] tp-muted">{eventLabel(n)}</span>
              </button>
            ))}
          </div>
          {group.taskId && (
            <div className="mt-1.5 flex flex-wrap items-center gap-3 px-2 pb-0.5 text-xs font-medium">
              <button
                type="button"
                data-testid="notif-open-task"
                onClick={() => onOpenGroup(group)}
                className="text-brand hover:underline"
              >
                在任务墙中查看 →
              </button>
              <button
                type="button"
                data-testid="notif-open-calendar"
                onClick={() => onOpenCalendar(group)}
                className="tp-muted hover:text-brand hover:underline"
              >
                在日历中查看 →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const EMPTY_META: Record<NotifTab, { icon: ReactNode; title: string; hint: string }> = {
  all: {
    icon: <Bell className="h-6 w-6" />,
    title: '暂无通知',
    hint: '有新的任务动态或 @ 提醒时会出现在这里',
  },
  unread: {
    icon: <CheckCheck className="h-6 w-6" />,
    title: '没有未读通知',
    hint: '所有通知都已处理完，可以切回「全部」查看历史',
  },
  important: {
    icon: <AlertTriangle className="h-6 w-6" />,
    title: '暂无重要任务通知',
    hint: '任务被标记为「重要」后，相关通知会置顶并在这里高亮显示',
  },
  mentions: {
    icon: <AtSign className="h-6 w-6" />,
    title: '暂无 @ 我的消息',
    hint: '队友在聊天里 @ 你 时会出现在这里',
  },
};

export default function Notifications() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const {
    data: list = [],
    isLoading: notifLoading,
    refetch: refetchNotifs,
  } = useNotifications();
  const { data: dueMap, isLoading: dueLoading, refetch: refetchDue } = useTaskDueMap();
  const markAll = useMarkAllRead();
  const setNotificationsRead = useSetNotificationsRead();
  const { mentions, seen, markSeen, markManySeen, markUnseen } = useUnreadMentions();
  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });
  const [tab, setTab] = useState<NotifTab>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [olderOpen, setOlderOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // 每 30 秒推进一次，让「已逾期 X / 还有 X 到期 / 剩 X」随时间实时变化
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // 只展示与我相关的通知：别的组的任务、已完成任务的过期/提醒不再出现
  const visible = useMemo(
    () => (profile ? filterRelevantNotifications(list, dueMap, profile) : []),
    [list, dueMap, profile],
  );
  const groups = useMemo(() => buildGroups(visible), [visible]);
  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const convLabels = useMemo(() => {
    if (!profile) return new Map<string, string>();
    return new Map(buildConversations(profile, profiles).map((c) => [c.key, c.label]));
  }, [profile, profiles]);
  const mentionCards = useMemo(() => {
    const arr = mentions.map((m) => ({
      ...m,
      senderName: profilesById.get(m.sender_id)?.display_name ?? '有人',
      convLabel: convLabels.get(m.conversation_key) ?? '聊天',
      unread: !seen.has(m.id),
    }));
    // 未读在前，其余按时间倒序
    return arr.sort((a, b) => {
      if (a.unread !== b.unread) return a.unread ? -1 : 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [mentions, profilesById, convLabels, seen]);

  const importantOf = (g: NotifGroup) =>
    isImportantTaskInfo(g.taskId ? dueMap?.get(g.taskId) : undefined);

  // 排序：未读优先 → 重要任务优先 → 最新动态在前
  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      if (a.hasUnread !== b.hasUnread) return a.hasUnread ? -1 : 1;
      const ia = importantOf(a) ? 1 : 0;
      const ib = importantOf(b) ? 1 : 0;
      if (ia !== ib) return ib - ia;
      return b.lastTs - a.lastTs;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, dueMap]);

  const unreadCards = groups.filter((g) => g.hasUnread).length;
  const unreadMentions = mentionCards.filter((m) => m.unread).length;
  const totalUnread = unreadCards + unreadMentions;
  const importantGroups = sortedGroups.filter(importantOf);
  const importantUnread = importantGroups.filter((g) => g.hasUnread).length;
  const cutoff = Date.now() - SEVEN_DAYS;
  const activeGroups = sortedGroups.filter((g) => g.hasUnread || g.lastTs >= cutoff);
  const olderGroups = sortedGroups.filter((g) => !g.hasUnread && g.lastTs < cutoff);
  const unreadGroups = sortedGroups.filter((g) => g.hasUnread);

  const tabs: { key: NotifTab; label: string; icon: ReactNode; count: number }[] = [
    {
      key: 'all',
      label: '全部',
      icon: <LayoutList className="h-3.5 w-3.5" />,
      // 「全部」包含折叠在「更早」里的历史通知
      count: sortedGroups.length + mentionCards.length,
    },
    {
      key: 'unread',
      label: '未读',
      icon: <Mail className="h-3.5 w-3.5" />,
      count: unreadGroups.length + unreadMentions,
    },
    {
      key: 'important',
      label: '重要',
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
      count: importantGroups.length,
    },
    {
      key: 'mentions',
      label: '@ 我',
      icon: <AtSign className="h-3.5 w-3.5" />,
      count: mentionCards.length,
    },
  ];

  const shownMentions =
    tab === 'important'
      ? []
      : tab === 'unread'
        ? mentionCards.filter((m) => m.unread)
        : mentionCards;
  const shownGroups =
    tab === 'all'
      ? activeGroups
      : tab === 'unread'
        ? unreadGroups
        : tab === 'important'
          ? importantGroups
          : [];
  const showOlder = tab === 'all' && olderGroups.length > 0;
  // 只有「全部」里存在被折叠的「更早」通知时，也不算空态
  const isEmpty = shownMentions.length === 0 && shownGroups.length === 0 && !showOlder;
  const isLoading = notifLoading || dueLoading;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetchNotifs(), refetchDue()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleMarkAll = () => {
    if (unreadCards > 0) markAll.mutate();
    if (unreadMentions > 0) markManySeen(mentionCards.map((m) => m.id));
  };

  const openMention = (id: string) => {
    markSeen(id);
    navigate(`/chat?msg=${id}`);
  };

  const toggleGroup = (g: NotifGroup) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(g.key)) next.delete(g.key);
      else next.add(g.key);
      return next;
    });
  };

  const setGroupRead = (g: NotifGroup) => {
    // 有未读 → 整组标为已读（read: true）；全部已读 → 整组标回未读（read: false）
    setNotificationsRead.mutate({
      ids: g.allIds,
      read: g.hasUnread,
    });
  };

  /** 点击卡片主体：有任务 → 整组标为已读并跳到任务墙；无任务 → 展开/收起。 */
  const openGroup = (g: NotifGroup) => {
    if (g.taskId) {
      if (g.unreadIds.length) setNotificationsRead.mutate({ ids: g.unreadIds, read: true });
      navigate(`/?focus=${g.taskId}`);
    } else {
      toggleGroup(g);
    }
  };

  /** 在日历中查看：同样把整组未读标为已读，跳到日历并打开该任务所在日期的详情。 */
  const openCalendar = (g: NotifGroup) => {
    if (!g.taskId) return;
    if (g.unreadIds.length) setNotificationsRead.mutate({ ids: g.unreadIds, read: true });
    navigate(`/calendar?focus=${g.taskId}`);
  };

  /** 点击某条动态：整组标为已读并跳到任务墙定位（避免回来后仍显示未读）。 */
  const openItem = (n: AppNotification, g: NotifGroup) => {
    if (g.unreadIds.length) setNotificationsRead.mutate({ ids: g.unreadIds, read: true });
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
      onOpenGroup={openGroup}
      onOpenCalendar={openCalendar}
      onOpenItem={openItem}
      onToggleRead={setGroupRead}
      dueMap={dueMap}
    />
  );

  const emptyMeta = EMPTY_META[tab];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold tp-text">通知</h2>
            {importantUnread > 0 && (
              <span
                data-testid="notif-important-unread"
                className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold leading-none text-white"
                title="未读通知中包含重要任务"
              >
                <AlertTriangle className="h-3 w-3" />
                {importantUnread} 个重要任务未读
              </span>
            )}
          </div>
          <p className="mt-1 text-sm tp-muted">
            {totalUnread > 0
              ? `${totalUnread} 条未读 · 任务通知 ${unreadCards} 张卡片${unreadMentions > 0 ? ` · @ 提醒 ${unreadMentions} 条` : ''}`
              : '没有未读通知，都处理完了'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="notif-refresh"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-medium tp-muted transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-50 dark:hover:bg-white/10"
            title="刷新通知与任务状态"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            刷新
          </button>
          <button
            type="button"
            data-testid="notif-mark-all"
            onClick={handleMarkAll}
            disabled={totalUnread === 0}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-medium text-brand transition-colors hover:bg-brand/5 disabled:opacity-40"
          >
            <CheckCheck className="h-4 w-4" />
            全部标为已读
          </button>
        </div>
      </div>

      <div
        className="mb-4 flex flex-wrap items-center gap-1 rounded-xl border border-black/10 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/5"
        role="tablist"
        aria-label="通知筛选"
      >
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`notif-tab-${t.key}`}
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'bg-[var(--tp-surface)] text-brand-deep shadow-sm'
                  : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200',
              )}
            >
              {t.icon}
              {t.label}
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none',
                  active ? 'bg-brand-soft text-brand-deep' : 'bg-black/5 text-gray-400 dark:bg-white/10',
                )}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="space-y-2" aria-label="加载中">
          {[0, 1, 2].map((i) => (
            <div key={i} className="tp-surface rounded-2xl border p-4">
              <div className="h-4 w-1/2 animate-pulse rounded-full bg-black/5 dark:bg-white/10" />
              <div className="mt-2.5 h-3 w-3/4 animate-pulse rounded-full bg-black/5 dark:bg-white/10" />
            </div>
          ))}
        </div>
      ) : isEmpty ? (
        <div
          data-testid="notif-empty"
          className="tp-surface flex flex-col items-center rounded-2xl border px-6 py-12 text-center"
        >
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-black/[0.04] text-gray-400 dark:bg-white/[0.06]">
            {emptyMeta.icon}
          </span>
          <p className="text-sm font-semibold tp-text">{emptyMeta.title}</p>
          <p className="mt-1 text-xs tp-muted">{emptyMeta.hint}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {shownMentions.length > 0 && (
            <section aria-label="@ 我的消息" className="space-y-2">
              <div className="flex items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold leading-none text-amber-950">
                  <AtSign className="h-3 w-3" />
                  @ 我的消息
                </span>
                <span className="text-[11px] tp-muted">
                  {shownMentions.length} 条
                  {shownMentions.some((m) => m.unread)
                    ? ` · ${shownMentions.filter((m) => m.unread).length} 条未读`
                    : ''}
                </span>
              </div>
              {shownMentions.map((m) => (
                <div
                  key={m.id}
                  data-mention-card={m.id}
                  data-unread={m.unread ? 'true' : 'false'}
                  className={cn(
                    'tp-surface relative overflow-hidden rounded-2xl border transition-colors',
                    m.unread
                      ? 'bg-amber-50 ring-1 ring-amber-400/50 dark:bg-amber-500/10'
                      : 'border-black/5',
                  )}
                >
                  <span
                    className="absolute bottom-2 left-0 top-2 w-1 rounded-full bg-amber-400"
                    aria-hidden="true"
                  />
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => openMention(m.id)}
                      className="min-w-0 flex-1 py-3 pl-4 pr-2 text-left"
                      title="打开聊天并定位到这条消息"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950">
                          <AtSign className="h-3.5 w-3.5" />
                        </span>
                        <span
                          className={cn(
                            'min-w-0 flex-1 truncate',
                            m.unread ? 'font-semibold tp-text' : 'font-medium tp-muted',
                          )}
                        >
                          {m.senderName} 在「{m.convLabel}」@ 了你
                        </span>
                        {m.unread && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" title="未读" />
                        )}
                        <span
                          className="shrink-0 text-xs tp-muted"
                          title={new Date(m.created_at).toLocaleString('zh-CN')}
                        >
                          {formatDistanceToNow(new Date(m.created_at), {
                            locale: zhCN,
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                      <div className="mt-1.5 line-clamp-2 break-words pl-8 text-[13px] tp-muted">
                        {renderMentions(m.content, { meName: profile?.display_name })}
                      </div>
                    </button>
                    <button
                      type="button"
                      data-testid="mention-read-toggle"
                      onClick={() => (m.unread ? markSeen(m.id) : markUnseen(m.id))}
                      title={m.unread ? '标为已读' : '标为未读'}
                      aria-label={m.unread ? '将 @ 提醒标为已读' : '将 @ 提醒标为未读'}
                      className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tp-muted hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
                    >
                      {m.unread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {shownGroups.length > 0 && (
            <section aria-label="任务通知" className="space-y-2">
              {shownMentions.length > 0 && (
                <div className="flex items-center gap-2 pt-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] font-bold leading-none text-gray-600 dark:bg-white/10 dark:text-gray-300">
                    <Bell className="h-3 w-3" />
                    任务通知
                  </span>
                  <span className="text-[11px] tp-muted">
                    {shownGroups.length} 张卡片
                    {shownGroups.some((g) => g.hasUnread)
                      ? ` · ${shownGroups.filter((g) => g.hasUnread).length} 张未读`
                      : ''}
                  </span>
                </div>
              )}
              {shownGroups.map(renderGroup)}
            </section>
          )}

          {showOlder && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setOlderOpen((v) => !v)}
                className="tp-muted mb-2 flex items-center gap-1 text-xs font-medium hover:text-brand"
              >
                <ChevronDown
                  className={cn('h-3.5 w-3.5 transition-transform', olderOpen && 'rotate-180')}
                />
                更早（7 天前 · {olderGroups.length} 个任务）
              </button>
              {olderOpen && <div className="space-y-2">{olderGroups.map(renderGroup)}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
