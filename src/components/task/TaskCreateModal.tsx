import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../lib/rbac';
import { useUpdateTask } from '../../hooks/queries/useTaskActions';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Button } from '../ui/Button';
import { TASK_TYPE_OPTIONS, type Group, type Profile, type TaskType, type TaskWithRelations } from '../../types/database';

export interface IdeaTaskDraftInput {
  title: string;
  category: TaskType;
  dueAt: string;
  targetGroupId: string | null;
  targetUserId: string | null;
  notes: string | null;
}
import { cn } from '../ui/cn';

type AssignMode = 'self' | 'group' | 'user';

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
      setAssignMode(editTask.target_user_id ? 'user' : 'group');
      setTargetGroup(editTask.target_group_id ?? '');
      setTargetUser(editTask.target_user_id ?? '');
    } else if (assignTarget) {
      // 从人员页面「分配任务」进入：预选该成员为负责人
      setTitle(prefill?.title ?? '');
      setType('剪辑');
      setDeadline(defaultDueAt ? toLocalInput(defaultDueAt) : '');
      setNotes(prefill?.notes ?? '');
      setAssignMode('user');
      setTargetGroup('');
      setTargetUser(assignTarget.id);
    } else {
      setTitle(prefill?.title ?? '');
      setType('剪辑');
      setDeadline(defaultDueAt ? toLocalInput(defaultDueAt) : '');
      setNotes(prefill?.notes ?? '');
      // 普通组员默认给自己建单；管理员/组长默认建组任务
      setAssignMode(isAdmin(profile) ? 'group' : 'self');
      setTargetGroup('');
      setTargetUser('');
    }
  }, [open, editTask, prefill, assignTarget, defaultDueAt]);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TaskType>('剪辑');
  const [deadline, setDeadline] = useState('');
  const [assignMode, setAssignMode] = useState<AssignMode>('group');
  const [targetGroup, setTargetGroup] = useState('');
  const [targetUser, setTargetUser] = useState('');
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

  const { data: groups = [] } = useQuery({
    queryKey: ['groups'],
    queryFn: async () => {
      const { data, error } = await supabase.from('groups').select('*').order('name');
      if (error) throw error;
      return data as Group[];
    },
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles-all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  const admin = isAdmin(profile);
  const myGroupId = profile?.group_id ?? null;
  const notesMentionMatches = notesMentionOpen
    ? profiles
        .filter((p) => p.id !== profile?.id)
        .filter((p) => p.display_name.toLowerCase().includes(notesMentionQuery.toLowerCase()))
        .slice(0, 6)
    : [];
  // 只有管理员/组长可以把任务指派给别人或组；普通成员仅可自建
  const canAssignOthers = admin || profile?.role === 'L2_leader';
  // L2 组长仅限本组：组选项只剩本组，个人候选只剩本组成员
  const groupOptions = admin ? groups : groups.filter((g) => g.id === myGroupId);
  const userCandidates = admin ? profiles : profiles.filter((p) => p.group_id === myGroupId);

  async function handleSubmit() {
    if (!profile || !title.trim() || !deadline) return;
    if (assignMode === 'user' && !targetUser) {
      toast.error('请先选择要指派的人员');
      return;
    }
    const finalTargetGroupId = assignMode === 'group' ? (targetGroup || null) : null;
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
        });
      } else if (onCreateFromIdea) {
        const newId = await onCreateFromIdea({
          title: title.trim(),
          category: type,
          dueAt: new Date(deadline).toISOString(),
          targetGroupId: finalTargetGroupId,
          targetUserId: finalTargetUserId,
          notes: notes.trim() || null,
        });
        toast.success('想法已立项为任务');
        if (newId) onCreated?.(newId);
      } else {
        const { data: created, error } = await supabase
          .from('tasks')
          .insert({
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
          })
          .select('id')
          .single();
        if (error) throw error;
        toast.success('任务已创建');
        if (created?.id) onCreated?.(created.id);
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
        <div className="grid grid-cols-2 gap-3">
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
            <label className="mb-1 block text-sm font-medium text-gray-700">截止日期</label>
            <Input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">指派对象</label>
          <div className="mb-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setAssignMode('self');
                setTargetUser('');
                setTargetGroup('');
              }}
              className={cn(
                'flex-1 rounded-lg border px-3 py-2 text-sm',
                assignMode === 'self' ? 'border-brand bg-brand-soft text-brand-deep' : 'border-black/10 text-gray-600'
              )}
            >
              我自己
            </button>
            <button
              type="button"
              onClick={() => {
                setAssignMode('group');
                setTargetUser('');
              }}
              disabled={!canAssignOthers}
              title={canAssignOthers ? undefined : '仅组长或管理员可指派给组'}
              className={cn(
                'flex-1 rounded-lg border px-3 py-2 text-sm disabled:opacity-40',
                assignMode === 'group' ? 'border-brand bg-brand-soft text-brand-deep' : 'border-black/10 text-gray-600'
              )}
            >
              指派给组
            </button>
            <button
              type="button"
              onClick={() => {
                setAssignMode('user');
                setTargetGroup('');
              }}
              disabled={!canAssignOthers || (!admin && myGroupId === null)}
              title={canAssignOthers ? undefined : '仅组长或管理员可指派给他人'}
              className={cn(
                'flex-1 rounded-lg border px-3 py-2 text-sm disabled:opacity-40',
                assignMode === 'user' ? 'border-brand bg-brand-soft text-brand-deep' : 'border-black/10 text-gray-600'
              )}
            >
              指派给个人
            </button>
          </div>
          {!canAssignOthers && (
            <p className="mb-2 text-xs text-gray-400">
              你可以给自己创建任务；需要指派给他人或全组，请找组长或管理员。
            </p>
          )}
          {assignMode === 'self' ? (
            <p className="rounded-lg bg-black/[0.03] px-3 py-2 text-xs text-gray-500 dark:bg-white/5">
              任务负责人是你自己，创建后在任务墙标记「自建」，可正常点完成与申请延期。
            </p>
          ) : assignMode === 'group' ? (
            <select
              className={selectClass}
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value)}
            >
              <option value="">全员（任意可认领）</option>
              {groupOptions.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          ) : (
            <select
              className={selectClass}
              value={targetUser}
              onChange={(e) => setTargetUser(e.target.value)}
            >
              <option value="">请选择人员</option>
              {userCandidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          )}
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
            disabled={submitting || !title.trim() || !deadline || (assignMode === 'user' && !targetUser)}
          >
            {submitting ? (editing ? '保存中…' : '创建中…') : editing ? '保存修改' : '创建任务'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
