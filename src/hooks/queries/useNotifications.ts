import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import type { AppNotification } from '../../types/database';

export function useNotifications() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['notifications', profile?.id],
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_id', profile!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as AppNotification[];
    },
  });
}

/** 任务关系速查表：通知卡片据此算倒计时，并按任务墙同一规则派生颜色。 */
export interface TaskDueInfo {
  due_at: string | null;
  status: 'open' | 'done';
  target_user_id: string | null;
  target_group_id: string | null;
  /** 被指派个人所在组 id；指派给组时为 null */
  target_user_group_id: string | null;
}

export function useTaskDueMap() {
  return useQuery({
    queryKey: ['task-due-map'],
    staleTime: 30_000,
    queryFn: async () => {
      // 不用嵌套关联查询（外键名未知会整体报错），改为 tasks + profiles 两条轻量查询在内存拼组别
      const [tasksRes, profilesRes] = await Promise.all([
        supabase.from('tasks').select('id, due_at, status, target_user_id, target_group_id'),
        supabase.from('profiles').select('id, group_id'),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      if (profilesRes.error) throw profilesRes.error;

      const groupByUser = new Map<string, string | null>(
        ((profilesRes.data ?? []) as Array<{ id: string; group_id: string | null }>).map((p) => [
          p.id,
          p.group_id,
        ]),
      );

      const map = new Map<string, TaskDueInfo>();
      for (const t of (tasksRes.data ?? []) as Array<{
        id: string;
        due_at: string | null;
        status: 'open' | 'done';
        target_user_id: string | null;
        target_group_id: string | null;
      }>) {
        map.set(t.id, {
          due_at: t.due_at,
          status: t.status,
          target_user_id: t.target_user_id,
          target_group_id: t.target_group_id,
          target_user_group_id: t.target_user_id
            ? (groupByUser.get(t.target_user_id) ?? null)
            : null,
        });
      }
      return map;
    },
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  const { profile } = useAuth();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('recipient_id', profile!.id)
        .eq('read', false);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

/** 批量设置已读/未读（同一任务卡片内所有通知一起切换）。 */
export function useSetNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, read }: { ids: string[]; read: boolean }) => {
      if (ids.length === 0) return;
      const { error } = await supabase
        .from('notifications')
        .update({ read })
        .in('id', ids);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
