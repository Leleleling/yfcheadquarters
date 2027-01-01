import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { deriveColor, COLOR_ORDER } from '../../lib/deriveColor';
import type { Profile, Reaction, Task, TaskClaimant, TaskWithRelations } from '../../types/database';

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export function useTasks() {
  const query = useQuery({
    queryKey: ['tasks'],
    queryFn: async () => {
      const [tasksRes, claimantsRes, reactionsRes, profilesRes] = await Promise.all([
        supabase.from('tasks').select('*').order('due_at', { ascending: true }),
        supabase.from('task_claimants').select('*'),
        supabase.from('reactions').select('*'),
        supabase.from('profiles').select('*'),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      if (claimantsRes.error) throw claimantsRes.error;
      if (reactionsRes.error) throw reactionsRes.error;
      if (profilesRes.error) throw profilesRes.error;

      const profilesById = new Map<string, Profile>(
        (profilesRes.data as Profile[]).map((p) => [p.id, p]),
      );

      const claimantsByTask = new Map<string, TaskClaimant[]>();
      (claimantsRes.data as TaskClaimant[]).forEach((c) => {
        const arr = claimantsByTask.get(c.task_id) ?? [];
        arr.push(c);
        claimantsByTask.set(c.task_id, arr);
      });

      const reactionsByTask = new Map<string, Reaction[]>();
      (reactionsRes.data as Reaction[]).forEach((r) => {
        const arr = reactionsByTask.get(r.task_id) ?? [];
        arr.push(r);
        reactionsByTask.set(r.task_id, arr);
      });

      const now = Date.now();
      const visible = (tasksRes.data as Task[]).filter((t) => {
        if (t.status === 'open') return true;
        if (t.completed_at && now - new Date(t.completed_at).getTime() <= FIVE_DAYS_MS) return true;
        return false;
      });

      const tasks: TaskWithRelations[] = visible.map((t) => {
        const claims = claimantsByTask.get(t.id) ?? [];
        const claimantIds = claims.map((c) => c.profile_id);
        const claimants = claimantIds
          .map((id) => profilesById.get(id))
          .filter((p): p is Profile => !!p);
        return {
          ...t,
          claimantIds,
          claimants,
          targetUser: t.target_user_id ? (profilesById.get(t.target_user_id) ?? null) : null,
          creatorUser: t.created_by ? (profilesById.get(t.created_by) ?? null) : null,
          reactions: reactionsByTask.get(t.id) ?? [],
        };
      });

      return { tasks, profilesById };
    },
  });

  return query;
}

/** 按颜色权重（红>蓝>绿>灰）再按截止时间排序；与 TaskWall 内联逻辑保持一致。 */
export function sortTasks(
  tasks: TaskWithRelations[],
  meId: string,
  myGroupId: string | null,
): TaskWithRelations[] {
  return [...tasks].sort((a, b) => {
    const ca = deriveColor({
      targetUserId: a.target_user_id,
      targetGroupId: a.target_group_id,
      targetUserGroupId: a.targetUser?.group_id ?? null,
      meId,
      myGroupId,
    });
    const cb = deriveColor({
      targetUserId: b.target_user_id,
      targetGroupId: b.target_group_id,
      targetUserGroupId: b.targetUser?.group_id ?? null,
      meId,
      myGroupId,
    });
    const orderDiff = COLOR_ORDER[ca] - COLOR_ORDER[cb];
    if (orderDiff !== 0) return orderDiff;
    // 同色任务里「重要」优先
    const impDiff = Number(!!b.is_important) - Number(!!a.is_important);
    if (impDiff !== 0) return impDiff;
    return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
  });
}
