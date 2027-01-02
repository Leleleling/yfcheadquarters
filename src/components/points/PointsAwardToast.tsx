import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PartyPopper, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePointsAwardWatch } from '../../hooks/queries/usePointsAwardWatch';
import {
  attachTotals,
  groupPointLedgerRows,
  type PointsAwardBatch,
} from '../../lib/pointsFeedback';
import {
  pickPointsEasterEgg,
  type PointsEasterEgg,
  type PointsToastVariant,
} from '../../lib/pointsEasterEggs';
import { fmtPoints, levelFromPoints } from '../../lib/points';
import { LevelBadge } from './LevelBadge';
import { cn } from '../ui/cn';

interface ShownAward extends PointsAwardBatch {
  toastId: string;
  egg: PointsEasterEgg;
  shownAt: number;
  duration: number;
}

const STORAGE_PREFIX = 'yfc-points-award-seen-';
/** 只提示最近 2 分钟内的流水，避免刷新页面/重新登录时补弹旧加分 */
const FRESH_MS = 120_000;
/** 单条提示停留时长（普通 / 彩蛋或升级） */
const VISIBLE_MS = 4_800;
const VISIBLE_LONG_MS = 5_600;
const MAX_VISIBLE = 3;

const VARIANT_CARD: Record<PointsToastVariant, string> = {
  plain:
    'border-amber-300/70 bg-[var(--tp-surface)] ring-amber-400/20 dark:border-amber-500/30 dark:ring-amber-400/10',
  gold:
    'border-amber-400 bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-100 ring-amber-400/50 shadow-[0_10px_32px_-8px_rgba(245,158,11,0.55)] dark:border-amber-400/60 dark:from-amber-500/20 dark:via-yellow-500/10 dark:to-orange-500/15',
  violet:
    'border-violet-400 bg-gradient-to-br from-violet-50 via-fuchsia-50 to-white ring-violet-400/50 shadow-[0_10px_32px_-8px_rgba(139,92,246,0.45)] dark:border-violet-400/60 dark:from-violet-500/20 dark:via-fuchsia-500/10 dark:to-transparent',
  cheer:
    'border-rose-400 bg-gradient-to-br from-rose-50 via-orange-50 to-amber-50 ring-rose-400/50 shadow-[0_10px_32px_-8px_rgba(244,63,94,0.4)] dark:border-rose-400/60 dark:from-rose-500/20 dark:via-orange-500/10 dark:to-amber-500/10',
};

const VARIANT_ICON: Record<PointsToastVariant, string> = {
  plain: 'from-amber-400 to-orange-500',
  gold: 'from-yellow-300 via-amber-400 to-orange-500',
  violet: 'from-violet-500 to-fuchsia-500',
  cheer: 'from-rose-500 to-orange-400',
};

const VARIANT_NUM: Record<PointsToastVariant, string> = {
  plain: 'text-amber-600 dark:text-amber-300',
  gold: 'text-amber-600 dark:text-amber-300',
  violet: 'text-violet-600 dark:text-violet-300',
  cheer: 'text-rose-600 dark:text-rose-300',
};

const VARIANT_TAG: Record<PointsToastVariant, string> = {
  plain: 'bg-amber-500/15 text-amber-800 dark:text-amber-200',
  gold: 'bg-amber-500/20 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200',
  violet: 'bg-violet-500/15 text-violet-800 dark:bg-violet-400/20 dark:text-violet-200',
  cheer: 'bg-rose-500/15 text-rose-800 dark:bg-rose-400/20 dark:text-rose-200',
};

// sessionStorage 不可用时退化为内存 Map（同一会话内仍避免重复提示）
const memorySeen = new Map<string, number>();

function readBaseline(userId: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + userId);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch {
    /* ignore */
  }
  return memorySeen.get(userId) ?? null;
}

function writeBaseline(userId: string, id: number) {
  const prev = memorySeen.get(userId);
  if (prev != null && prev > id) return;
  memorySeen.set(userId, id);
  try {
    window.sessionStorage.setItem(STORAGE_PREFIX + userId, String(id));
  } catch {
    /* ignore */
  }
}

