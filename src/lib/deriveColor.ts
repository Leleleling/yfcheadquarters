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
    label: '集体任务（全员/本组）',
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
