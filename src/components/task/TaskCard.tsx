import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CalendarClock,
  Check,
  Clock3,
  Pencil,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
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

/** 四种任务种类各有独立浅色调，和左侧「与我的关系」色条互不冲突。 */
const CATEGORY_TONE: Record<string, string> = {
  剪辑: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300',
  配音: 'bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300',
  脚本: 'bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300',
  审核: 'bg-teal-500/10 text-teal-700 ring-teal-500/20 dark:text-teal-300',
};

/** 卡片内每一行信息都用「小色块图标 + 文字」区分，扫一眼就知道是哪一类信息。 */
function InfoRow({
  icon,
  tone,
  children,
}: {
  icon: ReactNode;
  tone: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span
        className={cn(
          'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md ring-1 ring-inset',
          tone,
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 leading-5">{children}</span>
    </div>
  );
}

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

      {/* 标题行：标题、完成徽标、自建徽标、种类徽标各有独立配色 */}
      <div className="mb-2.5 flex flex-wrap items-start gap-1.5 pl-2.5">
        <h3
          className={cn(
            'min-w-0 flex-1 truncate text-base font-semibold',
            isDone ? 'text-gray-500' : 'text-gray-900',
          )}
          title={task.title}
        >
          {task.title}
        </h3>
        {isDone && (
          <span
            className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:text-emerald-300"
            title={task.completed_at ? `完成于 ${formatDateTime(task.completed_at)}` : '已完成'}
          >
            ✓ 已完成
          </span>
        )}
        {isSelfAssigned && (
          <span
            className="shrink-0 rounded-full bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-600 ring-1 ring-inset ring-violet-500/20 dark:text-violet-300"
            title={
              task.created_by === me.id
                ? '自己创建并负责的任务'
                : '由负责人自己创建的任务'
            }
          >
            自建
          </span>
        )}
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
            CATEGORY_TONE[task.category] ?? 'bg-black/5 text-gray-600 ring-black/10',
          )}
          title={`任务种类：${task.category}`}
        >
          {task.category}
        </span>
      </div>

      {/* 信息区：关系 / 截止 / 指派 / 创建人 / 自建 / 全员，逐行用不同色调的小图标区分 */}
      <div className="mb-2.5 space-y-1.5 pl-2.5 text-xs">
        <InfoRow
          icon={<span className={cn('h-1.5 w-1.5 rounded-full', barCls)} />}
          tone={cn(COLOR_META[color].soft, COLOR_META[color].softText, 'ring-black/5')}
        >
          <span className="font-medium">{COLOR_META[color].label}</span>
        </InfoRow>

        <InfoRow
          icon={<Clock3 className="h-3 w-3" />}
          tone="bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"
        >
          <span className="text-gray-600 dark:text-gray-400">
            截止{' '}
            <span className="font-semibold text-gray-800 dark:text-gray-200">
              {formatDateTime(task.due_at)}
            </span>
          </span>
          {isOverdue && (
            <span className="ml-1.5 rounded bg-red-500/10 px-1.5 py-0.5 font-semibold text-red-600 ring-1 ring-inset ring-red-500/20 dark:text-red-400">
              已逾期{overdueDays > 0 ? ` ${overdueDays} 天` : ''}
            </span>
          )}
        </InfoRow>

        {task.targetUser && (
          <InfoRow
            icon={<UserRound className="h-3 w-3" />}
            tone="bg-[#4F86C6]/10 text-[#3A6CA8] ring-[#4F86C6]/20 dark:text-[#8AB4E8]"
          >
            <span className="text-gray-600 dark:text-gray-400">指派给 </span>
            <span className="font-semibold text-[#3A6CA8] dark:text-[#8AB4E8]">
              {task.targetUser.display_name}
            </span>
          </InfoRow>
        )}

        <InfoRow
          icon={<Pencil className="h-3 w-3" />}
          tone="bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-300"
        >
          <span className="text-gray-600 dark:text-gray-400">创建人 </span>
          <span className="font-medium text-gray-700 dark:text-gray-200">
            {task.creatorUser
              ? task.created_by === me.id
                ? '你'
                : task.creatorUser.display_name
              : '未知'}
          </span>
        </InfoRow>

        {isSelfAssigned && (
          <InfoRow
            icon={<Sparkles className="h-3 w-3" />}
            tone="bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-300"
          >
            <span className="font-medium text-violet-600 dark:text-violet-300">
              本人自建任务
            </span>
          </InfoRow>
        )}

        {task.target_group_id === null && task.target_user_id === null && (
          <InfoRow
            icon={<UsersRound className="h-3 w-3" />}
            tone="bg-[#4E9A7C]/10 text-[#377A5F] ring-[#4E9A7C]/20 dark:text-[#7FC5A6]"
          >
            <span className="font-medium text-[#377A5F] dark:text-[#7FC5A6]">全员可见</span>
          </InfoRow>
        )}
      </div>

      {/* 备注：浅琥珀底色块 + 左侧强调线，和其他文字明显分层 */}
      {task.notes && (
        <div className="mb-3 line-clamp-3 rounded-lg border-l-2 border-amber-400/70 bg-amber-500/[0.06] px-2.5 py-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
          {renderSimpleMarkdown(task.notes)}
        </div>
      )}

      {/* 认领区：独立的浅灰底小条，和上方文字信息分开 */}
      <div className="mt-auto flex items-center gap-2 rounded-lg bg-black/[0.025] px-2 py-1.5 ring-1 ring-inset ring-black/[0.04] dark:bg-white/[0.04] dark:ring-white/5">
        <span className="shrink-0 text-[11px] font-medium text-gray-500">认领</span>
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
          <span className="rounded bg-sun-soft px-1.5 py-0.5 text-[11px] font-medium text-[#A86A00] dark:text-amber-300">
            {task.claimants[0].talents.join(' ')}
          </span>
        ) : null}
      </div>

      {/* 操作区：顶部细分隔线，按钮按语义使用绿 / 琥珀 / 蓝，管理操作为淡底悬停 */}
      {showActions && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pl-0.5 pt-2.5 dark:border-white/10">
          {canCompleteTask && !isDone && (
            <button
              onClick={() => complete.mutate(task.id)}
              disabled={complete.isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm shadow-emerald-500/20 transition-colors hover:bg-emerald-600 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              完成
            </button>
          )}
          {canDelayTask && !isDone && (
            delayPending ? (
              <span
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-500/20 dark:text-amber-300"
                title="已通知组长/管理员，等待调整截止日期"
              >
                <Clock3 className="h-3.5 w-3.5" />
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
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm shadow-amber-500/20 transition-colors hover:bg-amber-600 disabled:opacity-50"
              >
                <Clock3 className="h-3.5 w-3.5" />
                我需要更多时间
              </button>
            )
          )}
          {canChangeTaskDeadline && (
            <button
              onClick={openDeadlineModal}
              className="inline-flex items-center gap-1 rounded-lg border border-[#4F86C6]/30 bg-[#4F86C6]/5 px-3 py-1.5 text-xs font-medium text-[#3A6CA8] transition-colors hover:bg-[#4F86C6]/10 dark:text-[#8AB4E8]"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              改截止
            </button>
          )}
          {canManage && (
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-brand/10 hover:text-brand"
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
                className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40"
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
