import { useState } from 'react';
import { Heart, SmilePlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToggleReaction } from '../../hooks/queries/useTaskActions';
import type { Profile, TaskWithRelations } from '../../types/database';
import { cn } from '../ui/cn';

const QUICK_EMOJIS = ['👍', '🎉', '🔥', '❤️', '😂', '👀'];

export function ReactionBar({
  task,
  profilesById,
  compact,
}: {
  task: TaskWithRelations;
  profilesById?: Map<string, Profile>;
  /** 任务墙网格里的紧凑卡片用更小的尺寸；「最近完成」卡片保持强调样式。 */
  compact?: boolean;
}) {
  const { profile } = useAuth();
  const toggle = useToggleReaction();
  const [open, setOpen] = useState(false);

  if (!profile) return null;

  const grouped = task.reactions.reduce<Record<string, number>>((acc, r) => {
    acc[r.emoji] = (acc[r.emoji] ?? 0) + 1;
    return acc;
  }, {});
  const mine = new Set(
    task.reactions.filter((r) => r.user_id === profile.id).map((r) => r.emoji),
  );
  const namesOf = (emoji: string) =>
    task.reactions
      .filter((r) => r.emoji === emoji)
      .map((r) => (r.user_id === profile.id ? '你' : (profilesById?.get(r.user_id)?.display_name ?? '有人')));

  return (
    <div
      className={cn(
        compact
          ? 'mt-2 rounded-lg border border-black/[0.06] bg-black/[0.02] px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.04]'
          : 'mt-3 rounded-xl border border-brand/20 bg-brand-soft/60 px-2.5 py-2 dark:border-brand/30 dark:bg-brand/10',
      )}
    >
      <div className={cn('flex flex-wrap items-center', compact ? 'gap-1' : 'gap-1.5')}>
        <span
          className={cn(
            'inline-flex items-center gap-1 font-semibold text-brand-deep dark:text-[#F09A91]',
            compact ? 'mr-0.5 text-[10px]' : 'mr-0.5 text-[11px]',
          )}
        >
          <Heart className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
          {compact ? '鼓励' : '鼓励一下'}
        </span>
        {Object.entries(grouped).map(([emoji, count]) => {
          const isMine = mine.has(emoji);
          const names = namesOf(emoji);
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => toggle.mutate({ taskId: task.id, emoji, userId: profile.id })}
              disabled={toggle.isPending}
              title={`${names.join('、')} 点了 ${emoji}${isMine ? '（点击取消）' : '（点击鼓励）'}`}
              className={cn(
                'inline-flex items-center gap-1 rounded-full transition-colors disabled:opacity-60',
                compact ? 'px-1.5 py-0 text-xs' : 'px-2 py-0.5 text-sm',
                isMine
                  ? 'bg-brand/20 ring-1 ring-brand/50 hover:bg-brand/30'
                  : 'bg-[var(--tp-surface)] ring-1 ring-black/5 hover:bg-brand/10',
              )}
            >
              <span>{emoji}</span>
              <span
                className={cn(
                  'font-semibold',
                  compact ? 'text-[11px]' : 'text-xs',
                  isMine ? 'text-brand-deep dark:text-[#F09A91]' : 'text-gray-600 dark:text-gray-300',
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
        {!compact && Object.keys(grouped).length === 0 && (
          <span className="text-[11px] text-brand-deep/60 dark:text-[#F09A91]/70">
            点个表情给队友打气
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'inline-flex items-center gap-1 rounded-full border border-brand/30 bg-[var(--tp-surface)] font-semibold text-brand-deep transition-colors hover:bg-brand/10 dark:text-[#F09A91]',
            compact ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-xs',
          )}
          aria-label="表情鼓励"
          aria-expanded={open}
          title="表情鼓励"
        >
          <SmilePlus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
          {compact ? '送鼓励' : '鼓励'}
        </button>
        {open && (
          <div
            className={cn(
              'flex rounded-full bg-[var(--tp-surface)] shadow-lift ring-1 ring-brand/20',
              compact ? 'gap-0.5 p-0.5' : 'gap-1 p-1',
            )}
          >
            {QUICK_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => {
                  toggle.mutate({ taskId: task.id, emoji: e, userId: profile.id });
                  setOpen(false);
                }}
                className={cn(
                  'flex items-center justify-center rounded-full hover:bg-brand/10',
                  compact ? 'h-6 w-6 text-sm' : 'h-7 w-7 text-base',
                )}
                title={`送出 ${e}`}
              >
                {e}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
