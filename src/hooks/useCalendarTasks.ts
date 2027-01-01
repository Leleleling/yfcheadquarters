import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { COLOR_ORDER, deriveColor } from '../lib/deriveColor';
import type { Profile, Reaction, Task, TaskWithRelations } from '../types/database';

export interface CalendarFilters {
  search: string;
  cat: string;
  scope: string;
  /** 需要强制保留的任务 id（通知跳转定位 / 抽屉打开中）：不受 5 天隐藏与筛选影响 */
  keepId?: string | null;
}

/**
 * 日历视图的数据源：与任务墙使用完全相同的 queryKey 与筛选规则（共用缓存），
 * 只是排序改为「按截止日期先后」，便于按天归组。
 */
export function useCalendarTasks({ search, cat, scope, keepId }: CalendarFilters) {
  const { profile } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tasks').select('*').order('due_at', { ascending: true });
      if (error) throw error;
      return data as Task[];
    },
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  const { data: claimants = [] } = useQuery({
    queryKey: ['task_claimants'],
    queryFn: async () => {
      const { data, error } = await supabase.from('task_claimants').select('*');
      if (error) throw error;
      return data as { task_id: string; profile_id: string }[];
    },
  });

  const { data: reactions = [] } = useQuery({
    queryKey: ['reactions'],
    queryFn: async () => {
      const { data, error } = await supabase.from('reactions').select('*');
      if (error) throw error;
      return data as Reaction[];
    },
  });

  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const claimantsByTask = useMemo(() => {
    const m = new Map<string, string[]>();
    claimants.forEach((c) => {
      const arr = m.get(c.task_id) ?? [];
      arr.push(c.profile_id);
      m.set(c.task_id, arr);
    });
    return m;
  }, [claimants]);
  const reactionsByTask = useMemo(() => {
    const m = new Map<string, Reaction[]>();
    reactions.forEach((r) => {
      const arr = m.get(r.task_id) ?? [];
      arr.push(r);
      m.set(r.task_id, arr);
    });
    return m;
  }, [reactions]);

  const tasks = useMemo(() => {
    if (!profile) return [] as TaskWithRelations[];
    const filtered = (data ?? []).filter((t) => {
      if (keepId && t.id === keepId) return true;
      // 与任务墙一致：已完成超过 5 天的任务默认隐藏，除非范围选「已完成的全部」
      if (t.status === 'done' && scope !== 'done') {
        const completed = t.completed_at ? new Date(t.completed_at).getTime() : 0;
        if (Date.now() - completed > 5 * 86_400_000) return false;
      }
      if (cat !== 'all' && t.category !== cat) return false;
      if (scope === 'mine') {
        if (t.target_user_id !== profile.id) return false;
      } else if (scope === 'self') {
        if (t.created_by !== profile.id || t.target_user_id !== profile.id) return false;
      } else if (scope === 'group') {
        const isMine = t.target_user_id === profile.id;
        const isMyGroup = !!profile.group_id && t.target_group_id === profile.group_id;
        const isAllHands = !t.target_user_id && !t.target_group_id;
        if (!isMine && !isMyGroup && !isAllHands) return false;
      } else if (scope === 'open') {
        if (t.status !== 'open') return false;
      } else if (scope === 'done') {
        if (t.status !== 'done') return false;
      }
      const q = search.trim().toLowerCase();
      if (q && !(t.title.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });

    const enriched: TaskWithRelations[] = filtered.map((t) => {
      const ids = claimantsByTask.get(t.id) ?? [];
      return {
        ...t,
        claimantIds: ids,
        claimants: ids.map((id) => profilesById.get(id)).filter((p): p is Profile => !!p),
        targetUser: t.target_user_id ? (profilesById.get(t.target_user_id) ?? null) : null,
        creatorUser: t.created_by ? (profilesById.get(t.created_by) ?? null) : null,
        reactions: reactionsByTask.get(t.id) ?? [],
      };
    });

    const colorOf = (t: TaskWithRelations) =>
      COLOR_ORDER[
        deriveColor({
          targetUserId: t.target_user_id,
          targetGroupId: t.target_group_id,
          targetUserGroupId: t.targetUser?.group_id ?? null,
          meId: profile.id,
          myGroupId: profile.group_id,
        })
      ];

    // 未完成在前（指派关系色 → 截止日期先后）；已完成统一沉底（完成时间倒序）
    return enriched.sort((a, b) => {
      const aDone = a.status === 'done' ? 1 : 0;
      const bDone = b.status === 'done' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      if (aDone === 1) {
        const ta = a.completed_at ? new Date(a.completed_at).getTime() : 0;
        const tb = b.completed_at ? new Date(b.completed_at).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return new Date(b.due_at).getTime() - new Date(a.due_at).getTime();
      }
      const colorDiff = colorOf(a) - colorOf(b);
      if (colorDiff !== 0) return colorDiff;
      // 同色任务里「重要」优先
      const impDiff = Number(!!b.is_important) - Number(!!a.is_important);
      if (impDiff !== 0) return impDiff;
      return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
    });
  }, [data, profiles, claimants, reactions, profile, cat, search, scope, keepId]);

  return { tasks, isLoading, profilesById };
}
