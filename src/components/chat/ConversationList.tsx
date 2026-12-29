import { Hash, Users, User as UserIcon } from 'lucide-react';
import type { Conversation } from '../../lib/conversation';
import { cn } from '../ui/cn';

interface ConversationListProps {
  conversations: Conversation[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** 各会话未读 @ 我的消息数：显示 @N 角标。 */
  mentionCounts?: Map<string, number>;
}

export function ConversationList({
  conversations,
  selectedKey,
  onSelect,
  mentionCounts,
}: ConversationListProps) {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-black/5 bg-[var(--tp-surface)]">
      <div className="border-b border-black/5 px-4 py-3 text-sm font-semibold text-gray-700">会话</div>
      <div className="flex-1 overflow-y-auto p-2">
        {conversations.map((c) => {
          const mentionCount = mentionCounts?.get(c.key) ?? 0;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => onSelect(c.key)}
              className={cn(
                'mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
                selectedKey === c.key
                  ? 'bg-brand text-white'
                  : 'text-gray-700 hover:bg-black/5',
              )}
            >
              {c.kind === 'group' ? (
                <Users className="h-4 w-4 shrink-0" />
              ) : (
                <UserIcon className="h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              {mentionCount > 0 && (
                <span
                  className="shrink-0 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-950"
                  title={`${mentionCount} 条消息 @ 了你`}
                >
                  @{mentionCount > 99 ? '99+' : mentionCount}
                </span>
              )}
              {c.kind === 'group' && (
                <Hash
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 opacity-50',
                    mentionCount === 0 && 'ml-auto',
                  )}
                />
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
