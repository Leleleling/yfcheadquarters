import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { levelFromPoints } from '../../lib/points';
import { refreshPointsAwardWatch } from '../../lib/pointsFeedback';
import { useAuth } from '../../context/AuthContext';
import {
  POINT_ACTION_LABEL,
  POINTS_DAILY_CAP,
  POINTS_WEEKLY_CAP,
  type CheckinResult,
  type LeaderboardRow,
  type PointLedgerEntry,
  type PointsAction,
  type PointsSummary,
  type Role,
  type StickerAward,
} from '../../types/database';

function errText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in error) return String((error as { message?: unknown }).message ?? '');
  return '';
}

function errCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

/** 后端尚未部署积分对象（表 / 函数不存在）时返回 true，用于前端降级展示占位。 */
export function isMissingPointsBackend(error: unknown): boolean {
  const code = errCode(error);
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(code)) return true;
  return /could not find the function|schema cache|does not exist|relation .* does not exist/i.test(errText(error));
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeSummary(raw: unknown): PointsSummary {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    checked_in_today: !!r.checked_in_today,
    effective_today: !!r.effective_today,
    checked_days_this_week: num(r.checked_days_this_week),
    weekly_active: !!r.weekly_active,
    today_points: num(r.today_points),
    week_points: num(r.week_points),
    month_points: num(r.month_points),
    total_points: num(r.total_points),
    month_rank: num(r.month_rank, 1),
    total_rank: num(r.total_rank, 1),
    member_count: num(r.member_count),
    daily_cap: num(r.daily_cap, POINTS_DAILY_CAP),
    weekly_cap: num(r.weekly_cap, POINTS_WEEKLY_CAP),
  };
}

function normalizeCheckin(raw: unknown): CheckinResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    already: !!r.already,
    base: num(r.base),
    effective: !!r.effective,
    effective_points: num(r.effective_points),
    weekly_active: !!r.weekly_active,
    weekly_active_points: num(r.weekly_active_points),
    awarded: num(r.awarded),
    checked_days_this_week: num(r.checked_days_this_week),
  };
}

function normalizeLeaderboardRow(raw: unknown): LeaderboardRow {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    user_id: String(r.user_id ?? ''),
    display_name: String(r.display_name ?? '未知'),
    role: (String(r.role ?? 'L3_member') as Role),
    group_id: (r.group_id as string | null) ?? null,
    points: num(r.points),
    rank: num(r.rank, 1),
    is_me: !!r.is_me,
  };
}

/** 我的积分概览（今日/本周/本月/总积分、排名、打卡状态）。 */
export function usePointsSummary() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['points-summary', profile?.id],
    enabled: !!profile?.id,
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<PointsSummary> => {
      const { data, error } = await supabase.rpc('my_points_summary');
      if (error) throw error;
      return normalizeSummary(data);
    },
  });
}

/** 今日打卡（幂等）；成功后刷新概览、排行榜与流水。 */
export function useCheckin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<CheckinResult> => {
      const { data, error } = await supabase.rpc('checkin_today');
      if (error) throw error;
      return normalizeCheckin(data);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['points-summary'] });
      void qc.invalidateQueries({ queryKey: ['points-leaderboard'] });
      void qc.invalidateQueries({ queryKey: ['points-ledger'] });
      // 立即复查我的流水，右上角弹出本次加分提示
      refreshPointsAwardWatch(qc);
    },
  });
}

/** 排行榜：month = 月赛榜（当月基础分）；total = 总榜（全量累计，含加成）。 */
export function usePointsLeaderboard(scope: 'month' | 'total') {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['points-leaderboard', scope, profile?.id],
    enabled: !!profile?.id,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<LeaderboardRow[]> => {
      const { data, error } = await supabase.rpc('get_points_leaderboard', { p_scope: scope });
      if (error) throw error;
      return ((data ?? []) as unknown[]).map(normalizeLeaderboardRow);
    },
  });
}

/** 全站成员「总积分 → 等级（Lvl）」映射：复用总榜查询缓存；后端未部署时为空 Map（不显示等级、不报错）。 */
export function useLevelsMap(): Map<string, number> {
  const { data } = usePointsLeaderboard('total');
  return useMemo(() => {
    const m = new Map<string, number>();
    (data ?? []).forEach((r) => m.set(r.user_id, levelFromPoints(r.points)));
    return m;
  }, [data]);
}

export interface PointActivityItem {
  id: number;
  user_id: string;
  display_name: string;
  action: PointsAction;
  label: string;
  points: number;
  created_at: string;
}

