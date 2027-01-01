import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { isMissingImportantColumn } from '../../lib/backendCompat';
import {
  buildGroups,
  filterRelevantNotifications,
  type NotificationTaskInfo,
} from '../../lib/notifications';
import type { AppNotification } from '../../types/database';
import { useUnreadMentions } from './useMentions';

export function useNotifications() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['notifications', profile?.id],
    enabled: !!profile,
    // 通知由后端触发器 / cron 写入：定时轮询，页面与侧边栏角标才能自动更新
    refetchInterval: 60_000,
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
export type TaskDueInfo = NotificationTaskInfo;

const DUE_BASE_COLS = 'id, due_at, status, target_user_id, target_group_id';
const IMPORTANT_MISSING_FLAG = 'yfc-tasks-important-missing';

function importantMissingFlagSet(): boolean {
  try {
    return sessionStorage.getItem(IMPORTANT_MISSING_FLAG) === '1';
  } catch {
    return false;
  }
}

function setImportantMissingFlag() {
  try {
    sessionStorage.setItem(IMPORTANT_MISSING_FLAG, '1');
  } catch {
    /* 不可写时忽略，仅本次请求多一次回退 */
  }
}

export function useTaskDueMap() {
  return useQuery({
    queryKey: ['task-due-map'],
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      // 不用嵌套关联查询（外键名未知会整体报错），改为 tasks + profiles + groups 轻量查询在内存拼组别与组名
      const selectTasks = async () => {
        if (importantMissingFlagSet()) return supabase.from('tasks').select(DUE_BASE_COLS);
        const withImportant = await supabase
          .from('tasks')
          .select(`${DUE_BASE_COLS}, is_important`);
        if (withImportant.error && isMissingImportantColumn(withImportant.error)) {
          setImportantMissingFlag();
          return supabase.from('tasks').select(DUE_BASE_COLS);
        }
        return withImportant;
      };
      const [tasksRes, profilesRes, groupsRes] = await Promise.all([
        selectTasks(),
        supabase.from('profiles').select('id, group_id'),
        supabase.from('groups').select('id, name'),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      if (profilesRes.error) throw profilesRes.error;

      const groupByUser = new Map<string, string | null>(
        ((profilesRes.data ?? []) as Array<{ id: string; group_id: string | null }>).map((p) => [
          p.id,
          p.group_id,
        ]),
      );
      const groupNameById = new Map<string, string>(
        ((groupsRes.error ? [] : (groupsRes.data ?? [])) as Array<{ id: string; name: string }>).map(
          (g) => [g.id, g.name],
        ),
      );

      const map = new Map<string, TaskDueInfo>();
      for (const t of (tasksRes.data ?? []) as Array<{
        id: string;
        due_at: string | null;
        status: 'open' | 'done';
        target_user_id: string | null;
        target_group_id: string | null;
        is_important?: boolean | null;
      }>) {
        map.set(t.id, {
          due_at: t.due_at,
          status: t.status,
          target_user_id: t.target_user_id,
          target_group_id: t.target_group_id,
          target_user_group_id: t.target_user_id
            ? (groupByUser.get(t.target_user_id) ?? null)
            : null,
          target_group_name: t.target_group_id
            ? (groupNameById.get(t.target_group_id) ?? null)
            : null,
          is_important: !!t.is_important,
        });
      }
      return map;
    },
  });
}

/** 侧边栏角标：与我相关且仍有未读的通知卡片数 + 未读 @ 提醒（与通知页顶部计数同一口径）。 */
export function useUnreadNotificationCount(): number {
  const { profile } = useAuth();
  const { data: list = [] } = useNotifications();
  const { data: dueMap } = useTaskDueMap();
  const { unread: unreadMentions } = useUnreadMentions();
  return useMemo(() => {
    if (!profile) return 0;
    const mentionCount = unreadMentions.length;
    if (!dueMap) return mentionCount;
    const visible = filterRelevantNotifications(list, dueMap, profile);
    return buildGroups(visible).filter((g) => g.hasUnread).length + mentionCount;
  }, [list, dueMap, profile, unreadMentions]);
}

/** 侧边栏角标强调：未读通知里属于「重要任务」的卡片数（任务已完成则不再算）。 */
export function useImportantUnreadCount(): number {
  const { profile } = useAuth();
  const { data: list = [] } = useNotifications();
  const { data: dueMap } = useTaskDueMap();
  return useMemo(() => {
    if (!profile || !dueMap) return 0;
    const visible = filterRelevantNotifications(list, dueMap, profile);
    return buildGroups(visible).filter((g) => {
      if (!g.hasUnread || !g.taskId) return false;
      const info = dueMap.get(g.taskId);
      return !!info?.is_important && info.status !== 'done';
    }).length;
  }, [list, dueMap, profile]);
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
