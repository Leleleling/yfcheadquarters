import { useState } from 'react';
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
  to_task: { label: '建议立项', cls: 'bg-emerald-100 text-emerald-700' },
  discuss: { label: '值得讨论', cls: 'bg-blue-100 text-blue-700' },
  park: { label: '先放着', cls: 'bg-gray-100 text-gray-500' },
};

const STATUS_META: Record<IdeaWithRelations['status'], { label: string; cls: string }> = {
  raw: { label: '待整理', cls: 'bg-gray-100 text-gray-500' },
  analyzed: { label: '已整理', cls: 'bg-amber-100 text-amber-700' },
  projected: { label: '已立项', cls: 'bg-violet-100 text-violet-700' },
};

const REACTION_OPTIONS = ['💡', '👍', '🔥', '❤️'];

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
    <div className="rounded-2xl border border-black/5 bg-[var(--tp-surface)] p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <UserAvatar
          user={
            idea.author ?? { display_name: '?', time_status: null }
          }
          size={26}
        />
        <span className="text-sm font-medium text-gray-700">
          {idea.author?.display_name ?? '未知'}
        </span>
        <span className="text-xs text-gray-400">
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
      <p className="whitespace-pre-wrap text-sm text-gray-700">{idea.content}</p>

      {/* AI 整理结果 */}
      {idea.status !== 'raw' && idea.clarified && (
        <div className="mt-3 rounded-xl bg-brand-soft/60 p-3">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            {(idea.tags ?? []).map((t) => (
              <span
                key={t}
                className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-medium text-brand-deep"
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
          <p className="text-sm text-gray-700">{idea.clarified}</p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {idea.status === 'raw' && (
          <button
            onClick={() => analyze.mutate(idea.id)}
            disabled={analyzing}
            className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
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
            className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-3 py-1.5 text-xs text-gray-500 hover:bg-black/5 disabled:opacity-60"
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
            className="text-xs font-medium text-violet-600 hover:underline"
          >
            查看关联任务 →
          </Link>
        )}

        <span className="mx-1 text-gray-200">|</span>
        {REACTION_OPTIONS.map((emoji) => {
          const r = idea.reactionList.find((x) => x.emoji === emoji);
          if (!r && idea.reactionList.length > 0 && !REACTION_OPTIONS.includes(emoji)) return null;
          return (
            <button
              key={emoji}
              onClick={() => toggleReaction.mutate({ ideaId: idea.id, emoji })}
              className={cn(
                'rounded-full border px-2 py-0.5 text-xs transition-colors',
                r?.mine
                  ? 'border-brand bg-brand-soft text-brand-deep'
                  : 'border-black/10 text-gray-500 hover:bg-black/5',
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
            className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-gray-300 hover:bg-red-50 hover:text-red-500"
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
  const [convertTarget, setConvertTarget] = useState<IdeaWithRelations | null>(null);

  if (!profile) return null;
  const canProject = isAdmin(profile) || profile.role === 'L2_leader';

  const submitIdea = () => {
    if (draft.trim().length < 2) return;
    submit.mutate({ content: draft }, { onSuccess: () => setDraft('') });
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-4 flex items-center gap-2">
        <Lightbulb className="h-6 w-6 text-amber-500" />
        <div>
          <h2 className="text-xl font-bold text-gray-900">启发箱</h2>
          <p className="text-sm text-gray-500">
            随手写下想法，AI 帮你分类和清晰化；好想法由管理员转为正式任务
          </p>
        </div>
      </div>

      {/* 提交框 */}
      <div className="tp-surface mb-5 rounded-2xl border p-4">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="有什么点子、需求或改进想法？写下来投进箱子…（2~2000字）"
          className="w-full resize-none rounded-lg border border-black/10 bg-[var(--tp-surface)] p-3 text-sm outline-none focus:border-brand"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-gray-400">{draft.length} / 2000</span>
          <Button onClick={submitIdea} disabled={draft.trim().length < 2 || submit.isPending}>
            {submit.isPending ? '提交中…' : '投入启发箱'}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400">加载中…</p>
      ) : isError ? (
        <div className="tp-surface rounded-2xl border p-8 text-center text-sm text-gray-400">
          加载失败——若后端尚未部署启发箱表（ideas / idea_reactions / analyze-idea 函数），
          请先完成后端改动说明中的步骤。
        </div>
      ) : ideas.length === 0 ? (
        <div className="tp-surface rounded-2xl border p-10 text-center text-gray-400">
          箱子还空着，投下第一条想法吧 ✨
        </div>
      ) : (
        <div className="space-y-3">
          {ideas.map((idea) => (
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
          onCreated={(taskId) =>
            projected.mutate({ ideaId: convertTarget.id, taskId })
          }
        />
      )}
    </div>
  );
}