/** 动态里展示的加分行为（不含追赶加成 / 撤销 / 衰减 / 管理员调整等派生或负向流水）。 */
const ACTIVITY_ACTIONS: PointsAction[] = [
  'checkin',
  'checkin_effective',
  'weekly_active',
  'task_complete',
  'chat',
  'mention',
  'mention_reply',
  'encourage',
  'time_status',
  'idea_post',
  'idea_reply',
  'idea_adopted',
];

/** 面向“别人”展示时的措辞微调。 */
const ACTIVITY_LABEL_OVERRIDE: Partial<Record<PointsAction, string>> = {
  time_status: '更新了时间状态',
};

/**
 * 其他队员最近的加分动态（打卡 / 完成任务 / 发想法 / 聊天等），用于任务墙打卡卡片的滚动播报。
 * 复用现有 point_ledger + profiles 读取权限；后端缺失时返回空数组，不报错。
 */
export function useRecentPointActivity(limit = 12) {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['points-activity', profile?.id, limit],
    enabled: !!profile?.id,
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async (): Promise<PointActivityItem[]> => {
      const [ledgerRes, profilesRes] = await Promise.all([
        supabase
          .from('point_ledger')
          .select('id, user_id, action, points, created_at')
          .in('action', ACTIVITY_ACTIONS)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase.from('profiles').select('id, display_name'),
      ]);
      if (ledgerRes.error) {
        if (isMissingPointsBackend(ledgerRes.error)) return [];
        throw ledgerRes.error;
      }
      const nameById = new Map(
        ((profilesRes.data ?? []) as { id: string; display_name: string }[]).map((p) => [p.id, p.display_name]),
      );
      const rows = (ledgerRes.data ?? []) as {
        id: number;
        user_id: string;
        action: PointsAction;
        points: number | string;
        created_at: string;
      }[];
      const meId = profile!.id;
      return rows
        .filter((r) => r.user_id !== meId && nameById.has(r.user_id))
        .slice(0, limit)
        .map((r) => ({
          id: r.id,
          user_id: r.user_id,
          display_name: nameById.get(r.user_id) ?? '成员',
          action: r.action,
          label: ACTIVITY_LABEL_OVERRIDE[r.action] ?? POINT_ACTION_LABEL[r.action] ?? r.action,
          points: num(r.points),
          created_at: r.created_at,
        }));
    },
  });
}

/** 我的积分流水（最近 limit 条）。 */
export function useMyPointLedger(limit = 30) {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['points-ledger', profile?.id, limit],
    enabled: !!profile?.id,
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<PointLedgerEntry[]> => {
      const { data, error } = await supabase
        .from('point_ledger')
        .select('*')
        .eq('user_id', profile!.id)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return ((data ?? []) as PointLedgerEntry[]).map((e) => ({ ...e, points: num(e.points) }));
    },
  });
}

/** 我获得的月赛贴纸（顶栏展示）。后端未部署时返回空数组，不报错。 */
export function useMyStickers() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['stickers', 'mine', profile?.id],
    enabled: !!profile?.id,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<StickerAward[]> => {
      const { data, error } = await supabase
        .from('sticker_awards')
        .select('*')
        .eq('user_id', profile!.id)
        .order('created_at', { ascending: false })
        .limit(12);
      if (error) {
        if (isMissingPointsBackend(error)) return [];
        throw error;
      }
      return (data ?? []) as StickerAward[];
    },
  });
}

/** 指定成员的月赛贴纸（成员详情页展示）。 */
export function useUserStickers(userId: string | undefined) {
  return useQuery({
    queryKey: ['stickers', 'user', userId],
    enabled: !!userId,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<StickerAward[]> => {
      const { data, error } = await supabase
        .from('sticker_awards')
        .select('*')
        .eq('user_id', userId!)
        .order('created_at', { ascending: false });
      if (error) {
        if (isMissingPointsBackend(error)) return [];
        throw error;
      }
      return (data ?? []) as StickerAward[];
    },
  });
}

/** 全部月赛贴纸记录（积分榜页「往期月赛前三」）。 */
export function useAllStickerAwards() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['stickers', 'all', profile?.id],
    enabled: !!profile?.id,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<StickerAward[]> => {
      const { data, error } = await supabase
        .from('sticker_awards')
        .select('*')
        .order('month_key', { ascending: false })
        .order('rank', { ascending: true });
      if (error) {
        if (isMissingPointsBackend(error)) return [];
        throw error;
      }
      return (data ?? []) as StickerAward[];
    },
  });
}
