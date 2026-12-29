import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import type {
  Idea,
  IdeaCategory,
  IdeaReaction,
  IdeaVisibility,
  IdeaWithRelations,
  Profile,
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

/** 转任务成功后回写立项状态。 */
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
