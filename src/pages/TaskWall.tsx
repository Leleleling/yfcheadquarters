import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { deriveColor, COLOR_ORDER, COLOR_META, type TaskColor } from '../lib/deriveColor';
import { TASK_TYPE_OPTIONS, type Profile, type Reaction, type Task } from '../types/database';
import { TaskCard } from '../components/task/TaskCard';
import { RecentDoneCard } from '../components/task/RecentDoneCard';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { cn } from '../components/ui/cn';

/** 顶部图例用短标签，避免挤占任务墙首屏高度。 */
const LEGEND_LABEL: Record<TaskColor, string> = {
  red: '指派给我',
  blue: '集体任务',
  green: '组内同事',
  gray: '其他组',
};

const RECENT_DONE_DAYS = 7;

export default function TaskWall() {
  const { profile } = useAuth();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  // 通知点击跳转：/?focus=<taskId> → 清除筛选 → 滚动定位 → 高亮 3 秒
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // 跳转到超过 7 天的已完成任务时，临时把它保留在「最近完成」滑动区里
  const [keepDoneId, setKeepDoneId] = useState<string | null>(null);

  const stripRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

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
    setKeepDoneId(target.status === 'done' ? focusId : null);
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const el = document.getElementById(`task-card-${focusId}`);
      if (el) {
        clearInterval(iv);
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        setHighlightId(focusId);
        setTimeout(() => {
          setHighlightId(null);
          setKeepDoneId(null);
        }, 3000);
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
      return data as { task_id: string; user_id: string }[];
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
      arr.push(c.user_id);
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

  const { openTasks, recentDone } = useMemo(() => {
    if (!profile) return { openTasks: [], recentDone: [] };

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
    let recent = allDone.filter(
      (t) => !!t.completed_at && new Date(t.completed_at).getTime() >= cutoff,
    );
    if (recent.length === 0) recent = allDone.slice(0, 6);
    if (keepDoneId && !recent.some((t) => t.id === keepDoneId)) {
      const kept = allDone.find((t) => t.id === keepDoneId);
      if (kept) recent = [kept, ...recent];
    }

    // 任务墙主列表只放未完成任务：关系色（红>蓝>绿>灰）→ 截止日期先后
    const q = search.trim().toLowerCase();
    const open = enriched
      .filter((t) => t.status !== 'done')
      .filter((t) => {
        if (cat !== 'all' && t.category !== cat) return false;
        if (scope === 'mine' && t.target_user_id !== profile.id) return false;
        if (q && !(t.title.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q))) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const colorDiff = colorOf(a) - colorOf(b);
        if (colorDiff !== 0) return colorDiff;
        return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
      });

    return { openTasks: open, recentDone: recent };
  }, [data, profilesById, claimantsByTask, reactionsByTask, profile, cat, search, scope, keepDoneId]);

  const updateArrows = () => {
    const el = stripRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateArrows();
    window.addEventListener('resize', updateArrows);
    return () => window.removeEventListener('resize', updateArrows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentDone.length]);

  const scrollStrip = (dir: -1 | 1) => {
    stripRef.current?.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  if (!profile) return null;

  const hasFilter = !!search || cat !== 'all' || scope !== 'all';
  const emptyAll = openTasks.length === 0 && recentDone.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-5">
      {/* 筛选条：搜索 + 种类 + 两个范围开关 */}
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
          className="inline-flex h-10 items-center rounded-lg border border-black/10 bg-black/[0.03] p-0.5 dark:border-white/10 dark:bg-white/5"
          role="group"
          aria-label="任务范围"
        >
          <button
            type="button"
            onClick={() => setScope('all')}
            aria-pressed={scope === 'all'}
            className={cn(
              'h-9 rounded-md px-3 text-xs font-medium transition-colors',
              scope === 'all'
                ? 'bg-[var(--tp-surface)] text-brand-deep shadow-sm'
                : 'text-gray-500 hover:text-gray-700',
            )}
          >
            全部任务
          </button>
          <button
            type="button"
            onClick={() => setScope('mine')}
            aria-pressed={scope === 'mine'}
            className={cn(
              'h-9 rounded-md px-3 text-xs font-medium transition-colors',
              scope === 'mine'
                ? 'bg-[var(--tp-surface)] text-brand-deep shadow-sm'
                : 'text-gray-500 hover:text-gray-700',
            )}
          >
            我的任务
          </button>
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
        <Button onClick={() => setCreateOpen(true)} size="sm" className="ml-auto h-10 shrink-0">
          <Plus className="h-4 w-4" />
          新建任务
        </Button>
      </div>

      {/* 颜色图例：压缩成一行，不抢首屏 */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
        <span className="font-medium text-gray-600">颜色说明：</span>
        {(['red', 'blue', 'green', 'gray'] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${COLOR_META[c].bar}`} />
            {LEGEND_LABEL[c]}
          </span>
        ))}
        <span className="ml-auto inline-flex items-center gap-1 text-emerald-700/80">
          <CheckCircle2 className="h-3 w-3" />
          已完成任务在顶部「最近完成」里鼓励
        </span>
      </div>

      {isLoading ? (
        <div className="py-20 text-center text-gray-400">加载中…</div>
      ) : emptyAll ? (
        <div className="py-20 text-center text-gray-400">暂无任务</div>
      ) : (
        <div>
          {/* 最近完成：横向滑动，独立于下面的任务列表 */}
          {recentDone.length > 0 && (
            <section aria-label="最近完成" className="mb-6">
              <div className="mb-2 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/20">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  最近完成
                </span>
                <span className="text-xs text-gray-500">
                  {recentDone.length} 个 · 给队友点个鼓励
                </span>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollStrip(-1)}
                    disabled={!canLeft}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-[var(--tp-surface)] text-gray-500 transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-30"
                    aria-label="向左滑动最近完成"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollStrip(1)}
                    disabled={!canRight}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-[var(--tp-surface)] text-gray-500 transition-colors hover:bg-black/5 hover:text-brand disabled:opacity-30"
                    aria-label="向右滑动最近完成"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div
                ref={stripRef}
                onScroll={updateArrows}
                className="tp-hscroll flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1"
              >
                {recentDone.map((task) => (
                  <RecentDoneCard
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

          {/* 待办任务：只放未完成任务，紧凑网格 */}
          <section aria-label="待办任务">
            <div className="mb-2.5 flex items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-800">待办任务</h2>
              <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-gray-500">
                {openTasks.length}
              </span>
              {scope === 'mine' && (
                <span className="text-[11px] text-gray-400">只看指派给我的</span>
              )}
            </div>
            {openTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-black/10 py-12 text-center text-sm text-gray-400">
                暂无待办任务
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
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
        </div>
      )}

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
