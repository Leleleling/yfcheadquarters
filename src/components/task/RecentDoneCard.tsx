import { X } from 'lucide-react';
import { cn } from '../ui/cn';
import { categoryTone } from '../../lib/taskStyle';
import { formatDateTime } from '../../lib/format';
import { ReactionBar } from './ReactionBar';
import type { Profile, TaskWithRelations } from '../../types/database';

function completedLabel(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const hhmm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (d.toDateString() === now.toDateString()) return `今天 ${hhmm}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `昨天 ${hhmm}`;
  return d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

/** 任务墙顶部「最近完成」横向滑动卡片：只保留鼓励所需的信息，突出表情鼓励区。 */
export function RecentDoneCard({
  task,
  me,
  highlight,
  profilesById,
  onDismiss,
}: {
  task: TaskWithRelations;
  me: Profile;
  highlight?: boolean;
  profilesById?: Map<string, Profile>;
  /** 已读/叉掉：从「最近完成」中移除（仅本机记忆，不影响任务本身）。 */
  onDismiss?: (taskId: string) => void;
}) {
  const completedBy = task.completed_by ? profilesById?.get(task.completed_by) : null;
  const owner = task.targetUser;

  return (
    <article
      id={`recent-task-${task.id}`}
      className={cn(
        'relative flex w-[260px] shrink-0 snap-start flex-col rounded-xl border border-emerald-500/25 bg-emerald-50/50 p-3 shadow-sm transition-colors dark:bg-emerald-500/[0.06]',
        highlight && 'animate-pulse ring-2 ring-brand',
      )}
    >
      <span className="absolute left-0 top-3 h-[calc(100%-1.5rem)] w-1 rounded-full bg-emerald-500" />
      <div className="mb-1.5 flex items-center gap-1.5 pl-2">
        <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:text-emerald-300">
          ✓ 已完成
        </span>
        <span
          className="ml-auto text-[10px] text-gray-400"
          title={task.completed_at ? `完成于 ${formatDateTime(task.completed_at)}` : undefined}
        >
          {completedLabel(task.completed_at)}
        </span>
        {onDismiss && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(task.id);
            }}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-emerald-500/15 hover:text-emerald-700"
            aria-label="已读，移出最近完成"
            title="已读，移出最近完成"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      <h3
        className="mb-1 line-clamp-2 pl-2 text-sm font-semibold leading-5 text-gray-800 dark:text-gray-100"
        title={task.title}
      >
        {task.title}
      </h3>
      <div className="mb-2 flex flex-wrap items-center gap-1 pl-2 text-[11px] text-gray-500">
        <span
          className={cn(
            'rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none ring-1 ring-inset',
            categoryTone(task.category),
          )}
        >
          {task.category}
        </span>
        {completedBy ? (
          <span className="truncate">
            {completedBy.id === me.id ? '你' : completedBy.display_name} 完成
          </span>
        ) : owner ? (
          <span className="truncate">
            {owner.id === me.id ? '你' : owner.display_name} 负责
          </span>
        ) : (
          <span className="truncate">已完成</span>
        )}
      </div>
      <div className="mt-auto">
        <ReactionBar task={task} profilesById={profilesById} />
      </div>
    </article>
  );
}
