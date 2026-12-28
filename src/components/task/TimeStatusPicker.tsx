import { Clock3 } from 'lucide-react';
import { TIME_STATUS_COLOR, TIME_STATUS_OPTIONS } from '../../types/database';
import { useTimeStatus } from '../../hooks/useTimeStatus';
import { cn } from '../ui/cn';

/** 任务墙 / 日历共用的醒目时间状态选择器：一键切换并写入 profiles.time_status。 */
export function TimeStatusPicker({ className }: { className?: string }) {
  const { status, saving, setTimeStatus } = useTimeStatus();

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-black/[0.07] bg-[var(--tp-surface)] px-3 py-2 shadow-sm dark:border-white/10',
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
        <Clock3 className="h-4 w-4 text-brand" />
        我的时间状态
      </span>
      <div role="group" aria-label="我的时间状态" className="flex flex-wrap items-center gap-1.5">
        {TIME_STATUS_OPTIONS.map((s) => {
          const active = status === s;
          const color = TIME_STATUS_COLOR[s];
          return (
            <button
              key={s}
              type="button"
              disabled={saving}
              aria-pressed={active}
              onClick={() => void setTimeStatus(s)}
              style={active ? { backgroundColor: color, color: '#fff' } : undefined}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-all disabled:opacity-60',
                active
                  ? 'shadow-sm ring-2 ring-black/10 ring-offset-1 dark:ring-white/20'
                  : 'bg-black/[0.04] text-gray-600 hover:bg-black/[0.08] dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/10',
              )}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: active ? '#fff' : color }}
              />
              {s}
            </button>
          );
        })}
      </div>
      <span className="ml-auto text-[11px] text-gray-400">
        {status ? '点击即更新 · 队友可见' : '请选择本周状态 · 队友可见'}
      </span>
    </div>
  );
}
