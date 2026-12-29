import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { buildConversations, groupKey, TOTAL_GROUP, type Conversation } from '../lib/conversation';
import { sendMessage } from '../hooks/queries/useChat';
import { useUnreadMentions } from '../hooks/queries/useMentions';
import { useToast } from '../components/ui/Toast';
import { ConversationList } from '../components/chat/ConversationList';
import { ChatWindow } from '../components/chat/ChatWindow';
import type { Profile } from '../types/database';

/** 聊天引用卡片需要 id→标题；只取两列，不拉正文。 */
function useReferenceTitles(): Map<string, string> {
  const { data: tasks = [] } = useQuery({
    queryKey: ['ref-tasks'],
    queryFn: async () => {
      const { data } = await supabase.from('tasks').select('id,title');
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const { data: ideas = [] } = useQuery({
    queryKey: ['ref-ideas'],
    queryFn: async () => {
      // 第二阶段列/表未部署或 RLS 拒绝时返回空即可，不影响聊天
      const { data } = await supabase.from('ideas').select('id,title');
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  return useMemo(
    () => new Map<string, string>([
      ...tasks.map((t) => [t.id, t.title] as const),
      ...ideas.map((i) => [i.id, i.title] as const),
    ]),
    [tasks, ideas],
  );
}

export default function Chat() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const forwardId = searchParams.get('forward');
  // 「到聊天讨论」带入：?ref=task:<id> 或 ?ref=idea:<id>
  const refParam = searchParams.get('ref');
  const refType = refParam?.startsWith('task:') ? 'task' : refParam?.startsWith('idea:') ? 'idea' : null;
  const refId = refParam ? refParam.slice(refParam.indexOf(':') + 1) : null;
  const topicParam = searchParams.get('topic');
  // 通知/提醒点击「有人 @ 了你」带入：?msg=<messageId> 定位并高亮该消息
  const msgParam = searchParams.get('msg');
  const [topicConvKey, setTopicConvKey] = useState<string | null>(null);
  const [msgConvKey, setMsgConvKey] = useState<string | null>(null);
  const [sendingRef, setSendingRef] = useState(false);
  const { unreadByConversation: mentionCounts } = useUnreadMentions();

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const conversations = useMemo<Conversation[]>(
    () => (profile ? buildConversations(profile, profiles) : []),
    [profile, profiles],
  );
  const refTitles = useReferenceTitles();

  const { data: forwardTask } = useQuery({
    queryKey: ['task', forwardId],
    enabled: !!forwardId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tasks')
        .select('title')
        .eq('id', forwardId!)
        .single();
      if (error) throw error;
      return data as { title: string };
    },
  });

  const myGroupConvKey = profile?.group_id ? groupKey(profile.group_id) : null;

  // 带引用进入聊天时默认停在本组群，绝不默认发到总群
  useEffect(() => {
    if (!refParam || !profile) return;
    setSelected((cur) => cur ?? myGroupConvKey ?? conversations[0]?.key ?? null);
  }, [refParam, profile, myGroupConvKey, conversations]);

  // 带话题参数进入时先切到该话题所在会话，再交给 ChatWindow 打开侧栏
  useEffect(() => {
    if (!topicParam) {
      setTopicConvKey(null);
      return;
    }
    void supabase
      .from('messages')
      .select('conversation_key')
      .eq('id', topicParam)
      .maybeSingle()
      .then(({ data }) => {
        const ck = (data?.conversation_key as string | undefined) ?? null;
        setTopicConvKey(ck);
        if (ck) setSelected(ck);
      });
  }, [topicParam]);

  // ?msg=：先查出消息所在会话并切过去，再交给 ChatWindow 定位高亮
  useEffect(() => {
    if (!msgParam) {
      setMsgConvKey(null);
      return;
    }
    let cancelled = false;
    void supabase
      .from('messages')
      .select('conversation_key')
      .eq('id', msgParam)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const ck = (data?.conversation_key as string | undefined) ?? null;
        setMsgConvKey(ck);
        if (ck) setSelected(ck);
      });
    return () => {
      cancelled = true;
    };
  }, [msgParam]);

  const handleFocusHandled = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (!prev.has('msg')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('msg');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  if (!profile) return null;

  const activeKey = selected ?? (forwardId ? TOTAL_GROUP : conversations[0]?.key ?? null);
  const activeConv = conversations.find((c) => c.key === activeKey) ?? null;
  const refTitle = refId ? refTitles.get(refId) ?? null : null;

  function clearRefParam() {
    searchParams.delete('ref');
    setSearchParams(searchParams);
  }

  async function sendForward() {
    if (!forwardTask || !activeKey) return;
    await sendMessage({
      conversationKey: activeKey,
      senderId: profile!.id,
      content: `📋 转发任务：${forwardTask.title}`,
      content_type: 'text',
      referenced_task_id: forwardId,
      queryClient: qc,
    });
    searchParams.delete('forward');
    setSearchParams(searchParams);
  }

  /** 「到聊天讨论」：先选已有会话，再确认发送；不自动建群、不默认总群。 */
  async function sendPendingRef(conversationKey: string) {
    if (!refId || !refType || !refTitle || sendingRef) return;
    // 同一想法/任务在该会话已有话题时优先打开，避免重复开帖
    const { data: existing } = await supabase
      .from('messages')
      .select('id')
      .eq('conversation_key', conversationKey)
      .eq(refType === 'idea' ? 'referenced_idea_id' : 'referenced_task_id', refId)
      .is('topic_root_id', null)
      .order('created_at', { ascending: true })
      .limit(1);
    if (existing?.length) {
      const next = new URLSearchParams(searchParams);
      next.delete('ref');
      next.set('topic', (existing[0] as { id: string }).id);
      setSearchParams(next);
      setSelected(conversationKey);
      toast.success('已打开该内容的已有话题');
      return;
    }
    setSendingRef(true);
    try {
      await sendMessage({
        conversationKey,
        senderId: profile!.id,
        content: `${refType === 'idea' ? '💡 想法：' : '📋 任务：'}${refTitle}`,
        content_type: 'text',
        ...(refType === 'task'
          ? { referenced_task_id: refId }
          : { referenced_idea_id: refId }),
        queryClient: qc,
      });
      toast.success(`已发送到${conversations.find((c) => c.key === conversationKey)?.label ?? '会话'}`);
      clearRefParam();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '发送失败');
    } finally {
      setSendingRef(false);
    }
  }

  return (
    <div className="flex h-full overflow-hidden rounded-2xl border border-black/5 bg-[var(--tp-surface)]">
      <ConversationList
        conversations={conversations}
        selectedKey={activeKey}
        onSelect={setSelected}
        mentionCounts={mentionCounts}
      />
      {activeKey ? (
        <ChatWindow
          conversationKey={activeKey}
          label={activeConv?.label ?? ''}
          me={profile}
          profilesById={profilesById}
          members={profiles}
          refTitles={refTitles}
          conversations={conversations}
          forward={forwardTask ? { title: forwardTask.title, onSend: sendForward } : null}
          pendingRef={
            refId && refType && refTitle
              ? { kind: refType, title: refTitle, onSend: sendPendingRef, onCancel: clearRefParam }
              : null
          }
          initialTopicId={
            topicParam && topicConvKey && selected === topicConvKey ? topicParam : null
          }
          focusMessageId={msgParam && msgConvKey && selected === msgConvKey ? msgParam : null}
          onFocusHandled={handleFocusHandled}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center text-gray-400">
          选择一个会话开始聊天
        </div>
      )}
    </div>
  );
}
