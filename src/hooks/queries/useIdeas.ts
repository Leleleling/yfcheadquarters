import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../components/ui/Toast';
import type { Idea, IdeaReaction, IdeaWithRelations, Profile } from '../../types/database';

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** 启发箱列表：ideas + profiles + idea_reactions 前端聚合。 */
export function useIdeas() {
  return useQuery({
    queryKey: ['ideas'],
    staleTime: 15_000,
    refetchInterval: 30_000,
    queryFn: async (): Promise<IdeaWithRelations[]> => {
      const [ideasRes, profilesRes, reactionsRes] = await Promise.all([
        supabase.from('ideas').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('*'),
        supabase.from('idea_reactions').select('*'),
      ]);
      const firstErr = ideasRes.error ?? profilesRes.error;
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

/** 提交想法。 */
export function useSubmitIdea() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ content }: { content: string }) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('未登录');
      const { error } = await supabase.from('ideas').insert({
        author_id: user.id,
        content: content.trim(),
        status: 'raw',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ideas'] });
      toast.success('已投入启发箱');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** 触发 AI 清晰化（Edge Function，透传登录态）。 */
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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ideas'] });
    },
    onError: (e) => toast.error('清晰化失败：' + errMsg(e)),
  });
}

/** 表情回应开关。 */
export function useToggleIdeaReaction(meId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ideaId, emoji }: { ideaId: string; emoji: string }) => {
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
      } else {
        const { error } = await supabase
          .from('idea_reactions')
          .insert({ idea_id: ideaId, user_id: meId, emoji });
        if (error) throw error;
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['ideas'] }),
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
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ideas'] });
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
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['ideas'] }),
  });
}
