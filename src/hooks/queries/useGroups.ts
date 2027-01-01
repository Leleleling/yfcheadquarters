import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Group } from '../../types/database';

/** 组列表（与 TaskCreateModal / usePeopleData 共用 ['groups'] 缓存）。 */
export function useGroups() {
  return useQuery({
    queryKey: ['groups'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('groups').select('*').order('name');
      if (error) throw error;
      return data as Group[];
    },
  });
}

/** 组 id → 组名；用于任务卡片明确写出「「某组」全组任务」。 */
export function useGroupNameMap(): Map<string, string> {
  const { data } = useGroups();
  return useMemo(() => new Map((data ?? []).map((g) => [g.id, g.name])), [data]);
}
