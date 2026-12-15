import type { Role } from '../types/database';

/** 角色角标配色：成员列表与人员个人页共用，避免两处样式漂移。 */
export const ROLE_BADGE: Record<Role, string> = {
  L0_super: 'bg-violet-500/10 text-violet-600 dark:text-violet-300',
  L1_admin: 'bg-violet-500/10 text-violet-600 dark:text-violet-300',
  L2_leader: 'bg-blue-500/10 text-blue-600 dark:text-blue-300',
  L3_member: 'bg-black/5 text-gray-500 dark:bg-white/10 dark:text-gray-300',
};
