import { useState } from 'react';
import { Heart } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToggleReaction } from '../../hooks/queries/useTaskActions';
import type { Profile, TaskWithRelations } from '../../types/database';
import { cn } from '../ui/cn';

const QUICK_EMOJIS = ['👍', '🎉', '🔥', '❤️', '😂', '👀'];

export function ReactionBar({
  task,
  profilesById,
}: {
  task: TaskWithRelations;
  profilesById?: Map<string, Profile>;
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
    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-black/5 pt-2.5 dark:border-white/10">
      <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-gray-400">
        <Heart className="h-3 w-3 text-brand/70" />
        鼓励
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
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm transition-colors disabled:opacity-60',
              isMine
                ? 'bg-brand/15 ring-1 ring-brand/40 hover:bg-brand/20'
                : 'bg-black/5 hover:bg-brand/15',
            )}
          >
            <span>{emoji}</span>
            <span
              className={cn(
                'text-xs font-medium',
                isMine ? 'text-brand-deep' : 'text-gray-600',
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-7 items-center gap-0.5 rounded-full px-2 text-xs text-gray-500 transition-colors hover:bg-black/5 hover:text-brand"
        aria-label="表情鼓励"
        aria-expanded={open}
        title="表情鼓励"
      >
        <span className="text-sm leading-none">＋</span>鼓励
      </button>
      {open && (
        <div className="flex gap-1 rounded-full bg-[var(--tp-surface)] p-1 shadow-lift ring-1 ring-black/5">
          {QUICK_EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                toggle.mutate({ taskId: task.id, emoji: e, userId: profile.id });
                setOpen(false);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full text-base hover:bg-black/5"
              title={`送出 ${e}`}
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
