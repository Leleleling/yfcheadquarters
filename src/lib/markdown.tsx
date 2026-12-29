import type { ReactNode } from 'react';
import { renderMentions } from '../components/common/MentionText';

export interface MarkdownMentionOptions {
  names?: string[];
  meName?: string | null;
}

// 极简且安全的 Markdown：仅支持换行、**加粗**、自动链接与 @提及 高亮。
// 返回 React 节点，不使用 dangerouslySetInnerHTML，避免 XSS。
export function renderSimpleMarkdown(
  text: string,
  mentions?: MarkdownMentionOptions,
): ReactNode {
  return text.split('\n').map((line, li) => (
    <span key={li} className="block">
      {renderLine(line, mentions)}
    </span>
  ));
}

function renderLine(line: string, mentions?: MarkdownMentionOptions): ReactNode {
  const tokens = line.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s]+)/g).filter(Boolean);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold">
          {renderMentions(tok.slice(2, -2), mentions)}
        </strong>
      );
    }
    if (/^https?:\/\//.test(tok)) {
      return (
        <a key={i} href={tok} target="_blank" rel="noreferrer" className="underline break-all">
          {tok}
        </a>
      );
    }
    if (mentions && tok.includes('@')) {
      return <span key={i}>{renderMentions(tok, mentions)}</span>;
    }
    return <span key={i}>{tok}</span>;
  });
}
