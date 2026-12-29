import { useNavigate } from 'react-router-dom';
import { CalendarCheck2, CheckCircle2, ChevronRight, Trophy } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCheckin, usePointsSummary, isMissingPointsBackend } from '../../hooks/queries/usePoints';
import { useToast } from '../ui/Toast';
import { cn } from '../ui/cn';
import { fmtPoints } from '../../lib/points';

/**
 * 任务墙右栏「每日打卡」卡片：一键打卡（+3，有效打卡 +2，本周来满 3 天 +5），
 * 展示本周进度（x/80）与本月积分 / 月赛排名，右上角进入积分榜。
 */
export function CheckinCard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, isLoading, isError, error } = usePointsSummary();
  const checkin = useCheckin();

  if (!profile) return null;

  // 后端尚未部署积分对象：保留占位
  if (isError && isMissingPointsBackend(error)) {
    return (
      <section
        aria-label="每日打卡积分"
        data-testid="checkin-placeholder"
        className="tp-surface flex min-h-[96px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed p-2.5 text-center"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand">
          <CalendarCheck2 className="h-4 w-4" />
        </span>
        <h2 className="mt-1 text-sm font-bold text-gray-800 dark:text-gray-100">每日打卡积分</h2>
        <p className="mt-1 text-xs text-gray-400">即将上线 · 位置已预留</p>
      </section>
    );
  }

  if (isLoading || !data) {
    return (
      <section
        aria-label="每日打卡积分"
        className="tp-surface flex min-h-[96px] flex-1 flex-col justify-center gap-2 rounded-2xl border p-3"
      >
        <div className="h-4 w-24 animate-pulse rounded-full bg-black/5 dark:bg-white/10" />
        <div className="h-8 w-full animate-pulse rounded-xl bg-black/5 dark:bg-white/10" />
      </section>
    );
  }

  const s = data;
  const weekCap = s.weekly_cap || 80;
  const weekPct = Math.min(100, Math.round((s.week_points / weekCap) * 100));
  const days = Math.min(3, s.checked_days_this_week);

  async function handleCheckin() {
    try {
      const res = await checkin.mutateAsync();
      if (res.already) {
        toast.info('今天已经打过卡啦');
        return;
      }
      const extras: string[] = [];
      if (res.effective && res.effective_points > 0) extras.push(`有效打卡 +${fmtPoints(res.effective_points)}`);
      if (res.weekly_active && res.weekly_active_points > 0) extras.push(`本周活跃 +${fmtPoints(res.weekly_active_points)}`);
      const total = fmtPoints(res.awarded);
      toast.success(
        res.awarded > 0
          ? `打卡成功 +${total} 分${extras.length ? `（${extras.join('、')}）` : ''}`
          : extras.length
            ? `打卡成功（${extras.join('、')}）`
            : '打卡成功',
      );
    } catch (e) {
      const msg =
        e && typeof e === 'object' && 'message' in e ? String((e as { message?: unknown }).message) : '';
      toast.error(msg || '打卡失败，请稍后重试');
    }
  }

  return (
    <section
      aria-label="每日打卡积分"
      data-testid="checkin-card"
      className="tp-surface flex flex-1 flex-col justify-between rounded-2xl border p-2"
    >
      <div className="flex items-center gap-1.5">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-brand">
          <CalendarCheck2 className="h-3 w-3" />
        </span>
        <h2 className="text-sm font-bold text-gray-800 dark:text-gray-100">每日打卡</h2>
        <button
          type="button"
          onClick={() => navigate('/points')}
          className="ml-auto inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand transition-colors hover:text-brand-deep hover:underline"
        >
          <Trophy className="h-3 w-3" />
          积分榜
          <ChevronRight className="h-3 w-3" />
        </button>
      </div>

      <div className="mt-1.5 flex items-center gap-2.5">
        <button
          type="button"
          data-testid="checkin-button"
          onClick={() => void handleCheckin()}
          disabled={s.checked_in_today || checkin.isPending}
          title={
            s.checked_in_today
              ? s.effective_today
                ? '今日已打卡（含有效打卡）'
                : '今日已打卡；当天完成任务 / 回复想法 / 有效聊天可得有效打卡 +2'
              : '每天打卡 +3；当天有产出再 +2；一周来满 3 天 +5'
          }
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-all',
            s.checked_in_today
              ? 'cursor-default bg-emerald-500/10 text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300'
              : 'bg-brand text-white shadow-sm hover:bg-brand-deep active:scale-[0.97] disabled:opacity-60',
          )}
        >
          {s.checked_in_today ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              今日已打卡
            </>
          ) : (
            <>
              <CalendarCheck2 className="h-3.5 w-3.5" />
              {checkin.isPending ? '打卡中…' : '打卡 +3'}
            </>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2 text-[11px] text-gray-500">
            <span className="whitespace-nowrap">
              本周 <b className="text-gray-800 dark:text-gray-100">{fmtPoints(s.week_points)}</b> / {weekCap}
            </span>
            <span className="whitespace-nowrap">
              今日 {fmtPoints(s.today_points)} / {s.daily_cap}
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${weekPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-gray-500">
        <span className="inline-flex items-center gap-1" data-testid="checkin-week-days">
          本周来了
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={cn(
                'inline-block h-1.5 w-1.5 rounded-full',
                i < days ? 'bg-brand' : 'bg-black/15 dark:bg-white/20',
              )}
            />
          ))}
          {s.checked_days_this_week} 天
          <span className="text-gray-400">{s.weekly_active ? '· 已拿本周活跃 +5' : '· 满 3 天 +5'}</span>
        </span>
        <span className="whitespace-nowrap font-medium text-gray-600 dark:text-gray-300">
          本月 {fmtPoints(s.month_points)} 分 · 第 {s.month_rank} 名
        </span>
      </div>
    </section>
  );
}
