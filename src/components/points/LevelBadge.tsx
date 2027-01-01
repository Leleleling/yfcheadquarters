import { cn } from '../ui/cn';
import { POINTS_PER_LEVEL } from '../../lib/points';

type LevelSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE: Record<LevelSize, string> = {
  xs: 'px-1.5 py-[2px] text-[10px] leading-none',
  sm: 'px-1.5 py-0.5 text-[10px] leading-none',
  md: 'px-2 py-0.5 text-xs leading-none',
  lg: 'px-3 py-1 text-lg leading-none',
  xl: 'px-4 py-1.5 text-2xl leading-none',
};

/** 等级越高配色越“进阶”：Lvl 1–2 浅红、3–5 金、6–9 红、10+ 紫。 */
function tierStyle(level: number): string {
  if (level >= 10) return 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white ring-violet-300/70';
  if (level >= 6) return 'bg-gradient-to-r from-rose-500 to-brand text-white ring-rose-300/70';
  if (level >= 3) return 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 text-amber-950 ring-amber-300/80';
  return 'bg-brand-soft text-brand-deep ring-brand/20';
}

/** 等级徽章：每 10 分总积分升 1 级，仅作视觉展示。 */
export function LevelBadge({
  level,
  size = 'sm',
  className,
}: {
  level: number;
  size?: LevelSize;
  className?: string;
}) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return (
    <span
      data-testid="level-badge"
      data-level={lv}
      title={`Lvl ${lv} · 每 ${POINTS_PER_LEVEL} 积分升 1 级`}
      aria-label={`等级 Lvl ${lv}`}
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-bold tabular-nums tracking-tight shadow-sm ring-1 ring-inset',
        tierStyle(lv),
        SIZE[size],
        className,
      )}
    >
      Lvl {lv}
    </span>
  );
}
