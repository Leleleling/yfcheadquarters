import { CalendarCheck2 } from 'lucide-react';

/**
 * 任务墙右侧「每日打卡积分」预留位：功能需求待定，先占住约 1/3 栏剩余空间，
 * 后续接入打卡与积分逻辑时直接替换本组件内容即可。
 */
export function CheckinPlaceholder() {
  return (
    <section
      aria-label="每日打卡积分"
      data-testid="checkin-placeholder"
      className="tp-surface relative flex min-h-[96px] flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed p-2.5 text-center"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand">
        <CalendarCheck2 className="h-4 w-4" />
      </span>
      <h2 className="mt-1 text-sm font-bold text-gray-800 dark:text-gray-100">每日打卡积分</h2>
      <p className="mt-1 text-xs text-gray-400">即将上线 · 位置已预留</p>
    </section>
  );
}
