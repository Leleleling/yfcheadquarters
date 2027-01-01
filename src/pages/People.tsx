import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePeopleData } from '../hooks/queries/usePeople';
import { useAllStickerAwards, useLevelsMap } from '../hooks/queries/usePoints';
import { StickerBadge } from '../components/points/StickerBadge';
import { UserAvatar } from '../components/common/UserAvatar';
import { ROLE_BADGE } from '../lib/badge';
import { ROLE_LABEL } from '../types/database';
import { cn } from '../components/ui/cn';
import type { Profile } from '../types/database';

export default function People() {
  const { profile: me } = useAuth();
  const { data, isLoading, error } = usePeopleData();
  const { data: allStickers = [] } = useAllStickerAwards();
  const levels = useLevelsMap();
  const stickersByUser = useMemo(() => {
    const m = new Map<string, typeof allStickers>();
    allStickers.forEach((s) => {
      const arr = m.get(s.user_id) ?? [];
      if (arr.length < 3) arr.push(s);
      m.set(s.user_id, arr);
    });
    return m;
  }, [allStickers]);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');

  const keyword = search.trim().toLowerCase();

  const byGroup = useMemo(() => {
    if (!data) return [];
    const match = (p: Profile) => {
      if (groupFilter !== 'all' && (p.group_id ?? '') !== groupFilter) return false;
      if (!keyword) return true;
      return (
        p.display_name.toLowerCase().includes(keyword) ||
        p.email.toLowerCase().includes(keyword) ||
        (p.talents ?? []).some((t) => t.toLowerCase().includes(keyword))
      );
    };

    // 分组顺序：具名组按 group.name，无组别的归到末尾「未分组」
    const buckets = new Map<string, { label: string; members: Profile[] }>();
    for (const g of data.groups) buckets.set(g.id, { label: g.name, members: [] });
    for (const p of data.profiles) {
      if (!match(p)) continue;
      const key = p.group_id ?? '__none__';
      if (!buckets.has(key)) buckets.set(key, { label: '未分组', members: [] });
      buckets.get(key)!.members.push(p);
    }
    return [...buckets.entries()]
      .filter(([, b]) => b.members.length > 0)
      .sort((a, b) => (a[0] === '__none__' ? 1 : b[0] === '__none__' ? -1 : a[1].label.localeCompare(b[1].label)));
  }, [data, keyword, groupFilter]);

  if (isLoading) {
    return <div className="mx-auto max-w-6xl py-10 text-sm text-gray-400">加载中…</div>;
  }
  if (error) {
    return (
      <div className="mx-auto max-w-6xl py-10 text-sm text-red-500">
        加载成员失败：{(error as Error).message}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5">
        <h2 className="text-xl font-bold text-gray-900">成员</h2>
        <p className="text-sm text-gray-500">查看每个人的任务与近况，点击卡片进入个人页</p>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="tp-surface tp-border flex h-11 items-center gap-2 rounded-lg border px-3">
          <Search className="h-4 w-4 shrink-0 text-gray-400" />
          <input
            className="w-56 bg-transparent text-sm outline-none placeholder:text-gray-400"
            placeholder="搜索姓名 / 邮箱 / 特长"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="tp-surface tp-border h-11 rounded-lg border px-3 text-sm tp-text"
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
        >
          <option value="all">全部组别</option>
          {data?.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          <option value="__none__">未分组</option>
        </select>
      </div>

      {byGroup.length === 0 ? (
        <div className="tp-surface rounded-2xl border p-10 text-center text-gray-400">
          没有匹配的成员
        </div>
      ) : (
        byGroup.map(([key, bucket]) => (
          <section key={key} className="mb-7">
            <h3 className="mb-3 text-sm font-semibold text-gray-500">
              {bucket.label}
              <span className="ml-2 font-normal text-gray-400">{bucket.members.length} 人</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {bucket.members.map((p) => {
                const st = data!.statsById.get(p.id);
                return (
                  <Link
                    key={p.id}
                    to={`/people/${p.id}`}
                    className={cn(
                      'tp-surface tp-border flex items-center gap-3 rounded-2xl border p-4 transition-shadow hover:shadow-lift',
                      p.id === me?.id && 'border-brand/40',
                    )}
                  >
                    <UserAvatar user={p} size={44} level={levels.get(p.id) ?? null} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-gray-800 dark:text-gray-100">
                          {p.display_name}
                        </span>
                        {p.id === me?.id && <span className="text-xs text-brand">我</span>}
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium',
                            ROLE_BADGE[p.role],
                          )}
                        >
                          {ROLE_LABEL[p.role]}
                        </span>
                        {stickersByUser.get(p.id)?.map((s) => (
                          <StickerBadge key={s.id} stickerKey={s.sticker_key} month={s.month_key} size="sm" />
                        ))}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
                        <span>{p.time_status ?? '未设置忙闲'}</span>
                        {p.talents?.length ? <span className="text-gray-400">{p.talents.join(' / ')}</span> : null}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-xs">
                      <div className="font-semibold text-gray-700 dark:text-gray-200">
                        {st?.active ?? 0}
                        <span className="ml-0.5 font-normal text-gray-400">进行中</span>
                      </div>
                      {(st?.overdue ?? 0) > 0 && (
                        <div className="mt-0.5 font-medium text-red-500">{st!.overdue} 逾期</div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
