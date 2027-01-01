import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { cn } from '../ui/cn';
import { useShowcaseVideoDays } from '../../hooks/queries/useShowcase';
import type { Task } from '../../types/database';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function dayKey(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

/**
 * 任务墙右侧的小日历：显示当前月份，标出今天与有截止任务的日期。
 * 点击日期跳转到日历页对应日期（/calendar?date=YYYY-MM-DD），底部「打开日历」进入日历页。
 */
export function MiniCalendarCard({ tasks }: { tasks: Task[] }) {
  const navigate = useNavigate();
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState<Date>(() => startOfMonth(new Date()));
  // 发布了视频（YouTube / 小视频）的日期，在日期右上角显示星星
  const videoDays = useShowcaseVideoDays();

  // 未完成任务按截止日期打点
  const dueDays = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (!t.due_at || t.status === 'done') continue;
      set.add(dayKey(new Date(t.due_at)));
    }
    return set;
  }, [tasks]);

  // 固定 42 格（6 行），切换月份时卡片高度保持稳定
  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
    const arr = eachDayOfInterval({ start, end });
    while (arr.length < 42) arr.push(addDays(arr[arr.length - 1], 1));
    return arr;
  }, [cursor]);

  const isCurrentMonth = isSameMonth(cursor, today);

  return (
    <section
      aria-label="小日历"
      data-testid="mini-calendar"
      className="tp-surface rounded-2xl border px-3 py-2.5"
    >
      <div className="mb-1 flex items-center gap-1.5">
        <CalendarDays className="h-4 w-4 text-brand" />
        <h2 className="text-sm font-bold text-gray-800 dark:text-gray-100">
          {format(cursor, 'yyyy 年 M 月')}
        </h2>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            aria-label="上个月"
            onClick={() => setCursor((c) => addMonths(c, -1))}
            className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => setCursor(startOfMonth(new Date()))}
              className="rounded-full px-1.5 py-0.5 text-[11px] font-medium text-brand transition-colors hover:bg-brand/10"
            >
              今天
            </button>
          )}
          <button
            type="button"
            aria-label="下个月"
            onClick={() => setCursor((c) => addMonths(c, 1))}
            className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-black/5 hover:text-brand dark:hover:bg-white/10"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 justify-items-center gap-y-0.5">
        {WEEKDAYS.map((w) => (
          <div key={w} className="pb-0.5 text-[10px] font-medium text-gray-400">
            {w}
          </div>
        ))}
        {days.map((d) => {
          const key = dayKey(d);
          const inMonth = isSameMonth(d, cursor);
          const isToday = isSameDay(d, today);
          const hasDue = dueDays.has(key);
          const hasVideo = videoDays.has(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => navigate(`/calendar?date=${key}`)}
              aria-label={`查看 ${key} 的日历`}
              title={
                hasVideo
                  ? `${key} 发布了视频：${(videoDays.get(key) ?? []).map((v) => v.title).join('、')}`
                  : hasDue
                    ? `${key} 有截止任务`
                    : key
              }
              className={cn(
                'relative flex h-5 w-5 items-center justify-center rounded-full text-[11px] transition-colors',
                isToday
                  ? 'bg-brand font-bold text-white shadow-sm hover:bg-brand-deep'
                  : inMonth
                    ? 'text-gray-700 hover:bg-brand/10 hover:text-brand-deep dark:text-gray-200'
                    : 'text-gray-300 hover:bg-black/5 dark:text-gray-600',
              )}
            >
              {d.getDate()}
              {hasDue && (
                <span
                  className={cn(
                    'absolute bottom-0.5 h-1 w-1 rounded-full',
                    isToday ? 'bg-white' : 'bg-brand',
                  )}
                />
              )}
              {hasVideo && (
                <Star
                  data-testid="mini-calendar-video-star"
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 fill-amber-400 text-amber-500"
                  aria-label="当天发布了视频"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-1.5 flex items-center justify-between border-t border-black/5 pt-1.5 text-[11px] dark:border-white/10">
        <span className="inline-flex items-center gap-1 text-gray-400">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand" />
          有截止任务
          <Star className="ml-1 h-2.5 w-2.5 fill-amber-400 text-amber-500" />
          有视频
        </span>
        <button
          type="button"
          onClick={() => navigate('/calendar')}
          className="inline-flex items-center gap-0.5 font-semibold text-brand transition-colors hover:text-brand-deep hover:underline"
        >
          打开日历
          <ChevronRight className="h-3 w-3" />
        </button>
      </div>
    </section>
  );
}
