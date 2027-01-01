import { supabase } from './supabase';
import { isMissingImportantColumn } from './backendCompat';
import type { TaskType } from '../types/database';

/** 新建任务时直接 insert 的字段（与 tasks 表现有列对齐）。 */
export interface NewTaskRow {
  title: string;
  category: TaskType;
  due_at: string;
  target_group_id: string | null;
  target_user_id: string | null;
  notes: string | null;
  created_by: string;
  status: 'open';
  completed_at: null;
  min_claimants: number;
  max_claimants: number;
}

/**
 * 新建任务：带 is_important 写入；后端尚未部署该列时自动降级为普通任务创建，
 * 并通过 importantDropped 告知调用方提示用户。
 */
export async function insertTaskCompat(
  row: NewTaskRow,
  isImportant: boolean,
): Promise<{ id: string | null; importantDropped: boolean }> {
  if (!isImportant) {
    const { data, error } = await supabase.from('tasks').insert(row).select('id').single();
    if (error) throw error;
    return { id: (data as { id?: string } | null)?.id ?? null, importantDropped: false };
  }
  const { data, error } = await supabase
    .from('tasks')
    .insert({ ...row, is_important: true })
    .select('id')
    .single();
  if (!error) {
    return { id: (data as { id?: string } | null)?.id ?? null, importantDropped: false };
  }
  if (!isMissingImportantColumn(error)) throw error;
  // 旧后端还没有 is_important 列：降级为普通任务创建
  const { data: retry, error: retryErr } = await supabase
    .from('tasks')
    .insert(row)
    .select('id')
    .single();
  if (retryErr) throw retryErr;
  return { id: (retry as { id?: string } | null)?.id ?? null, importantDropped: true };
}

/** 想法立项后补写「重要」标记（尽力而为；字段未部署或无权限时返回 false）。 */
export async function markTaskImportantCompat(taskId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('tasks')
    .update({ is_important: true })
    .eq('id', taskId)
    .select('id');
  return !error && Array.isArray(data) && data.length > 0;
}
