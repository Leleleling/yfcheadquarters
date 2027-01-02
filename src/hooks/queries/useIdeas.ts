import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { insertTaskCompat } from '../../lib/taskWrite';
import { refreshPointsAwardWatch } from '../../lib/pointsFeedback';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import type {
  Idea,
  IdeaCategory,
  IdeaReaction,
  IdeaVisibility,
  IdeaWithRelations,
  Profile,
  TaskType,
} from '../../types/database';

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** 延迟刷新，兜底同步后端最终状态；主要反馈由各 mutation 的 setQueryData 即时完成。 */
function refreshIdeas(qc: QueryClient) {
  setTimeout(() => void qc.invalidateQueries({ queryKey: ['ideas'], refetchType: 'all' }), 80);
}

function patchIdeaInCache(
  qc: QueryClient,
  ideaId: string,
  patch: (idea: IdeaWithRelations) => IdeaWithRelations,
) {
  qc.setQueryData<IdeaWithRelations[]>(['ideas'], (old = []) =>
    old.map((i) => (i.id === ideaId ? patch(i) : i)),
  );
}

/** 想法箱列表：ideas + profiles + idea_reactions 前端聚合。 */
export function useIdeas() {
  return useQuery({
    queryKey: ['ideas'],
    staleTime: 15_000,
    queryFn: async (): Promise<IdeaWithRelations[]> => {
      const [ideasRes, profilesRes, reactionsRes] = await Promise.all([
        supabase.from('ideas').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('*'),
        supabase.from('idea_reactions').select('*'),
      ]);
      const firstErr = ideasRes.error ?? profilesRes.error ?? reactionsRes.error;
      if (firstErr) throw firstErr;
      const profileMap = new Map<string, Profile>(
        (profilesRes.data ?? []).map((p) => [p.id, p as Profile]),
      );
      const myId = (await supabase.auth.getUser()).data.user?.id ?? '';
      const reactionsByIdea = new Map<string, IdeaReaction[]>();
      for (const r of (reactionsRes.data ?? []) as IdeaReaction[]) {
        const arr = reactionsByIdea.get(r.idea_id) ?? [];
        arr.push(r);
        reactionsByIdea.set(r.idea_id, arr);
      }
      return ((ideasRes.data ?? []) as Idea[]).map((idea) => {
        const rs = reactionsByIdea.get(idea.id) ?? [];
        const byEmoji = new Map<string, { count: number; mine: boolean }>();
        for (const r of rs) {
          const cur = byEmoji.get(r.emoji) ?? { count: 0, mine: false };
          cur.count += 1;
          if (r.user_id === myId) cur.mine = true;
          byEmoji.set(r.emoji, cur);
        }
        return {
          ...idea,
          author: profileMap.get(idea.author_id) ?? null,
          reactionList: [...byEmoji.entries()].map(([emoji, v]) => ({ emoji, ...v })),
        };
      });
    },
  });
}

export interface IdeaDraft {
  title: string;
  content: string;
  category: IdeaCategory;
  visibility: IdeaVisibility;
}

/** 发布想法。标题、正文、分类与可见范围由后端约束与 RLS 兜底。 */
export function useSubmitIdea() {
  const qc = useQueryClient();
  const toast = useToast();
  const { profile } = useAuth();
  return useMutation({
    mutationFn: async (draft: IdeaDraft): Promise<IdeaWithRelations> => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('未登录');
      const { data, error } = await supabase
        .from('ideas')
        .insert({
          author_id: user.id,
          group_id: profile?.group_id ?? null,
          title: draft.title.trim(),
          content: draft.content.trim(),
          category: draft.category,
          visibility: draft.visibility,
        })
        .select()
        .single();
      if (error) throw error;
      return {
        ...(data as Idea),
        author: profile ?? null,
        reactionList: [],
      };
    },
    onSuccess: (created) => {
      qc.setQueryData<IdeaWithRelations[]>(['ideas'], (old = []) =>
        old.some((i) => i.id === created.id) ? old : [created, ...old],
      );
      refreshIdeas(qc);
      // 每天第一条想法 +3 分，立即复查并提示加分
      refreshPointsAwardWatch(qc);
      toast.success('已发布想法');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** 编辑自己的想法（仅标题/正文/分类/可见范围；受保护字段由后端触发器拦截）。 */
export function useUpdateIdea() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ ideaId, ...draft }: IdeaDraft & { ideaId: string }): Promise<Idea> => {
      const { data, error } = await supabase
        .from('ideas')
        .update({
          title: draft.title.trim(),
          content: draft.content.trim(),
          category: draft.category,
          visibility: draft.visibility,
        })
        .eq('id', ideaId)
        .select()
        .single();
      if (error) throw error;
      return data as Idea;
    },
    onSuccess: (updated) => {
      patchIdeaInCache(qc, updated.id, (old) => ({ ...old, ...updated }));
      refreshIdeas(qc);
      toast.success('想法已更新');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** 触发 AI 清晰化（Edge Function，透传登录态；后续阶段接入）。 */
export function useAnalyzeIdea() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (ideaId: string) => {
      const { data, error } = await supabase.functions.invoke('analyze-idea', {
        body: { idea_id: ideaId },
      });
      if (error) throw error;
      if (data && typeof data === 'object' && 'error' in data) {
        throw new Error(String((data as { error: string }).error));
      }
    },
    onSuccess: () => refreshIdeas(qc),
    onError: (e) => toast.error('清晰化失败：' + errMsg(e)),
  });
}

