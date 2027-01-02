import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  AtSign,
  Globe2,
  Lightbulb,
  Loader2,
  Lock,
  MessagesSquare,
  Pencil,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useAuth } from '../context/AuthContext';
import {
  useDeleteIdea,
  useIdeas,
  useSubmitIdea,
  useToggleIdeaReaction,
  useUpdateIdea,
  useIdeaTaskLinks,
  projectIdeaAsTask,
  type IdeaDraft,
} from '../hooks/queries/useIdeas';
import { refreshPointsAwardWatch } from '../lib/pointsFeedback';
import { TaskCreateModal } from '../components/task/TaskCreateModal';
import { supabase } from '../lib/supabase';
import { UserAvatar } from '../components/common/UserAvatar';
import { renderMentions } from '../components/common/MentionText';
import { mentionsUser } from '../lib/mentions';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { formatDateTime } from '../lib/format';
import { isAdmin } from '../lib/rbac';
import { cn } from '../components/ui/cn';
import {
  IDEA_CATEGORY_OPTIONS,
  IDEA_CATEGORY_TONE,
  IDEA_VISIBILITY_LABEL,
  type IdeaCategory,
  type IdeaVisibility,
  type IdeaWithRelations,
  type Profile,
} from '../types/database';

const REACTION_OPTIONS = ['💡', '👍', '🔥', '❤️'];

