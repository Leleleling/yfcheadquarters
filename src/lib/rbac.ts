import type { Profile, TaskWithRelations } from '../types/database';

export function isAdmin(p: Profile | null | undefined): boolean {
  return p?.role === 'L1_admin' || p?.role === 'L0_super';
}

/**
 * 完成：与后端 complete_task 校验对齐。
 * 管理员可完成任意任务；指派给个人→被指派人；指派给组→该组组长；全员任务→仅管理员。
 */
export function canComplete(task: TaskWithRelations, me: Profile): boolean {
  if (isAdmin(me)) return true;
  if (task.target_user_id) return task.target_user_id === me.id;
  if (task.target_group_id) {
    return me.role === 'L2_leader' && me.group_id === task.target_group_id;
  }
  return false;
}

/**
 * 延期（我需要更多时间）：与后端 delay_task 校验对齐。
 * 个人任务：仅被指派人本人可申请；
 * 组任务：目标组的普通组员可申请（组长/管理员是接收人，自己申请会无人收到；
 *         创建者本人也会被后端跳过），申请只通知组长/同组管理员；
 * 全员任务：不接受申请；已完成任务不可申请。
 */
export function canDelay(task: TaskWithRelations, me: Profile): boolean {
  if (task.status === 'done') return false;
  if (task.target_user_id) return task.target_user_id === me.id;
  if (task.target_group_id) {
    return (
      me.role === 'L3_member' &&
      task.target_group_id === me.group_id &&
      task.created_by !== me.id
    );
  }
  return false;
}

/**
 * 认领：功能已停用（UI 不再渲染认领按钮），规则保留在此以便日后恢复。
 * 恢复方法见 git 历史提交 c874470 的 TaskCard 按钮区。
 */
export function canClaim(task: TaskWithRelations, me: Profile): boolean {
  if (isAdmin(me)) return true;
  if (task.claimantIds.includes(me.id)) return false;
  if (task.target_user_id && task.target_user_id !== me.id) return false;
  if (task.target_group_id === null) return true;
  return task.target_group_id === me.group_id;
}

/** 建任务：管理员可建任意；组长仅可建本组任务。 */
export function canCreateForGroup(targetGroupId: string | null, me: Profile): boolean {
  if (isAdmin(me)) return true;
  if (me.role === 'L2_leader') return targetGroupId === me.group_id;
  return false;
}

/**
 * 改截止日期：与后端 change_deadline 校验对齐。
 * 管理员可改任意 open 任务；
 * 组长可改：① 指派给本组的组任务；② 指派给本组成员的个人任务（含自建任务，用于响应「我需要更多时间」）。
 */
export function canChangeDeadline(task: TaskWithRelations, me: Profile): boolean {
  if (task.status === 'done') return false;
  if (isAdmin(me)) return true;
  if (me.role !== 'L2_leader' || !me.group_id) return false;
  if (task.target_group_id) return task.target_group_id === me.group_id;
  if (task.target_user_id) return task.targetUser?.group_id === me.group_id;
  return false;
}