/** 表情回应开关，乐观更新本地计数。 */
export function useToggleIdeaReaction(meId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      ideaId,
      emoji,
    }: {
      ideaId: string;
      emoji: string;
    }): Promise<{ ideaId: string; emoji: string; added: boolean }> => {
      const { data: mine } = await supabase
        .from('idea_reactions')
        .select('id')
        .eq('idea_id', ideaId)
        .eq('user_id', meId)
        .eq('emoji', emoji)
        .maybeSingle();
      if (mine) {
        const { error } = await supabase
          .from('idea_reactions')
          .delete()
          .eq('id', (mine as { id: string }).id);
        if (error) throw error;
        return { ideaId, emoji, added: false };
      }
      const { error } = await supabase
        .from('idea_reactions')
        .insert({ idea_id: ideaId, user_id: meId, emoji });
      if (error) throw error;
      return { ideaId, emoji, added: true };
    },
    onSuccess: ({ ideaId, emoji, added }) => {
      patchIdeaInCache(qc, ideaId, (idea) => {
        const cur = idea.reactionList.find((r) => r.emoji === emoji);
        const count = Math.max(0, (cur?.count ?? 0) + (added ? 1 : -1));
        const rest = idea.reactionList.filter((r) => r.emoji !== emoji);
        return {
          ...idea,
          reactionList: count > 0 ? [...rest, { emoji, count, mine: added }] : rest,
        };
      });
      refreshIdeas(qc);
      if (added) refreshPointsAwardWatch(qc);
    },
  });
}

/** 删除想法（作者删未立项；管理员/组长任意，RLS 兜底）。 */
export function useDeleteIdea() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (ideaId: string) => {
      const { error } = await supabase.from('ideas').delete().eq('id', ideaId);
      if (error) throw error;
      return ideaId;
    },
    onSuccess: (ideaId) => {
      qc.setQueryData<IdeaWithRelations[]>(['ideas'], (old = []) =>
        old.filter((i) => i.id !== ideaId),
      );
      refreshIdeas(qc);
      toast.success('想法已删除');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** 转任务成功后回写立项状态（第一阶段的兼容路径）。 */
export function useMarkIdeaProjected() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ideaId, taskId }: { ideaId: string; taskId: string }) => {
      const { error } = await supabase.rpc('mark_idea_projected', {
        p_idea_id: ideaId,
        p_task_id: taskId,
      });
      if (error) throw error;
    },
    onSuccess: () => refreshIdeas(qc),
  });
}

export interface IdeaTaskDraft {
  ideaId: string;
  title: string;
  category: string;
  dueAt: string;
  targetGroupId: string | null;
  targetUserId: string | null;
  notes: string | null;
  /** 立项时是否标记为重要（字段未部署时降级为普通任务）。 */
  isImportant?: boolean;
}

/**
 * 第二阶段「想法转任务」：优先走原子 RPC（建任务 + 写来源 + 立项一次完成）；
 * 后端尚未部署 project_idea_as_task 时降级到第一阶段的 insert + mark_idea_projected。
 */
export async function projectIdeaAsTask(d: IdeaTaskDraft): Promise<string> {
  const baseArgs = {
    p_idea_id: d.ideaId,
    p_title: d.title,
    p_category: d.category,
    p_due_at: d.dueAt,
    p_target_group_id: d.targetGroupId,
    p_target_user_id: d.targetUserId,
    p_notes: d.notes,
  };
  // 新签名带 p_is_important；旧签名不带该参数（PostgREST 按参数名匹配会报函数不存在），去掉后重试一次
  let rpc = await supabase.rpc('project_idea_as_task', { ...baseArgs, p_is_important: !!d.isImportant });
  if (rpc.error && /Could not find the function|does not exist|PGRST202/i.test(rpc.error.message)) {
    const retry = await supabase.rpc('project_idea_as_task', baseArgs);
    if (!retry.error) {
      // 旧签名下重要标记无法随立项写入：尽力补写，失败不阻断立项
      if (d.isImportant) {
        void supabase.rpc('set_task_important', {
          p_task_id: retry.data as string,
          p_is_important: true,
        });
      }
      return retry.data as string;
    }
    rpc = retry;
  }
  if (!rpc.error) return rpc.data as string;

  const rpcMissing = /Could not find the function|does not exist|PGRST202/i.test(rpc.error.message);
  if (!rpcMissing) throw rpc.error;

  const { data: authData } = await supabase.auth.getUser();
  const myId = authData.user?.id;
  if (!myId) throw new Error('未登录');
  const created = await insertTaskCompat(
    {
      title: d.title,
      category: d.category as TaskType,
      due_at: d.dueAt,
      target_group_id: d.targetGroupId,
      target_user_id: d.targetUserId,
      notes: d.notes,
      created_by: myId,
      status: 'open',
      completed_at: null,
      min_claimants: 1,
      max_claimants: 1,
    },
    !!d.isImportant,
  );
  if (!created.id) throw new Error('任务创建失败');
  const { error: markErr } = await supabase.rpc('mark_idea_projected', {
    p_idea_id: d.ideaId,
    p_task_id: created.id,
  });
  if (markErr) throw new Error('任务已创建，但立项标记失败：' + markErr.message);
  return created.id;
}

/** 想法已关联的任务 id（第二阶段 idea_tasks 表；未部署时回退到 ideas.task_id）。 */
export function useIdeaTaskLinks(idea: IdeaWithRelations | null) {
  return useQuery({
    queryKey: ['idea-tasks', idea?.id],
    enabled: !!idea,
    queryFn: async (): Promise<string[]> => {
      const { data } = await supabase.from('idea_tasks').select('idea_id,task_id');
      const links = (data ?? []) as { idea_id: string; task_id: string }[];
      const ids = links.filter((l) => l.idea_id === idea?.id).map((l) => l.task_id);
      return ids.length ? ids : idea?.task_id ? [idea.task_id] : [];
    },
  });
}
