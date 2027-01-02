import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { isMissingPointsBackend } from './usePoints';
import { POINTS_AWARD_WATCH_KEY, type PointsLedgerLiteRow } from '../../lib/pointsFeedback';

export interface PointsAwardWatchData {
  /** 我最近的流水（按 id / created_at 倒序，最多 20 条） */
  rows: PointsLedgerLiteRow[];
  /** 当前总积分（my_points_summary 拿不到时为 null） */
  totalPoints: number | null;
  /** 积分后端尚未部署：静默降级，不提示、不报错 */
  missing: boolean;
}

/**
 * 监听「我的积分流水」新增：全局只读 point_ledger（现有 SELECT 策略）与 my_points_summary。
 * - 自己的动作成功后由 refreshPointsAwardWatch 立即触发复查；
 * - 别人触发的加分（@ 被回应、想法被采纳、管理员调整等）每 15 秒轮询补齐；
 * - 未部署积分后端时返回空数据，不报错。
 */
export function usePointsAwardWatch() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: [POINTS_AWARD_WATCH_KEY, profile?.id],
    enabled: !!profile?.id,
    staleTime: 3_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async (): Promise<PointsAwardWatchData> => {
      const [ledgerRes, summaryRes] = await Promise.all([
        supabase
          .from('point_ledger')
          .select('id, action, points, note, ref_type, ref_id, created_at')
          .eq('user_id', profile!.id)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(20),
        supabase.rpc('my_points_summary'),
      ]);
      if (ledgerRes.error) {
        if (isMissingPointsBackend(ledgerRes.error)) {
          return { rows: [], totalPoints: null, missing: true };
        }
        throw ledgerRes.error;
      }

      let totalPoints: number | null = null;
      if (!summaryRes.error && summaryRes.data && typeof summaryRes.data === 'object') {
        const n = Number((summaryRes.data as Record<string, unknown>).total_points);
        if (Number.isFinite(n)) totalPoints = n;
      }

      const rows: PointsLedgerLiteRow[] = ((ledgerRes.data ?? []) as Array<Record<string, unknown>>)
        .map((r) => ({
          id: Number(r.id),
          action: String(r.action ?? ''),
          points: Number(r.points) || 0,
          note: (r.note as string | null) ?? null,
          ref_type: (r.ref_type as string | null) ?? null,
          ref_id: (r.ref_id as string | null) ?? null,
          created_at: String(r.created_at ?? ''),
        }))
        .filter((r) => Number.isFinite(r.id) && r.id > 0 && r.created_at);

      return { rows, totalPoints, missing: false };
    },
  });
}
