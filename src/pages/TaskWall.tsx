import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  LockOpen,
  Plus,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useLockedTasks } from '../lib/lockedTasks';
import { useAuth } from '../context/AuthContext';
import { deriveColor, COLOR_ORDER, COLOR_META, type TaskColor } from '../lib/deriveColor';
import { TASK_TYPE_OPTIONS, type Profile, type Reaction, type Task } from '../types/database';
import { TaskCard } from '../components/task/TaskCard';
import { RecentDoneCard } from '../components/task/RecentDoneCard';
import { IdeaStripCard } from '../components/ideas/IdeaStripCard';
import { ShowcaseWall } from '../components/showcase/ShowcaseWall';
import { MiniCalendarCard } from '../components/task/MiniCalendarCard';
import { CheckinCard } from '../components/points/CheckinCard';
import { useIdeas } from '../hooks/queries/useIdeas';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { TimeStatusPicker } from '../components/task/TimeStatusPicker';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { cn } from '../components/ui/cn';

/** 顶部图例用短标签，避免挤占任务墙首屏高度；蓝色任务在卡片上会写明「全员任务」或「某组全组任务」。 */
const LEGEND_LABEL: Record<TaskColor, string> = {
  red: '指派给我',
  blue: '全员 / 全组',
  green: '组内同事',
  gray: '其他组',
};

const RECENT_DONE_DAYS = 7;

type Scope = 'all' | 'mine' | 'self' | 'group' | 'overdue';

const SCOPE_OPTIONS: { value: Scope; label: string }[] = [
  { value: 'all', label: '全部任务' },
  { value: 'mine', label: '我的任务' },
  { value: 'self', label: '我的自建' },
  { value: 'group', label: '本组任务' },
  { value: 'overdue', label: '已逾期' },
];

const SCOPE_HINT: Record<Scope, string> = {
  all: '',
  mine: '只看指派给我的',
  self: '只看我自己创建并负责的',
  group: '本组任务（含全员）',
  overdue: '只看已过截止时间的',
};

