// 领域类型定义：与 Supabase 已部署的表结构对齐。
// 后端已 100% 部署（Auth / RLS / RPC / Storage / profiles.email）。

export type Role = 'L0_super' | 'L1_admin' | 'L2_leader' | 'L3_member';

export type TimeStatus = '特别忙' | '比较忙' | '有时间' | '空闲';

export type TaskType = '剪辑' | '配音' | '脚本' | '审核' | '其他';

export type TaskStatus = 'open' | 'done';

export type MessageType = 'text' | 'emoji' | 'voice' | 'file';

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  group_id: string | null;
  time_status: TimeStatus | null;
  talents: string[] | null;
  created_at: string;
}

export interface Group {
  id: string;
  name: string;
}

export interface Task {
  id: string;
  title: string;
  category: TaskType;
  due_at: string;
  status: TaskStatus;
  completed_at: string | null;
  /** 完成人（后端 complete_task 写入；历史数据可能为空）。 */
  completed_by?: string | null;
  target_group_id: string | null;
  target_user_id: string | null;
  min_claimants: number | null;
  max_claimants: number | null;
  notes: string | null;
  created_by: string;
  created_at: string;
}

export interface TaskClaimant {
  id: string;
  task_id: string;
  user_id: string;
  created_at: string;
}

export interface Reaction {
  id: string;
  task_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

/** 启发箱：一条想法。status: raw=待整理 analyzed=已整理 projected=已立项 */
export interface Idea {
  id: string;
  author_id: string;
  content: string;
  status: 'raw' | 'analyzed' | 'projected';
  tags: string[];
  clarified: string | null;
  suggestion: 'to_task' | 'discuss' | 'park' | null;
  task_id: string | null;
  analyzing: boolean;
  created_at: string;
  updated_at: string;
}

export interface IdeaReaction {
  id: string;
  idea_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

/** 前端聚合视图：作者 + 表情汇总 */
export interface IdeaWithRelations extends Idea {
  author: Profile | null;
  reactionList: { emoji: string; count: number; mine: boolean }[];
}

export type NotificationType =
  | 'assigned'
  | 'completed'
  | 'encouraged'
  | 'need_more_time'
  | 'deadline_changed'
  | 'overdue'
  | 'deadline_reminder';

/** 后端各类型通知 payload 的并集；按 type 取用对应字段。 */
export interface NotificationPayload {
  actor_id?: string;
  actor_name?: string;
  task_title?: string;
  owner_id?: string;
  owner_name?: string;
  due_at?: string;
  old_due_at?: string;
  new_due_at?: string;
  emoji?: string;
  overdue_text?: string;
  remain_text?: string;
  people_count?: number;
  times_count?: number;
}

export interface AppNotification {
  id: string;
  recipient_id: string;
  type: NotificationType;
  task_id: string | null;
  payload: NotificationPayload | null;
  read: boolean;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_key: string;
  sender_id: string;
  content: string | null;
  content_type: MessageType;
  referenced_task_id: string | null;
  created_at: string;
}

// 任务墙查询后在前端组装的聚合结构
export interface TaskWithRelations extends Task {
  claimantIds: string[];
  claimants: Profile[];
  targetUser: Profile | null;
  /** 任务创建者，用于卡片显示「由 XX 创建」。 */
  creatorUser: Profile | null;
  reactions: Reaction[];
}

export const ROLE_LABEL: Record<Role, string> = {
  L0_super: '超级管理员',
  L1_admin: '管理员',
  L2_leader: '组长',
  L3_member: '组员',
};

export const TIME_STATUS_COLOR: Record<TimeStatus, string> = {
  特别忙: '#D9584C',
  比较忙: '#D9A047',
  有时间: '#4E9A7C',
  空闲: '#4F86C6',
};

export const TASK_TYPE_OPTIONS: TaskType[] = ['剪辑', '配音', '脚本', '审核', '其他'];

export const TIME_STATUS_OPTIONS: TimeStatus[] = ['特别忙', '比较忙', '有时间', '空闲'];

export const TALENT_OPTIONS: string[] = [
  '🎬',
  '🎙️',
  '✍️',
  '🔍',
  '💡',
  '🛠️',
  '⚡',
  '🔥',
  '🌟',
  '🧠',
];
