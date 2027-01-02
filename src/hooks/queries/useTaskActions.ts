import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';
import { isMissingImportantRpc } from '../../lib/backendCompat';
import { refreshPointsAwardWatch } from '../../lib/pointsFeedback';
import type { Reaction, TaskType } from '../../types/database';

export interface UpdateTaskInput {
  taskId: string;
  title: string;
  category: TaskType;
  dueAt: string;
  notes: string | null;
  targetUserId: string | null;
  targetGroupId: string | null;
  /** 是否标记为重要任务（感叹号标记 / 通知高亮）。 */
  isImportant: boolean;
  /** 编辑前的「重要」值，用于判断旧后端不支持时是否需要提示用户。 */
  wasImportant?: boolean;
}

function useInvalidateTasks() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['tasks'] });
    // 通知卡片依赖任务当前截止/状态/归属，任务变动后同步失效
    void qc.invalidateQueries({ queryKey: ['task-due-map'] });
  };
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  // Supabase RPC / REST 返回的是普通对象 { message, code, ... }，优先展示后端给的中文提示
  if (e && typeof e === 'object' && 'message' in e) {
    const m = (e as { message?: unknown }).message;
    if (typeof m === 'string' && m.trim()) return m;
  }
  return '操作失败，请重试';
}

export function useClaimTask() {
  const invalidate = useInvalidateTasks();
  const toast = useToast();
  return useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.rpc('claim_task', { p_task_id: taskId });
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e) => toast.error(errMsg(e)),
  });
}

export function useCompleteTask() {
  const invalidate = useInvalidateTasks();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.rpc('complete_task', { p_task_id: taskId });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      // 完成任务会结算积分（参与者均分 + 追赶加成），立即复查并提示加分
      refreshPointsAwardWatch(qc);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

export function useDelayTask() {
  const invalidate = useInvalidateTasks();
  const toast = useToast();
  return useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.rpc('delay_task', { p_task_id: taskId });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success('已申请更多时间，等待管理员或组长调整截止日期');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** 修改任务截止日期：管理员或负责人组长，调用后端 change_deadline RPC。 */
export function useChangeDeadline() {
  const invalidate = useInvalidateTasks();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ taskId, newDueAt }: { taskId: string; newDueAt: string }) => {
      const { error } = await supabase.rpc('change_deadline', {
        p_task_id: taskId,
        p_new_due_at: newDueAt,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success('截止日期已更新，相关成员将收到通知');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

export function useUpdateTask() {
  const invalidate = useInvalidateTasks();
  const toast = useToast();
  return useMutation({
    mutationFn: async (input: UpdateTaskInput) => {
      const base = {
        p_task_id: input.taskId,
        p_title: input.title,
        p_category: input.category,
        p_due_at: input.dueAt,
        p_notes: input.notes,
        p_target_user_id: input.targetUserId,
        p_target_group_id: input.targetGroupId,
      };
      const { error } = await supabase.rpc('update_task', {
        ...base,
        p_is_important: input.isImportant,
      });
      if (!error) return { importantDropped: false };
      if (!isMissingImportantRpc(error)) throw error;
      // 旧版 update_task 还没有 p_is_important 参数：降级为原签名保存，其余字段照常更新
      const { error: retryErr } = await supabase.rpc('update_task', base);
      if (retryErr) throw retryErr;
      const changed = (input.wasImportant ?? false) !== input.isImportant;
      return { importantDropped: changed };
    },
    onSuccess: (res) => {
      invalidate();
      if (res.importantDropped) {
        toast.info('任务已更新；「重要」标记需等后端部署 is_important 字段后才生效');
      } else {
        toast.success('任务已更新');
      }
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidateTasks();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.rpc('delete_task', { p_task_id: taskId });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      // 删除已完成任务会撤销积分，复查一次让总分/等级同步
      refreshPointsAwardWatch(qc);
      toast.success('任务已删除');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

export function useToggleReaction() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({
      taskId,
      emoji,
      userId,
    }: {
      taskId: string;
      emoji: string;
      userId: string;
    }) => {
      const { data: existing } = await supabase
        .from('reactions')
        .select('id')
        .eq('task_id', taskId)
        .eq('user_id', userId)
        .eq('emoji', emoji)
        .maybeSingle();
      if (existing) {
        const { error } = await supabase.from('reactions').delete().eq('id', existing.id);
        if (error) throw error;
        return { added: false, emoji };
      }
      const { error } = await supabase
        .from('reactions')
        .insert({ task_id: taskId, user_id: userId, emoji });
      if (error) throw error;
      return { added: true, emoji };
    },
    // 乐观更新：点击后立即显示/取消，不用等网络往返
    onMutate: async ({ taskId, emoji, userId }) => {
      await qc.cancelQueries({ queryKey: ['reactions'] });
      const prev = qc.getQueryData<Reaction[]>(['reactions']);
      if (prev) {
        const existing = prev.find(
          (r) => r.task_id === taskId && r.user_id === userId && r.emoji === emoji,
        );
        const next = existing
          ? prev.filter((r) => r !== existing)
          : [
              ...prev,
              {
                id: `optimistic-${taskId}-${userId}-${emoji}`,
                task_id: taskId,
                user_id: userId,
                emoji,
                created_at: new Date().toISOString(),
              },
            ];
        qc.setQueryData<Reaction[]>(['reactions'], next);
      }
      return { prev };
    },
    onError: (e, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData<Reaction[]>(['reactions'], ctx.prev);
      toast.error(errMsg(e));
    },
    onSuccess: (res) => {
      toast.success(res.added ? `已送出鼓励 ${res.emoji}` : '已取消鼓励');
      // 给队友任务点鼓励（首次、未达每日上限）会加 1 分
      if (res.added) refreshPointsAwardWatch(qc);
    },
    onSettled: () => {
      // 任务墙 / 日历的表情数据走独立的 ['reactions'] 查询，必须以服务端结果为准再刷新一次
      void qc.invalidateQueries({ queryKey: ['reactions'] });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}
