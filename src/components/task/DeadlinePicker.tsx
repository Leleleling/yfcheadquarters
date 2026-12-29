import { CalendarDays, Clock3, Zap } from 'lucide-react';
import { cn } from '../ui/cn';

const pad = (n: number) => String(n).padStart(2, '0');

/** Date → <input type="datetime-local"> 同款本地值（YYYY-MM-DDTHH:mm）。 */
export function toLocalDateTime(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseLocal(v: string): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function atTime(d: Date, h: number, m: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0);
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), 0, 0);
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const TIME_PRESETS = ['09:00', '12:00', '18:00', '21:00', '23:59'];

function dayLabel(d: Date, now: Date): string {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((b - a) / 86_400_000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export interface DeadlinePreset {
  key: string;
  label: string;
  value: string;
}

/**
 * 常用截止时间快捷项：今天/明天/后天 18:00（过了 18 点「今天」变为今晚 23:59）、
 * 本周五/下周五 18:00、下周一 18:00；同值的项自动去重。
 */
export function buildDeadlinePresets(now = new Date()): DeadlinePreset[] {
  const today18 = atTime(now, 18, 0);
  const list: DeadlinePreset[] = [
    now.getTime() < today18.getTime()
      ? { key: 'today', label: '今天 18:00', value: toLocalDateTime(today18) }
      : { key: 'today', label: '今晚 23:59', value: toLocalDateTime(atTime(now, 23, 59)) },
    {
      key: 'tomorrow',
      label: '明天 18:00',
      value: toLocalDateTime(atTime(addDays(now, 1), 18, 0)),
    },
    {
      key: 'dayafter',
      label: '后天 18:00',
      value: toLocalDateTime(atTime(addDays(now, 2), 18, 0)),
    },
  ];

  // 本周按周一为一周起点
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = addDays(now, -mondayOffset);
  const thisFriday = atTime(addDays(monday, 4), 18, 0);
  const friday = thisFriday.getTime() > now.getTime() ? thisFriday : atTime(addDays(monday, 11), 18, 0);
  list.push({
    key: 'friday',
    label: friday.getTime() === thisFriday.getTime() ? '本周五 18:00' : '下周五 18:00',
    value: toLocalDateTime(friday),
  });
  list.push({
    key: 'nextmonday',
    label: '下周一 18:00',
    value: toLocalDateTime(atTime(addDays(monday, 7), 18, 0)),
  });

  const seen = new Set<string>();
  return list.filter((p) => {
    if (seen.has(p.value)) return false;
    seen.add(p.value);
    return true;
  });
}

/** 新建任务默认截止：15 点前默认今天 18:00，15 点后默认明天 18:00（可直接创建，也可一键改）。 */
export function defaultDeadlineLocal(now = new Date()): string {
  const cutoff = atTime(now, 15, 0);
  return toLocalDateTime(
    now.getTime() < cutoff.getTime() ? atTime(now, 18, 0) : atTime(addDays(now, 1), 18, 0),
  );
}

function humanRemain(ms: number): string {
  const total = Math.floor(ms / 60_000);
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return mins > 0 ? `${hours} 小时 ${mins} 分钟` : `${hours} 小时`;
  return `${Math.max(1, mins)} 分钟`;
}

/**
 * 更顺手的截止时间选择器：顶部中文摘要 + 相对剩余时间，中间一排常用快捷项（一键设置），
 * 下方保留日期/时间自定义输入与常用时间点，替代原先必须操作原生 datetime-local 的方式。
 */
export function DeadlinePicker({
  value,
  onChange,
  className,
}: {
  /** 本地时间值 YYYY-MM-DDTHH:mm */
  value: string;
  onChange: (localValue: string) => void;
  className?: string;
}) {
  const now = new Date();
  const presets = buildDeadlinePresets(now);
  const date = parseLocal(value);
  const [datePart = '', timePart = ''] = value ? value.split('T') : [];
  const diffMs = date ? date.getTime() - now.getTime() : 0;
  const relativeDay = date ? dayLabel(date, now) : '';
  const dayPrefix = /^(今天|明天|后天|昨天)$/.test(relativeDay) ? `${relativeDay} · ` : '';

  function setDate(nextDate: string) {
    if (!nextDate) return;
    onChange(`${nextDate}T${timePart || '18:00'}`);
  }

  function setTime(nextTime: string) {
    if (!nextTime) return;
    onChange(`${datePart || toLocalDateTime(now).slice(0, 10)}T${nextTime}`);
  }

  return (
    <div className={cn('space-y-2', className)}>
      {date && (
        <div
          data-testid="deadline-summary"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-brand-soft/70 px-3 py-2"
        >
          <Clock3 className="h-4 w-4 shrink-0 text-brand" />
          <span className="text-sm font-semibold text-brand-deep">
            {dayPrefix}
            {date.getMonth() + 1}月{date.getDate()}日 {WEEKDAYS[date.getDay()]}{' '}
            {pad(date.getHours())}:{pad(date.getMinutes())}
          </span>
          <span
            className={cn(
              'ml-auto text-[11px] font-medium',
              diffMs < 0 ? 'text-red-500' : 'text-brand-deep/70',
            )}
          >
            {diffMs < 0 ? `已过期 ${humanRemain(-diffMs)}` : `还剩 ${humanRemain(diffMs)}`}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-gray-400">
          <Zap className="h-3 w-3" />
          快捷
        </span>
        {presets.map((p) => {
          const active = p.value === value;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onChange(p.value)}
              aria-pressed={active}
              className={cn(
                'rounded-full border px-2 py-1 text-[11px] font-medium transition-colors',
                active
                  ? 'border-brand bg-brand text-white shadow-sm'
                  : 'border-black/10 bg-[var(--tp-surface)] text-gray-600 hover:border-brand/40 hover:text-brand-deep dark:border-white/10 dark:text-gray-300',
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400">
          <CalendarDays className="h-3 w-3" />
          自定义
        </span>
        <input
          type="date"
          aria-label="截止日期"
          value={datePart}
          onChange={(e) => setDate(e.target.value)}
          className="tp-surface tp-border h-9 rounded-lg border px-2 text-sm outline-none focus:border-brand"
        />
        <input
          type="time"
          aria-label="截止时间"
          value={timePart}
          onChange={(e) => setTime(e.target.value)}
          className="tp-surface tp-border h-9 w-[7.5rem] rounded-lg border px-2 text-sm outline-none focus:border-brand"
        />
        <div className="flex flex-wrap items-center gap-0.5">
          {TIME_PRESETS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTime(t)}
              aria-pressed={timePart === t}
              className={cn(
                'rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors',
                timePart === t
                  ? 'bg-brand-soft text-brand-deep'
                  : 'text-gray-500 hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10',
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
