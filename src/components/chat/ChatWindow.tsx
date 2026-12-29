import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AtSign, Send, X } from 'lucide-react';
import { useChat, sendMessage } from '../../hooks/queries/useChat';
import { useSeenMentions } from '../../hooks/queries/useMentions';
import { mentionsUser } from '../../lib/mentions';
import { MessageBubble } from './MessageBubble';
import { MessageInput } from './MessageInput';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import type { Conversation } from '../../lib/conversation';
import type { Message, Profile } from '../../types/database';

interface ChatWindowProps {
  conversationKey: string;
  label: string;
  me: Profile;
  profilesById: Map<string, Profile>;
  members?: Profile[];
  /** 引用卡片 id→标题，避免把正文塞进消息。 */
  refTitles?: Map<string, string>;
  conversations?: Conversation[];
  forward?: { title: string; onSend: () => void } | null;
  /** 从任务/想法「到聊天讨论」带入的待发送引用。 */
  pendingRef?: {
    kind: 'task' | 'idea';
    title: string;
    onSend: (conversationKey: string) => void;
    onCancel: () => void;
  } | null;
  /** 打开已有话题（同想法再次进入讨论时优先复用）。 */
  initialTopicId?: string | null;
  /** 通知/提醒跳转：滚动并高亮这条消息（若为话题回复则自动打开对应话题侧栏）。 */
  focusMessageId?: string | null;
  onFocusHandled?: () => void;
}

