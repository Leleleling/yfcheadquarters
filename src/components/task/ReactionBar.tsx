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
    <div className="mt-3 rounded-xl border border-brand/20 bg-brand-soft/60 px-2.5 py-2 dark:border-brand/30 dark:bg-brand/10">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-deep dark:text-[#F09A91]">
          <Heart className="h-3.5 w-3.5" />
          鼓励一下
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
                  ? 'bg-brand/20 ring-1 ring-brand/50 hover:bg-brand/30'
                  : 'bg-[var(--tp-surface)] ring-1 ring-black/5 hover:bg-brand/10',
              )}
            >
              <span>{emoji}</span>
              <span
                className={cn(
                  'text-xs font-semibold',
                  isMine ? 'text-brand-deep dark:text-[#F09A91]' : 'text-gray-600 dark:text-gray-300',
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
        {Object.keys(grouped).length === 0 && (
          <span className="text-[11px] text-brand-deep/60 dark:text-[#F09A91]/70">
            点个表情给队友打气
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-brand/30 bg-[var(--tp-surface)] px-2.5 text-xs font-semibold text-brand-deep transition-colors hover:bg-brand/10 dark:text-[#F09A91]"
          aria-label="表情鼓励"
          aria-expanded={open}
          title="表情鼓励"
        >
          <SmilePlus className="h-3.5 w-3.5" />
          鼓励
        </button>
        {open && (
          <div className="flex gap-1 rounded-full bg-[var(--tp-surface)] p-1 shadow-lift ring-1 ring-brand/20">
            {QUICK_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => {
                  toggle.mutate({ taskId: task.id, emoji: e, userId: profile.id });
                  setOpen(false);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full text-base hover:bg-brand/10"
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
