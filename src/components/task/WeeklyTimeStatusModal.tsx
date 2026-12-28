import { useEffect, useState } from 'react';
import { TIME_STATUS_COLOR, TIME_STATUS_OPTIONS, type TimeStatus } from '../../types/database';
import {
  TIME_STATUS_HINT,
  acknowledgeThisWeek,
  hasAcknowledgedThisWeek,
} from '../../lib/timeStatus';
import { useAuth } from '../../context/AuthContext';
import { useTimeStatus } from '../../hooks/useTimeStatus';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

/** 每周登录时弹一次，提醒成员确认本周时间状态；同一周内不再重复弹出。 */
export function WeeklyTimeStatusModal() {
  const { profile } = useAuth();
  const { status, saving, setTimeStatus } = useTimeStatus();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<TimeStatus | null>(null);

  useEffect(() => {
    if (!profile) return;
    if (hasAcknowledgedThisWeek(profile.id)) return;
    setChoice(profile.time_status);
    setOpen(true);
    acknowledgeThisWeek(profile.id);
  }, [profile]);

  async function handleSave() {
    if (!choice) return;
    const ok = await setTimeStatus(choice);
    if (ok) setOpen(false);
  }

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="本周时间状态"
      subtitle="选一下这周的忙闲状态，方便队友安排协作（每周登录提醒一次）"
      footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
            稍后再说
          </Button>
          <Button onClick={() => void handleSave()} disabled={!choice || saving}>
            {saving ? '保存中…' : '保存本周状态'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2.5">
        {TIME_STATUS_OPTIONS.map((s) => {
          const selected = choice === s;
          const color = TIME_STATUS_COLOR[s];
          return (
            <button
              key={s}
              type="button"
              aria-pressed={selected}
              onClick={() => setChoice(s)}
              style={
                selected
                  ? { borderColor: color, backgroundColor: `${color}14` }
                  : undefined
              }
              className={cn(
                'flex items-center gap-3 rounded-xl border p-3 text-left transition-all',
                selected
                  ? 'shadow-sm'
                  : 'border-black/[0.08] bg-black/[0.02] hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03]',
              )}
            >
              <span
                className="h-4 w-4 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {s}
                  {status === s && (
                    <span className="ml-1.5 text-[10px] font-medium text-gray-400">当前</span>
                  )}
                </span>
                <span className="block text-[11px] text-gray-500">{TIME_STATUS_HINT[s]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
