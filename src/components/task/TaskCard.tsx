import { useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { deriveColor, COLOR_META } from '../../lib/deriveColor';
import { canChangeDeadline, canComplete, canDelay, isAdmin } from '../../lib/rbac';
import {
  useChangeDeadline,
  useCompleteTask,
  useDelayTask,
  useDeleteTask,
} from '../../hooks/queries/useTaskActions';
import { UserAvatar } from '../common/UserAvatar';
import { TaskCreateModal } from './TaskCreateModal';
import { ReactionBar } from './ReactionBar';
import { renderSimpleMarkdown } from '../../lib/markdown';
import { daysOverdue, formatDateTime, fromLocalInputValue, toLocalInputValue } from '../../lib/format';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import type { Profile, TaskWithRelations } from '../../types/database';

export function TaskCard({
  task,
  me,
  highlight,
  profilesById,
}: {
  task: TaskWithRelations;
  me: Profile;
  /** 通知点击跳转定位：显示闪烁高亮环。 */
  highlight?: boolean;
  /** 可选：成员 id→资料，用于表情鼓励显示是谁点的。 */
  profilesById?: Map<string, Profile>;
}) {
  const color = useMemo(
    () =>
      deriveColor({
        targetUserId: task.target_user_id,
        targetGroupId: task.target_group_id,
        targetUserGroupId: task.targetUser?.group_id ?? null,
        meId: me.id,
        myGroupId: me.group_id,
      }),
    [task, me],
  );

  const isOverdue = task.status !== 'done' && new Date(task.due_at).getTime() < Date.now();
  const overdueDays = daysOverdue(task.due_at);

  const complete = useCompleteTask();
  const delay = useDelayTask();
  const remove = useDeleteTask();
  const changeDeadline = useChangeDeadline();
  const [editOpen, setEditOpen] = useState(false);
  const [deadlineOpen, setDeadlineModal] = useState(false);
  const [newDue, setNewDue] = useState('');
  // 「我需要更多时间」已申请但截止日期还没被调整：本机记住申请时的截止时间，改期后自动恢复可申请
  const delayKey = `yfc-delay-req-${task.id}`;
  const [delayPending, setDelayPending] = useState(false);
  useEffect(() => {
    if (task.status !== 'open') {
      localStorage.removeItem(delayKey);
      setDelayPending(false);
      return;
    }
    const saved = localStorage.getItem(delayKey);
    if (saved && saved === task.due_at) {
      setDelayPending(true);
    } else {
      if (saved) localStorage.removeItem(delayKey);
      setDelayPending(false);
    }
  }, [delayKey, task.status, task.due_at]);

  const canCompleteTask = canComplete(task, me);
  const canDelayTask = canDelay(task, me);
  const canChangeTaskDeadline = canChangeDeadline(task, me);
  const canManage = isAdmin(me);

  const openDeadlineModal = () => {
    setNewDue(toLocalInputValue(task.due_at));
    setDeadlineModal(true);
  };

  const isSelfAssigned =
    !!task.target_user_id && task.target_user_id === task.created_by;
  const isDone = task.status === 'done';
  // 已完成任务统一用绿色完成条 + 灰色卡面 + 「✓ 已完成」徽标，与「其他组的任务」（灰条）区分开
  const barCls = isDone ? 'bg-emerald-500' : COLOR_META[color].bar;
  const showActions =
    (!isDone && (canCompleteTask || canDelayTask)) || canChangeTaskDeadline || canManage;

  return (
    <div
      id={`task-card-${task.id}`}
      className={cn(
        'relative flex flex-col rounded-2xl border p-4 shadow-sm transition-colors',
        isDone
          ? 'border-emerald-500/20 bg-black/[0.025] dark:bg-white/[0.03]'
          : 'border-black/5 bg-[var(--tp-surface)]',
        highlight && 'animate-pulse ring-2 ring-brand',
      )}
    >
      <span
        className={cn('absolute left-0 top-4 h-[calc(100%-2rem)] w-1.5 rounded-full', barCls)}
      />
      <div className="mb-2 flex items-start gap-2 pl-2">
        <h3
          className={cn(
            'min-w-0 flex-1 truncate text-base font-semibold',
            isDone ? 'text-gray-500' : 'text-gray-800',
          )}
          title={task.title}
        >
          {task.title}
        </h3>
        {isDone && (
          <span
            className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700"
            title={task.completed_at ? `完成于 ${formatDateTime(task.completed_at)}` : '已完成'}
          >
            ✓ 已完成
          </span>
        )}
        {isSelfAssigned && (
          <span
            className="shrink-0 rounded-full bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-600 dark:bg-violet-400/15 dark:text-violet-300"
            title={
              task.created_by === me.id
                ? '自己创建并负责的任务'
                : '由负责人自己创建的任务'
            }
          >
            自建
          </span>
        )}
        <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-xs font-medium text-gray-500">
          {task.category}
        </span>
      </div>

      <div className="mb-2 pl-2 text-xs text-gray-500">
        <div>
          截止：{formatDateTime(task.due_at)}
          {isOverdue && (
            <span className="ml-1 font-medium text-red-500">
              已逾期{overdueDays > 0 ? ` ${overdueDays} 天` : ''}
            </span>
          )}
        </div>
        {task.targetUser && <div>指派给 {task.targetUser.display_name}</div>}
        <div>
          创建人：
          {task.creatorUser
            ? task.created_by === me.id
              ? '你'
              : task.creatorUser.display_name
            : '未知'}
        </div>
        {isSelfAssigned && <div className="text-violet-500">本人自建任务</div>}
        {task.target_group_id === null && task.target_user_id === null && (
          <div className="text-gray-400">· 全员可见</div>
        )}
      </div>

      {task.notes && (
        <div className="mb-3 line-clamp-3 pl-2 text-sm text-gray-500">
          {renderSimpleMarkdown(task.notes)}
        </div>
      )}

      <div className="mt-auto flex items-center gap-2 pl-2">
        <div className="flex -space-x-2">
          {task.claimants.length === 0 ? (
            <span className="text-xs text-gray-400">暂无认领者</span>
          ) : (
            task.claimants.map((c) => (
              <UserAvatar key={c.id} user={c} size={28} className="ring-2 ring-white" />
            ))
          )}
        </div>
        {task.claimants[0]?.talents?.length ? (
          <span className="text-xs text-gray-400">{task.claimants[0].talents.join(' ')}</span>
        ) : null}
      </div>

      {showActions && (
      <div className="mt-3 flex flex-wrap items-center gap-2 pl-2">
        {canCompleteTask && !isDone && (
          <button
            onClick={() => complete.mutate(task.id)}
            disabled={complete.isPending}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
          >
            完成
          </button>
        )}
        {canDelayTask && !isDone && (
          delayPending ? (
            <span
              className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-700"
              title="已通知组长/管理员，等待调整截止日期"
            >
              已申请延期，等待处理
            </span>
          ) : (
            <button
              onClick={() =>
                delay.mutate(task.id, {
                  onSuccess: () => {
                    localStorage.setItem(delayKey, task.due_at);
                    setDelayPending(true);
                  },
                })
              }
              disabled={delay.isPending}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              我需要更多时间
            </button>
          )
        )}
        {canChangeTaskDeadline && (
          <button
            onClick={openDeadlineModal}
            className="rounded-lg border border-black/10 bg-[var(--tp-surface)] px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-black/5"
          >
            改截止
          </button>
        )}
        {canManage && (
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-black/5 hover:text-brand"
              aria-label="编辑任务"
              title="编辑任务"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`确定删除任务「${task.title}」吗？此操作不可撤销。`)) {
                  remove.mutate(task.id);
                }
              }}
              disabled={remove.isPending}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-40"
              aria-label="删除任务"
              title="删除任务"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
      )}

      <ReactionBar task={task} profilesById={profilesById} />

      <Modal
        open={deadlineOpen}
        onClose={() => setDeadlineModal(false)}
        title="调整截止日期"
        subtitle={task.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeadlineModal(false)}>
              取消
            </Button>
            <Button
              disabled={!newDue || changeDeadline.isPending}
              onClick={() => {
                changeDeadline.mutate(
                  { taskId: task.id, newDueAt: fromLocalInputValue(newDue) },
                  { onSuccess: () => setDeadlineModal(false) },
                );
              }}
            >
              确认调整
            </Button>
          </>
        }
      >
        <label className="block text-sm font-medium text-gray-700">
          新截止日期
          <input
            type="datetime-local"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            className="tp-surface tp-border mt-1.5 h-11 w-full rounded-lg border px-3 text-sm"
          />
        </label>
        <p className="mt-2 text-xs text-gray-400">
          调整后任务负责人将收到含新旧日期对比的通知。
        </p>
      </Modal>

      {editOpen && (
        <TaskCreateModal open={editOpen} onClose={() => setEditOpen(false)} editTask={task} />
      )}
    </div>
  );
}
