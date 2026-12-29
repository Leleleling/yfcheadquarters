import { Fragment, type ReactNode } from 'react';
import { splitMentions } from '../../lib/mentions';
import { cn } from '../ui/cn';

export type MentionTone = 'light' | 'mine';

/**
 * 把纯文本里的 @提及 渲染成高亮片段：@自己 用琥珀色强提示，@别人 用品牌淡色。
 * 供聊天气泡、任务备注、想法正文、通知摘要共用。
 */
export function renderMentions(
  text: string | null | undefined,
  opts: { names?: string[]; meName?: string | null; tone?: MentionTone } = {},
): ReactNode[] {
  if (!text) return [];
  const { names = [], meName, tone = 'light' } = opts;
  return splitMentions(text, names, meName).map((seg, i) => {
    if (!seg.mention) return <Fragment key={i}>{seg.text}</Fragment>;
    if (tone === 'mine') {
      return (
        <span
          key={i}
          data-mention={seg.isMe ? 'me' : 'other'}
          title={seg.isMe ? '提到了你' : undefined}
          className={cn(
            'rounded px-0.5 font-semibold',
            seg.isMe ? 'bg-amber-300 text-amber-950' : 'bg-white/20 font-medium text-white',
          )}
        >
          {seg.text}
        </span>
      );
    }
    return (
      <span
        key={i}
        data-mention={seg.isMe ? 'me' : 'other'}
        title={seg.isMe ? '提到了你' : undefined}
        className={cn(
          'rounded px-0.5 font-semibold',
          seg.isMe
            ? 'bg-amber-400/90 text-amber-950 ring-1 ring-amber-500/40'
            : 'bg-brand-soft text-brand-deep',
        )}
      >
        {seg.text}
      </span>
    );
  });
}

export function MentionText({
  text,
  names,
  meName,
  tone = 'light',
  className,
}: {
  text: string | null | undefined;
  names?: string[];
  meName?: string | null;
  tone?: MentionTone;
  className?: string;
}) {
  return <span className={className}>{renderMentions(text, { names, meName, tone })}</span>;
}
