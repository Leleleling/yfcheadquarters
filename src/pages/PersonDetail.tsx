import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAssignTo, taskBelongsTo, usePeopleData } from '../hooks/queries/usePeople';
import { useUserStickers, useLevelsMap } from '../hooks/queries/usePoints';
import { StickerBadge } from '../components/points/StickerBadge';
import { TaskCard } from '../components/task/TaskCard';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { UserAvatar } from '../components/common/UserAvatar';
import { Button } from '../components/ui/Button';
import { ROLE_BADGE } from '../lib/badge';
import { ROLE_LABEL, TIME_STATUS_COLOR } from '../types/database';
import { cn } from '../components/ui/cn';

type Tab = 'active' | 'done' | 'created';

export default function PersonDetail() {
  const { id = '' } = useParams();
  const { profile: me } = useAuth();
  const { data, isLoading, error } = usePeopleData();
  const [tab, setTab] = useState<Tab>('active');
  const [assignOpen, setAssignOpen] = useState(false);

  const person = id ? data?.profileById.get(id) : undefined;
  const { data: stickers = [] } = useUserStickers(person?.id);
  const levels = useLevelsMap();

  const assigned = useMemo(
    () => (data && person ? data.tasks.filter((t) => taskBelongsTo(t, person)) : []),
    [data, person],
  );
  const created = useMemo(
    () => (data && person ? data.tasks.filter((t) => t.created_by === person.id) : []),
    [data, person],
  );

  if (isLoading) {
    return <div className="mx-auto max-w-6xl py-10 text-sm text-gray-400">加载中…</div>;
  }
  if (error) {
    return (
      <div className="mx-auto max-w-6xl py-10 text-sm text-red-500">
        加载失败：{(error as Error).message}
      </div>
    );
  }
  if (!person) {
    return (
      <div className="mx-auto max-w-6xl py-10">
        <p className="text-sm text-gray-500">没有找到这位成员。</p>
        <Link to="/people" className="mt-3 inline-block text-sm text-brand">
          ← 返回成员列表
        </Link>
      </div>
    );
  }

  const stats = data!.statsById.get(person.id);
  const activeList = assigned.filter((t) => t.status === 'open');
  const doneList = assigned.filter((t) => t.status === 'done');
  const canAssign = canAssignTo(me, person);
  const showList = tab === 'active' ? activeList : tab === 'done' ? doneList : created;

  return (
    <div className="mx-auto max-w-6xl">
      <Link
        to="/people"
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" />
        全部成员
      </Link>

      {/* 个人信息 */}
      <div className="tp-surface tp-border mb-5 rounded-2xl border p-5">
        <div className="flex flex-wrap items-start gap-4">
          <UserAvatar user={person} size={64} level={levels.get(person.id) ?? null} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
                {person.display_name}
              </h2>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium',
                  ROLE_BADGE[person.role] ?? ROLE_BADGE.L3_member,
                )}
              >
                {ROLE_LABEL[person.role]}
              </span>
              {person.id === me?.id && <span className="text-xs text-brand">这是我</span>}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-500">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: person.time_status ? TIME_STATUS_COLOR[person.time_status] : '#9CA3AF' }}
                />
                {person.time_status ?? '未设置忙闲状态'}
              </span>
              <span>组别：{data!.groupNameById.get(person.group_id ?? '') ?? '未分组'}</span>
              <span className="break-all">{person.email}</span>
            </div>

            {person.talents?.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {person.talents.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand-deep dark:bg-brand/15 dark:text-red-300"
                  >
                    {t}
                  </span>
                ))}
              </div>
            ) : null}

            {stickers.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5" data-testid="person-stickers">
                <span className="text-xs text-gray-400">月赛贴纸</span>
                {stickers.map((s) => (
                  <StickerBadge key={s.id} stickerKey={s.sticker_key} month={s.month_key} size="md" showLabel />
                ))}
              </div>
            )}
          </div>

          {canAssign && (
            <Button onClick={() => setAssignOpen(true)}>
              <UserPlus className="h-5 w-5" />
              分配任务
            </Button>
          )}
        </div>

        {/* 负载统计 */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="进行中" value={stats?.active ?? 0} />
          <Stat label="已逾期" value={stats?.overdue ?? 0} tone={stats?.overdue ? 'danger' : undefined} />
          <Stat label="近 30 天完成" value={stats?.recentDone ?? 0} tone={stats?.recentDone ? 'ok' : undefined} />
          <Stat label="累计完成" value={stats?.done ?? 0} />
        </div>
        <p className="mt-3 text-xs text-gray-400">
          统计口径：指派给 TA 的个人任务{stats?.selfMade ? `（其中自建 ${stats.selfMade} 条）` : ''}；
          组任务只计入组长的负责量，全员任务计入管理员。
        </p>
      </div>

      {/* 任务列表 */}
      <div className="mb-3 flex items-center gap-2">
        {(
          [
            ['active', `进行中 ${activeList.length}`],
            ['done', `已完成 ${doneList.length}`],
            ['created', `TA 创建/派发 ${created.length}`],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm',
              tab === key ? 'bg-brand text-white' : 'tp-muted hover:bg-black/5 dark:hover:bg-white/10',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {showList.length === 0 ? (
        <div className="tp-surface tp-border rounded-2xl border p-10 text-center text-gray-400">
          {tab === 'active'
            ? '当前没有进行中的任务'
            : tab === 'done'
              ? '还没有已完成的任务记录'
              : 'TA 还没有创建或派发过任务'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {showList.map((t) => (
            <TaskCard key={`${tab}-${t.id}`} task={t} me={me!} />
          ))}
        </div>
      )}

      <TaskCreateModal open={assignOpen} onClose={() => setAssignOpen(false)} assignTarget={person} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'danger' | 'ok' }) {
  return (
    <div className="rounded-xl bg-black/[0.03] px-4 py-3 dark:bg-white/5">
      <div
        className={cn(
          'text-2xl font-bold',
          tone === 'danger' ? 'text-red-500' : tone === 'ok' ? 'text-emerald-600' : 'text-gray-800 dark:text-gray-100',
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs text-gray-500">{label}</div>
    </div>
  );
}