const STATUS_META: Record<IdeaWithRelations['status'], { label: string; cls: string }> = {
  raw: { label: '待整理', cls: 'bg-black/[0.05] text-gray-500' },
  analyzed: { label: '已整理', cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' },
  projected: { label: '已立项', cls: 'bg-violet-500/10 text-violet-700 dark:text-violet-300' },
};

const SUGGESTION_LABEL: Record<NonNullable<IdeaWithRelations['suggestion']>, string> = {
  to_task: '建议立项',
  discuss: '值得讨论',
  park: '先放着',
};

function canManageIdea(idea: IdeaWithRelations, me: Profile): boolean {
  return (
    (idea.author_id === me.id && idea.status !== 'projected') ||
    isAdmin(me) ||
    me.role === 'L2_leader'
  );
}

function IdeaForm({
  initial,
  idPrefix,
  submitting,
  onSubmit,
  onCancel,
}: {
  initial?: IdeaWithRelations;
  idPrefix: string;
  submitting: boolean;
  onSubmit: (draft: IdeaDraft) => void;
  onCancel: () => void;
}) {
  const { profile } = useAuth();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [content, setContent] = useState(initial?.content ?? '');
  const [category, setCategory] = useState<IdeaCategory>(initial?.category ?? '内容创意');
  const [visibility, setVisibility] = useState<IdeaVisibility>(initial?.visibility ?? 'group');
  const valid = title.trim().length >= 2 && content.trim().length >= 2;

  return (
    <div className="space-y-3">
      <div>
        <label className="mb-1 block text-xs font-medium text-gray-500" htmlFor={`${idPrefix}-title`}>
          标题
        </label>
        <Input
          id={`${idPrefix}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder="一句话说清这个想法（2~80字）"
        />
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-gray-500">分类</span>
        <div className="flex flex-wrap gap-1.5">
          {IDEA_CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setCategory(opt)}
              aria-pressed={category === opt}
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                category === opt
                  ? cn(IDEA_CATEGORY_TONE[opt], 'ring-1 ring-inset ring-current/30')
                  : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
              )}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-gray-500">可见范围</span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setVisibility('group')}
            disabled={!profile?.group_id}
            aria-pressed={visibility === 'group'}
            title={profile?.group_id ? '只有本组成员能看到' : '你尚未分配组别'}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40',
              visibility === 'group'
                ? 'bg-brand-soft text-brand-deep ring-1 ring-inset ring-brand/25'
                : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
            )}
          >
            <Lock className="h-3 w-3" />
            仅本组
          </button>
          <button
            type="button"
            onClick={() => setVisibility('all')}
            aria-pressed={visibility === 'all'}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
              visibility === 'all'
                ? 'bg-brand-soft text-brand-deep ring-1 ring-inset ring-brand/25'
                : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
            )}
          >
            <Globe2 className="h-3 w-3" />
            全员可见
          </button>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-gray-500" htmlFor={`${idPrefix}-content`}>
          正文
        </label>
        <textarea
          id={`${idPrefix}-content`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={5}
          maxLength={2000}
          placeholder="写下背景、想解决的问题或具体点子…（2~2000字）"
          className="tp-surface tp-border w-full resize-y rounded-lg p-3 text-sm outline-none focus:border-brand"
        />
        <div className="mt-1 flex items-center justify-between text-[11px] text-gray-400">
          <span>输入 @ 可提及成员，被提及的人会在想法卡片上看到「提到了你」</span>
          <span className="shrink-0">{content.length} / 2000</span>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Button>
        <Button
          size="sm"
          disabled={!valid || submitting}
          onClick={() => onSubmit({ title, content, category, visibility })}
        >
          {submitting ? '保存中…' : initial ? '保存修改' : '发布想法'}
        </Button>
      </div>
    </div>
  );
}

function ReactionRow({
  idea,
  meId,
}: {
  idea: IdeaWithRelations;
  meId: string;
}) {
  const toggle = useToggleIdeaReaction(meId);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {REACTION_OPTIONS.map((emoji) => {
        const r = idea.reactionList.find((x) => x.emoji === emoji);
        return (
          <button
            key={emoji}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggle.mutate({ ideaId: idea.id, emoji });
            }}
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-xs transition-colors',
              r?.mine
                ? 'bg-brand-soft text-brand-deep ring-1 ring-inset ring-brand/25'
                : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
            )}
            title="回应这个想法"
          >
            <span>{emoji}</span>
            {r ? <span className="font-semibold">{r.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function IdeaListItem({
  idea,
  meId,
  meName,
  onOpen,
}: {
  idea: IdeaWithRelations;
  meId: string;
  meName?: string | null;
  onOpen: () => void;
}) {
  const mentionedMe =
    !!meName &&
    (mentionsUser(idea.title, meName) || mentionsUser(idea.content, meName));
  return (
    <article
      onClick={onOpen}
      role="button"
      tabIndex={0}
      data-mentioned-me={mentionedMe ? 'true' : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen();
      }}
      className={cn(
        'tp-surface tp-border cursor-pointer rounded-xl p-3.5 shadow-sm transition-colors hover:border-brand/30',
        mentionedMe && 'ring-1 ring-amber-400/70',
      )}
    >
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span
          className={cn(
            'rounded-full px-2 py-0.5 font-medium leading-none',
            IDEA_CATEGORY_TONE[idea.category],
          )}
        >
          {idea.category}
        </span>
        <span className="inline-flex items-center gap-0.5 rounded-full bg-black/[0.04] px-2 py-0.5 text-gray-500">
          {idea.visibility === 'all' ? (
            <Globe2 className="h-2.5 w-2.5" />
          ) : (
            <Lock className="h-2.5 w-2.5" />
          )}
          {IDEA_VISIBILITY_LABEL[idea.visibility]}
        </span>
        {idea.status !== 'raw' && (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 font-medium leading-none',
              STATUS_META[idea.status].cls,
            )}
          >
            {STATUS_META[idea.status].label}
          </span>
        )}
        {mentionedMe && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/90 px-1.5 py-0.5 font-bold leading-none text-amber-950"
            title="想法里 @ 了你"
          >
            <AtSign className="h-2.5 w-2.5" />
            提到了你
          </span>
        )}
        <span className="ml-auto text-gray-400">
          {formatDistanceToNow(new Date(idea.created_at), { addSuffix: true })}
        </span>
      </div>

      <h3 className="mb-1 break-words text-sm font-semibold leading-5 text-gray-900 dark:text-gray-100">
        {renderMentions(idea.title, { meName })}
      </h3>
      <p className="mb-2.5 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-5 text-gray-500">
        {renderMentions(idea.content, { meName })}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <UserAvatar user={idea.author ?? { display_name: '?', time_status: null }} size={20} />
          <span className="text-[11px] text-gray-500">
            {idea.author?.display_name ?? '未知'}
          </span>
        </div>
        <div className="ml-auto">
          <ReactionRow idea={idea} meId={meId} />
        </div>
      </div>
    </article>
  );
}

function IdeaDetail({
  idea,
  me,
  canManage,
  canProject,
  linkedTasks,
  onEdit,
  onDelete,
  onDiscuss,
  onProject,
}: {
  idea: IdeaWithRelations;
  me: Profile;
  canManage: boolean;
  canProject: boolean;
  linkedTasks: { id: string; title: string }[];
  onEdit: () => void;
  onDelete: () => void;
  onDiscuss: () => void;
  onProject: () => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span
          className={cn(
            'rounded-full px-2 py-0.5 font-medium leading-none',
            IDEA_CATEGORY_TONE[idea.category],
          )}
        >
          {idea.category}
        </span>
        <span className="inline-flex items-center gap-0.5 rounded-full bg-black/[0.04] px-2 py-0.5 text-gray-500">
          {idea.visibility === 'all' ? (
            <Globe2 className="h-2.5 w-2.5" />
          ) : (
            <Lock className="h-2.5 w-2.5" />
          )}
          {IDEA_VISIBILITY_LABEL[idea.visibility]}
        </span>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 font-medium leading-none',
            STATUS_META[idea.status].cls,
          )}
        >
          {STATUS_META[idea.status].label}
        </span>
        {(mentionsUser(idea.title, me.display_name) ||
          mentionsUser(idea.content, me.display_name)) && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/90 px-2 py-0.5 font-bold leading-none text-amber-950"
            title="想法里 @ 了你"
          >
            <AtSign className="h-2.5 w-2.5" />
            提到了你
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 text-xs text-gray-500">
        <UserAvatar user={idea.author ?? { display_name: '?', time_status: null }} size={24} />
        <span className="font-medium text-gray-700">
          {idea.author?.display_name ?? '未知'}
        </span>
        <span className="text-gray-400" title={formatDateTime(idea.created_at)}>
          发布于 {formatDateTime(idea.created_at)}
        </span>
      </div>

      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-800 dark:text-gray-100">
        {renderMentions(idea.content, { meName: me.display_name })}
      </p>

      {idea.status !== 'raw' && idea.clarified && (
        <div className="rounded-xl bg-brand-soft/50 p-3">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            {(idea.tags ?? []).map((t) => (
              <span
                key={t}
                className="rounded-full bg-[var(--tp-surface)] px-2 py-0.5 text-[11px] font-medium text-brand-deep"
              >
                #{t}
              </span>
            ))}
            {idea.suggestion && (
              <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium text-gray-600">
                {SUGGESTION_LABEL[idea.suggestion]}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-700 dark:text-gray-200">{idea.clarified}</p>
        </div>
      )}

      <div className="tp-border border-t pt-3">
        <ReactionRow idea={idea} meId={me.id} />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onDiscuss}>
            <MessagesSquare className="h-3.5 w-3.5" />
            到聊天讨论
          </Button>
          {canProject && (
            <Button size="sm" onClick={onProject}>
              <ArrowUpRight className="h-3.5 w-3.5" />
              转为任务
            </Button>
          )}
        </div>
        {linkedTasks.length > 0 && (
          <div className="rounded-lg bg-black/[0.025] px-3 py-2 dark:bg-white/[0.03]">
            <div className="mb-1 text-[11px] font-medium text-gray-500">
              已立项任务（{linkedTasks.length}）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {linkedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(`/?focus=${t.id}`)}
                  className="max-w-full truncate rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand-deep"
                  title={`打开任务：${t.title}`}
                >
                  📋 {t.title} →
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-black/10 px-3 py-2 text-[11px] text-gray-400 dark:border-white/10">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          AI 整理 / 分类建议 / 脑暴 · 后续阶段开放
        </div>
      </div>

      {canManage && (
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-gray-500 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除
          </Button>
        </div>
      )}
    </div>
  );
}

export default function Ideas() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const { data: ideas = [], isLoading, isError, error } = useIdeas();
  const submit = useSubmitIdea();
  const update = useUpdateIdea();
  const del = useDeleteIdea();

  const [catFilter, setCatFilter] = useState<IdeaCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | IdeaWithRelations['status']>('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [projectingId, setProjectingId] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  // 聊天引用卡片 / 通知等深链：/ideas?idea=<id> 直接打开详情
  const ideaParam = searchParams.get('idea');
  useEffect(() => {
    if (ideaParam) setDetailId(ideaParam);
  }, [ideaParam]);

  const stats = useMemo(() => {
    const byCat = new Map<IdeaCategory, number>();
    for (const i of ideas) byCat.set(i.category, (byCat.get(i.category) ?? 0) + 1);
    return byCat;
  }, [ideas]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ideas.filter((i) => {
      if (catFilter !== 'all' && i.category !== catFilter) return false;
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (mineOnly && i.author_id !== profile?.id) return false;
      if (q && !i.title.toLowerCase().includes(q) && !i.content.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [ideas, catFilter, statusFilter, mineOnly, query, profile?.id]);

  const detail = ideas.find((i) => i.id === detailId) ?? null;
  const editing = ideas.find((i) => i.id === editingId) ?? null;
  const projecting = ideas.find((i) => i.id === projectingId) ?? null;
  const { data: linkedTaskIds = [] } = useIdeaTaskLinks(detail);
  const { data: refTasks = [] } = useQuery({
    queryKey: ['ref-tasks'],
    queryFn: async () => {
      const { data } = await supabase.from('tasks').select('id,title');
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const linkedTasks = linkedTaskIds.map((id) => ({
    id,
    title: refTasks.find((t) => t.id === id)?.title ?? '已关联任务',
  }));

  if (!profile) return null;

  const canProject = isAdmin(profile) || profile.role === 'L2_leader';

  const closeDetail = () => {
    setDetailId(null);
    if (ideaParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('idea');
      setSearchParams(next, { replace: true });
    }
  };

  const submitNew = (newDraft: IdeaDraft) => {
    submit.mutate(newDraft, {
      onSuccess: () => setFormKey((k) => k + 1),
    });
  };

  const deleteIdea = (id: string) => {
    if (!window.confirm('删除这条想法？此操作不可撤销。')) return;
    del.mutate(id, {
      onSuccess: () => {
        setDetailId(null);
        setEditingId(null);
      },
    });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5">
      <div className="mb-4 flex items-center gap-2">
        <Lightbulb className="h-6 w-6 text-amber-500" />
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">想法箱</h2>
          <p className="text-sm text-gray-500">
            把点子写下来、分类沉淀，好想法再进入任务和聊天讨论
          </p>
        </div>
      </div>

      {/* 发布框 */}
      <section className="tp-surface tp-border mb-5 rounded-xl p-4 shadow-sm" aria-label="发布想法">
        <IdeaForm
          key={formKey}
          idPrefix="idea-new"
          submitting={submit.isPending}
          onSubmit={submitNew}
          onCancel={() => setFormKey((k) => k + 1)}
        />
      </section>

      {/* 筛选条 */}
      <div className="mb-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            aria-pressed={catFilter === 'all'}
            className={cn(
              'rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
              catFilter === 'all'
                ? 'bg-brand-soft text-brand-deep ring-1 ring-inset ring-brand/25'
                : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
            )}
          >
            全部 {ideas.length}
          </button>
          {IDEA_CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setCatFilter(opt)}
              aria-pressed={catFilter === opt}
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                catFilter === opt
                  ? cn(IDEA_CATEGORY_TONE[opt], 'ring-1 ring-inset ring-current/30')
                  : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
              )}
            >
              {opt} {stats.get(opt) ?? 0}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-black/[0.03] p-0.5 text-xs dark:bg-white/[0.05]">
            {(
              [
                ['all', '全部状态'],
                ['raw', '待整理'],
                ['analyzed', '已整理'],
                ['projected', '已立项'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setStatusFilter(v)}
                aria-pressed={statusFilter === v}
                className={cn(
                  'rounded-md px-2 py-1 font-medium transition-colors',
                  statusFilter === v
                    ? 'bg-[var(--tp-surface)] text-gray-800 shadow-sm dark:text-gray-100'
                    : 'text-gray-500 hover:text-gray-700',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMineOnly((v) => !v)}
            aria-pressed={mineOnly}
            className={cn(
              'rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
              mineOnly
                ? 'bg-brand-soft text-brand-deep ring-1 ring-inset ring-brand/25'
                : 'bg-black/[0.03] text-gray-500 hover:bg-black/[0.06]',
            )}
          >
            我发布的
          </button>
          <div className="relative ml-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题或正文"
              aria-label="搜索想法"
              className="tp-surface tp-border h-8 w-44 rounded-lg pl-8 pr-2 text-xs outline-none focus:border-brand"
            />
          </div>
        </div>
      </div>

      {/* 列表 */}
      {isLoading ? (
        <p className="text-sm text-gray-400">加载中…</p>
      ) : isError ? (
        <div className="tp-surface tp-border rounded-xl p-8 text-center text-sm text-gray-400">
          <p>想法加载失败，请稍后重试。</p>
          {error instanceof Error && (
            <p className="mt-1 break-words text-xs text-gray-400">{error.message}</p>
          )}
        </div>
      ) : visible.length === 0 ? (
        <div className="tp-surface tp-border rounded-xl p-10 text-center text-sm text-gray-400">
          {ideas.length === 0 ? '还没有想法，写下第一条吧' : '没有符合筛选条件的想法'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((idea) => (
            <IdeaListItem
              key={idea.id}
              idea={idea}
              meId={profile.id}
              meName={profile.display_name}
              onOpen={() => setDetailId(idea.id)}
            />
          ))}
        </div>
      )}

      <Modal
        open={!!detail}
        onClose={closeDetail}
        title={detail?.title ?? ''}
        subtitle="想法详情"
        variant="sheet"
        className="max-w-2xl"
      >
        {detail && (
          <IdeaDetail
            idea={detail}
            me={profile}
            canManage={canManageIdea(detail, profile)}
            canProject={canProject}
            linkedTasks={linkedTasks}
            onEdit={() => {
              setEditingId(detail.id);
              closeDetail();
            }}
            onDelete={() => deleteIdea(detail.id)}
            onDiscuss={() => {
              closeDetail();
              navigate(`/chat?ref=idea:${detail.id}`);
            }}
            onProject={() => {
              setProjectingId(detail.id);
              closeDetail();
            }}
          />
        )}
      </Modal>

      <Modal
        open={!!editing}
        onClose={() => setEditingId(null)}
        title="编辑想法"
        variant="sheet"
        className="max-w-2xl"
      >
        {editing && (
          <IdeaForm
            key={editing.id}
            idPrefix="idea-edit"
            initial={editing}
            submitting={update.isPending}
            onSubmit={(draftData) =>
              update.mutate(
                { ideaId: editing.id, ...draftData },
                { onSuccess: () => setEditingId(null) },
              )
            }
            onCancel={() => setEditingId(null)}
          />
        )}
      </Modal>

      {projecting && (
        <TaskCreateModal
          open
          onClose={() => setProjectingId(null)}
          prefill={{ title: projecting.title, notes: projecting.content }}
          onCreateFromIdea={async (draft) => {
            const taskId = await projectIdeaAsTask({ ideaId: projecting.id, ...draft });
            void qc.invalidateQueries({ queryKey: ['ideas'], refetchType: 'all' });
            void qc.invalidateQueries({ queryKey: ['tasks'] });
            void qc.invalidateQueries({ queryKey: ['idea-tasks'] });
            refreshPointsAwardWatch(qc);
            return taskId;
          }}
        />
      )}
    </div>
  );
}
