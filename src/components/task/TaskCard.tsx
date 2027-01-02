import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  AtSign,
  CalendarClock,
  Check,
  Clock3,
  Lock,
  LockOpen,
  Pencil,
  Trash2,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import {
  COLOR_META,
  collectiveAssigneeLabel,
  deriveColor,
  isCollectiveTask,
  relationLabel,
} from '../../lib/deriveColor';
import { categoryTone } from '../../lib/taskStyle';
import {
  canChangeDeadline,
  canComplete,
  canDelay,
  canParticipate,
  isAdmin,
} from '../../lib/rbac';
import { mentionsUser } from '../../lib/mentions';
import {
  useChangeDeadline,
  useCompleteTask,
  useDelayTask,
  useDeleteTask,
} from '../../hooks/queries/useTaskActions';
import { useGroupNameMap } from '../../hooks/queries/useGroups';
import {
  useSetParticipation,
  useTaskParticipations,
} from '../../hooks/queries/useTaskParticipation';
import { TaskCreateModal } from './TaskCreateModal';
import { TaskParticipationModal } from './TaskParticipationModal';
import { DeadlinePicker } from './DeadlinePicker';
import { ReactionBar } from './ReactionBar';
import { renderSimpleMarkdown } from '../../lib/markdown';
import { useLockedTasks } from '../../lib/lockedTasks';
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
          'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded',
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
  /** 默认展开全部详情（日历抽屉等需要完整信息的场景）；任务墙由鼠标悬停展开。 */
  defaultExpanded?: boolean;
}) {
  // 桌面端鼠标悬停展开；触屏无 hover，保留点击卡片展开
  const [hasHover] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches,
  );
  const hoverDriven = hasHover && !defaultExpanded;
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [clickExpanded, setClickExpanded] = useState(defaultExpanded);
  const { ids: lockedIds, toggle: toggleLock } = useLockedTasks(me.id);
  const locked = lockedIds.has(task.id);
  const expanded = locked || (hoverDriven ? hoverExpanded : clickExpanded);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );
  const navigate = useNavigate();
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
  // 蓝色任务明确区分「全员任务」与「「某组」全组任务」
  const groupNameById = useGroupNameMap();
  const groupName = task.target_group_id ? (groupNameById.get(task.target_group_id) ?? null) : null;
  const colorLabel = relationLabel(task, color, groupName);
  // 「指派给」：集体任务写明「全员」或「「组名」全组」；个人任务跨组时补充对方组名
  const collectiveTarget = collectiveAssigneeLabel(task, groupName);
  const assigneeGroupName =
    task.targetUser?.group_id && task.targetUser.group_id !== me.group_id
      ? (groupNameById.get(task.targetUser.group_id) ?? null)
      : null;
  // 重要任务：红色感叹号 + 卡片高亮（已完成任务不再强调）
  const important = !!task.is_important && task.status !== 'done';
  // 蓝色集体任务（全员 / 本组全组）：用「我能做到 / 我不能做到」替代「我需要更多时间」
  const isBlueCollective = color === 'blue' && isCollectiveTask(task);
  const { data: participationData } = useTaskParticipations();
  const setParticipation = useSetParticipation();
  const [participationOpen, setParticipationOpen] = useState(false);
  const participationAvailable = participationData?.available ?? false;
  const taskParticipations = useMemo(
    () => (participationData?.rows ?? []).filter((r) => r.task_id === task.id),
    [participationData, task.id],
  );
  const myChoice = taskParticipations.find((r) => r.user_id === me.id)?.can_do ?? null;
  const canAnswerParticipation = canParticipate(task, me);

  const isOverdue = task.status !== 'done' && new Date(task.due_at).getTime() < Date.now();
  const overdueDays = daysOverdue(task.due_at);

  // @提及：标题或备注里 @ 了我 → 卡片常驻「@ 了你」徽标，备注里高亮 @我
  const mentionNames = useMemo(
    () =>
      profilesById
        ? [...new Set([...profilesById.values()].map((p) => p.display_name))]
        : [],
    [profilesById],
  );
  const mentionedMe = useMemo(
    () =>
      mentionsUser(task.title, me.display_name) ||
      mentionsUser(task.notes, me.display_name),
    [task.title, task.notes, me.display_name],
  );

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
  const isMine = task.target_user_id === me.id;
  // 已完成任务统一用绿色完成条 + 灰色卡面 + 「✓ 已完成」徽标，与「其他组的任务」（灰条）区分开
  const barCls = isDone ? 'bg-emerald-500' : COLOR_META[color].bar;
  // 蓝色集体任务即使没有完成/改期权限，也要显示「我能做到 / 我不能做到 / 参与情况」操作区
  const showParticipation = isBlueCollective && !isDone;
  const showActions =
    (!isDone && (canCompleteTask || canDelayTask || showParticipation)) ||
    canChangeTaskDeadline ||
    canManage;

  const handleMouseEnter = () => {
    if (!hoverDriven) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHoverExpanded(true), 60);
  };
  const handleMouseLeave = () => {
    if (!hoverDriven) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHoverExpanded(false), 120);
  };
  const handleCardClick = (e: MouseEvent<HTMLDivElement>) => {
    if (hoverDriven) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, label, [role="dialog"]')) return;
    setClickExpanded((v) => !v);
  };

  return (
    <div
      id={`task-card-${task.id}`}
      data-mentioned-me={mentionedMe ? 'true' : undefined}
      data-important={important ? 'true' : undefined}
      onClick={handleCardClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={cn(
        'group relative flex flex-col rounded-xl border p-3 shadow-sm transition-all',
        hoverDriven ? 'cursor-default' : 'cursor-pointer',
        isDone
          ? 'border-emerald-500/20 bg-black/[0.025] dark:bg-white/[0.03]'
          : important
            ? 'border-rose-400/80 bg-rose-50/60 shadow-rose-500/10 dark:border-rose-500/50 dark:bg-rose-500/[0.08]'
            : 'border-black/5 bg-[var(--tp-surface)]',
        mentionedMe && !isDone && 'ring-1 ring-amber-400/70',
        important && !mentionedMe && 'ring-1 ring-rose-400/40',
        'hover:border-brand/50 hover:shadow-md hover:shadow-brand/10',
        highlight && 'animate-pulse ring-2 ring-brand',
      )}
    >
      <span
        className={cn(
          'absolute left-0 top-3 h-[calc(100%-1.5rem)] w-1 rounded-full transition-all group-hover:w-1.5 group-hover:brightness-110',
          barCls,
        )}
      />
      {!defaultExpanded && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleLock(task.id);
          }}
          aria-label={locked ? '解锁展开' : '锁定展开'}
          aria-pressed={locked}
          title={locked ? '已锁定展开，点击解锁' : '锁定展开（移开鼠标也保持展开）'}
          className={cn(
            'absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-md transition-colors',
            locked
              ? 'bg-brand text-white shadow-sm shadow-brand/20'
              : 'text-gray-400 hover:bg-black/5 hover:text-brand dark:hover:bg-white/10',
          )}
        >
          {locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
        </button>
      )}

      {/* 标题独占一行完整显示，徽标另起一行，避免标题被挤到省略号 */}
      <div className="mb-1.5 pl-2">
        <div className="flex items-start gap-1.5">
          {important && (
            <span
              data-testid="important-mark"
              className="mt-px inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500 text-sm font-black leading-none text-white shadow-sm shadow-rose-500/30"
              title="重要任务：请优先处理"
              aria-label="重要任务"
            >
              !
            </span>
          )}
          <h3
            className={cn(
              'min-w-0 flex-1 break-words pr-6 text-sm font-semibold leading-5 transition-colors group-hover:font-bold group-hover:text-brand-deep',
              isDone
                ? 'text-gray-500'
                : important
                  ? 'text-rose-950 dark:text-rose-50'
                  : 'text-gray-900',
            )}
            title={task.title}
          >
            {task.title}
          </h3>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {important && (
            <span
              data-testid="important-badge"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
              title="重要任务"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              重要
            </span>
          )}
          {isDone && (
            <span
              className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 dark:text-emerald-300"
              title={task.completed_at ? `完成于 ${formatDateTime(task.completed_at)}` : '已完成'}
            >
              ✓ 已完成
            </span>
          )}
          {isSelfAssigned && (
            <span
              className="shrink-0 rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-violet-600 dark:text-violet-300"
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
              'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none',
              categoryTone(task.category),
            )}
            title={`任务种类：${task.category}`}
          >
            {task.category}
          </span>
          {mentionedMe && (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-950"
              title="任务标题或备注里 @ 了你"
            >
              <AtSign className="h-2.5 w-2.5" />
              提到了你
            </span>
          )}
        </div>
      </div>

      {/* 信息区：只列一次同一类信息；关系徽标/自建徽标/种类徽标已在标题区给出 */}
      {expanded ? (
        <div className="mb-2 space-y-1 pl-2 text-[11px]">
          <InfoRow
            icon={<span className={cn('h-1.5 w-1.5 rounded-full', barCls)} />}
            tone={cn(COLOR_META[color].soft, COLOR_META[color].softText, 'ring-black/5')}
          >
            <span className="font-medium">{colorLabel}</span>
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
              <span className="ml-1 rounded bg-red-500/10 px-1 py-0.5 font-semibold text-red-600 dark:text-red-400">
                已逾期{overdueDays > 0 ? ` ${overdueDays} 天` : ''}
              </span>
            )}
          </InfoRow>

          {/* 「指派给我」已由上方关系行说明，避免同一张卡重复显示两次；集体任务写明「全员」或「「组名」全组」 */}
          {collectiveTarget ? (
            <InfoRow
              icon={
                task.target_group_id ? (
                  <Users className="h-2.5 w-2.5" />
                ) : (
                  <UserRound className="h-2.5 w-2.5" />
                )
              }
              tone="bg-[#4F86C6]/10 text-[#3A6CA8] ring-[#4F86C6]/20 dark:text-[#8AB4E8]"
            >
              <span data-testid="task-assignee" className="text-gray-600 dark:text-gray-400">
                指派给{' '}
                <span className="font-semibold text-[#3A6CA8] dark:text-[#8AB4E8]">
                  {collectiveTarget}
                </span>
              </span>
            </InfoRow>
          ) : (
            task.targetUser &&
            !isMine && (
              <InfoRow
                icon={<UserRound className="h-2.5 w-2.5" />}
                tone="bg-[#4F86C6]/10 text-[#3A6CA8] ring-[#4F86C6]/20 dark:text-[#8AB4E8]"
              >
                <span data-testid="task-assignee" className="text-gray-600 dark:text-gray-400">
                  指派给{' '}
                  <span className="font-semibold text-[#3A6CA8] dark:text-[#8AB4E8]">
                    {task.targetUser.display_name}
                  </span>
                  {assigneeGroupName && (
                    <span
                      data-testid="task-assignee-group"
                      className="ml-1 rounded bg-[#4F86C6]/10 px-1 py-0.5 text-[10px] font-medium text-[#3A6CA8] dark:text-[#8AB4E8]"
                    >
                      {assigneeGroupName}
                    </span>
                  )}
                </span>
              </InfoRow>
            )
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
            {colorLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-gray-600 dark:text-gray-400">
            <Clock3 className="h-3 w-3 text-amber-600" />
            截止{' '}
            <span className="font-semibold text-gray-800 dark:text-gray-200">
              {formatDateTime(task.due_at)}
            </span>
          </span>
          {isOverdue && (
            <span className="rounded bg-red-500/10 px-1 py-0.5 font-semibold text-red-600 dark:text-red-400">
              已逾期{overdueDays > 0 ? ` ${overdueDays} 天` : ''}
            </span>
          )}
          {collectiveTarget ? (
            <span
              data-testid="task-assignee"
              className="inline-flex items-center gap-1 text-[#3A6CA8] dark:text-[#8AB4E8]"
            >
              {task.target_group_id ? (
                <Users className="h-3 w-3" />
              ) : (
                <UserRound className="h-3 w-3" />
              )}
              指派给
              <span className="font-semibold">{collectiveTarget}</span>
            </span>
          ) : (
            task.targetUser &&
            !isMine && (
              <span
                data-testid="task-assignee"
                className="inline-flex items-center gap-1 text-[#3A6CA8] dark:text-[#8AB4E8]"
              >
                <UserRound className="h-3 w-3" />
                指派给
                <span className="font-semibold">{task.targetUser.display_name}</span>
                {assigneeGroupName && (
                  <span
                    data-testid="task-assignee-group"
                    className="rounded bg-[#4F86C6]/10 px-1 py-px text-[10px] font-medium"
                  >
                    {assigneeGroupName}
                  </span>
                )}
              </span>
            )
          )}
        </div>
      )}

      {expanded && (
        <div className="mb-2 pl-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/chat?ref=task:${task.id}`);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-[#4F86C6]/5 px-2 py-1 text-[11px] font-medium text-[#3A6CA8] transition-colors hover:bg-[#4F86C6]/10 dark:text-[#8AB4E8]"
            title="到已有聊天会话里讨论这个任务"
          >
            💬 到聊天讨论
          </button>
        </div>
      )}

      {/* 备注：展开后显示，浅琥珀底色块 + 左侧强调线；@ 提及高亮 */}
      {expanded && task.notes && (
        <div
          className={cn(
            'mb-2 rounded border-l-2 border-amber-400/70 bg-amber-500/[0.06] px-2 py-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300',
            mentionedMe ? 'break-words' : 'line-clamp-2',
          )}
        >
          {renderSimpleMarkdown(task.notes, {
            names: mentionNames,
            meName: me.display_name,
          })}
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
          {/* 蓝色集体任务（全员 / 本组全组）：不提供「我需要更多时间」，改为参与表态 */}
          {isBlueCollective && !isDone && (
            <>
              {canAnswerParticipation && (
                <>
                  <button
                    type="button"
                    data-testid="participation-can"
                    disabled={!participationAvailable || setParticipation.isPending}
                    aria-pressed={myChoice === true}
                    title={
                      !participationAvailable
                        ? '参与表态功能即将上线，等后端部署后即可使用'
                        : myChoice === true
                          ? '你已表态「我能做到」，再点一次取消'
                          : '表态：我能做到'
                    }
                    onClick={() =>
                      setParticipation.mutate({
                        taskId: task.id,
                        userId: me.id,
                        canDo: myChoice === true ? null : true,
                      })
                    }
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                      myChoice === true
                        ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/20 hover:bg-emerald-600'
                        : 'border border-emerald-500/40 bg-emerald-500/5 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300',
                    )}
                  >
                    <Check className="h-3 w-3" />
                    我能做到
                  </button>
                  <button
                    type="button"
                    data-testid="participation-cannot"
                    disabled={!participationAvailable || setParticipation.isPending}
                    aria-pressed={myChoice === false}
                    title={
                      !participationAvailable
                        ? '参与表态功能即将上线，等后端部署后即可使用'
                        : myChoice === false
                          ? '你已表态「我不能做到」，再点一次取消'
                          : '表态：我不能做到'
                    }
                    onClick={() =>
                      setParticipation.mutate({
                        taskId: task.id,
                        userId: me.id,
                        canDo: myChoice === false ? null : false,
                      })
                    }
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                      myChoice === false
                        ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/20 hover:bg-rose-600'
                        : 'border border-rose-400/40 bg-rose-500/5 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300',
                    )}
                  >
                    <XCircle className="h-3 w-3" />
                    我不能做到
                  </button>
                </>
              )}
              <button
                type="button"
                data-testid="participation-view"
                onClick={() => setParticipationOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-[#4F86C6]/25 bg-[#4F86C6]/5 px-2.5 py-1 text-[11px] font-medium text-[#3A6CA8] transition-colors hover:bg-[#4F86C6]/10 dark:text-[#8AB4E8]"
                title="查看谁能做到、谁不能做到、谁还没表态"
              >
                <Users className="h-3 w-3" />
                参与情况
                {participationAvailable && taskParticipations.length > 0
                  ? ` ${taskParticipations.length}`
                  : ''}
              </button>
            </>
          )}
          {canDelayTask && !isDone && (
            delayPending ? (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"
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
              className="inline-flex items-center gap-1 rounded-md border border-[#4F86C6]/25 bg-[#4F86C6]/5 px-2.5 py-1 text-[11px] font-medium text-[#3A6CA8] transition-colors hover:bg-[#4F86C6]/10 dark:text-[#8AB4E8]"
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

      {/* 鼓励只在已完成任务上出现 */}
      {isDone && <ReactionBar task={task} profilesById={profilesById} compact />}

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
        <div>
          <div className="mb-1.5 text-sm font-medium text-gray-700">新截止日期</div>
          <DeadlinePicker value={newDue} onChange={setNewDue} />
        </div>
        <p className="mt-2 text-xs text-gray-400">
          调整后任务负责人将收到含新旧日期对比的通知。
        </p>
      </Modal>

      {editOpen && (
        <TaskCreateModal open={editOpen} onClose={() => setEditOpen(false)} editTask={task} />
      )}

      {isBlueCollective && (
        <TaskParticipationModal
          open={participationOpen}
          onClose={() => setParticipationOpen(false)}
          task={task}
          me={me}
        />
      )}
    </div>
  );
}
