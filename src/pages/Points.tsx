import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import {
  CalendarCheck2,
  CheckCircle2,
  Crown,
  Info,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  isMissingPointsBackend,
  useAllStickerAwards,
  useCheckin,
  useLevelsMap,
  useMyPointLedger,
  usePointsLeaderboard,
  usePointsSummary,
} from '../hooks/queries/usePoints';
import { useToast } from '../components/ui/Toast';
import { StickerBadge } from '../components/points/StickerBadge';
import { LevelBadge } from '../components/points/LevelBadge';
import { UserAvatar } from '../components/common/UserAvatar';
import { ROLE_BADGE } from '../lib/badge';
import { cn } from '../components/ui/cn';
import {
  POINT_CAP_RULES,
  POINT_RULE_GROUPS,
  currentMonthKey,
  daysLeftInMonth,
  fmtPoints,
  levelFromPoints,
  levelProgress,
  monthLabel,
} from '../lib/points';
import {
  POINT_ACTION_LABEL,
  ROLE_LABEL,
  STICKER_META,
  type LeaderboardRow,
  type Profile,
  type StickerAward,
  type StickerKey,
} from '../types/database';

type Scope = 'month' | 'total';

const STICKER_TIERS: { key: StickerKey; rank: number; desc: string }[] = [
  { key: 'month_champion', rank: 1, desc: '当月基础分第 1 名' },
  { key: 'month_runner_up', rank: 2, desc: '当月基础分第 2 名' },
  { key: 'month_third', rank: 3, desc: '当月基础分第 3 名' },
];

const RANK_STYLE: Record<number, string> = {
  1: 'bg-gradient-to-br from-amber-200 via-amber-400 to-yellow-600 text-amber-950',
  2: 'bg-gradient-to-br from-slate-100 via-slate-300 to-slate-500 text-slate-800',
  3: 'bg-gradient-to-br from-orange-200 via-orange-300 to-amber-600 text-orange-950',
};