export default function TaskWall() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { ids: lockedIds, clearAll: clearAllLocks } = useLockedTasks(profile?.id);
  const { data: ideas = [] } = useIdeas();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [scope, setScope] = useState<Scope>('all');
  const [createOpen, setCreateOpen] = useState(false);

  // 通知点击跳转：/?focus=<taskId> → 清除筛选 → 滚动定位 → 高亮 3 秒
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // 「最近完成」里已读/叉掉的卡片 id（按用户存在本机，不影响任务本身）
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const stripRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const ideaStripRef = useRef<HTMLDivElement>(null);
  const [ideaCanLeft, setIdeaCanLeft] = useState(false);
  const [ideaCanRight, setIdeaCanRight] = useState(false);

  useEffect(() => {
    if (!profile) return;
    try {
      const raw = localStorage.getItem(`yfc-recent-done-read-${profile.id}`);
      const arr = raw ? JSON.parse(raw) : [];
      setDismissedIds(
        new Set(
          Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [],
        ),
      );
    } catch {
      setDismissedIds(new Set());
    }
  }, [profile]);

  const { data, isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tasks').select('*').order('due_at', { ascending: true });
      if (error) throw error;
      return data as Task[];
    },
  });

  useEffect(() => {
    if (!focusId || !data) return;
    const target = data.find((t) => t.id === focusId);
    if (!target) {
      // 任务已被删除：清掉参数，避免一直等待
      const next = new URLSearchParams(searchParams);
      next.delete('focus');
      setSearchParams(next, { replace: true });
      return;
    }
    setSearch('');
    setCat('all');
    setScope('all');
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      // 已完成任务优先定位到顶部「最近完成」，否则定位到下方「所有已完成的任务」或待办列表
      const el =
        document.getElementById(`recent-task-${focusId}`) ??
        document.getElementById(`task-card-${focusId}`);
      if (el) {
        clearInterval(iv);
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        setHighlightId(focusId);
        setTimeout(() => setHighlightId(null), 3000);
        const next = new URLSearchParams(searchParams);
        next.delete('focus');
        setSearchParams(next, { replace: true });
      } else if (tries > 40) {
        clearInterval(iv);
      }
    }, 100);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, data]);

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  const { data: claimants = [] } = useQuery({
    queryKey: ['task_claimants'],
    queryFn: async () => {
      const { data, error } = await supabase.from('task_claimants').select('*');
      if (error) throw error;
      return data as { task_id: string; profile_id: string }[];
    },
  });

  const { data: reactions = [] } = useQuery({
    queryKey: ['reactions'],
    queryFn: async () => {
      const { data, error } = await supabase.from('reactions').select('*');
      if (error) throw error;
      return data as Reaction[];
    },
  });

  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const claimantsByTask = useMemo(() => {
    const m = new Map<string, string[]>();
    claimants.forEach((c) => {
      const arr = m.get(c.task_id) ?? [];
      arr.push(c.profile_id);
      m.set(c.task_id, arr);
    });
    return m;
  }, [claimants]);
  const reactionsByTask = useMemo(() => {
    const m = new Map<string, Reaction[]>();
    reactions.forEach((r) => {
      const arr = m.get(r.task_id) ?? [];
      arr.push(r);
      m.set(r.task_id, arr);
    });
    return m;
  }, [reactions]);

  const { openTasks, recentDone, allDoneTasks, scopeCounts } = useMemo(() => {
    const emptyCounts: Record<Scope, number> = { all: 0, mine: 0, self: 0, group: 0, overdue: 0 };
    if (!profile) {
      return { openTasks: [], recentDone: [], allDoneTasks: [], scopeCounts: emptyCounts };
    }

    const enriched = (data ?? []).map((t) => {
      const claimantIds = claimantsByTask.get(t.id) ?? [];
      const claimants = claimantIds
        .map((id) => profilesById.get(id))
        .filter((p): p is Profile => !!p);
      return {
        ...t,
        claimantIds,
        claimants,
        targetUser: t.target_user_id ? (profilesById.get(t.target_user_id) ?? null) : null,
        creatorUser: t.created_by ? (profilesById.get(t.created_by) ?? null) : null,
        reactions: reactionsByTask.get(t.id) ?? [],
      };
    });

    const colorOf = (t: (typeof enriched)[number]) =>
      COLOR_ORDER[
        deriveColor({
          targetUserId: t.target_user_id,
          targetGroupId: t.target_group_id,
          targetUserGroupId: t.targetUser?.group_id ?? null,
          meId: profile.id,
          myGroupId: profile.group_id,
        })
      ];

    // 最近完成：独立于任务墙列表，不受搜索/种类/范围筛选影响；按完成时间倒序
    const allDone = enriched
      .filter((t) => t.status === 'done')
      .sort((a, b) => {
        const ta = a.completed_at ? new Date(a.completed_at).getTime() : 0;
        const tb = b.completed_at ? new Date(b.completed_at).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return new Date(b.due_at).getTime() - new Date(a.due_at).getTime();
      });
    const cutoff = Date.now() - RECENT_DONE_DAYS * 86_400_000;
    const notDismissed = allDone.filter((t) => !dismissedIds.has(t.id));
    let recent = notDismissed.filter(
      (t) => !!t.completed_at && new Date(t.completed_at).getTime() >= cutoff,
    );
    if (recent.length === 0) recent = notDismissed.slice(0, 6);

    // 任务墙主列表只放未完成任务：先按种类/搜索筛，再按范围开关筛
    const q = search.trim().toLowerCase();
    const baseOpen = enriched
      .filter((t) => t.status !== 'done')
      .filter((t) => {
        if (cat !== 'all' && t.category !== cat) return false;
        if (q && !(t.title.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q))) {
          return false;
        }
        return true;
      });

    const isMine = (t: (typeof baseOpen)[number]) => t.target_user_id === profile.id;
    const isSelf = (t: (typeof baseOpen)[number]) =>
      t.created_by === profile.id && t.target_user_id === profile.id;
    const isGroupRelated = (t: (typeof baseOpen)[number]) => {
      const mine = isMine(t);
      const myGroup = !!profile.group_id && t.target_group_id === profile.group_id;
      const allHands = !t.target_user_id && !t.target_group_id;
      return mine || myGroup || allHands;
    };
    const now = Date.now();
    const isOverdue = (t: (typeof baseOpen)[number]) =>
      t.due_at ? new Date(t.due_at).getTime() < now : false;

    // 每个开关上显示当前种类/搜索条件下各范围的任务数
    const counts: Record<Scope, number> = {
      all: baseOpen.length,
      mine: baseOpen.filter(isMine).length,
      self: baseOpen.filter(isSelf).length,
      group: baseOpen.filter(isGroupRelated).length,
      overdue: baseOpen.filter(isOverdue).length,
    };

    const open = baseOpen
      .filter((t) => {
        if (scope === 'mine') return isMine(t);
        if (scope === 'self') return isSelf(t);
        if (scope === 'group') return isGroupRelated(t);
        if (scope === 'overdue') return isOverdue(t);
        return true;
      })
      .sort((a, b) => {
        const colorDiff = colorOf(a) - colorOf(b);
        if (colorDiff !== 0) return colorDiff;
        // 同色任务里「重要」优先置顶，让感叹号任务更显眼
        const impDiff = Number(!!b.is_important) - Number(!!a.is_important);
        if (impDiff !== 0) return impDiff;
        return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
      });

    return { openTasks: open, recentDone: recent, allDoneTasks: allDone, scopeCounts: counts };
  }, [data, profilesById, claimantsByTask, reactionsByTask, profile, cat, search, scope, dismissedIds]);

  const updateArrows = () => {
    const el = stripRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };
  const updateIdeaArrows = () => {
    const el = ideaStripRef.current;
    if (!el) return;
    setIdeaCanLeft(el.scrollLeft > 4);
    setIdeaCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateArrows();
    updateIdeaArrows();
    window.addEventListener('resize', updateArrows);
    window.addEventListener('resize', updateIdeaArrows);
    return () => {
      window.removeEventListener('resize', updateArrows);
      window.removeEventListener('resize', updateIdeaArrows);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentDone.length, ideas.length]);

  const scrollStrip = (dir: -1 | 1) => {
    stripRef.current?.scrollBy({ left: dir * 228, behavior: 'smooth' });
  };
  const scrollIdeaStrip = (dir: -1 | 1) => {
    ideaStripRef.current?.scrollBy({ left: dir * 228, behavior: 'smooth' });
  };

  const persistDismissed = (next: Set<string>) => {
    if (!profile) return;
    try {
      localStorage.setItem(`yfc-recent-done-read-${profile.id}`, JSON.stringify([...next]));
    } catch {
      /* 本机存储不可用时仅本次会话生效 */
    }
  };

  const dismissRecent = (id: string) => {
    if (dismissedIds.has(id)) return;
    const next = new Set(dismissedIds);
    next.add(id);
    setDismissedIds(next);
    persistDismissed(next);
  };

  const dismissAllRecent = () => {
    const next = new Set(dismissedIds);
    recentDone.forEach((t) => next.add(t.id));
    setDismissedIds(next);
    persistDismissed(next);
  };

  if (!profile) return null;

  const hasFilter = !!search || cat !== 'all' || scope !== 'all';
  const emptyAll = openTasks.length === 0 && allDoneTasks.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-5">
      {/* 团队作品墙：任务墙最上方的大图展示区（全员可见，组长/管理员可添加，仅管理员可删除） */}
      {/* 顶部两栏：左侧约 2/3 团队作品墙，右侧约 1/3 小日历 + 每日打卡积分预留位 */}
      <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ShowcaseWall />
        </div>
        <aside aria-label="日历与打卡" className="flex min-w-0 flex-col gap-3">
          <MiniCalendarCard tasks={data ?? []} />
          <CheckinCard />
        </aside>
      </div>

      {/* 我的时间状态：紧跟顶部两栏正下方 */}
      <TimeStatusPicker className="mb-2.5" />

      {/* 最近完成 + 想法箱：时间状态下方并排两条横滑紧凑条，不占首屏高度 */}
      <div className="mb-2.5 flex flex-col gap-3 lg:flex-row">
          {!isLoading && recentDone.length > 0 && (
            <section aria-label="最近完成" className="min-w-0 flex-1">
              <div className="mb-1 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  最近完成
                </span>
                <span className="text-[11px] text-gray-400">
                  {recentDone.length} 个 · 点个表情鼓励队友
                </span>
                <button
                  type="button"
                  onClick={dismissAllRecent}
                  className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium text-gray-500 transition-colors hover:bg-emerald-500/10 hover:text-emerald-700"
                  title="把这些卡片全部标为已读，从最近完成中移出"
                >
                  <CheckCheck className="h-3 w-3" />
                  全部已读
                </button>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollStrip(-1)}
                    disabled={!canLeft}
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-black/10 bg-[var(--tp-surface)] text-gray-500 transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-30"
                    aria-label="向左滑动最近完成"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollStrip(1)}
                    disabled={!canRight}
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-black/10 bg-[var(--tp-surface)] text-gray-500 transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-30"
                    aria-label="向右滑动最近完成"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div
                ref={stripRef}
                onScroll={updateArrows}
                className="tp-hscroll flex snap-x snap-mandatory gap-2 overflow-x-auto pb-0.5"
              >
                {recentDone.map((task) => (
                  <RecentDoneCard
                    key={task.id}
                    task={task}
                    me={profile}
                    highlight={highlightId === task.id}
                    profilesById={profilesById}
                    onDismiss={dismissRecent}
                  />
                ))}
              </div>
            </section>
          )}

          <section aria-label="想法箱" className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                <Lightbulb className="h-3 w-3" />
                想法箱
              </span>
              <span className="text-[11px] text-gray-400">
                {ideas.length} 条 · 点开看详情
              </span>
              <button
                type="button"
                onClick={() => navigate('/ideas')}
                className="inline-flex h-6 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-medium text-violet-600 transition-colors hover:bg-violet-500/10 dark:text-violet-300"
                title="进入想法箱发帖与筛选"
              >
                进入想法箱 →
              </button>
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollIdeaStrip(-1)}
                  disabled={!ideaCanLeft}
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-black/10 bg-[var(--tp-surface)] text-gray-500 transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-30"
                  aria-label="向左滑动想法箱"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollIdeaStrip(1)}
                  disabled={!ideaCanRight}
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-black/10 bg-[var(--tp-surface)] text-gray-500 transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-30"
                  aria-label="向右滑动想法箱"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div
              ref={ideaStripRef}
              onScroll={updateIdeaArrows}
              className="tp-hscroll flex snap-x snap-mandatory gap-2 overflow-x-auto pb-0.5"
            >
              {ideas.length > 0 ? (
                ideas.slice(0, 12).map((idea) => (
                  <IdeaStripCard key={idea.id} idea={idea} me={profile} />
                ))
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/ideas')}
                  className="flex h-[92px] w-[220px] shrink-0 snap-start flex-col items-center justify-center rounded-xl border border-dashed border-violet-500/30 bg-violet-500/[0.03] text-xs text-violet-700 transition-colors hover:bg-violet-500/[0.08] dark:text-violet-300"
                >
                  <Lightbulb className="mb-1 h-4 w-4" />
                  还没有想法，写下第一条 →
                </button>
              )}
            </div>
          </section>
        </div>

      {/* 筛选条：搜索 + 种类 + 多个范围开关 */}
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索任务标题或备注…"
          className="h-10 w-full sm:w-[220px]"
        />
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="tp-surface tp-border h-10 rounded-lg border px-2.5 text-sm"
          aria-label="任务种类"
        >
          <option value="all">全部种类</option>
          {TASK_TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <div
          className="flex min-h-10 flex-wrap items-center gap-0.5 rounded-lg border border-black/10 bg-black/[0.03] p-0.5 dark:border-white/10 dark:bg-white/5"
          role="group"
          aria-label="任务范围"
        >
          {SCOPE_OPTIONS.map((opt) => {
            const active = scope === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setScope(opt.value)}
                aria-pressed={active}
                className={cn(
                  'inline-flex h-9 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors',
                  active
                    ? 'bg-[var(--tp-surface)] text-brand-deep shadow-sm'
                    : 'text-gray-500 hover:text-gray-700',
                )}
              >
                {opt.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none',
                    active ? 'bg-brand-soft text-brand-deep' : 'text-gray-400',
                  )}
                >
                  {scopeCounts[opt.value]}
                </span>
              </button>
            );
          })}
        </div>
        {hasFilter && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('');
              setCat('all');
              setScope('all');
            }}
          >
            清除筛选
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {lockedIds.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={clearAllLocks}
              className="h-10"
              title="解除所有卡片的锁定展开"
            >
              <LockOpen className="h-3.5 w-3.5" />
              移除所有锁定（{lockedIds.size}）
            </Button>
          )}
          <Button onClick={() => setCreateOpen(true)} size="sm" className="h-10 shrink-0">
            <Plus className="h-4 w-4" />
            新建任务
          </Button>
        </div>
      </div>

      {/* 颜色图例：压缩成一行，不抢首屏 */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
        <span className="text-gray-400">颜色说明：</span>
        {(['red', 'blue', 'green', 'gray'] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${COLOR_META[c].bar}`} />
            {LEGEND_LABEL[c]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5" title="重要任务：红色感叹号标记并置顶显示，通知高亮强调">
          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black leading-none text-white">
            !
          </span>
          重要（置顶 + 通知高亮）
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-gray-400">
          <CheckCircle2 className="h-3 w-3" />
          已完成：顶部最近完成可鼓励/已读，底部可查看全部
        </span>
      </div>

      {isLoading ? (
        <div className="py-20 text-center text-gray-400">加载中…</div>
      ) : emptyAll ? (
        <div className="py-20 text-center text-gray-400">暂无任务</div>
      ) : (
        <div>
          {/* 待办任务：只放未完成任务，紧凑网格 */}
          <section aria-label="待办任务">
            <div className="mb-2.5 flex items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-800">待办任务</h2>
              <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-gray-500">
                {openTasks.length}
              </span>
              {scope !== 'all' && (
                <span className="text-[11px] text-gray-400">{SCOPE_HINT[scope]}</span>
              )}
              <span className="ml-auto text-[11px] text-gray-400">悬停卡片展开详情</span>
            </div>
            {openTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-black/10 py-12 text-center text-sm text-gray-400">
                {scope === 'overdue'
                  ? '太棒了，没有逾期任务'
                  : scope === 'all'
                    ? '暂无待办任务'
                    : '当前筛选下暂无任务'}
              </div>
            ) : (
              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {openTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    me={profile}
                    highlight={highlightId === task.id}
                    profilesById={profilesById}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 所有已完成的任务：完整列表放在页面底部，悬停卡片展开详情 */}
          {allDoneTasks.length > 0 && (
            <section aria-label="所有已完成的任务" className="mt-8">
              <div className="mb-2.5 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-800">所有已完成的任务</h2>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  {allDoneTasks.length}
                </span>
                <span className="text-[11px] text-gray-400">按完成时间倒序 · 悬停卡片展开详情</span>
              </div>
              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {allDoneTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    me={profile}
                    highlight={highlightId === task.id}
                    profilesById={profilesById}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
