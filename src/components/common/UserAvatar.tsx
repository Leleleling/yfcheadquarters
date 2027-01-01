import type { Profile } from '../../types/database';
import { TIME_STATUS_COLOR } from '../../types/database';
import { LevelBadge } from '../points/LevelBadge';
import { cn } from '../ui/cn';

interface UserAvatarProps {
  user: Pick<Profile, 'display_name' | 'time_status'>;
  size?: number;
  /** 等级（Lvl）：传入后显示在头像正下方；不传则不显示（如聊天、登录页）。 */
  level?: number | null;
  className?: string;
}

/** 圆形首字母头像，右下角叠加时间状态色点（若有），正下方可叠加等级徽章。 */
export function UserAvatar({ user, size = 32, level, className }: UserAvatarProps) {
  const initial = user.display_name.slice(0, 1);
  const showLevel = typeof level === 'number' && Number.isFinite(level);
  return (
    <div className={cn('inline-flex shrink-0 flex-col items-center gap-1', className)}>
      <div className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
        <div
          className="flex h-full w-full items-center justify-center rounded-full bg-brand-soft font-semibold text-brand-deep"
          style={{ fontSize: size * 0.42 }}
        >
          {initial}
        </div>
        {user.time_status && (
          <span
            className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white"
            style={{ backgroundColor: TIME_STATUS_COLOR[user.time_status] }}
            title={user.time_status}
          />
        )}
      </div>
      {showLevel && <LevelBadge level={level} size="xs" />}
    </div>
  );
}
