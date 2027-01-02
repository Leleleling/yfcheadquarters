import type { QueryClient } from '@tanstack/react-query';
import { POINT_ACTION_LABEL } from '../types/database';

/** 全局「我的加分监听」查询 key（按用户区分：['points-award-watch', userId]）。 */
export const POINTS_AWARD_WATCH_KEY = 'points-award-watch';

/**
 * 动作成功后立即复查一次我的积分流水，让加分提示几乎即时出现。
 * 不依赖后端新对象：只是让监听查询重新拉取 point_ledger + my_points_summary。
 */
export function refreshPointsAwardWatch(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: [POINTS_AWARD_WATCH_KEY] });
}

/** 监听用到的流水字段（point_ledger 现有列）。 */
export interface PointsLedgerLiteRow {
  id: number;
  action: string;
  points: number;
  note: string | null;
  ref_type: string | null;
  ref_id: string | null;
  created_at: string;
}

export interface PointsAwardItem {
  action: string;
  label: string;
  points: number;
}

export interface PointsAwardBatch {
  key: string;
  /** 本批合计（含追赶加成等同一动作的附加流水） */
  points: number;
  items: PointsAwardItem[];
  /** 本批第一条流水时间 */
  createdAt: string;
  /** 本批入账后的总积分；概览接口不可用时为 null */
  totalAfter: number | null;
  /** 本批入账前后的等级（每 10 分升 1 级）；总积分未知时为 null */
  levelBefore: number | null;
  levelAfter: number | null;
}

/** 同一次动作（同一事务）写入的多条流水 created_at 相同或仅差几毫秒，按 1.5 秒窗口归并。 */
const BATCH_WINDOW_MS = 1500;

/** 流水 action 的中文说明（管理员调整优先展示备注原因）。 */
export function labelOfPointAction(action: string, note?: string | null): string {
  if (action === 'manual' && note && note.trim()) return note.trim();
  return POINT_ACTION_LABEL[action] ?? action;
}

/**
 * 把流水归并成「一次动作」的批次：
 * 例如打卡一次会写 每日打卡 +3 / 有效打卡 +2 / 本周活跃 +5 / 追赶加成 +x，合并成一条提示。
 * 输入顺序不限；返回按时间升序排列的批次（含负数批次，调用方按需过滤）。
 */
export function groupPointLedgerRows(
  rows: PointsLedgerLiteRow[],
): Omit<PointsAwardBatch, 'totalAfter' | 'levelBefore' | 'levelAfter'>[] {
  const sorted = [...rows].sort((a, b) => {
    const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return diff !== 0 ? diff : a.id - b.id;
  });

  const batches: Omit<PointsAwardBatch, 'totalAfter' | 'levelBefore' | 'levelAfter'>[] = [];
  let current: { rows: PointsLedgerLiteRow[]; lastTs: number } | null = null;

  const flush = () => {
    if (!current) return;
    const itemMap = new Map<string, PointsAwardItem>();
    let sum = 0;
    for (const r of current.rows) {
      const pts = Number(r.points) || 0;
      sum += pts;
      const prev = itemMap.get(r.action);
      if (prev) {
        prev.points = Math.round((prev.points + pts) * 10) / 10;
      } else {
        itemMap.set(r.action, {
          action: r.action,
          label: labelOfPointAction(r.action, r.note),
          points: pts,
        });
      }
    }
    batches.push({
      key: `batch-${current.rows[0].id}`,
      points: Math.round(sum * 10) / 10,
      items: [...itemMap.values()],
      createdAt: current.rows[0].created_at,
    });
    current = null;
  };

  for (const r of sorted) {
    const ts = new Date(r.created_at).getTime();
    if (!current || Math.abs(ts - current.lastTs) > BATCH_WINDOW_MS) {
      flush();
      current = { rows: [r], lastTs: ts };
    } else {
      current.rows.push(r);
      current.lastTs = ts;
    }
  }
  flush();
  return batches;
}

/**
 * 给每个批次倒推入账前后的总积分与等级：以最新总积分为锚点，从后往前减去各批合计。
 * 仅用于提示「升级到 Lvl N」，不影响积分规则。
 */
export function attachTotals(
  grouped: Omit<PointsAwardBatch, 'totalAfter' | 'levelBefore' | 'levelAfter'>[],
  totalPoints: number | null,
  levelOf: (total: number) => number,
): PointsAwardBatch[] {
  const out: PointsAwardBatch[] = new Array(grouped.length);
  let after = totalPoints;
  for (let i = grouped.length - 1; i >= 0; i -= 1) {
    const g = grouped[i];
    const totalAfter = after;
    const totalBefore =
      after == null ? null : Math.round((after - g.points) * 10) / 10;
    out[i] = {
      ...g,
      totalAfter,
      levelBefore: totalBefore == null ? null : levelOf(totalBefore),
      levelAfter: totalAfter == null ? null : levelOf(totalAfter),
    };
    after = totalBefore;
  }
  return out;
}
