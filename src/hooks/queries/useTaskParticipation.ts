import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';
import { errText, isMissingParticipationTable } from '../../lib/backendCompat';
import type { TaskParticipation } from '../../types/database';

export interface ParticipationData {
  /** task_participation 表是否已部署；未部署时前端展示占位说明。 */
  available: boolean;
  rows: TaskParticipation[];
}

const MISSING_FLAG = 'yfc-participation-missing';

function isMissingFlagSet(): boolean {
  try {
    return sessionStorage.getItem(MISSING_FLAG) === '1';
  } catch {
    return false;
  }
}

function setMissingFlag() {
  try {
    sessionStorage.setItem(MISSING_FLAG, '1');
  } catch {
    /* 隐私模式等不可写时忽略，仅本次请求降级 */
  }
}

/**
 * 全部集体任务的参与表态（全员 / 全组任务的「我能做到 / 我不能做到」）。
 * 表未部署时返回 { available: false, rows: [] } 并在本次会话内记住，避免反复请求报错。
 */
export function useTaskParticipations() {
  return useQuery({
    queryKey: ['task-participations'],
    staleTime: 20_000,
    refetchInterval: (query) => (query.state.data?.available ? 60_000 : false),
    queryFn: async (): Promise<ParticipationData> => {
      if (isMissingFlagSet()) return { available: false, rows: [] };
      const { data, error } = await supabase.from('task_participation').select('*');
      if (error) {
        if (isMissingParticipationTable(error)) {
          setMissingFlag();
          return { available: false, rows: [] };
        }
        throw error;
      }
      return { available: true, rows: (data ?? []) as TaskParticipation[] };
    },
  });
}

/**
 * 提交 / 修改 / 取消我的参与表态。canDo 为 null 表示取消表态（删除自己的记录）。
 * 后端表未部署时按钮会被禁用，不会走到这里；若部署后仍失败则提示。
 */
export function useSetParticipation() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({
      taskId,
      userId,
      canDo,
    }: {
      taskId: string;
      userId: string;
      canDo: boolean | null;
    }) => {
      if (canDo === null) {
        const { error } = await supabase
          .from('task_participation')
          .delete()
          .eq('task_id', taskId)
          .eq('user_id', userId);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from('task_participation').upsert(
        {
          task_id: taskId,
          user_id: userId,
          can_do: canDo,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'task_id,user_id' },
      );
      if (error) throw error;
    },
    onMutate: async ({ taskId, userId, canDo }) => {
      await qc.cancelQueries({ queryKey: ['task-participations'] });
      const prev = qc.getQueryData<ParticipationData>(['task-participations']);
      if (prev?.available) {
        const rest = prev.rows.filter((r) => !(r.task_id === taskId && r.user_id === userId));
        const next =
          canDo === null
            ? rest
            : [
                ...rest,
                {
                  task_id: taskId,
                  user_id: userId,
                  can_do: canDo,
                  updated_at: new Date().toISOString(),
                },
              ];
        qc.setQueryData<ParticipationData>(['task-participations'], { ...prev, rows: next });
      }
      return { prev };
    },
    onError: (e, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(['task-participations'], ctx.prev);
      if (isMissingParticipationTable(e)) {
        toast.info('参与表态功能即将上线，等后端部署后即可使用');
      } else {
        toast.error(errText(e) || '保存表态失败，请重试');
      }
    },
    onSuccess: (_data, vars) => {
      toast.success(
        vars.canDo === null
          ? '已取消我的表态'
          : vars.canDo
            ? '已表态：我能做到'
            : '已表态：我不能做到',
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['task-participations'] });
    },
  });
}
