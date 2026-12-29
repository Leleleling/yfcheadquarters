import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { isAdmin } from '../../lib/rbac';
import type {
  Group,
  Profile,
  Reaction,
  Task,
  TaskClaimant,
  TaskWithRelations,
} from '../../types/database';

export interface PeopleData {
  profiles: Profile[];
  groups: Group[];
  /** 全量任务（含 5 天以外的已完成历史），已带关系字段，可直接喂 TaskCard */
  tasks: TaskWithRelations[];
  groupNameById: Map<string, string>;
  profileById: Map<string, Profile>;
  statsById: Map<string, PersonStats>;
}

export interface PersonStats {
  /** 未完成且归属此人 */
  active: number;
  /** 其中已逾期 */
  overdue: number;
  done: number;
  /** 近 30 天完成数，用于负载参考 */
  recentDone: number;
  /** 本人创建的任务数（含自建与派单） */
  created: number;
  /** 本人创建且本人负责的「自建」任务数 */
  selfMade: number;
}

const DAY_MS = 86_400_000;

/**
 * 任务是否归属某人：
 * - 指派给个人 → 该人本人；
 * - 指派给组 → 仅组长（含管理员）承担，普通组员不计，避免整组数字虚高；
 * - 全员任务 → 仅管理员计入（全员任务的完成权在管理员）。
 */
export function taskBelongsTo(task: Task, person: Profile): boolean {
  if (task.target_user_id) return task.target_user_id === person.id;
  if (task.target_group_id) {
    return isAdmin(person) && task.target_group_id === person.group_id;
  }
  return isAdmin(person);
}

export function computeStats(tasks: TaskWithRelations[], person: Profile): PersonStats {
  const s: PersonStats = { active: 0, overdue: 0, done: 0, recentDone: 0, created: 0, selfMade: 0 };
  const recentSince = Date.now() - 30 * DAY_MS;

  for (const t of tasks) {
    if (t.created_by === person.id) {
      s.created += 1;
      if (t.target_user_id === person.id) s.selfMade += 1;
    }
    if (!taskBelongsTo(t, person)) continue;

    if (t.status === 'done') {
      s.done += 1;
      if (t.completed_at && new Date(t.completed_at).getTime() >= recentSince) s.recentDone += 1;
    } else {
      s.active += 1;
      if (Date.now() - new Date(t.due_at).getTime() > 0) s.overdue += 1;
    }
  }
  return s;
}

/** 当前用户能否向目标成员分配任务：管理员可分配任意人；组长仅限本组成员。 */
export function canAssignTo(me: Profile | null | undefined, target: Profile): boolean {
  if (!me) return false;
  if (me.id === target.id) return true; // 自建
  if (isAdmin(me)) return true;
  if (me.role === 'L2_leader') return !!me.group_id && me.group_id === target.group_id;
  return false;
}

export function usePeopleData() {
  return useQuery({
    queryKey: ['people-data'],
    staleTime: 30_000,
    queryFn: async () => {
      const [profilesRes, groupsRes, tasksRes, claimantsRes, reactionsRes] = await Promise.all([
        supabase.from('profiles').select('*').order('display_name'),
        supabase.from('groups').select('*').order('name'),
        supabase.from('tasks').select('*').order('due_at', { ascending: false }),
        supabase.from('task_claimants').select('*'),
        supabase.from('reactions').select('*'),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (groupsRes.error) throw groupsRes.error;
      if (tasksRes.error) throw tasksRes.error;
      if (claimantsRes.error) throw claimantsRes.error;
      if (reactionsRes.error) throw reactionsRes.error;

      const profiles = profilesRes.data as Profile[];
      const groups = groupsRes.data as Group[];
      const profileById = new Map(profiles.map((p) => [p.id, p]));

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

      const tasks: TaskWithRelations[] = (tasksRes.data as Task[]).map((t) => {
        const claims = claimantsByTask.get(t.id) ?? [];
        return {
          ...t,
          claimantIds: claims.map((c) => c.profile_id),
          claimants: claims
            .map((c) => profileById.get(c.profile_id))
            .filter((p): p is Profile => !!p),
          targetUser: t.target_user_id ? (profileById.get(t.target_user_id) ?? null) : null,
          creatorUser: t.created_by ? (profileById.get(t.created_by) ?? null) : null,
          reactions: reactionsByTask.get(t.id) ?? [],
        };
      });

      const groupNameById = new Map(groups.map((g) => [g.id, g.name]));
      const statsById = new Map(profiles.map((p) => [p.id, computeStats(tasks, p)]));

      return { profiles, groups, tasks, groupNameById, profileById, statsById } as PeopleData;
    },
  });
}
