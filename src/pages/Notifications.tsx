import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { AlertTriangle, AtSign, ChevronDown, Mail, MailOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { useUnreadMentions } from '../hooks/queries/useMentions';
import { buildConversations } from '../lib/conversation';
import { renderMentions } from '../components/common/MentionText';
import type { Profile } from '../types/database';
import {
  useNotifications,
  useMarkNotificationRead,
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
  resolveDue,
  typeLabel,
  typeDot,
  type NotifGroup,
} from '../lib/notifications';
import type { AppNotification } from '../types/database';

function GroupCard({
  group,
  meId,
  myGroupId,
  expanded,
  onToggle,
  onOpenGroup,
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
  onOpenItem: (n: AppNotification) => void;
  onToggleRead: (g: NotifGroup) => void;
  dueMap?: Map<string, TaskDueInfo>;
}) {
  const latest = group.items[0];
  const p = latest.payload ?? {};
  const extra = group.items.length - 1;
  const due = resolveDue(group, dueMap);
  // 圆点用任务分配关系色（与任务墙一致）；查不到任务时退回通知类型色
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
  const dotCls = color ? COLOR_META[color].bar : typeDot(latest.type);
  const dotTitle =
    color && info
      ? relationLabel(
          { target_user_id: info.target_user_id, target_group_id: info.target_group_id },
          color,
          info.target_group_name,
        )
      : typeLabel(latest.type);
  // 重要任务的通知：红色左边条 + 红色描边 + 高亮底色 + 「! 重要」徽标
  const important = !!info?.is_important && info.status !== 'done';

  return (
    <div
      data-testid={important ? 'notif-important-card' : undefined}
      className={cn(
        'tp-surface overflow-hidden rounded-2xl border transition-colors',
        important && 'border-l-[5px] border-l-rose-600',
        important
          ? cn(
              'border-rose-500/80 bg-rose-100/70 shadow-sm shadow-rose-500/10 dark:border-rose-500/50 dark:bg-rose-500/15',
              group.hasUnread
                ? 'ring-2 ring-rose-500/50'
                : 'ring-1 ring-rose-400/50',
            )
          : group.hasUnread && 'bg-brand-soft ring-1 ring-brand/30 dark:bg-brand/10',
      )}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => onOpenGroup(group)}
          className="min-w-0 flex-1 px-4 py-3.5 text-left"
          title={group.taskId ? '在任务墙中查看' : '展开通知'}
        >
          <div className="flex items-center gap-2">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', dotCls)} title={dotTitle} />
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
              className="min-w-0 flex-1 truncate font-semibold tp-text"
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
          <div className="mt-1.5 flex items-center justify-between gap-3 pl-4">
            <span className="truncate text-sm tp-muted">{buildDetail(latest, meId, info)}</span>
            <span className="flex shrink-0 items-center gap-2">
              {due && (
                <span
                  className={cn('text-[11px] font-semibold', dueBadge(due.iso, due.done).cls)}
                  title={`截止 ${formatDueShort(due.iso)}`}
                >
                  ⏰ {dueBadge(due.iso, due.done).text}
                </span>
              )}
              <span className="text-[11px] tp-muted">{typeLabel(latest.type)}</span>
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={onToggle}
          title={expanded ? '收起动态' : '展开动态'}
          aria-label={expanded ? '收起动态' : '展开动态'}
          aria-expanded={expanded}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tp-muted hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
        >
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', expanded && 'rotate-180')}
          />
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
          {group.items.map((n, idx) => (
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
                className={cn('h-1.5 w-1.5 shrink-0 rounded-full', typeDot(n.type))}
              />
              {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />}
              {important && (
                <span
                  className="shrink-0 text-[11px] font-black leading-none text-rose-500"
                  title="重要任务"
                  aria-label="重要任务"
                >
                  !
                </span>
              )}
              <span className="shrink-0 text-[11px] font-medium tp-muted">
                {typeLabel(n.type)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm tp-text">
                {buildDetail(n, meId, info)}
              </span>
              <span className="shrink-0 text-[11px] tp-muted">{eventLabel(n)}</span>
            </button>
          ))}
          {group.taskId && (
            <button
              type="button"
              onClick={() => onOpenGroup(group)}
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
  const { data: list = [], isLoading: notifLoading } = useNotifications();
  const { data: dueMap, isLoading: dueLoading } = useTaskDueMap();
  const markRead = useMarkNotificationRead();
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
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [olderOpen, setOlderOpen] = useState(false);
  // 每 30 秒推进一次，让"还剩 X / 已逾期 X"随时间变化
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
  // 顶部计数按「卡片」口径：同一任务的多条动态合并成一张卡，只算 1
  const unreadCards = groups.filter((g) => g.hasUnread).length;
  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const convLabels = useMemo(() => {
    if (!profile) return new Map<string, string>();
    return new Map(buildConversations(profile, profiles).map((c) => [c.key, c.label]));
  }, [profile, profiles]);
  const mentionCards = useMemo(
    () =>
      mentions.map((m) => ({
        ...m,
        senderName: profilesById.get(m.sender_id)?.display_name ?? '有人',
        convLabel: convLabels.get(m.conversation_key) ?? '聊天',
        unread: !seen.has(m.id),
      })),
    [mentions, profilesById, convLabels, seen],
  );
  const unreadMentions = mentionCards.filter((m) => m.unread).length;
  const totalUnread = unreadCards + unreadMentions;
  const cutoff = Date.now() - SEVEN_DAYS;
  const active = groups.filter((g) => g.hasUnread || g.lastTs >= cutoff);
  const older = groups.filter((g) => !g.hasUnread && g.lastTs < cutoff);
  const isLoading = notifLoading || dueLoading;

  const handleMarkAll = () => {
    if (unreadCards > 0) markAll.mutate();
    if (mentions.length > 0) markManySeen(mentions.map((m) => m.id));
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
    setNotificationsRead.mutate({
      ids: g.allIds,
      read: !g.hasUnread,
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
      onOpenGroup={openGroup}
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
            {totalUnread > 0 ? `${totalUnread} 条未读` : '没有未读通知'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleMarkAll}
          disabled={totalUnread === 0}
          className="rounded-lg px-3 py-2 text-sm font-medium text-brand hover:bg-brand/5 disabled:opacity-40"
        >
          全部标为已读
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm tp-muted">加载中…</p>
      ) : visible.length === 0 && mentionCards.length === 0 ? (
        <div className="tp-surface rounded-2xl border p-10 text-center tp-muted">
          暂无通知
        </div>
      ) : (
        <div className="space-y-2">
          {mentionCards.length > 0 && (
            <section aria-label="@ 我的消息" className="space-y-2">
              <div className="flex items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold leading-none text-amber-950">
                  <AtSign className="h-3 w-3" />
                  @ 我的消息
                </span>
                <span className="text-[11px] tp-muted">
                  {mentionCards.length} 条
                  {unreadMentions > 0 ? ` · ${unreadMentions} 条未读` : ''}
                </span>
              </div>
              {mentionCards.map((m) => (
                <div
                  key={m.id}
                  data-mention-card={m.id}
                  className={cn(
                    'tp-surface overflow-hidden rounded-2xl border transition-colors',
                    m.unread && 'bg-amber-50 ring-1 ring-amber-400/50 dark:bg-amber-500/10',
                  )}
                >
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => openMention(m.id)}
                      className="min-w-0 flex-1 px-4 py-3 text-left"
                      title="打开聊天并定位到这条消息"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950">
                          <AtSign className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1 truncate font-semibold tp-text">
                          {m.senderName} 在「{m.convLabel}」@ 了你
                        </span>
                        {m.unread && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" title="未读" />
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
                      <div className="mt-1.5 line-clamp-2 break-words pl-8 text-sm tp-muted">
                        {renderMentions(m.content, { meName: profile?.display_name })}
                      </div>
                    </button>
                    <button
                      type="button"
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

          {active.length === 0 ? (
            mentionCards.length === 0 ? (
              <div className="tp-surface rounded-2xl border p-10 text-center tp-muted">
                近期通知都处理完了 ✅
              </div>
            ) : null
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
