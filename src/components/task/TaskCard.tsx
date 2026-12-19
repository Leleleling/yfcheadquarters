import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import {
  CalendarClock,
  Check,
  ChevronDown,
  Clock3,
  Pencil,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { deriveColor, COLOR_META } from '../../lib/deriveColor';
import { categoryTone } from '../../lib/taskStyle';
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
          'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded ring-1 ring-inset',
          tone,
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 leading-4">{children}</span>
    </div>
  );
}

export function TaskCard({
  task,
  me,
  highlight,
  profilesById,
  defaultExpanded = false,
}: {
  task: TaskWithRelations;
  me: Profile;
  /** 通知点击跳转定位：显示闪烁高亮环。 */
  highlight?: boolean;
  /** 可选：成员 id→资料，用于表情鼓励显示是谁点的。 */
  profilesById?: Map<string, Profile>;
  /** 默认展开全部详情（日历抽屉等需要完整信息的场景）；任务墙默认收起，点击卡片展开。 */
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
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

  const toggleExpanded = () => setExpanded((v) => !v);
  const handleCardClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, label, [role="dialog"]')) return;
    setExpanded((v) => !v);
  };

  return (
    <div
      id={`task-card-${task.id}`}
      onClick={handleCardClick}
      className={cn(
        'relative flex cursor-pointer flex-col rounded-xl border p-3 shadow-sm transition-colors',
        isDone
          ? 'border-emerald-500/20 bg-black/[0.025] dark:bg-white/[0.03]'
          : 'border-black/5 bg-[var(--tp-surface)]',
        highlight && 'animate-pulse ring-2 ring-brand',
      )}
    >
      <span
        className={cn('absolute left-0 top-3 h-[calc(100%-1.5rem)] w-1 rounded-full', barCls)}
      />

      {/* 标题行：标题、完成徽标、自建徽标、种类徽标各有独立配色 */}
      <div className="mb-1.5 flex flex-wrap items-start gap-1 pl-2">
        <h3
          className={cn(
            'min-w-0 flex-1 truncate text-sm font-semibold leading-5',
            isDone ? 'text-gray-500' : 'text-gray-900',
          )}
          title={task.title}
        >
          {task.title}
        </h3>
        {isDone && (
          <span
            className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:text-emerald-300"
            title={task.completed_at ? `完成于 ${formatDateTime(task.completed_at)}` : '已完成'}
          >
            ✓ 已完成
          </span>
        )}
        {isSelfAssigned && (
          <span
            className="shrink-0 rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-violet-600 ring-1 ring-inset ring-violet-500/20 dark:text-violet-300"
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
            'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none ring-1 ring-inset',
            categoryTone(task.category),
          )}
          title={`任务种类：${task.category}`}
        >
          {task.category}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleExpanded();
          }}
          className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full bg-brand-soft px-2 text-[11px] font-semibold text-brand-deep ring-1 ring-inset ring-brand/25 transition-colors hover:bg-brand/15"
          aria-expanded={expanded}
          aria-label={expanded ? '收起任务详情' : '展开任务详情'}
          title={expanded ? '收起详情' : '展开详情'}
        >
          {expanded ? '收起' : '展开'}
          <ChevronDown
            className={cn('h-3 w-3 transition-transform', expanded && 'rotate-180')}
          />
        </button>
      </div>

      {/* 信息区：收起时只显示关系/截止/负责人；点击卡片或箭头展开完整信息 */}
      {expanded ? (
        <div className="mb-2 space-y-1 pl-2 text-[11px]">
          <InfoRow
            icon={<span className={cn('h-1.5 w-1.5 rounded-full', barCls)} />}
            tone={cn(COLOR_META[color].soft, COLOR_META[color].softText, 'ring-black/5')}
          >
            <span className="font-medium">{COLOR_META[color].label}</span>
          </InfoRow>

          <InfoRow
            icon={<Clock3 className="h-2.5 w-2.5" />}
            tone="bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"
          >
            <span className="text-gray-600 dark:text-gray-400">
              截止{' '}
              <span className="font-semibold text-gray-800 dark:text-gray-200">
                {formatDateTime(task.due_at)}
              </span>
            </span>
            {isOverdue && (
              <span className="ml-1 rounded bg-red-500/10 px-1 py-0.5 font-semibold text-red-600 ring-1 ring-inset ring-red-500/20 dark:text-red-400">
                已逾期{overdueDays > 0 ? ` ${overdueDays} 天` : ''}
              </span>
            )}
          </InfoRow>

          {task.targetUser && (
            <InfoRow
              icon={<UserRound className="h-2.5 w-2.5" />}
              tone="bg-[#4F86C6]/10 text-[#3A6CA8] ring-[#4F86C6]/20 dark:text-[#8AB4E8]"
            >
              <span className="text-gray-600 dark:text-gray-400">指派给 </span>
              <span className="font-semibold text-[#3A6CA8] dark:text-[#8AB4E8]">
                {task.targetUser.display_name}
              </span>
            </InfoRow>
          )}

          <InfoRow
            icon={<Pencil className="h-2.5 w-2.5" />}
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
              icon={<Sparkles className="h-2.5 w-2.5" />}
              tone="bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-300"
            >
              <span className="font-medium text-violet-600 dark:text-violet-300">
                本人自建任务
              </span>
            </InfoRow>
          )}

          {task.target_group_id === null && task.target_user_id === null && (
            <InfoRow
              icon={<UsersRound className="h-2.5 w-2.5" />}
              tone="bg-[#4E9A7C]/10 text-[#377A5F] ring-[#4E9A7C]/20 dark:text-[#7FC5A6]"
            >
              <span className="font-medium text-[#377A5F] dark:text-[#7FC5A6]">全员可见</span>
            </InfoRow>
          )}
        </div>
      ) : (
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 pl-2 text-[11px]">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium',
              COLOR_META[color].soft,
              COLOR_META[color].softText,
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', barCls)} />
            {COLOR_META[color].label}
          </span>
          <span className="inline-flex items-center gap-1 text-gray-600 dark:text-gray-400">
            <Clock3 className="h-3 w-3 text-amber-600" />
            截止{' '}
            <span className="font-semibold text-gray-800 dark:text-gray-200">
              {formatDateTime(task.due_at)}
            </span>
          </span>
          {isOverdue && (
            <span className="rounded bg-red-500/10 px-1 py-0.5 font-semibold text-red-600 ring-1 ring-inset ring-red-500/20 dark:text-red-400">
              已逾期{overdueDays > 0 ? ` ${overdueDays} 天` : ''}
            </span>
          )}
          {task.targetUser && (
            <span className="inline-flex items-center gap-1 text-[#3A6CA8] dark:text-[#8AB4E8]">
              <UserRound className="h-3 w-3" />
              指派给
              <span className="font-semibold">
                {task.targetUser.id === me.id ? '你' : task.targetUser.display_name}
              </span>
            </span>
          )}
        </div>
      )}

      {/* 备注：展开后显示，浅琥珀底色块 + 左侧强调线 */}
      {expanded && task.notes && (
        <div className="mb-2 line-clamp-2 rounded border-l-2 border-amber-400/70 bg-amber-500/[0.06] px-2 py-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
          {renderSimpleMarkdown(task.notes)}
        </div>
      )}

      {/* 认领区：展开后显示，独立的浅灰底小条 */}
      {expanded && (
        <div className="mt-auto flex items-center gap-1.5 rounded-lg bg-black/[0.025] px-1.5 py-1 ring-1 ring-inset ring-black/[0.04] dark:bg-white/[0.04] dark:ring-white/5">
          <span className="shrink-0 text-[10px] font-medium text-gray-500">认领</span>
          <div className="flex -space-x-1.5">
            {task.claimants.length === 0 ? (
              <span className="text-[11px] text-gray-400">暂无认领者</span>
            ) : (
              task.claimants.map((c) => (
                <UserAvatar key={c.id} user={c} size={22} className="ring-2 ring-white" />
              ))
            )}
          </div>
          {task.claimants[0]?.talents?.length ? (
            <span className="rounded bg-sun-soft px-1 py-0.5 text-[10px] font-medium leading-none text-[#A86A00] dark:text-amber-300">
              {task.claimants[0].talents.join(' ')}
            </span>
          ) : null}
        </div>
      )}

      {/* 操作区：顶部细分隔线，按钮按语义使用绿 / 琥珀 / 蓝，管理操作为淡底悬停 */}
      {showActions && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-black/5 pt-2 dark:border-white/10">
          {canCompleteTask && !isDone && (
            <button
              onClick={() => complete.mutate(task.id)}
              disabled={complete.isPending}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm shadow-emerald-500/20 transition-colors hover:bg-emerald-600 disabled:opacity-50"
            >
              <Check className="h-3 w-3" />
              完成
            </button>
          )}
          {canDelayTask && !isDone && (
            delayPending ? (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-500/20 dark:text-amber-300"
                title="已通知组长/管理员，等待调整截止日期"
              >
                <Clock3 className="h-3 w-3" />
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
                className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm shadow-amber-500/20 transition-colors hover:bg-amber-600 disabled:opacity-50"
              >
                <Clock3 className="h-3 w-3" />
                我需要更多时间
              </button>
            )
          )}
          {canChangeTaskDeadline && (
            <button
              onClick={openDeadlineModal}
              className="inline-flex items-center gap-1 rounded-md border border-[#4F86C6]/30 bg-[#4F86C6]/5 px-2.5 py-1 text-[11px] font-medium text-[#3A6CA8] transition-colors hover:bg-[#4F86C6]/10 dark:text-[#8AB4E8]"
            >
              <CalendarClock className="h-3 w-3" />
              改截止
            </button>
          )}
          {canManage && (
            <div className="ml-auto flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-brand/10 hover:text-brand"
                aria-label="编辑任务"
                title="编辑任务"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`确定删除任务「${task.title}」吗？此操作不可撤销。`)) {
                    remove.mutate(task.id);
                  }
                }}
                disabled={remove.isPending}
                className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40"
                aria-label="删除任务"
                title="删除任务"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      <ReactionBar task={task} profilesById={profilesById} compact />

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
