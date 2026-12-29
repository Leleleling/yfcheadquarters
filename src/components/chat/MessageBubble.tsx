import { useNavigate } from 'react-router-dom';
import { AtSign, MessagesSquare } from 'lucide-react';
import type { Message, Profile } from '../../types/database';
import { UserAvatar } from '../common/UserAvatar';
import { renderMentions } from '../common/MentionText';
import { getSignedUrl } from '../../lib/storage';
import { formatTime } from '../../lib/format';
import { mentionsUser } from '../../lib/mentions';
import { cn } from '../ui/cn';

interface MessageBubbleProps {
  message: Message;
  sender: Profile | null;
  meId: string;
  /** 引用卡片 id→标题；查不到（如无权查看该想法）时不显示标题。 */
  refTitles?: Map<string, string>;
  /** 话题回复数；有值或本身带引用卡片时显示「N 条回复 / 回复话题」入口。 */
  replyCount?: number;
  onOpenTopic?: (rootId: string) => void;
  /** 全部成员显示名（识别 @别人），meName 用于高亮 @自己。 */
  mentionNames?: string[];
  meName?: string | null;
  /** 通知/定位跳转：闪烁高亮这条消息。 */
  highlight?: boolean;
}

export function MessageBubble({
  message,
  sender,
  meId,
  refTitles,
  replyCount = 0,
  onOpenTopic,
  mentionNames,
  meName,
  highlight,
}: MessageBubbleProps) {
  const navigate = useNavigate();
  const mine = message.sender_id === meId;

  const refKind = message.referenced_idea_id ? 'idea' : message.referenced_task_id ? 'task' : null;
  const refId = message.referenced_idea_id ?? message.referenced_task_id ?? null;
  const refTitle = refId ? refTitles?.get(refId) : undefined;
  const autoPrefix = refKind === 'idea' ? '💡 想法：' : '📋 任务：';
  // 系统自动生成的「类型：标题」文案已有卡片承载，避免气泡里重复一遍
  const autoText =
    message.content === `${autoPrefix}${refTitle}` ||
    message.content === `📋 转发任务：${refTitle}`;
  const mentionedMe = !mine && mentionsUser(message.content, meName);

  async function handleOpenMedia() {
    if (!message.content) return;
    try {
      const url = await getSignedUrl(message.content);
      window.open(url, '_blank');
    } catch (e) {
      console.error('[chat] 获取签名链接失败', e);
    }
  }

  function openReference() {
    if (!refId || !refTitle) return;
    navigate(refKind === 'idea' ? `/ideas?idea=${refId}` : `/?focus=${refId}`);
  }

  return (
    <div
      id={`msg-${message.id}`}
      data-mentioned-me={mentionedMe ? 'true' : undefined}
      className={cn(
        'flex items-end gap-2 rounded-xl transition-shadow',
        mine ? 'flex-row-reverse' : 'flex-row',
        highlight && 'animate-pulse ring-2 ring-amber-400',
      )}
    >
      {sender && <UserAvatar user={sender} size={30} />}
      <div
        className={cn(
          'max-w-[72%] rounded-2xl px-3 py-2 text-sm shadow-sm',
          mine
            ? 'bg-brand text-white'
            : mentionedMe
              ? 'bg-amber-50 text-gray-800 ring-2 ring-amber-400/80 dark:bg-amber-500/10 dark:text-amber-50'
              : 'bg-[var(--tp-surface)] text-gray-800',
        )}
      >
        {mentionedMe && (
          <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-950">
            <AtSign className="h-2.5 w-2.5" />
            提到了你
          </div>
        )}
        {refId && refKind && (
          <button
            type="button"
            onClick={openReference}
            disabled={!refTitle}
            className={cn(
              'mb-1 block w-full rounded-xl px-2.5 py-2 text-left transition-colors',
              mine ? 'bg-white/15 hover:bg-white/25' : 'bg-black/[0.04] hover:bg-black/[0.08]',
              !refTitle && 'cursor-default opacity-70',
            )}
            title={refTitle ? '打开详情' : '无权查看'}
          >
            <span className={cn('block text-[10px] font-semibold', mine ? 'text-white/80' : 'text-brand-deep')}>
              {refKind === 'idea' ? '💡 想法' : '📋 任务'}
            </span>
            <span className="mt-0.5 block break-words text-xs font-medium leading-4">
              {refTitle ?? '该内容不可见'}
            </span>
            <span className={cn('mt-0.5 block text-[10px]', mine ? 'text-white/70' : 'text-gray-400')}>
              点击查看详情 →
            </span>
          </button>
        )}
        {!autoText && (
          message.content_type === 'text' || message.content_type === 'emoji' ? (
            <span className="whitespace-pre-wrap break-words">
              {renderMentions(message.content, {
                names: mentionNames,
                meName,
                tone: mine ? 'mine' : 'light',
              })}
            </span>
          ) : message.content_type === 'voice' ? (
            <button type="button" onClick={handleOpenMedia} className="underline">
              🎤 语音消息
            </button>
          ) : (
            <button type="button" onClick={handleOpenMedia} className="underline">
              📎 文件
            </button>
          )
        )}
        <div
          className={cn(
            'mt-1 flex items-center gap-2 text-[10px]',
            mine ? 'justify-end' : 'justify-start',
          )}
        >
          {onOpenTopic && (replyCount > 0 || refId) && (
            <button
              type="button"
              onClick={() => onOpenTopic(message.id)}
              className={cn(
                'inline-flex items-center gap-1 font-medium transition-opacity hover:opacity-80',
                mine ? 'text-white/90' : 'text-brand-deep',
              )}
              title="查看或参与这个话题的讨论"
            >
              <MessagesSquare className="h-3 w-3" />
              {replyCount > 0 ? `${replyCount} 条回复` : '回复话题'}
            </button>
          )}
          <span className={mine ? 'text-white/70' : 'text-gray-400'}>
            {formatTime(message.created_at)}
          </span>
        </div>
      </div>
    </div>
  );
}
