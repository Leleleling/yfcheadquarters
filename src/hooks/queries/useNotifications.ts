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

/** 任务截止日期速查表：通知卡片据此算逾期/倒计时（payload 里不一定带 due_at）。 */
export interface TaskDueInfo {
  due_at: string | null;
  status: 'open' | 'done';
}

export function useTaskDueMap() {
  return useQuery({
    queryKey: ['task-due-map'],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tasks')
        .select('id, due_at, status');
      if (error) throw error;
      const map = new Map<string, TaskDueInfo>();
      for (const t of (data ?? []) as Array<{
        id: string;
        due_at: string | null;
        status: 'open' | 'done';
      }>) {
        map.set(t.id, { due_at: t.due_at, status: t.status });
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