export default function Points() {
  const { profile } = useAuth();
  const toast = useToast();
  const [scope, setScope] = useState<Scope>('month');

  const summaryQ = usePointsSummary();
  const boardQ = usePointsLeaderboard(scope);
  const levels = useLevelsMap();
  const ledgerQ = useMyPointLedger(30);
  const stickersQ = useAllStickerAwards();
  const checkin = useCheckin();

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });
  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const awardsByMonth = useMemo(() => {
    const m = new Map<string, StickerAward[]>();
    (stickersQ.data ?? []).forEach((a) => {
      const arr = m.get(a.month_key) ?? [];
      arr.push(a);
      m.set(a.month_key, arr);
    });
    return [...m.entries()]
      .map(([month, list]) => ({ month, list: [...list].sort((a, b) => a.rank - b.rank) }))
      .sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));
  }, [stickersQ.data]);

  if (!profile) return null;

  const summary = summaryQ.data;
  const missingBackend =
    (summaryQ.isError && isMissingPointsBackend(summaryQ.error)) ||
    (boardQ.isError && isMissingPointsBackend(boardQ.error));

  if (missingBackend) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader />
        <section
          data-testid="points-placeholder"
          className="tp-surface tp-border flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-14 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Trophy className="h-6 w-6" />
          </span>
          <h3 className="mt-3 text-base font-bold text-gray-800 dark:text-gray-100">积分榜即将上线</h3>
          <p className="mt-1 max-w-md text-sm text-gray-500">
            后端积分对象部署后会自动开启：每日打卡、月赛榜、总榜与月赛贴纸奖励。现在可以先看下方的积分规则。
          </p>
        </section>
        <RulesSection />
      </div>
    );
  }

  const s = summary;
  const lv = s ? levelProgress(s.total_points) : null;
  const weekCap = s?.weekly_cap || 80;
  const dailyCap = s?.daily_cap || 25;
  const weekPct = s ? Math.min(100, Math.round((s.week_points / weekCap) * 100)) : 0;
  const days = s ? Math.min(3, s.checked_days_this_week) : 0;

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

  const monthKey = currentMonthKey();

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader />

      {/* 我的积分 + 月赛奖励 */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section
          aria-label="我的积分"
          data-testid="my-points-card"
          className="tp-surface tp-border flex flex-col rounded-2xl border p-5 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">我的等级</h3>
            <span className="text-xs text-gray-400">每 10 积分升 1 级，每周来三四次就好</span>
            <button
              type="button"
              data-testid="points-checkin-button"
              onClick={() => void handleCheckin()}
              disabled={!s || s.checked_in_today || checkin.isPending}
              className={cn(
                'ml-auto inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all disabled:cursor-default',
                s?.checked_in_today
                  ? 'bg-emerald-500/10 text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300'
                  : 'bg-brand text-white shadow-sm hover:bg-brand-deep active:scale-[0.97] disabled:opacity-60',
              )}
            >
              {s?.checked_in_today ? (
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
          </div>

          {summaryQ.isLoading || !s || !lv ? (
            <>
              <div className="mt-4 h-[58px] animate-pulse rounded-xl bg-black/5 dark:bg-white/10" />
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-[76px] animate-pulse rounded-xl bg-black/5 dark:bg-white/10" />
                ))}
              </div>
            </>
          ) : (
            <>
              <div
                data-testid="my-level"
                className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-black/[0.03] px-3 py-2.5 dark:bg-white/5"
              >
                <LevelBadge level={lv.level} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs text-gray-500">
                    <span>
                      距 <b className="text-gray-800 dark:text-gray-100">Lvl {lv.level + 1}</b> 还差{' '}
                      <b className="text-gray-800 dark:text-gray-100">{fmtPoints(lv.remaining)}</b> 分
                    </span>
                    <span className="whitespace-nowrap text-gray-400">
                      本级 {fmtPoints(lv.into)} / {lv.span}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                      style={{ width: `${lv.pct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <SummaryStat
                  label="今日"
                  value={fmtPoints(s.today_points)}
                  unit={`/ ${dailyCap}`}
                  icon={<CalendarCheck2 className="h-3.5 w-3.5" />}
                />
                <SummaryStat
                  label="本周"
                  value={fmtPoints(s.week_points)}
                  unit={`/ ${weekCap}`}
                  icon={<TrendingUp className="h-3.5 w-3.5" />}
                />
                <SummaryStat
                  label={`本月 · ${monthLabel(monthKey)}`}
                  value={fmtPoints(s.month_points)}
                  unit={`第 ${s.month_rank} 名`}
                  icon={<Trophy className="h-3.5 w-3.5" />}
                  tone="brand"
                />
                <SummaryStat
                  label="总积分"
                  value={fmtPoints(s.total_points)}
                  unit={`第 ${s.total_rank} 名`}
                  icon={<Sparkles className="h-3.5 w-3.5" />}
                  tone="brand"
                />
              </div>

              <div className="mt-4">
                <div className="flex items-baseline justify-between text-xs text-gray-500">
                  <span>
                    本周进度 <b className="text-gray-800 dark:text-gray-100">{fmtPoints(s.week_points)}</b> / {weekCap}
                    <span className="ml-1.5 text-gray-400">（含本周活跃 +5，周封顶）</span>
                  </span>
                  <span>
                    今日 <b className="text-gray-800 dark:text-gray-100">{fmtPoints(s.today_points)}</b> / {dailyCap}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                  <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${weekPct}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                  <span className="inline-flex items-center gap-1">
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
                    <b className="text-gray-700 dark:text-gray-200">{s.checked_days_this_week}</b> 天
                  </span>
                  <span className="text-gray-400">
                    {s.weekly_active ? '· 本周活跃 +5 已到账' : '· 一周打卡满 3 天即得本周活跃 +5'}
                  </span>
                  <span className="ml-auto text-gray-400">
                    全站 {s.member_count} 人 · 今日{s.effective_today ? '已有有效产出' : '还没有有效产出（完成任务 / 回复想法 / 有效聊天 +2）'}
                  </span>
                </div>
              </div>
            </>
          )}

          {s && (
            <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-[11px] text-gray-500">
              <span className="font-semibold text-brand-deep dark:text-red-300">今天还能拿分</span>
              <span>完成任务 均分 6</span>
              <span>发布想法 +3</span>
              <span>回复想法 +2</span>
              <span>有效聊天 +1（每天最多 3 条）</span>
              <span>给队友鼓励 +1</span>
            </div>
          )}
        </section>

        <section
          aria-label="月赛奖励"
          data-testid="monthly-rewards"
          className="tp-surface tp-border flex flex-col rounded-2xl border p-5"
        >
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">月赛奖励</h3>
            <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              本月还剩 {daysLeftInMonth()} 天
            </span>
          </div>
          <ul className="mt-3 flex flex-col gap-2.5">
            {STICKER_TIERS.map((t) => (
              <li key={t.key} className="flex items-center gap-3 rounded-xl bg-black/[0.025] px-3 py-2.5 dark:bg-white/5">
                <StickerBadge stickerKey={t.key} size="lg" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                    {STICKER_META[t.key].label}
                  </div>
                  <div className="text-xs text-gray-500">{t.desc}</div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-gray-400">
            <Info className="mt-0.5 h-3 w-3 shrink-0" />
            每月 1 日 0 点清零当月积分重新开赛；结算后前三名的贴纸会出现在顶栏和个人页。
          </p>
        </section>
      </div>

      {/* 排行榜 */}
      <section aria-label="排行榜" className="mb-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">排行榜</h3>
          <div
            role="tablist"
            aria-label="榜单范围"
            className="flex items-center gap-0.5 rounded-lg border border-black/10 bg-black/[0.03] p-0.5 dark:border-white/10 dark:bg-white/5"
          >
            {(
              [
                ['month', `月赛榜 · ${monthLabel(monthKey)}`],
                ['total', '总榜'],
              ] as [Scope, string][]
            ).map(([key, label]) => {
              const active = scope === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`leaderboard-tab-${key}`}
                  onClick={() => setScope(key)}
                  className={cn(
                    'inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold transition-colors',
                    active
                      ? 'bg-[var(--tp-surface)] text-brand-deep shadow-sm'
                      : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <span className="ml-auto text-xs text-gray-400">
            {scope === 'month'
              ? '按当月基础分排名，每月 1 日 0 点清零'
              : '全部历史累计，含总榜追赶加成'}
          </span>
        </div>

        <div className="tp-surface tp-border overflow-hidden rounded-2xl border">
          {boardQ.isLoading ? (
            <div className="divide-y divide-black/5 dark:divide-white/10">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <div className="h-7 w-7 animate-pulse rounded-full bg-black/5 dark:bg-white/10" />
                  <div className="h-9 w-9 animate-pulse rounded-full bg-black/5 dark:bg-white/10" />
                  <div className="h-4 w-32 animate-pulse rounded-full bg-black/5 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : boardQ.isError ? (
            <div className="px-4 py-10 text-center text-sm text-red-500">
              排行榜加载失败：{(boardQ.error as Error)?.message ?? '未知错误'}
            </div>
          ) : (boardQ.data ?? []).length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-gray-400">还没有人上榜，打个卡就是第一名</div>
          ) : (
            <ul data-testid="leaderboard-list" className="divide-y divide-black/5 dark:divide-white/10">
              {(boardQ.data ?? []).map((row) => (
                <LeaderboardItem
                  key={row.user_id}
                  row={row}
                  profile={profilesById.get(row.user_id)}
                  level={levels.get(row.user_id) ?? (scope === 'total' ? levelFromPoints(row.points) : undefined)}
                />
              ))}
            </ul>
          )}
        </div>
        {scope === 'total' && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-400">
            <TrendingUp className="h-3 w-3" />
            总榜追赶：非榜首每次加分 ×1.15，落后榜首超过 20% 时 ×1.3（加成单独记流水，不占封顶）
          </p>
        )}
      </section>

      {/* 我的积分流水 + 往期月赛前三 */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section aria-label="我的积分流水" className="lg:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">我的积分流水</h3>
            <span className="text-xs text-gray-400">最近 30 条</span>
          </div>
          <div className="tp-surface tp-border overflow-hidden rounded-2xl border">
            {ledgerQ.isLoading ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-9 animate-pulse rounded-lg bg-black/5 dark:bg-white/10" />
                ))}
              </div>
            ) : ledgerQ.isError ? (
              isMissingPointsBackend(ledgerQ.error) ? (
                <div className="px-4 py-8 text-center text-sm text-gray-400">积分流水将在后端部署后显示</div>
              ) : (
                <div className="px-4 py-8 text-center text-sm text-red-500">
                  流水加载失败：{(ledgerQ.error as Error)?.message ?? '未知错误'}
                </div>
              )
            ) : (ledgerQ.data ?? []).length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-gray-400">
                还没有积分流水。打个卡，或者完成任务、回复想法、和队友聊两句，分数就会出现在这里。
              </div>
            ) : (
              <ul data-testid="ledger-list" className="divide-y divide-black/5 dark:divide-white/10">
                {(ledgerQ.data ?? []).map((e) => {
                  const label = POINT_ACTION_LABEL[e.action] ?? e.action;
                  const positive = e.points >= 0;
                  return (
                    <li
                      key={e.id}
                      data-testid="ledger-row"
                      data-action={e.action}
                      className="flex items-center gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'text-sm font-medium',
                              e.action === 'catch_up_bonus'
                                ? 'text-violet-700 dark:text-violet-300'
                                : 'text-gray-800 dark:text-gray-100',
                            )}
                          >
                            {label}
                          </span>
                          {e.action === 'catch_up_bonus' && (
                            <span className="rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                              追赶加成
                            </span>
                          )}
                        </div>
                        {e.note && e.note !== label && (
                          <div className="mt-0.5 truncate text-xs text-gray-400" title={e.note}>
                            {e.note}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div
                          className={cn(
                            'text-sm font-bold tabular-nums',
                            positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500',
                          )}
                        >
                          {positive ? '+' : ''}
                          {fmtPoints(e.points)}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          {formatDistanceToNow(new Date(e.created_at), { addSuffix: true, locale: zhCN })}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section aria-label="往期月赛前三" data-testid="past-winners">
          <div className="mb-3 flex items-center gap-2">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">往期月赛前三</h3>
            <Crown className="h-4 w-4 text-amber-500" />
          </div>
          <div className="tp-surface tp-border rounded-2xl border p-4">
            {awardsByMonth.length === 0 ? (
              <div className="py-6 text-center text-sm text-gray-400">
                还没有结算过月赛。每月 1 日结算后，前三名的贴纸会记录在这里。
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {awardsByMonth.map(({ month, list }) => (
                  <div key={month}>
                    <div className="mb-2 text-xs font-semibold text-gray-500">{monthLabel(month)}</div>
                    <ul className="flex flex-col gap-1.5">
                      {list.map((a) => {
                        const p = profilesById.get(a.user_id);
                        const name = p?.display_name ?? '成员';
                        return (
                          <li
                            key={a.id}
                            data-testid="winner-row"
                            data-month={a.month_key}
                            className="flex items-center gap-2.5 rounded-xl bg-black/[0.025] px-2.5 py-2 dark:bg-white/5"
                          >
                            <StickerBadge stickerKey={a.sticker_key} month={a.month_key} size="md" />
                            <div className="min-w-0 flex-1">
                              <Link
                                to={`/people/${a.user_id}`}
                                className="block truncate text-sm font-semibold text-gray-800 hover:text-brand dark:text-gray-100"
                              >
                                {name}
                              </Link>
                              <div className="text-[11px] text-gray-400">
                                {STICKER_META[a.sticker_key]?.label ?? a.sticker_key} · {fmtPoints(a.points)} 分
                              </div>
                            </div>
                            <span className="text-xs font-bold text-amber-600">#{a.rank}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <RulesSection />
    </div>
  );
}

function PageHeader() {
  return (
    <div className="mb-5">
      <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">积分榜</h2>
      <p className="text-sm text-gray-500">
        每 10 积分升 1 级（Lvl），积分规则不变；每周来三四次就能保持活跃；任务分参与者平均分，不拼谁更闲；月赛前三名拿限定贴纸。
      </p>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  unit,
  icon,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  icon: ReactNode;
  tone?: 'brand';
}) {
  return (
    <div className="rounded-xl bg-black/[0.03] px-3 py-2.5 dark:bg-white/5">
      <div className="flex items-center gap-1 text-[11px] text-gray-500">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span
          className={cn(
            'text-xl font-bold tabular-nums',
            tone === 'brand' ? 'text-brand-deep dark:text-red-300' : 'text-gray-900 dark:text-gray-100',
          )}
        >
          {value}
        </span>
        <span className="truncate text-[11px] text-gray-400">{unit}</span>
      </div>
    </div>
  );
}

function LeaderboardItem({
  row,
  profile,
  level,
}: {
  row: LeaderboardRow;
  profile?: Profile;
  level?: number;
}) {
  // 后端用 RANK()：同分并列（开月全员 0 分时 12 人都是第 1 名）；0 分不显示金银铜
  const medal = row.rank <= 3 && row.points > 0 ? row.rank : 0;
  return (
    <li
      data-testid="leaderboard-row"
      data-rank={row.rank}
      data-user-id={row.user_id}
      data-me={row.is_me ? 'true' : 'false'}
      className={cn(
        'flex items-center gap-3 px-4 py-3 transition-colors',
        row.is_me && 'bg-brand/[0.04] ring-1 ring-inset ring-brand/20',
      )}
    >
      <span
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
          RANK_STYLE[medal] ?? 'bg-black/5 text-gray-500 dark:bg-white/10 dark:text-gray-300',
        )}
      >
        {row.rank}
      </span>
      <UserAvatar
        user={{ display_name: row.display_name, time_status: profile?.time_status ?? null }}
        size={36}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            to={`/people/${row.user_id}`}
            className="truncate text-sm font-semibold text-gray-800 hover:text-brand dark:text-gray-100"
          >
            {row.display_name}
          </Link>
          {typeof level === 'number' && <LevelBadge level={level} size="sm" />}
          <span
            className={cn(
              'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
              ROLE_BADGE[row.role] ?? ROLE_BADGE.L3_member,
            )}
          >
            {ROLE_LABEL[row.role] ?? row.role}
          </span>
          {row.is_me && (
            <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">我</span>
          )}
          {medal === 1 && <Crown className="h-3.5 w-3.5 text-amber-500" />}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <span className="text-base font-bold tabular-nums text-gray-900 dark:text-gray-100">
          {fmtPoints(row.points)}
        </span>
        <span className="ml-1 text-[11px] text-gray-400">分</span>
      </div>
    </li>
  );
}

function RulesSection() {
  return (
    <section aria-label="积分规则" data-testid="points-rules" className="mt-2">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">积分规则</h3>
        <span className="text-xs text-gray-400">组长 / 管理员创建任务、添加作品、管理操作均不计分</span>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {POINT_RULE_GROUPS.map((g) => (
          <div key={g.title} className="tp-surface tp-border rounded-2xl border p-4">
            <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">{g.title}</h4>
            <ul className="mt-2.5 flex flex-col gap-2">
              {g.rows.map((r) => (
                <li key={r.label} className="text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-gray-700 dark:text-gray-200">{r.label}</span>
                    <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-deep dark:bg-brand/15 dark:text-red-300">
                      {r.points}
                    </span>
                  </div>
                  <p className="mt-0.5 leading-relaxed text-gray-400">{r.note}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="tp-surface tp-border mt-3 rounded-2xl border p-4">
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">封顶与公平机制</h4>
        <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {POINT_CAP_RULES.map((r) => (
            <li key={r.label} className="flex gap-2 text-xs">
              <span className="shrink-0 font-semibold text-gray-700 dark:text-gray-200">{r.label}：</span>
              <span className="text-gray-500">{r.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
