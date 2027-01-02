export type TaskColor = 'red' | 'blue' | 'green' | 'gray';

export interface DeriveColorInput {
  /** 任务表 target_user_id：指派给个人时有值 */
  targetUserId: string | null;
  /** 任务表 target_group_id：指派给组时有值 */
  targetGroupId: string | null;
  /** 被指派个人所在组 id（由 profiles 关联得到）；仅指派给个人时有意义 */
  targetUserGroupId: string | null;
  meId: string;
  myGroupId: string | null;
}

/**
 * 纯函数：根据「任务与当前用户的指派关系」派生颜色。
 * 红=指派给我；蓝=集体任务（全员任务，或指派给我所在组的组任务）；
 * 绿=组内同事的任务（指派给本组他人的个人任务）；灰=其他组的任务。
 * 认领机制停用后不再参与颜色计算；所有任务对所有人可见，颜色只表达与我的关系。
 */
export function deriveColor({
  targetUserId,
  targetGroupId,
  targetUserGroupId,
  meId,
  myGroupId,
}: DeriveColorInput): TaskColor {
  if (targetUserId && targetUserId === meId) return 'red';
  if (!targetUserId && !targetGroupId) return 'blue';
  if (!!myGroupId && targetGroupId === myGroupId) return 'blue';
  if (!!myGroupId && !!targetUserId && targetUserGroupId === myGroupId) return 'green';
  return 'gray';
}

export const COLOR_ORDER: Record<TaskColor, number> = {
  red: 0,
  blue: 1,
  green: 2,
  gray: 3,
};

/** 集体任务（全员任务 / 全组任务）：未指派给个人的任务，即任务墙上显示为蓝色的任务。 */
export function isCollectiveTask(task: {
  target_user_id: string | null;
  target_group_id: string | null;
}): boolean {
  return !task.target_user_id;
}

/**
 * 任务关系的中文说明：蓝色任务明确区分「全员任务」与「「某组」全组任务」，不再笼统显示「集体任务」。
 * groupName 为任务所属组名（全员任务或查不到组名时为 null）。
 */
export function relationLabel(
  task: { target_user_id: string | null; target_group_id: string | null },
  color: TaskColor,
  groupName?: string | null,
): string {
  if (color === 'blue') {
    if (task.target_group_id) {
      return groupName ? `「${groupName}」全组任务` : '全组任务';
    }
    return '全员任务';
  }
  return COLOR_META[color].label;
}

/**
 * 集体任务的「指派给」文案：全组任务写明「「组名」全组」，全员任务为「全员」。
 * 个人任务返回 null（由任务卡显示被指派人姓名）。
 */
export function collectiveAssigneeLabel(
  task: { target_user_id: string | null; target_group_id: string | null },
  groupName?: string | null,
): string | null {
  if (task.target_user_id) return null;
  if (task.target_group_id) return groupName ? `「${groupName}」全组` : '全组';
  return '全员';
}

export const COLOR_META: Record<
  TaskColor,
  { bar: string; label: string; soft: string; softText: string }
> = {
  red: {
    bar: 'bg-[#D9584C]',
    soft: 'bg-[#D9584C]/10 text-[#B2413A]',
    softText: 'dark:text-[#F09A91]',
    label: '指派给我',
  },
  blue: {
    bar: 'bg-[#4F86C6]',
    soft: 'bg-[#4F86C6]/10 text-[#3A6CA8]',
    softText: 'dark:text-[#8AB4E8]',
    label: '全员 / 全组任务',
  },
  green: {
    bar: 'bg-[#4E9A7C]',
    soft: 'bg-[#4E9A7C]/10 text-[#377A5F]',
    softText: 'dark:text-[#7FC5A6]',
    label: '组内同事的任务',
  },
  gray: {
    bar: 'bg-[#A8A29E]',
    soft: 'bg-[#A8A29E]/15 text-[#78716C]',
    softText: 'dark:text-gray-300',
    label: '其他组的任务',
  },
};
