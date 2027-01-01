import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, HelpCircle, Users, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  useSetParticipation,
  useTaskParticipations,
} from '../../hooks/queries/useTaskParticipation';
import { useGroupNameMap } from '../../hooks/queries/useGroups';
import { canParticipate, isEligibleParticipant } from '../../lib/rbac';
import { relationLabel } from '../../lib/deriveColor';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import type { Profile, TaskWithRelations } from '../../types/database';

type Tone = 'can' | 'cannot' | 'pending';

function PersonChip({
  name,
  isMe,
  tone,
}: {
  name: string;
  isMe?: boolean;
  tone: Tone;
}) {
  const toneCls =
    tone === 'can'
      ? 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300'
      : tone === 'cannot'
        ? 'bg-rose-500/10 text-rose-600 ring-rose-500/20 dark:text-rose-300'
        : 'bg-black/[0.04] text-gray-500 ring-black/5 dark:bg-white/[0.06] dark:text-gray-400';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1',
        toneCls,
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          tone === 'can'
            ? 'bg-emerald-500'
            : tone === 'cannot'
              ? 'bg-rose-500'
              : 'bg-gray-300 dark:bg-gray-600',
        )}
      />
      {name}
      {isMe && <span className="text-[10px] opacity-70">（你）</span>}
    </span>
  );
}

function Section({
  testId,
  title,
  count,
  icon,
  emptyText,
  children,
}: {
  testId: string;
  title: string;
  count: number;
  icon: React.ReactNode;
  emptyText: string;
  children: React.ReactNode;
}) {
  return (
    <section data-testid={testId}>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
        {icon}
        {title}
        <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500 dark:bg-white/10 dark:text-gray-400">
          {count}
        </span>
      </div>
      {count > 0 ? (
        <div className="flex flex-wrap gap-1.5">{children}</div>
      ) : (
        <p className="text-xs text-gray-400">{emptyText}</p>
      )}
    </section>
  );
}

/**
 * 集体任务参与情况：谁能做到、谁不能做到、谁还没表态。
 * 全员任务 → 应参与成员为全体成员；全组任务 → 应参与成员为目标组成员。
 * 后端 task_participation 表未部署时展示占位说明。
 */