function isLeveledUp(a: PointsAwardBatch): boolean {
  return a.levelBefore != null && a.levelAfter != null && a.levelAfter > a.levelBefore;
}

/**
 * 全局加分提示：用户触发的加分动作（打卡、完成任务、聊天、鼓励、更新时间状态、发想法等）
 * 写入 point_ledger 后，右上角滑出一条紧凑提示：+N 积分 · 原因 · 总积分（升级时提示 Lvl）。
 * 同一次动作的多条流水合并为一条；4.8 秒自动消失，点击可进入积分榜看明细。
 * 约 1/4 的提示会随机变成小彩蛋（不同配色 / 文案 / 粒子动效）；升级必定庆祝。
 * 不改变任何积分规则，也不需要后端新增对象（复用现有流水与概览接口）。
 */
export function PointsAwardToast() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = usePointsAwardWatch();
  const [awards, setAwards] = useState<ShownAward[]>([]);
  const seenRef = useRef<number | null>(null);
  const userId = profile?.id ?? null;

  // 切换账号时重置已读基线并清空当前提示
  useEffect(() => {
    seenRef.current = userId ? readBaseline(userId) : null;
    setAwards([]);
  }, [userId]);

  // 自动消失：轮询清理到期提示（基于状态驱动，StrictMode 双挂载也不会丢定时器）
  useEffect(() => {
    if (awards.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setAwards((prev) => {
        const next = prev.filter((a) => now - a.shownAt < a.duration);
        return next.length === prev.length ? prev : next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [awards.length]);

  useEffect(() => {
    if (!userId || !data || data.missing || data.rows.length === 0) return;
    const maxId = data.rows.reduce((m, r) => Math.max(m, r.id), 0);
    const baseline = seenRef.current;

    // 首次读取：把已有流水记为基线，不提示历史加分
    if (baseline === null) {
      seenRef.current = maxId;
      writeBaseline(userId, maxId);
      return;
    }
    if (maxId <= baseline) return;

    const fresh = data.rows.filter((r) => r.id > baseline);
    seenRef.current = maxId;
    writeBaseline(userId, maxId);

    // 有流水变化就同步刷新积分相关缓存（总积分 / 等级 / 榜单 / 流水 / 队友动态）
    void qc.invalidateQueries({ queryKey: ['points-summary'] });
    void qc.invalidateQueries({ queryKey: ['points-leaderboard'] });
    void qc.invalidateQueries({ queryKey: ['points-ledger'] });
    void qc.invalidateQueries({ queryKey: ['points-activity'] });

    const now = Date.now();
    const batches = attachTotals(groupPointLedgerRows(fresh), data.totalPoints, levelFromPoints);
    const toShow = batches
      .filter((b) => b.points > 0 && now - new Date(b.createdAt).getTime() <= FRESH_MS)
      .map((b, i) => {
        const leveledUp = isLeveledUp(b);
        const egg = pickPointsEasterEgg({ leveledUp });
        return {
          ...b,
          toastId: `${b.key}-${now}-${i}`,
          egg,
          shownAt: now,
          duration: leveledUp || egg.lucky ? VISIBLE_LONG_MS : VISIBLE_MS,
        };
      });
    if (toShow.length === 0) return;

    // 最新的排最上面，最多同时 3 条
    setAwards((prev) => [...toShow.slice().reverse(), ...prev].slice(0, MAX_VISIBLE));
  }, [data, userId, qc]);

  if (!userId || awards.length === 0) return null;

  return (
    <div
      data-testid="points-award-stack"
      aria-live="polite"
      className="pointer-events-none fixed right-4 top-[76px] z-[90] flex w-[min(320px,calc(100vw-2rem))] flex-col gap-2 sm:right-6"
    >
      {awards.map((a) => {
        const egg = a.egg;
        const leveledUp = isLeveledUp(a);
        const baseItems = a.items.filter((it) => it.action !== 'catch_up_bonus');
        const bonus = a.items.find((it) => it.action === 'catch_up_bonus');
        const breakdown =
          baseItems.length > 1
            ? baseItems.map((it) => `${it.label} +${fmtPoints(it.points)}`).join(' · ')
            : (baseItems[0]?.label ?? bonus?.label ?? '获得积分');
        const burstCls =
          egg.burst === 'confetti'
            ? 'tp-egg-confetti'
            : egg.burst === 'sparkles'
              ? 'tp-egg-sparkle'
              : 'tp-egg-emoji';

        return (
          <button
            key={a.toastId}
            type="button"
            data-testid="points-award-toast"
            data-points={a.points}
            data-actions={a.items.map((it) => it.action).join(',')}
            data-variant={egg.variant}
            data-burst={egg.burst ?? ''}
            data-lucky={egg.lucky ? 'true' : 'false'}
            onClick={() => {
              setAwards((prev) => prev.filter((x) => x.toastId !== a.toastId));
              navigate('/points');
            }}
            title="查看积分明细"
            className={cn(
              'tp-award-in pointer-events-auto relative flex w-full items-start gap-3 rounded-2xl border px-3.5 py-3 text-left shadow-lift ring-1 transition hover:shadow-md',
              VARIANT_CARD[egg.variant],
            )}
          >
            {/* 彩蛋粒子：彩纸 / 星光 / 表情（纯装饰，不拦截点击） */}
            {egg.particles.length > 0 && (
              <span aria-hidden className="pointer-events-none absolute inset-0 z-10">
                {egg.particles.map((p, i) => (
                  <span
                    key={i}
                    className={cn(burstCls, 'absolute left-7 top-1/2 block select-none leading-none')}
                    style={{
                      ...(p.color
                        ? {
                            width: p.size,
                            height: Math.max(3, p.size * 0.55),
                            backgroundColor: p.color,
                            borderRadius: 1.5,
                          }
                        : { fontSize: p.size }),
                      ['--dx' as string]: `${p.dx}px`,
                      ['--dy' as string]: `${p.dy}px`,
                      ['--rot' as string]: `${p.rot}deg`,
                      animationDelay: `${p.delay}ms`,
                      animationDuration: `${p.dur}ms`,
                    }}
                  >
                    {p.char ?? ''}
                  </span>
                ))}
              </span>
            )}

            {egg.variant !== 'plain' && (
              <span
                aria-hidden
                className="tp-egg-shimmer pointer-events-none absolute inset-0 rounded-2xl"
              />
            )}

            <span
              className={cn(
                'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm',
                VARIANT_ICON[egg.variant],
                egg.lucky && 'tp-egg-pop',
              )}
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="relative min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="flex items-baseline gap-1">
                  <span
                    className={cn(
                      'tp-egg-pop inline-block text-xl font-extrabold leading-none tabular-nums tracking-tight',
                      VARIANT_NUM[egg.variant],
                    )}
                  >
                    +{fmtPoints(a.points)}
                  </span>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    积分
                  </span>
                </span>
                {a.totalAfter != null && (
                  <span className="shrink-0 text-[11px] tabular-nums text-gray-400">
                    总积分 {fmtPoints(a.totalAfter)}
                  </span>
                )}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                {breakdown}
                {bonus && bonus.points > 0 && (
                  <span className="ml-1 inline-flex items-center rounded-full bg-violet-500/10 px-1.5 py-px text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                    含追赶加成 +{fmtPoints(bonus.points)}
                  </span>
                )}
              </span>

              {egg.lucky && egg.tag && (
                <span
                  data-testid="points-award-egg"
                  data-tag={egg.tag}
                  className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                >
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-bold',
                      VARIANT_TAG[egg.variant],
                    )}
                  >
                    {egg.tag}
                  </span>
                  <span className="font-medium text-gray-600 dark:text-gray-300">{egg.line}</span>
                </span>
              )}

              {leveledUp && (
                <span
                  data-testid="points-award-levelup"
                  className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                >
                  <PartyPopper className="h-3.5 w-3.5" />
                  升级到
                  <LevelBadge level={a.levelAfter!} size="xs" />
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
