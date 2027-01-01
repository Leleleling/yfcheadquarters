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
  /** 重要任务：卡片显示红色「!」标记并置顶，通知高亮。后端 is_important 字段未部署时为空（按 false 处理）。 */
  is_important?: boolean | null;
  created_by: string;
  created_at: string;
}

/**
 * 集体任务参与表态（全员 / 全组任务）：能做到 / 不能做到。
 * 对应后端新表 task_participation（待部署）；未部署时前端自动降级。
 */
export interface TaskParticipation {
  task_id: string;
  user_id: string;
  can_do: boolean;
  updated_at?: string | null;
}

export interface TaskClaimant {
  task_id: string;
  /** 认领人列：线上 task_claimants 实际列名为 profile_id（与积分触发器 participants 口径一致） */
  profile_id: string;
  joined_at: string;
}

export interface Reaction {
  id: string;
  task_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export type IdeaCategory = '内容创意' | '活动策划' | '流程改进' | '资源需求' | '其他';
export type IdeaVisibility = 'group' | 'all';

/** 想法箱：一条想法。status: raw=待整理 analyzed=已整理 projected=已立项 */
export interface Idea {
  id: string;
  author_id: string;
  /** 发布时作者所在组，用于「仅本组可见」；可空。 */
  group_id: string | null;
  title: string;
  content: string;
  category: IdeaCategory;
  visibility: IdeaVisibility;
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
  /** 第二阶段后端契约新增；未部署时该字段不存在（undefined）。 */
  referenced_idea_id?: string | null;
  /** 话题起点消息 id；未部署时该字段不存在（undefined）。 */
  topic_root_id?: string | null;
  created_at: string;
}

/** 第二阶段：想法 ↔ 任务 多对多来源关联（前端只读）。 */
export interface IdeaTaskLink {
  idea_id: string;
  task_id: string;
  created_by: string;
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

export const IDEA_CATEGORY_OPTIONS: IdeaCategory[] = [
  '内容创意',
  '活动策划',
  '流程改进',
  '资源需求',
  '其他',
];

export const IDEA_CATEGORY_TONE: Record<IdeaCategory, string> = {
  内容创意: 'bg-violet-500/[0.09] text-violet-700 dark:text-violet-300',
  活动策划: 'bg-amber-500/[0.09] text-amber-700 dark:text-amber-300',
  流程改进: 'bg-teal-500/[0.09] text-teal-700 dark:text-teal-300',
  资源需求: 'bg-sky-500/[0.09] text-sky-700 dark:text-sky-300',
  其他: 'bg-black/[0.05] text-gray-600 dark:text-gray-300',
};

export const IDEA_VISIBILITY_LABEL: Record<IdeaVisibility, string> = {
  group: '仅本组',
  all: '全员可见',
};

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

/** 团队作品墙（全员可见、不分组）：YouTube 视频、小视频（YouTube Shorts / Instagram）或图片；组长/管理员可添加，仅管理员可删除。 */
export type ShowcaseKind = 'youtube' | 'short' | 'image';
/** 小视频平台：YouTube Shorts 或 Instagram（Reels / 帖子） */
export type ShowcasePlatform = 'youtube' | 'instagram';

export interface ShowcaseItem {
  id: string;
  title: string;
  description: string | null;
  kind: ShowcaseKind;
  /** 仅 kind='short' 时有值：youtube=Shorts，instagram=Reels/帖子 */
  platform?: ShowcasePlatform | null;
  /** kind='youtube' 或 kind='short' + platform='youtube' 时为 11 位视频 ID；否则为 null */
  youtube_id: string | null;
  /** kind='short' + platform='instagram' 时为规范化后的 Instagram 链接；否则为 null */
  instagram_url?: string | null;
  /** kind='image' 时为 showcase 存储桶内的对象路径；否则为 null */
  image_path: string | null;
  created_by: string;
  created_at: string;
}

/** ===== 积分与打卡系统（契约见《后端专家任务-积分与打卡系统.md》） ===== */

export type PointsAction =
  | 'checkin'
  | 'checkin_effective'
  | 'weekly_active'
  | 'task_complete'
  | 'chat'
  | 'mention'
  | 'mention_reply'
  | 'encourage'
  | 'time_status'
  | 'idea_post'
  | 'idea_reply'
  | 'idea_adopted'
  | 'catch_up_bonus'
  | 'revoke'
  | 'manual'
  | 'decay';

/** 积分流水 action 的中文名（未知 action 原样显示） */
export const POINT_ACTION_LABEL: Record<string, string> = {
  checkin: '每日打卡',
  checkin_effective: '有效打卡',
  weekly_active: '本周活跃',
  task_complete: '完成任务',
  chat: '有效聊天',
  mention: '@ 队友并获回应',
  mention_reply: '回应队友的 @',
  encourage: '给队友点鼓励',
  time_status: '更新我的时间状态',
  idea_post: '发布想法',
  idea_reply: '回复想法',
  idea_adopted: '想法被采纳',
  catch_up_bonus: '追赶加成',
  revoke: '撤销扣回',
  manual: '管理员调整',
  decay: '休眠衰减',
};

export interface PointLedgerEntry {
  id: number;
  user_id: string;
  action: string;
  points: number;
  note: string | null;
  ref_type: string | null;
  ref_id: string | null;
  week_key: string;
  month_key: string;
  created_at: string;
}

/** my_points_summary() 返回结构（已做数字归一化） */
export interface PointsSummary {
  checked_in_today: boolean;
  effective_today: boolean;
  checked_days_this_week: number;
  weekly_active: boolean;
  today_points: number;
  week_points: number;
  month_points: number;
  total_points: number;
  month_rank: number;
  total_rank: number;
  member_count: number;
  daily_cap: number;
  weekly_cap: number;
}

/** checkin_today() 返回结构 */
export interface CheckinResult {
  already: boolean;
  base: number;
  effective: boolean;
  effective_points: number;
  weekly_active: boolean;
  weekly_active_points: number;
  awarded: number;
  checked_days_this_week: number;
}

/** get_points_leaderboard(p_scope) 返回行 */
export interface LeaderboardRow {
  user_id: string;
  display_name: string;
  role: Role;
  group_id: string | null;
  points: number;
  rank: number;
  is_me: boolean;
}

export type StickerKey = 'month_champion' | 'month_runner_up' | 'month_third';

export interface StickerAward {
  id: number;
  user_id: string;
  month_key: string;
  rank: number;
  sticker_key: StickerKey;
  points: number;
  created_at: string;
}

export const STICKER_META: Record<StickerKey, { label: string; short: string }> = {
  month_champion: { label: '月赛冠军', short: '冠军' },
  month_runner_up: { label: '月赛亚军', short: '亚军' },
  month_third: { label: '月赛季军', short: '季军' },
};

/** 每日 / 每周基础分封顶（与后端一致） */
export const POINTS_DAILY_CAP = 25;
export const POINTS_WEEKLY_CAP = 80;