export function TaskParticipationModal({
  open,
  onClose,
  task,
  me,
}: {
  open: boolean;
  onClose: () => void;
  task: TaskWithRelations;
  me: Profile;
}) {
  const groupNameById = useGroupNameMap();
  const { data: pdata } = useTaskParticipations();
  const setParticipation = useSetParticipation();

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  const groupName = task.target_group_id
    ? (groupNameById.get(task.target_group_id) ?? null)
    : null;
  const scopeTitle = relationLabel(task, 'blue', groupName);
  const available = pdata?.available ?? false;
  const rows = useMemo(
    () => (pdata?.rows ?? []).filter((r) => r.task_id === task.id),
    [pdata, task.id],
  );
  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const canList = rows
    .filter((r) => r.can_do)
    .map((r) => profileById.get(r.user_id))
    .filter((p): p is Profile => !!p)
    .sort((a, b) => a.display_name.localeCompare(b.display_name, 'zh-CN'));
  const cannotList = rows
    .filter((r) => !r.can_do)
    .map((r) => profileById.get(r.user_id))
    .filter((p): p is Profile => !!p)
    .sort((a, b) => a.display_name.localeCompare(b.display_name, 'zh-CN'));
  const answered = new Set(rows.map((r) => r.user_id));
  const pendingList = profiles
    .filter((p) => isEligibleParticipant(task, p) && !answered.has(p.id))
    .sort((a, b) => a.display_name.localeCompare(b.display_name, 'zh-CN'));

  const myChoice = rows.find((r) => r.user_id === me.id)?.can_do ?? null;
  const canAnswer = canParticipate(task, me);
  const pending = setParticipation.isPending;

  const submit = (canDo: boolean | null) => {
    setParticipation.mutate({ taskId: task.id, userId: me.id, canDo });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="参与情况"
      subtitle={`${scopeTitle} · ${task.title}`}
      footer={
        <Button variant="ghost" onClick={onClose}>
          关闭
        </Button>
      }
    >
      <div data-testid="participation-modal" className="space-y-4">
        {!available ? (
          <div
            data-testid="participation-unavailable"
            className="rounded-xl border border-dashed border-black/10 px-4 py-6 text-center dark:border-white/15"
          >
            <Users className="mx-auto mb-2 h-6 w-6 text-gray-300 dark:text-gray-600" />
            <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
              参与表态即将上线
            </p>
            <p className="mt-1 text-xs leading-relaxed text-gray-400">
              后端部署 task_participation 表后，这里会列出谁「能做到」、谁「不能做到」，以及还没表态的成员。
            </p>
          </div>
        ) : (
          <>
            <div data-testid="participation-summary" className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-emerald-500/10 px-3 py-2 text-center">
                <div className="text-lg font-bold leading-tight text-emerald-600 dark:text-emerald-300">
                  {canList.length}
                </div>
                <div className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                  能做到
                </div>
              </div>
              <div className="rounded-xl bg-rose-500/10 px-3 py-2 text-center">
                <div className="text-lg font-bold leading-tight text-rose-600 dark:text-rose-300">
                  {cannotList.length}
                </div>
                <div className="text-[11px] font-medium text-rose-700/80 dark:text-rose-300/80">
                  不能做到
                </div>
              </div>
              <div className="rounded-xl bg-black/[0.04] px-3 py-2 text-center dark:bg-white/[0.06]">
                <div className="text-lg font-bold leading-tight text-gray-600 dark:text-gray-300">
                  {pendingList.length}
                </div>
                <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                  还没表态
                </div>
              </div>
            </div>

            {canAnswer ? (
              <div className="rounded-xl bg-black/[0.03] p-3 dark:bg-white/5">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-300">
                  我的表态
                  <span className="text-[11px] font-normal text-gray-400">
                    {myChoice === true
                      ? '已选「我能做到」，再点一次可取消'
                      : myChoice === false
                        ? '已选「我不能做到」，再点一次可取消'
                        : '还没表态，请选择：'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="participation-modal-can"
                    disabled={pending}
                    onClick={() => submit(myChoice === true ? null : true)}
                    aria-pressed={myChoice === true}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50',
                      myChoice === true
                        ? 'bg-emerald-500 text-white shadow-sm hover:bg-emerald-600'
                        : 'border border-emerald-500/40 bg-emerald-500/5 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300',
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    我能做到
                  </button>
                  <button
                    type="button"
                    data-testid="participation-modal-cannot"
                    disabled={pending}
                    onClick={() => submit(myChoice === false ? null : false)}
                    aria-pressed={myChoice === false}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50',
                      myChoice === false
                        ? 'bg-rose-500 text-white shadow-sm hover:bg-rose-600'
                        : 'border border-rose-400/40 bg-rose-500/5 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300',
                    )}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    我不能做到
                  </button>
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-black/[0.03] px-3 py-2 text-xs text-gray-500 dark:bg-white/5">
                {task.status === 'done'
                  ? '任务已完成，参与名单仅作查看。'
                  : '只有该任务面向的成员可以表态，你可以查看名单。'}
              </p>
            )}

            <Section
              testId="participation-can-list"
              title="能做到"
              count={canList.length}
              icon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
              emptyText="还没有人表态能做到"
            >
              {canList.map((p) => (
                <PersonChip key={p.id} name={p.display_name} isMe={p.id === me.id} tone="can" />
              ))}
            </Section>

            <Section
              testId="participation-cannot-list"
              title="不能做到"
              count={cannotList.length}
              icon={<XCircle className="h-3.5 w-3.5 text-rose-500" />}
              emptyText="还没有人表态不能做到"
            >
              {cannotList.map((p) => (
                <PersonChip key={p.id} name={p.display_name} isMe={p.id === me.id} tone="cannot" />
              ))}
            </Section>

            <Section
              testId="participation-pending-list"
              title="还没表态"
              count={pendingList.length}
              icon={<HelpCircle className="h-3.5 w-3.5 text-gray-400" />}
              emptyText="所有成员都已表态"
            >
              {pendingList.map((p) => (
                <PersonChip key={p.id} name={p.display_name} isMe={p.id === me.id} tone="pending" />
              ))}
            </Section>
          </>
        )}
      </div>
    </Modal>
  );
}
