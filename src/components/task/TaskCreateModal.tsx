import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../lib/rbac';
import { insertTaskCompat, markTaskImportantCompat } from '../../lib/taskWrite';
import { useUpdateTask } from '../../hooks/queries/useTaskActions';
import { useGroups } from '../../hooks/queries/useGroups';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Button } from '../ui/Button';
import { DeadlinePicker, defaultDeadlineLocal } from './DeadlinePicker';
import {
  TASK_TYPE_OPTIONS,
  TIME_STATUS_COLOR,
  type Profile,
  type TaskType,
  type TaskWithRelations,
  type TimeStatus,
} from '../../types/database';
import { TIME_STATUS_HINT } from '../../lib/timeStatus';

export interface IdeaTaskDraftInput {
  title: string;
  category: TaskType;
  dueAt: string;
  targetGroupId: string | null;
  targetUserId: string | null;
  notes: string | null;
  /** 是否标记为重要任务（字段未部署时降级为普通任务）。 */
  isImportant?: boolean;
}
import { cn } from '../ui/cn';

type AssignMode = 'self' | 'all' | 'group' | 'user';

/** 成员时间状态小徽标（指派给个人时显示在候选人名字旁；未设置为灰色「未设置」）。 */
function TimeStatusPill({ status }: { status: TimeStatus | null }) {
  if (!status) {
    return (
      <span
        data-testid="user-time-status"
        data-status=""
        title="对方还没设置本周时间状态"
        className="inline-flex shrink-0 items-center rounded-full bg-black/[0.04] px-1.5 py-0.5 text-[10px] font-medium leading-none text-gray-400 dark:bg-white/[0.06] dark:text-gray-400"
      >
        未设置
      </span>
    );
  }
  const color = TIME_STATUS_COLOR[status];
  return (
    <span
      data-testid="user-time-status"
      data-status={status}
      title={TIME_STATUS_HINT[status]}
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none"
      style={{ backgroundColor: `${color}1f`, color }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {status}
    </span>
  );
}

/** ISO 时间转为 datetime-local 输入框所需的本地时间字符串 */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TaskCreateModal({
  open,
  onClose,
  editTask,
  prefill,
  assignTarget,
  onCreated,
  defaultDueAt,
  onCreateFromIdea,
}: {
  open: boolean;
  onClose: () => void;
  editTask?: TaskWithRelations | null;
  /** 新建模式的预填内容（启发箱转任务：标题=清晰化文本，notes=原始想法）。 */
  prefill?: { title?: string; notes?: string } | null;
  /** 新建模式预选的负责人（人员页面「分配任务」带入）。 */
  assignTarget?: Profile | null;
  /** 创建成功后回调，参数为新任务 id（启发箱回写立项状态用）。 */
  onCreated?: (taskId: string) => void;
  /** 新建模式预填的截止日期（日历页点某天新建时带入，ISO 字符串）。 */
  defaultDueAt?: string | null;
  /** 想法箱「转为任务」：由调用方原子化创建并返回任务 id。 */
  onCreateFromIdea?: (draft: IdeaTaskDraftInput) => Promise<string>;
}) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const update = useUpdateTask();
  const editing = !!editTask;

  useEffect(() => {
    if (!open) {
      setNotesMentionOpen(false);
      return;
    }
    if (editTask) {
      setTitle(editTask.title);
      setType(editTask.category);
      setDeadline(toLocalInput(editTask.due_at));
      setNotes(editTask.notes ?? '');
      setAssignMode(editTask.target_user_id ? 'user' : editTask.target_group_id ? 'group' : 'all');
      setTargetGroup(editTask.target_group_id ?? '');
      setTargetUser(editTask.target_user_id ?? '');
      setIsImportant(!!editTask.is_important);
    } else if (assignTarget) {
      // 从人员页面「分配任务」进入：预选该成员为负责人
      setTitle(prefill?.title ?? '');
      setType('剪辑');
      setDeadline(defaultDueAt ? toLocalInput(defaultDueAt) : defaultDeadlineLocal());
      setNotes(prefill?.notes ?? '');
      setAssignMode('user');
      setTargetGroup('');
      setTargetUser(assignTarget.id);
      setIsImportant(false);
    } else {
      setTitle(prefill?.title ?? '');
      setType('剪辑');
      setDeadline(defaultDueAt ? toLocalInput(defaultDueAt) : defaultDeadlineLocal());
      setNotes(prefill?.notes ?? '');
      // 普通组员默认给自己建单；管理员默认全员任务（可切换为全组 / 个人）
      setAssignMode(isAdmin(profile) ? 'all' : 'self');
      setTargetGroup('');
      setTargetUser('');
      setIsImportant(false);
    }
  }, [open, editTask, prefill, assignTarget, defaultDueAt]);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TaskType>('剪辑');
  const [deadline, setDeadline] = useState('');
  const [assignMode, setAssignMode] = useState<AssignMode>('all');
  const [targetGroup, setTargetGroup] = useState('');
  const [targetUser, setTargetUser] = useState('');
  const [isImportant, setIsImportant] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesMentionOpen, setNotesMentionOpen] = useState(false);
  const [notesMentionQuery, setNotesMentionQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 输入框末尾正在输入的 @片段（含「请@张三」这种紧贴前文的写法）
  const MENTION_TAIL = /@([^\s@]*)$/;

  function onNotesChange(value: string) {
    setNotes(value);
    const m = value.match(MENTION_TAIL);
    if (m) {
      setNotesMentionOpen(true);
      setNotesMentionQuery(m[1]);
    } else {
      setNotesMentionOpen(false);
    }
  }

  function applyNotesMention(name: string) {
    setNotes((t) => t.replace(MENTION_TAIL, `@${name} `));
    setNotesMentionOpen(false);
    setNotesMentionQuery('');
  }

  const { data: groups = [] } = useGroups();

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles-all'],
    staleTime: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });
  const groupNameById = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const admin = isAdmin(profile);
  const myGroupId = profile?.group_id ?? null;
  const notesMentionMatches = notesMentionOpen
    ? profiles
        .filter((p) => p.id !== profile?.id)
        .filter((p) => p.display_name.toLowerCase().includes(notesMentionQuery.toLowerCase()))
        .slice(0, 6)
    : [];
  // 只有管理员/组长可以把任务指派给别人或组；全员任务仅管理员可分配
  const canAssignOthers = admin || profile?.role === 'L2_leader';
  const canCreateAll = admin;
  // L2 组长仅限本组：组选项只剩本组，个人候选只剩本组成员
  const groupOptions = admin ? groups : groups.filter((g) => g.id === myGroupId);
  const userCandidates = admin ? profiles : profiles.filter((p) => p.group_id === myGroupId);
  const selectedCandidate = userCandidates.find((p) => p.id === targetUser) ?? null;

  const chooseAssignMode = (mode: AssignMode) => {
    setAssignMode(mode);
    setTargetUser('');
    if (mode === 'group') {
      // 组长只有本组可选，直接预选；管理员需手动选组
      setTargetGroup((prev) => prev || (admin ? '' : (myGroupId ?? '')));
    } else {
      setTargetGroup('');
    }
  };

  async function handleSubmit() {
    if (!profile || !title.trim() || !deadline) return;
    if (assignMode === 'user' && !targetUser) {
      toast.error('请先选择要指派的人员');
      return;
    }
    if (assignMode === 'group' && !targetGroup) {
      toast.error('请先选择要分配的全组');
      return;
    }
    const finalTargetGroupId = assignMode === 'group' ? targetGroup : null;
    // self = 自己给自己建单：负责人写本人，任务在任务墙正常显示并带「自建」标记
    const finalTargetUserId =
      assignMode === 'self' ? profile.id : assignMode === 'user' ? (targetUser || null) : null;
    setSubmitting(true);
    try {
      if (editing && editTask) {
        await update.mutateAsync({
          taskId: editTask.id,
          title: title.trim(),
          category: type,
          dueAt: new Date(deadline).toISOString(),
          notes: notes.trim() || null,
          targetUserId: finalTargetUserId,
          targetGroupId: finalTargetGroupId,
          isImportant,
          wasImportant: !!editTask.is_important,
        });
      } else if (onCreateFromIdea) {
        const newId = await onCreateFromIdea({
          title: title.trim(),
          category: type,
          dueAt: new Date(deadline).toISOString(),
          targetGroupId: finalTargetGroupId,
          targetUserId: finalTargetUserId,
          notes: notes.trim() || null,
          isImportant,
        });
        if (newId && isImportant) {
          const ok = await markTaskImportantCompat(newId);
          if (ok) toast.success('想法已立项为任务');
          else toast.info('想法已立项；「重要」标记需等后端部署 is_important 字段后才生效');
        } else {
          toast.success('想法已立项为任务');
        }
        if (newId) onCreated?.(newId);
      } else {
        const created = await insertTaskCompat(
          {
            title: title.trim(),
            category: type,
            due_at: new Date(deadline).toISOString(),
            target_group_id: finalTargetGroupId,
            target_user_id: finalTargetUserId,
            notes: notes.trim() || null,
            created_by: profile.id,
            status: 'open',
            completed_at: null,
            min_claimants: 1,
            max_claimants: 1,
          },
          isImportant,
        );
        if (created.importantDropped) {
          toast.info('任务已创建；「重要」标记需等后端部署 is_important 字段后才生效');
        } else {
          toast.success('任务已创建');
        }
        if (created.id) onCreated?.(created.id);
      }
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['task-due-map'] });
      onClose();
    } catch (e) {
      toast.error(`${editing ? '更新' : '创建'}任务失败：` + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSubmitting(false);
    }
  }

  const selectClass = 'tp-surface tp-border h-11 w-full border px-3 text-sm outline-none';
  const modeBtn = (active: boolean) =>
    cn(
      'rounded-lg border px-2 py-2 text-sm transition-colors',
      active
        ? 'border-brand bg-brand-soft font-medium text-brand-deep'
        : 'border-black/10 text-gray-600 hover:bg-black/[0.03]',
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? '编辑任务' : '新建任务'}
      subtitle={
        editing
          ? '修改任务信息后保存'
          : onCreateFromIdea
            ? '由想法立项：确认负责人与截止日期后创建'
            : admin
              ? '可分配给全员 / 任意组 / 指定个人'
              : '默认给自己建单，组长可分配本组'
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">任务标题</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="项目 / 视频名称" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">种类</label>
          <select
            className={selectClass}
            value={type}
            onChange={(e) => setType(e.target.value as TaskType)}
          >
            {TASK_TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">截止时间</label>
          <DeadlinePicker value={deadline} onChange={setDeadline} />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">指派对象</label>
          <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              data-testid="assign-mode-self"
              onClick={() => chooseAssignMode('self')}
              className={modeBtn(assignMode === 'self')}
            >
              我自己
            </button>
            <button
              type="button"
              data-testid="assign-mode-all"
              onClick={() => chooseAssignMode('all')}
              disabled={!canCreateAll}
              title={canCreateAll ? '分配给所有人（全员任务）' : '仅管理员可分配给全员'}
              className={cn(modeBtn(assignMode === 'all'), 'disabled:cursor-not-allowed disabled:opacity-40')}
            >
              全员
            </button>
            <button
              type="button"
              data-testid="assign-mode-group"
              onClick={() => chooseAssignMode('group')}
              disabled={!canAssignOthers}
              title={canAssignOthers ? '分配给某个组的全体成员（全组任务）' : '仅组长或管理员可指派给全组'}
              className={cn(modeBtn(assignMode === 'group'), 'disabled:cursor-not-allowed disabled:opacity-40')}
            >
              全组
            </button>
            <button
              type="button"
              data-testid="assign-mode-user"
              onClick={() => chooseAssignMode('user')}
              disabled={!canAssignOthers || (!admin && myGroupId === null)}
              title={canAssignOthers ? '指派给某位成员' : '仅组长或管理员可指派给他人'}
              className={cn(modeBtn(assignMode === 'user'), 'disabled:cursor-not-allowed disabled:opacity-40')}
            >
              指派给个人
            </button>
          </div>
          {!canAssignOthers && (
            <p className="mb-2 text-xs text-gray-400">
              你可以给自己创建任务；需要指派给他人、全组或全员，请找组长或管理员。
            </p>
          )}
          {assignMode === 'self' ? (
            <p className="rounded-lg bg-black/[0.03] px-3 py-2 text-xs text-gray-500 dark:bg-white/5">
              任务负责人是你自己，创建后在任务墙标记「自建」，可正常点完成与申请延期。
            </p>
          ) : assignMode === 'all' ? (
            <p
              data-testid="assign-all-hint"
              className="rounded-lg bg-[#4F86C6]/5 px-3 py-2 text-xs text-[#3A6CA8] dark:text-[#8AB4E8]"
            >
              全员任务：所有成员都能看到，卡片会标明「全员任务」，并可在卡片上选择「我能做到 / 我不能做到」。
            </p>
          ) : assignMode === 'group' ? (
            <div className="space-y-1.5">
              <select
                data-testid="assign-group-select"
                className={selectClass}
                value={targetGroup}
                onChange={(e) => setTargetGroup(e.target.value)}
                aria-label="选择全组"
              >
                <option value="">请选择全组（某个组的全体成员）</option>
                {groupOptions.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}（全组）
                  </option>
                ))}
              </select>
              <p
                data-testid="assign-group-hint"
                className="rounded-lg bg-[#4F86C6]/5 px-3 py-2 text-xs text-[#3A6CA8] dark:text-[#8AB4E8]"
              >
                全组任务：只针对所选组的全体成员，卡片会明确写出组名（如「剪辑组」全组任务）；组员可选择「我能做到 / 我不能做到」。
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div
                data-testid="assign-user-list"
                role="radiogroup"
                aria-label="选择人员（附时间状态）"
                className="grid max-h-60 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2"
              >
                {userCandidates.map((p) => {
                  const selected = targetUser === p.id;
                  const groupName = p.group_id ? groupNameById.get(p.group_id) : null;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid="assign-user-option"
                      data-user-id={p.id}
                      data-user-name={p.display_name}
                      data-time-status={p.time_status ?? ''}
                      onClick={() => setTargetUser(p.id)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors',
                        selected
                          ? 'border-brand bg-brand-soft text-brand-deep ring-1 ring-brand/30'
                          : 'border-black/10 hover:border-brand/30 hover:bg-black/[0.02] dark:border-white/10 dark:hover:bg-white/5',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block truncate font-medium',
                            selected ? 'text-brand-deep' : 'text-gray-800 dark:text-gray-100',
                          )}
                        >
                          {p.display_name}
                        </span>
                        {admin && groupName && p.group_id !== myGroupId && (
                          <span className="block truncate text-[10px] text-gray-400">{groupName}</span>
                        )}
                      </span>
                      <TimeStatusPill status={p.time_status ?? null} />
                    </button>
                  );
                })}
              </div>
              {userCandidates.length === 0 && (
                <p className="rounded-lg bg-black/[0.03] px-3 py-2 text-xs text-gray-500 dark:bg-white/5">
                  暂无可指派的成员
                </p>
              )}
              {selectedCandidate ? (
                <p
                  data-testid="assign-user-hint"
                  className="rounded-lg bg-black/[0.03] px-3 py-2 text-xs text-gray-500 dark:bg-white/5"
                >
                  <span className="font-medium text-gray-700 dark:text-gray-200">
                    {selectedCandidate.display_name}
                  </span>
                  {'：'}
                  {selectedCandidate.time_status
                    ? `${selectedCandidate.time_status} · ${TIME_STATUS_HINT[selectedCandidate.time_status]}`
                    : '还没设置本周时间状态'}
                </p>
              ) : (
                <p className="text-[11px] text-gray-400">
                  每个人的时间状态由本人每周自报，可作为分配任务的参考；未设置的不影响指派。
                </p>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">重要程度</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="important-off"
              onClick={() => setIsImportant(false)}
              aria-pressed={!isImportant}
              className={modeBtn(!isImportant)}
            >
              普通
            </button>
            <button
              type="button"
              data-testid="important-on"
              onClick={() => setIsImportant(true)}
              aria-pressed={isImportant}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
                isImportant
                  ? 'border-rose-500 bg-rose-500 text-white shadow-sm shadow-rose-500/20'
                  : 'border-rose-300/70 bg-rose-500/5 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300',
              )}
            >
              <span
                className={cn(
                  'inline-flex h-4 w-4 items-center justify-center rounded-full text-[11px] font-black leading-none',
                  isImportant ? 'bg-white text-rose-600' : 'bg-rose-500 text-white',
                )}
              >
                !
              </span>
              重要
            </button>
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            标记为重要后，任务卡片会出现红色「!」标记并置顶显示，通知也会高亮强调。
          </p>
        </div>

        <div className="relative">
          <label className="mb-1 block text-sm font-medium text-gray-700">详细说明（notes）</label>
          <Textarea value={notes} onChange={(e) => onNotesChange(e.target.value)} rows={3} />
          {notesMentionOpen && notesMentionMatches.length > 0 && (
            <div className="absolute bottom-full left-0 z-20 mb-1 w-56 overflow-hidden rounded-xl bg-[var(--tp-surface)] shadow-lift ring-1 ring-black/5">
              {notesMentionMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyNotesMention(p.display_name)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-black/5"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">
                    {p.display_name.slice(0, 1)}
                  </span>
                  {p.display_name}
                </button>
              ))}
            </div>
          )}
          <p className="mt-1 text-[11px] text-gray-400">
            输入 @ 可提及成员；被提及的人会在任务卡片上看到「提到了你」。
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              submitting ||
              !title.trim() ||
              !deadline ||
              (assignMode === 'user' && !targetUser) ||
              (assignMode === 'group' && !targetGroup)
            }
          >
            {submitting ? (editing ? '保存中…' : '创建中…') : editing ? '保存修改' : '创建任务'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