export function ChatWindow({
  conversationKey,
  label,
  me,
  profilesById,
  members = [],
  refTitles,
  conversations = [],
  forward,
  pendingRef,
  initialTopicId = null,
  focusMessageId = null,
  onFocusHandled,
}: ChatWindowProps) {
  const { messages, isLoading } = useChat(conversationKey);
  const { markManySeen } = useSeenMentions();
  const qc = useQueryClient();
  const toast = useToast();
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const focusHandledRef = useRef<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [targetKey, setTargetKey] = useState(conversationKey);
  const [topicRootId, setTopicRootId] = useState<string | null>(initialTopicId);
  const [topicText, setTopicText] = useState('');
  const [topicSending, setTopicSending] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);

  useEffect(() => setTargetKey(conversationKey), [conversationKey, pendingRef?.title]);
  useEffect(() => {
    setTopicRootId(initialTopicId);
    setTopicText('');
  }, [initialTopicId, conversationKey]);

  const mentionNames = useMemo(() => {
    if (members.length > 0) return members.map((m) => m.display_name);
    return [...profilesById.values()].map((p) => p.display_name);
  }, [members, profilesById]);

  // 话题按 topic_root_id 分组：主聊天流只显示起点与「N 条回复」，回复收在侧栏
  const { mainMessages, repliesByRoot } = useMemo(() => {
    const byRoot = new Map<string, Message[]>();
    for (const m of messages) {
      if (!m.topic_root_id) continue;
      const arr = byRoot.get(m.topic_root_id) ?? [];
      arr.push(m);
      byRoot.set(m.topic_root_id, arr);
    }
    return {
      mainMessages: messages.filter((m) => !m.topic_root_id),
      repliesByRoot: byRoot,
    };
  }, [messages]);

  const topicRoot = topicRootId ? messages.find((m) => m.id === topicRootId) ?? null : null;
  const topicReplies = topicRootId ? repliesByRoot.get(topicRootId) ?? [] : [];

  // 本会话里别人 @ 我的消息
  const myMentions = useMemo(
    () => messages.filter((m) => m.sender_id !== me.id && mentionsUser(m.content, me.display_name)),
    [messages, me.id, me.display_name],
  );

  // 打开会话即视为已读这些 @ 提醒
  useEffect(() => {
    if (isLoading || myMentions.length === 0) return;
    markManySeen(myMentions.map((m) => m.id));
  }, [isLoading, myMentions, markManySeen]);

  useEffect(() => {
    if (isLoading || !topicRootId) return;
    if (!messages.some((m) => m.id === topicRootId)) setTopicRootId(null);
  }, [isLoading, messages, topicRootId]);

  // 通知点击「有人 @ 了你」跳转：定位并高亮消息
  useEffect(() => {
    if (!focusMessageId) {
      focusHandledRef.current = null;
      return;
    }
    if (isLoading) return;
    if (focusHandledRef.current === focusMessageId) return;
    const target = messages.find((m) => m.id === focusMessageId);
    if (!target) return;
    focusHandledRef.current = focusMessageId;
    if (target.topic_root_id) setTopicRootId(target.topic_root_id);
    setFlashId(target.id);
    window.setTimeout(() => {
      document
        .getElementById(`msg-${target.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 140);
    window.setTimeout(() => setFlashId((cur) => (cur === target.id ? null : cur)), 3000);
    onFocusHandled?.();
  }, [focusMessageId, isLoading, messages, onFocusHandled]);

  // 仅当用户停留在底部时才自动滚动；向上翻历史时不强行拽到底部
  useEffect(() => {
    if (atBottom && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [mainMessages.length, atBottom]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAtBottom(nearBottom);
  }

  function flashAndScroll(id: string) {
    setFlashId(id);
    window.setTimeout(() => {
      document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 140);
    window.setTimeout(() => setFlashId((cur) => (cur === id ? null : cur)), 3000);
  }

  function jumpToLatestMention() {
    const latest = myMentions[myMentions.length - 1];
    if (!latest) return;
    if (latest.topic_root_id) setTopicRootId(latest.topic_root_id);
    flashAndScroll(latest.id);
  }

  async function sendTopicReply() {
    const txt = topicText.trim();
    if (!txt || !topicRootId || topicSending) return;
    setTopicSending(true);
    try {
      await sendMessage({
        conversationKey,
        senderId: me.id,
        content: txt,
        content_type: 'text',
        topic_root_id: topicRootId,
        queryClient: qc,
      });
      setTopicText('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '发送失败');
    } finally {
      setTopicSending(false);
    }
  }

  return (
    <div className="flex flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex h-14 items-center border-b border-black/5 px-4 font-medium">{label}</div>
        {myMentions.length > 0 && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AtSign className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">
              本会话有 {myMentions.length} 条消息 @ 了你
            </span>
            <button
              type="button"
              onClick={jumpToLatestMention}
              className="shrink-0 rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-semibold text-amber-950 transition-colors hover:bg-amber-300"
            >
              定位最新
            </button>
          </div>
        )}
        <div ref={scrollRef} onScroll={onScroll} className="flex-1 space-y-3 overflow-y-auto p-4">
          {mainMessages.map((m) => (
            <MessageBubble
              key={m.id}
              message={m}
              sender={profilesById.get(m.sender_id) ?? null}
              meId={me.id}
              refTitles={refTitles}
              replyCount={repliesByRoot.get(m.id)?.length ?? 0}
              onOpenTopic={setTopicRootId}
              mentionNames={mentionNames}
              meName={me.display_name}
              highlight={flashId === m.id}
            />
          ))}
          <div ref={bottomRef} />
        </div>
        {forward && (
          <div className="flex items-center gap-2 border-t border-black/5 bg-amber-50 px-4 py-2 text-sm">
            <span className="flex-1 truncate">转发：{forward.title}</span>
            <button
              onClick={forward.onSend}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white"
            >
              发送
            </button>
          </div>
        )}
        {pendingRef && (
          <div className="flex flex-wrap items-center gap-2 border-t border-brand/15 bg-brand-soft/60 px-4 py-2 text-xs">
            <span className="font-medium text-brand-deep">
              {pendingRef.kind === 'idea' ? '💡 讨论想法' : '📋 讨论任务'}
            </span>
            <span className="min-w-0 max-w-[40%] truncate text-gray-600" title={pendingRef.title}>
              {pendingRef.title}
            </span>
            <span className="text-gray-400">发送到</span>
            <select
              aria-label="选择会话"
              value={targetKey}
              onChange={(e) => setTargetKey(e.target.value)}
              className="tp-surface tp-border h-8 min-w-0 max-w-[40%] rounded-lg border px-2 text-xs outline-none"
            >
              {conversations.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => pendingRef.onSend(targetKey)}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white"
            >
              确认发送引用
            </button>
            <button
              type="button"
              onClick={pendingRef.onCancel}
              className="rounded-lg px-2 py-1.5 text-xs text-gray-500 hover:bg-black/5"
            >
              取消
            </button>
          </div>
        )}
        <MessageInput conversationKey={conversationKey} me={me} members={members} />
      </div>

      {topicRoot && (
        <aside
          aria-label="话题讨论"
          className="flex w-80 shrink-0 flex-col border-l border-black/5 bg-[var(--tp-surface)]"
        >
          <div className="flex h-14 items-center gap-2 border-b border-black/5 px-4">
            <span className="flex-1 text-sm font-medium">话题讨论</span>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-deep">
              {topicReplies.length} 条回复
            </span>
            <button
              type="button"
              onClick={() => setTopicRootId(null)}
              aria-label="关闭话题"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            <div className="rounded-xl bg-black/[0.02] p-2 dark:bg-white/[0.03]">
              <div className="mb-1 text-[10px] font-semibold text-gray-400">话题起点</div>
              <MessageBubble
                message={topicRoot}
                sender={profilesById.get(topicRoot.sender_id) ?? null}
                meId={me.id}
                refTitles={refTitles}
                mentionNames={mentionNames}
                meName={me.display_name}
                highlight={flashId === topicRoot.id}
              />
            </div>
            {topicReplies.length > 0 && (
              <div className="space-y-3 border-t border-black/5 pt-3">
                {topicReplies.map((m) => (
                  <MessageBubble
                    key={m.id}
                    message={m}
                    sender={profilesById.get(m.sender_id) ?? null}
                    meId={me.id}
                    refTitles={refTitles}
                    mentionNames={mentionNames}
                    meName={me.display_name}
                    highlight={flashId === m.id}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="flex items-end gap-2 border-t border-black/5 p-3">
            <textarea
              value={topicText}
              onChange={(e) => setTopicText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendTopicReply();
                }
              }}
              rows={2}
              placeholder="回复这个话题，回车发送，@ 可提及成员…"
              aria-label="话题回复内容"
              className="tp-surface tp-border min-h-[2.5rem] flex-1 resize-none rounded-lg p-2 text-xs outline-none focus:border-brand"
            />
            <Button
              size="sm"
              disabled={topicSending || !topicText.trim()}
              onClick={() => void sendTopicReply()}
              aria-label="发送话题回复"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </aside>
      )}
    </div>
  );
}
