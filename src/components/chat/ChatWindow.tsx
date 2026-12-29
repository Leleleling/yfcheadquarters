import { useEffect, useRef, useState } from 'react';
import { useChat } from '../../hooks/queries/useChat';
import { MessageBubble } from './MessageBubble';
import { MessageInput } from './MessageInput';
import type { Conversation } from '../../lib/conversation';
import type { Profile } from '../../types/database';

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
}: ChatWindowProps) {
  const { messages } = useChat(conversationKey);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  // 待发送引用的目标会话：默认就是当前会话（进入时已停在本组群）
  const [targetKey, setTargetKey] = useState(conversationKey);
  useEffect(() => setTargetKey(conversationKey), [conversationKey, pendingRef?.title]);

  // 仅当用户停留在底部时才自动滚动；向上翻历史时不强行拽到底部
  useEffect(() => {
    if (atBottom && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages.length, atBottom]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAtBottom(nearBottom);
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex h-14 items-center border-b border-black/5 px-4 font-medium">{label}</div>
      <div ref={scrollRef} onScroll={onScroll} className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => (
          <MessageBubble
            key={m.id}
            message={m}
            sender={profilesById.get(m.sender_id) ?? null}
            meId={me.id}
            refTitles={refTitles}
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
  );
}
