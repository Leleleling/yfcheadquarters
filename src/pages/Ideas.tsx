import { useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Lightbulb, Sparkles, Trash2, Loader2, CornerDownRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  useAnalyzeIdea,
  useDeleteIdea,
  useIdeas,
  useMarkIdeaProjected,
  useSubmitIdea,
  useToggleIdeaReaction,
} from '../hooks/queries/useIdeas';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { UserAvatar } from '../components/common/UserAvatar';
import { Button } from '../components/ui/Button';
import { isAdmin } from '../lib/rbac';
import { cn } from '../components/ui/cn';
import { formatDistanceToNow } from 'date-fns';
import type { IdeaWithRelations } from '../types/database';

const SUGGESTION_META: Record<
  NonNullable<IdeaWithRelations['suggestion']>,
  { label: string; cls: string }
> = {
  to_task: { label: '建议立项', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  discuss: { label: '值得讨论', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' },
  park: { label: '先放着', cls: 'bg-gray-100 text-gray-500 dark:bg-gray-500/15 dark:text-gray-400' },
};

const STATUS_META: Record<IdeaWithRelations['status'], { label: string; cls: string }> = {
  raw: { label: '待整理', cls: 'bg-gray-100 text-gray-500 dark:bg-gray-500/15 dark:text-gray-400' },
  analyzed: { label: '已整理', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' },
  projected: { label: '已立项', cls: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' },
};

const REACTION_OPTIONS = ['💡', '👍', '🔥', '❤️'];

type FilterKey = 'all' | 'raw' | 'analyzed' | 'projected' | 'mine';

function IdeaCard({
  idea,
  meId,
  canProject,
  onProject,
}: {
  idea: IdeaWithRelations;
  meId: string;
  canProject: boolean;
  onProject: (idea: IdeaWithRelations) => void;
}) {
  const analyze = useAnalyzeIdea();
  const toggleReaction = useToggleIdeaReaction(meId);
  const del = useDeleteIdea();
  const analyzing = analyze.isPending || idea.analyzing;
  const mine = idea.author_id === meId;

  return (
    <div className="tp-surface tp-border rounded-2xl border p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <UserAvatar
          user={idea.author ?? { display_name: '?', time_status: null }}
          size={26}
        />
        <span className="text-sm font-medium tp-text">
          {idea.author?.display_name ?? '未知'}
        </span>
        <span className="text-xs tp-muted">
          {formatDistanceToNow(new Date(idea.created_at), { addSuffix: true })}
        </span>
        <span
          className={cn(
            'ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
            STATUS_META[idea.status].cls,
          )}
        >
          {STATUS_META[idea.status].label}
        </span>
      </div>

      {/* 原始想法 */}
      <p className="whitespace-pre-wrap text-sm tp-text">{idea.content}</p>

      {/* AI 整理结果 */}
      {idea.status !== 'raw' && idea.clarified && (
        <div className="mt-3 rounded-xl bg-brand-soft/60 p-3 dark:bg-brand/10">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            {(idea.tags ?? []).map((t) => (
              <span
                key={t}
                className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-medium text-brand-deep dark:bg-white/10 dark:text-red-200"
              >
                #{t}
              </span>
            ))}
            {idea.suggestion && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[11px] font-medium',
                  SUGGESTION_META[idea.suggestion].cls,
                )}
              >
                {SUGGESTION_META[idea.suggestion].label}
              </span>
            )}
          </div>
          <p className="text-sm tp-text">{idea.clarified}</p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {idea.status === 'raw' && (
          <button
            onClick={() => analyze.mutate(idea.id)}
            disabled={analyzing}
            className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
            title="需要后端 AI 接口就绪"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> 清晰化中…
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" /> 清晰化
              </>
            )}
          </button>
        )}
        {idea.status === 'analyzed' && (
          <button
            onClick={() => analyze.mutate(idea.id)}
            disabled={analyzing}
            className="inline-flex items-center gap-1 rounded-lg tp-border border tp-muted hover:bg-black/5 disabled:opacity-60 dark:hover:bg-white/10"
            title="需要后端 AI 接口就绪"
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            重新分析
          </button>
        )}
        {(idea.status === 'analyzed' || idea.status === 'raw') && canProject && (
          <button
            onClick={() => onProject(idea)}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            <CornerDownRight className="h-3.5 w-3.5" /> 转为任务
          </button>
        )}
        {idea.status === 'projected' && idea.task_id && (
          <Link
            to={`/?focus=${idea.task_id}`}
            className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
          >
            查看关联任务 →
          </Link>
        )}

        <span className="mx-1 tp-border text-gray-200 dark:text-gray-600">|</span>
        {REACTION_OPTIONS.map((emoji) => {
          const r = idea.reactionList.find((x) => x.emoji === emoji);
          return (
            <button
              key={emoji}
              onClick={() => toggleReaction.mutate({ ideaId: idea.id, emoji })}
              className={cn(
                'rounded-full border px-2 py-0.5 text-xs transition-colors',
                r?.mine
                  ? 'border-brand bg-brand-soft text-brand-deep dark:bg-brand/20 dark:text-red-200'
                  : 'tp-border tp-muted hover:bg-black/5 dark:hover:bg-white/10',
              )}
            >
              {emoji}
              {r ? ` ${r.count}` : ''}
            </button>
          );
        })}

        {(mine || canProject) && idea.status !== 'projected' && (
          <button
            onClick={() => {
              if (window.confirm('删除这条想法？此操作不可撤销。')) del.mutate(idea.id);
            }}
            className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-gray-300 hover:bg-red-50 hover:text-red-500 dark:text-gray-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
            aria-label="删除想法"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export default function Ideas() {
  const { profile } = useAuth();
  const { data: ideas = [], isLoading, isError } = useIdeas();
  const submit = useSubmitIdea();
  const projected = useMarkIdeaProjected();
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [convertTarget, setConvertTarget] = useState<IdeaWithRelations | null>(null);

  if (!profile) return null;
  const canProject = isAdmin(profile) || profile.role === 'L2_leader';

  const canSubmit = draft.trim().length >= 2 && !submit.isPending;

  const submitIdea = () => {
    if (!canSubmit) return;
    submit.mutate({ content: draft }, { onSuccess: () => setDraft('') });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitIdea();
    }
  };

  const countBy = (pred: (i: IdeaWithRelations) => boolean) =>
    ideas.filter(pred).length;

  const FILTERS: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: ideas.length },
    { key: 'raw', label: '待整理', count: countBy((i) => i.status === 'raw') },
    {
      key: 'analyzed',
      label: '已整理',
      count: countBy((i) => i.status === 'analyzed'),
    },
    {
      key: 'projected',
      label: '已立项',
      count: countBy((i) => i.status === 'projected'),
    },
    { key: 'mine', label: '我的', count: countBy((i) => i.author_id === profile.id) },
  ];

  const visible = ideas.filter((i) => {
    if (filter === 'all') return true;
    if (filter === 'mine') return i.author_id === profile.id;
    return i.status === filter;
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-4 flex items-center gap-2">
        <Lightbulb className="h-6 w-6 text-amber-500" />
        <div>
          <h2 className="text-xl font-bold tp-text">启发箱</h2>
          <p className="text-sm tp-muted">
            随手写下想法，AI 帮你分类和清晰化；好想法由管理员转为正式任务
          </p>
        </div>
      </div>

      {/* 提交框 */}
      <div className="tp-surface tp-border mb-5 rounded-2xl border p-4">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          maxLength={2000}
          placeholder="有什么点子、需求或改进想法？写下来投进箱子…（2~2000字，⌘/Ctrl+Enter 提交）"
          className="tp-text w-full resize-none rounded-lg tp-border border bg-white p-3 text-sm outline-none focus:border-brand dark:bg-gray-800"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs tp-muted">{draft.length} / 2000</span>
          <Button onClick={submitIdea} disabled={!canSubmit}>
            {submit.isPending ? '提交中…' : '投入启发箱'}
          </Button>
        </div>
      </div>

      {/* 状态筛选 */}
      {!isLoading && !isError && ideas.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                filter === f.key
                  ? 'border-brand bg-brand text-white'
                  : 'tp-border tp-muted hover:bg-black/5 dark:hover:bg-white/10',
              )}
            >
              {f.label}
              <span className="ml-1 opacity-70">{f.count}</span>
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm tp-muted">加载中…</p>
      ) : isError ? (
        <div className="tp-surface tp-border rounded-2xl border p-8 text-center text-sm tp-muted">
          加载失败——若后端尚未部署启发箱表（ideas / idea_reactions / analyze-idea 函数），
          请先完成后端改动说明中的步骤。
        </div>
      ) : ideas.length === 0 ? (
        <div className="tp-surface tp-border rounded-2xl border p-10 text-center tp-muted">
          箱子还空着，投下第一条想法吧 ✨
        </div>
      ) : visible.length === 0 ? (
        <div className="tp-surface tp-border rounded-2xl border p-10 text-center tp-muted">
          这个筛选下暂时没有想法
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              meId={profile.id}
              canProject={canProject}
              onProject={setConvertTarget}
            />
          ))}
        </div>
      )}

      {convertTarget && (
        <TaskCreateModal
          open
          onClose={() => setConvertTarget(null)}
          prefill={{
            title: convertTarget.clarified ?? convertTarget.content.slice(0, 40),
            notes: `来自启发箱 #${convertTarget.id.slice(0, 8)} 的原始想法：\n${convertTarget.content}`,
          }}
          onCreated={(taskId) => projected.mutate({ ideaId: convertTarget.id, taskId })}
        />
      )}
    </div>
  );
}
