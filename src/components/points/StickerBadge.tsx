import { Award, Crown, Medal } from 'lucide-react';
import { cn } from '../ui/cn';
import { STICKER_META, type StickerKey } from '../../types/database';

const STICKER_STYLE: Record<
  StickerKey,
  { bg: string; ring: string; text: string; Icon: typeof Crown }
> = {
  month_champion: {
    bg: 'bg-gradient-to-br from-amber-200 via-amber-400 to-yellow-600',
    ring: 'ring-amber-300/80',
    text: 'text-amber-950',
    Icon: Crown,
  },
  month_runner_up: {
    bg: 'bg-gradient-to-br from-slate-100 via-slate-300 to-slate-500',
    ring: 'ring-slate-300/80',
    text: 'text-slate-800',
    Icon: Medal,
  },
  month_third: {
    bg: 'bg-gradient-to-br from-orange-200 via-orange-300 to-amber-600',
    ring: 'ring-orange-300/80',
    text: 'text-orange-950',
    Icon: Award,
  },
};

const SIZE: Record<'sm' | 'md' | 'lg' | 'xl', { box: string; icon: string }> = {
  sm: { box: 'h-5 w-5', icon: 'h-3 w-3' },
  md: { box: 'h-8 w-8', icon: 'h-4 w-4' },
  lg: { box: 'h-11 w-11', icon: 'h-5 w-5' },
  xl: { box: 'h-14 w-14', icon: 'h-7 w-7' },
};

/** 月赛贴纸徽章：冠军（金冠）/ 亚军（银牌）/ 季军（铜牌）。 */
export function StickerBadge({
  stickerKey,
  month,
  size = 'md',
  showLabel = false,
  className,
}: {
  stickerKey: StickerKey;
  month?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showLabel?: boolean;
  className?: string;
}) {
  const meta = STICKER_META[stickerKey] ?? STICKER_META.month_third;
  const style = STICKER_STYLE[stickerKey] ?? STICKER_STYLE.month_third;
  const sz = SIZE[size];
  const Icon = style.Icon;
  const title = `${meta.label}${month ? ` · ${month}` : ''}`;
  return (
    <span
      className={cn('inline-flex items-center gap-1.5', className)}
      title={title}
      data-sticker={stickerKey}
      aria-label={title}
    >
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full shadow-sm ring-2',
          style.bg,
          style.ring,
          sz.box,
        )}
      >
        <Icon className={cn(style.text, sz.icon)} strokeWidth={2.4} />
      </span>
      {showLabel && (
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
          {meta.label}
          {month ? <span className="ml-1 font-normal text-gray-400">{month}</span> : null}
        </span>
      )}
    </span>
  );
}
