import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/Toast';
import { acknowledgeThisWeek } from '../lib/timeStatus';
import { refreshPointsAwardWatch } from '../lib/pointsFeedback';
import type { TimeStatus } from '../types/database';

export function useTimeStatus() {
  const { profile, refreshProfile } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  async function setTimeStatus(status: TimeStatus): Promise<boolean> {
    if (!profile || saving) return false;
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ time_status: status })
      .eq('id', profile.id);
    setSaving(false);
    if (error) {
      console.error('[time-status] 保存失败', error);
      toast.error('保存时间状态失败，请重试');
      return false;
    }
    acknowledgeThisWeek(profile.id);
    qc.invalidateQueries({ queryKey: ['profiles'] });
    qc.invalidateQueries({ queryKey: ['profiles-all'] });
    await refreshProfile();
    // 每天首次更新时间状态 +1 分，立即复查并提示加分
    refreshPointsAwardWatch(qc);
    toast.success(`时间状态已更新为「${status}」`);
    return true;
  }

  return {
    status: profile?.time_status ?? null,
    saving,
    setTimeStatus,
  };
}
