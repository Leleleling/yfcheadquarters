import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { deriveColor, COLOR_ORDER, COLOR_META } from '../lib/deriveColor';
import { TASK_TYPE_OPTIONS, type Profile, type Reaction, type Task } from '../types/database';
import { usePinnedTasks } from '../hooks/usePinnedTasks';
import { TaskCard } from '../components/task/TaskCard';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { Plus } from 'lucide-react';

export default function TaskWall() {
  const { profile } = useAuth();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [scope, setScope] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const { pinned, isPinned, toggle } = usePinnedTasks();

  // 通知点击跳转：/?focus=<taskId> → 清除筛选 → 滚动定位 → 高亮 3 秒
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus');
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tasks').select('*').order('due_at', { ascending: true });
      if (error) throw error;
      return data as Task[];
    },
  });

  useEffect(() => {
    if (!focusId || !data) return;
    const target = data.find((t) => t.id === focusId);
    if (!target) {
      // 任务已被删除：清掉参数，避免一直等待
      const next = new URLSearchParams(searchParams);
      next.delete('focus');
      setSearchParams(next, { replace: true });
      return;
    }
    setSearch('');
    setCat('all');
    // 已完成超过 5 天的任务默认隐藏：若跳转目标是这种任务，自动切到「已完成的全部」
    const oldDone =
      target.status === 'done' &&
      (!target.completed_at || Date.now() - new Date(target.completed_at).getTime() > 5 * 86_400_000);
    setScope(oldDone ? 'done' : 'all');
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const el = document.getElementById(`task-card-${focusId}`);
      if (el) {
        clearInterval(iv);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightId(focusId);
        setTimeout(() => setHighlightId(null), 3000);
        const next = new URLSearchParams(searchParams);
        next.delete('focus');
        setSearchParams(next, { replace: true });
      } else if (tries > 40) {
        clearInterval(iv);
      }
    }, 100);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, data]);

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  const { data: claimants = [] } = useQuery({
    queryKey: ['task_claimants'],
    queryFn: async () => {
      const { data, error } = await supabase.from('task_claimants').select('*');
      if (error) throw error;
      return data as { task_id: string; user_id: string }[];
    },
  });

  const { data: reactions = [] } = useQuery({
    queryKey: ['reactions'],
    queryFn: async () => {
      const { data, error } = await supabase.from('reactions').select('*');
      if (error) throw error;
      return data as Reaction[];
    },
  });

  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const claimantsByTask = useMemo(() => {
    const m = new Map<string, string[]>();
    claimants.forEach((c) => {
      const arr = m.get(c.task_id) ?? [];
      arr.push(c.user_id);
      m.set(c.task_id, arr);
    });
    return m;
  }, [claimants]);
  const reactionsByTask = useMemo(() => {
    const m = new Map<string, Reaction[]>();
    reactions.forEach((r) => {
      const arr = m.get(r.task_id) ?? [];
      arr.push(r);
      m.set(r.task_id, arr);
    });
    return m;
  }, [reactions]);

  const sorted = useMemo(() => {
    if (!profile) return [];
    const visible = (data ?? []).filter((t) => {
      const isDone = t.status === 'done';
      if (isDone && scope !== 'done') {
        const completed = t.completed_at ? new Date(t.completed_at).getTime() : 0;
        if (Date.now() - completed > 5 * 86_400_000) return false;
      }
      return true;
    });

    const filtered = visible.filter((t) => {
      if (cat !== 'all' && t.category !== cat) return false;
      if (scope === 'mine') {
        if (t.target_user_id !== profile.id) return false;
      } else if (scope === 'self') {
        if (t.created_by !== profile.id || t.target_user_id !== profile.id) return false;
      } else if (scope === 'group') {
        const isMine = t.target_user_id === profile.id;
        const isMyGroup = !!profile.group_id && t.target_group_id === profile.group_id;
        const isAllHands = !t.target_user_id && !t.target_group_id;
        if (!isMine && !isMyGroup && !isAllHands) return false;
      } else if (scope === 'open') {
        if (t.status !== 'open') return false;
      } else if (scope === 'done') {
        if (t.status !== 'done') return false;
      }
      const q = search.trim().toLowerCase();
      if (q) {
        if (!(t.title.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q))) return false;
      }
      return true;
    });

    const enriched = filtered.map((t) => {
      const claimantIds = claimantsByTask.get(t.id) ?? [];
      const claimants = claimantIds
        .map((id) => profilesById.get(id))
        .filter((p): p is Profile => !!p);
      return {
        ...t,
        claimantIds,
        claimants,
        targetUser: t.target_user_id ? (profilesById.get(t.target_user_id) ?? null) : null,
        creatorUser: t.created_by ? (profilesById.get(t.created_by) ?? null) : null,
        reactions: reactionsByTask.get(t.id) ?? [],
      };
    });

    enriched.sort((a, b) => {
      const ca = deriveColor({
        targetUserId: a.target_user_id,
        targetGroupId: a.target_group_id,
        targetUserGroupId: a.targetUser?.group_id ?? null,
        meId: profile!.id,
        myGroupId: profile!.group_id,
      });
      const cb = deriveColor({
        targetUserId: b.target_user_id,
        targetGroupId: b.target_group_id,
        targetUserGroupId: b.targetUser?.group_id ?? null,
        meId: profile!.id,
        myGroupId: profile!.group_id,
      });
      const colorDiff = COLOR_ORDER[ca] - COLOR_ORDER[cb];
      if (colorDiff !== 0) return colorDiff;
      return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
    });

    const pinnedList = enriched.filter((t) => isPinned(t.id));
    const rest = enriched.filter((t) => !isPinned(t.id));
    return [...pinnedList, ...rest];
  }, [data, profiles, claimants, reactions, profile, cat, search, scope, pinned]);

  if (!profile) return null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="font-medium text-gray-600">颜色说明：</span>
        {(['red', 'blue', 'green', 'gray'] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${COLOR_META[c].bar}`} />
            {COLOR_META[c].label}
          </span>
        ))}
      </div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索任务标题或备注…"
          className="sm:max-w-xs"
        />
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="tp-surface tp-border h-11 rounded-lg border px-3 text-sm"
        >
          <option value="all">全部种类</option>
          {TASK_TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="tp-surface tp-border h-11 rounded-lg border px-3 text-sm"
        >
          <option value="all">任务分类：全部</option>
          <option value="mine">我的任务</option>
          <option value="self">我的自建任务</option>
          <option value="group">本组任务（含全员）</option>
          <option value="open">未完成的全部</option>
          <option value="done">已完成的全部</option>
        </select>
        {(search || cat !== 'all' || scope !== 'all') && (
          <Button variant="ghost" onClick={() => { setSearch(''); setCat('all'); setScope('all'); }}>
            清除筛选
          </Button>
        )}
        <Button onClick={() => setCreateOpen(true)} className="sm:ml-auto shrink-0">
          <Plus className="h-5 w-5" />
          新建任务
        </Button>
      </div>

      {isLoading ? (
        <div className="py-20 text-center text-gray-400">加载中…</div>
      ) : sorted.length === 0 ? (
        <div className="py-20 text-center text-gray-400">暂无任务</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              me={profile}
              pinned={isPinned(task.id)}
              onTogglePin={() => toggle(task.id)}
              highlight={highlightId === task.id}
              profilesById={profilesById}
            />
          ))}
        </div>
      )}

      <TaskCreateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
