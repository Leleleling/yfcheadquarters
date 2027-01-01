import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Plus, Star, X } from 'lucide-react';
import { COLOR_META, deriveColor } from '../lib/deriveColor';
import { formatDateTime } from '../lib/format';
import { useCalendarTasks } from '../hooks/useCalendarTasks';
import { useShowcaseVideoDays } from '../hooks/queries/useShowcase';
import { useAuth } from '../context/AuthContext';
import { TaskCard } from '../components/task/TaskCard';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { TimeStatusPicker } from '../components/task/TimeStatusPicker';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { cn } from '../components/ui/cn';
import { TASK_TYPE_OPTIONS, type TaskWithRelations } from '../types/database';

type View = 'month' | 'week' | 'day';

const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];
const VIEW_LABELS: Record<View, string> = { month: '月', week: '周', day: '日' };

function dayKey(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

/** 日历格里的紧凑任务条：颜色点 + 时间 + 标题，点击打开详情抽屉。 */
function TaskChip({
  task,
  meId,
  myGroupId,
  onOpen,
}: {
  task: TaskWithRelations;
  meId: string;
  myGroupId: string | null;
  onOpen: (id: string) => void;
}) {
  const color = deriveColor({
    targetUserId: task.target_user_id,
    targetGroupId: task.target_group_id,
    targetUserGroupId: task.targetUser?.group_id ?? null,
    meId,
    myGroupId,
  });
  const done = task.status === 'done';
  const important = !!task.is_important && !done;
  const overdue = !done && new Date(task.due_at).getTime() < Date.now();
  return (
    <button
      type="button"
      onClick={() => onOpen(task.id)}
      title={`${important ? '【重要】' : ''}${done ? '✓ 已完成 · ' : ''}${task.title} · 截止 ${formatDateTime(task.due_at)}`}
      className={cn(
        'flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[11px] leading-tight hover:brightness-95',
        // 已完成统一用绿色系，与「其他组的任务」的灰色系区分开
        done ? 'bg-emerald-500/10 text-emerald-800' : COLOR_META[color].soft,
        important && 'ring-1 ring-rose-400/70',
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 shrink-0 rounded-full',
          done ? 'bg-emerald-500' : COLOR_META[color].bar,
        )}
      />
      {important && (
        <span
          data-testid="calendar-important-mark"
          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-rose-500 text-[9px] font-black leading-none text-white"
          title="重要任务"
          aria-label="重要任务"
        >
          !
        </span>
      )}
      <span className="shrink-0 tabular-nums opacity-60">{format(new Date(task.due_at), 'HH:mm')}</span>
      <span
        className={cn(
          'min-w-0 flex-1 truncate font-medium',
          done && 'line-through opacity-75',
          overdue && 'font-semibold text-[#B2413A]',
        )}
      >
        {task.title}
      </span>
      {overdue && <span className="shrink-0 font-bold text-red-500">!</span>}
    </button>
  );
}

export default function Calendar() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus');

  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [scope, setScope] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [createDueAt, setCreateDueAt] = useState<string | null>(null);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const { tasks, isLoading, profilesById } = useCalendarTasks({
    search,
    cat,
    scope,
    // 通知跳转 / 抽屉里的任务即使已完成超 5 天、或不符合当前筛选，也要保留显示
    keepId: focusId ?? drawerId,
  });
  // 发布了视频（YouTube / 小视频）的日期 → 当天视频列表，用于日期星星标记
  const videoDays = useShowcaseVideoDays();

  const byDay = useMemo(() => {
    const m = new Map<string, TaskWithRelations[]>();
    for (const t of tasks) {
      const key = dayKey(new Date(t.due_at));
      const arr = m.get(key) ?? [];
      arr.push(t);
      m.set(key, arr);
    }
    return m;
  }, [tasks]);

  // 通知 / 任务墙跳转：/calendar?focus=<id> → 定位到该任务所在日期 → 打开详情
  useEffect(() => {
    if (!focusId) return;
    const task = tasks.find((t) => t.id === focusId);
    if (!task) return;
    setSearch('');
    setCat('all');
    setScope('all');
    setCursor(new Date(task.due_at));
    setView('day');
    setDrawerId(focusId);
    setHighlightId(focusId);
    const timer = setTimeout(() => setHighlightId(null), 3000);
    const next = new URLSearchParams(searchParams);
    next.delete('focus');
    setSearchParams(next, { replace: true });
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, tasks]);

  // 小日历跳转：/calendar?date=YYYY-MM-DD → 切换到该日期的日视图
  const dateParam = searchParams.get('date');
  useEffect(() => {
    if (!dateParam) return;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateParam);
    if (!m) return;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(d.getTime())) return;
    setCursor(d);
    setView('day');
    const next = new URLSearchParams(searchParams);
    next.delete('date');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateParam]);

  const drawerTask = drawerId ? tasks.find((t) => t.id === drawerId) ?? null : null;
  // 任务被删除 / 被筛选掉后自动收起抽屉
  useEffect(() => {
    if (drawerId && !drawerTask) setDrawerId(null);
  }, [drawerId, drawerTask]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start, end });
    while (days.length < 42) days.push(addDays(days[days.length - 1], 1));
    return days;
  }, [cursor]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(cursor, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [cursor]);

  const title = useMemo(() => {
    if (view === 'month') return format(cursor, 'yyyy 年 M 月');
    if (view === 'week') {
      return `${format(weekDays[0], 'M月d日')} – ${format(weekDays[6], 'M月d日')}`;
    }
    return format(cursor, 'yyyy 年 M 月 d 日 EEEE', { locale: zhCN });
  }, [view, cursor, weekDays]);

  function shift(dir: number) {
    setCursor((c) =>
      view === 'month' ? addMonths(c, dir) : addDays(c, dir * (view === 'week' ? 7 : 1)),
    );
  }

  function openCreateAt(d?: Date) {
    if (d) {
      const withTime = new Date(d);
      withTime.setHours(18, 0, 0, 0);
      setCreateDueAt(withTime.toISOString());
    } else {
      setCreateDueAt(null);
    }
    setCreateOpen(true);
  }

  function selectDay(d: Date) {
    setCursor(d);
    setView('day');
  }

  if (!profile) return null;

  const chipProps = {
    meId: profile.id,
    myGroupId: profile.group_id,
    onOpen: setDrawerId,
  };
  const videosToday = videoDays.get(dayKey(cursor)) ?? [];

  const renderChips = (list: TaskWithRelations[], day: Date, limit?: number) => {
    const shown = limit ? list.slice(0, limit) : list;
    return (
      <>
        {shown.map((t) => (
          <TaskChip key={t.id} task={t} {...chipProps} />
        ))}
        {limit && list.length > limit && (
          <button
            type="button"
            onClick={() => selectDay(day)}
            className="w-full px-1 text-left text-[11px] font-medium text-brand hover:underline"
          >
            还有 {list.length - limit} 条
          </button>
        )}
      </>
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <TimeStatusPicker className="mb-3" />

      {/* 颜色说明：与任务墙同一套派生规则 */}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="font-medium text-gray-600">颜色说明：</span>
        {(['red', 'blue', 'green', 'gray'] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${COLOR_META[c].bar}`} />
            {COLOR_META[c].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black leading-none text-white">
            !
          </span>
          重要任务
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700">
            ✓ 已完成
          </span>
          已完成（同一天内排在下方）
        </span>
      </div>

      {/* 期间导航 + 视图切换 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => shift(-1)} aria-label="上一期间">
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCursor(new Date())}>
            今天
          </Button>
          <Button variant="outline" size="icon" onClick={() => shift(1)} aria-label="下一期间">
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
        <h2 className="min-w-[9rem] flex-1 text-lg font-bold text-gray-800">{title}</h2>
        <div className="flex items-center gap-1 rounded-lg bg-black/5 p-1">
          {(['month', 'week', 'day'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                view === v ? 'bg-[var(--tp-surface)] text-brand shadow-sm' : 'text-gray-500 hover:text-brand',
              )}
            >
              {VIEW_LABELS[v]}视图
            </button>
          ))}
        </div>
      </div>

      {/* 筛选条：与任务墙一致 */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索任务标题或备注…"
          className="sm:max-w-xs"
        />
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="tp-surface tp-border h-11 rounded-lg border px-3 text-sm"
        >
          <option value="all">全部种类</option>
          {TASK_TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="tp-surface tp-border h-11 rounded-lg border px-3 text-sm"
        >
          <option value="all">任务分类：全部</option>
          <option value="mine">我的任务</option>
          <option value="self">我的自建任务</option>
          <option value="group">本组任务（含全员）</option>
          <option value="open">未完成的全部</option>
          <option value="done">已完成的全部</option>
        </select>
        {(search || cat !== 'all' || scope !== 'all') && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch('');
              setCat('all');
              setScope('all');
            }}
          >
            清除筛选
          </Button>
        )}
        <Button onClick={() => openCreateAt(view === 'day' ? cursor : undefined)} className="sm:ml-auto shrink-0">
          <Plus className="h-5 w-5" />
          新建任务
        </Button>
      </div>

      {isLoading ? (
        <div className="py-20 text-center text-gray-400">加载中…</div>
      ) : view === 'month' ? (
        <div className="tp-surface tp-border overflow-hidden rounded-xl border bg-[var(--tp-surface)]">
          <div className="grid grid-cols-7 border-b tp-border bg-black/[0.02]">
            {WEEK_LABELS.map((w) => (
              <div key={w} className="px-2 py-2 text-center text-xs font-medium text-gray-500">
                周{w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthDays.map((d) => {
              const key = dayKey(d);
              const inMonth = isSameMonth(d, cursor);
              const list = byDay.get(key) ?? [];
              const videos = videoDays.get(key) ?? [];
              return (
                <div
                  key={key}
                  data-date={key}
                  className={cn(
                    'flex min-h-[104px] flex-col border-b border-r tp-border p-1.5',
                    !inMonth && 'bg-black/[0.02]',
                    inMonth && (d.getDay() === 0 || d.getDay() === 6) && 'bg-black/[0.015]',
                    isToday(d) && 'bg-brand-soft/70',
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => selectDay(d)}
                        className={cn(
                          'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold hover:bg-black/5',
                          isToday(d) ? 'bg-brand text-white' : inMonth ? 'text-gray-700' : 'text-gray-300',
                        )}
                        title="查看这一天"
                      >
                        {format(d, 'd')}
                      </button>
                      {videos.length > 0 && (
                        <button
                          type="button"
                          onClick={() => selectDay(d)}
                          data-testid="calendar-video-star"
                          data-date={key}
                          aria-label={`${key} 发布了 ${videos.length} 个视频`}
                          title={`当天发布了视频：${videos.map((v) => v.title).join('、')}`}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-amber-500 transition-colors hover:bg-amber-500/15"
                        >
                          <Star className="h-3.5 w-3.5 fill-current" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateAt(d)}
                      className="flex h-5 w-5 items-center justify-center rounded text-gray-300 hover:bg-black/5 hover:text-brand"
                      aria-label="在这天新建任务"
                      title="在这天新建任务"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 space-y-0.5">{renderChips(list, d, 3)}</div>
                </div>
              );
            })}
          </div>
        </div>
      ) : view === 'week' ? (
        <div className="tp-surface tp-border overflow-hidden rounded-xl border bg-[var(--tp-surface)]">
          <div className="grid grid-cols-7 border-b tp-border">
            {weekDays.map((d) => (
              <button
                key={dayKey(d)}
                type="button"
                onClick={() => selectDay(d)}
                className={cn(
                  'border-r tp-border px-2 py-2 text-center text-xs hover:bg-black/5',
                  isToday(d) && 'bg-brand-soft/40',
                )}
              >
                <div className="text-gray-500">周{WEEK_LABELS[(d.getDay() + 6) % 7]}</div>
                <div
                  className={cn(
                    'mt-0.5 flex items-center justify-center gap-1 text-base font-semibold',
                    isToday(d) ? 'text-brand' : 'text-gray-700',
                  )}
                >
                  {format(d, 'M/d')}
                  {videoDays.has(dayKey(d)) && (
                    <Star
                      data-testid="calendar-video-star-week"
                      className="h-3.5 w-3.5 fill-amber-400 text-amber-500"
                      aria-label="当天发布了视频"
                    />
                  )}
                </div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {weekDays.map((d) => (
              <div
                key={dayKey(d)}
                className={cn(
                  'min-h-[380px] space-y-0.5 border-r tp-border p-1.5',
                  isToday(d) && 'bg-brand-soft/30',
                )}
              >
                {renderChips(byDay.get(dayKey(d)) ?? [], d)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>
          {videosToday.length > 0 && (
            <div
              data-testid="calendar-video-banner"
              className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200"
            >
              <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
              <span className="font-semibold">当天发布了 {videosToday.length} 个视频</span>
              {videosToday.map((v) => (
                <span
                  key={v.id}
                  className="max-w-full truncate rounded-full bg-white/70 px-2 py-0.5 font-medium text-amber-900 dark:bg-white/10 dark:text-amber-100"
                  title={v.title}
                >
                  {v.title}
                </span>
              ))}
            </div>
          )}
          <div className="mb-3 flex items-center gap-2 text-sm text-gray-500">
            <span>
              {format(cursor, 'M月d日')} 共 {(byDay.get(dayKey(cursor)) ?? []).length} 个任务
            </span>
            <button
              type="button"
              onClick={() => openCreateAt(cursor)}
              className="font-medium text-brand hover:underline"
            >
              + 在这天新建
            </button>
          </div>
          {(byDay.get(dayKey(cursor)) ?? []).length === 0 ? (
            <div className="tp-surface rounded-2xl border p-10 text-center text-gray-400">
              这一天暂无任务
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(byDay.get(dayKey(cursor)) ?? []).map((task) => (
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
        </div>
      )}

      {/* 任务详情抽屉：直接复用完整 TaskCard，任务台的操作（完成/延期/改截止/编辑/删除/表情/置顶）都可用 */}
      {drawerTask && (
        <>
          <div className="fixed inset-0 z-30 bg-black/40" onClick={() => setDrawerId(null)} />
          <aside className="fixed right-0 top-0 z-40 flex h-full w-full max-w-md flex-col overflow-y-auto bg-[var(--tp-bg)] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-gray-800">任务详情</h3>
              <button
                type="button"
                onClick={() => setDrawerId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-black/5 hover:text-brand"
                aria-label="关闭详情"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <TaskCard
              key={drawerTask.id}
              task={drawerTask}
              me={profile}
              highlight={highlightId === drawerTask.id}
              profilesById={profilesById}
              defaultExpanded
            />
            <button
              type="button"
              onClick={() => navigate(`/?focus=${drawerTask.id}`)}
              className="mt-3 shrink-0 text-sm font-medium text-brand hover:underline"
            >
              在任务墙中查看 →
            </button>
          </aside>
        </>
      )}

      <TaskCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        defaultDueAt={createDueAt}
      />
    </div>
  );
}
