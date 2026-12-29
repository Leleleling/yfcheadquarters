import { useNavigate } from 'react-router-dom';
import { AtSign, Globe2, Lock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { cn } from '../ui/cn';
import { mentionsUser } from '../../lib/mentions';
import {
  IDEA_CATEGORY_TONE,
  IDEA_VISIBILITY_LABEL,
  type IdeaWithRelations,
  type Profile,
} from '../../types/database';

/** 任务墙顶部「想法箱」横向小卡片：与「最近完成」同尺寸，点击直达想法详情。 */
export function IdeaStripCard({ idea, me }: { idea: IdeaWithRelations; me?: Profile | null }) {
  const navigate = useNavigate();
  const reactions = idea.reactionList.reduce((sum, r) => sum + r.count, 0);
  const mentionedMe = !!me && (mentionsUser(idea.title, me.display_name) || mentionsUser(idea.content, me.display_name));

  return (
    <button
      type="button"
      id={`idea-strip-${idea.id}`}
      data-mentioned-me={mentionedMe ? 'true' : undefined}
      onClick={() => navigate(`/ideas?idea=${idea.id}`)}
      className={cn(
        'group relative flex w-[220px] shrink-0 snap-start flex-col rounded-xl border border-violet-500/20 bg-violet-500/[0.04] p-2 text-left shadow-sm transition-all hover:border-violet-500/50 hover:shadow-md hover:shadow-violet-500/10 dark:bg-violet-500/[0.06]',
        mentionedMe && 'ring-1 ring-amber-400/70',
      )}
      title={`打开想法：${idea.title}`}
    >
      <span className="absolute left-0 top-2 h-[calc(100%-1rem)] w-1 rounded-full bg-violet-500 transition-all group-hover:w-1.5" />
      <div className="mb-1 flex items-center gap-1 pl-2">
        <span
          className={cn(
            'shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none',
            IDEA_CATEGORY_TONE[idea.category],
          )}
        >
          {idea.category}
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10px] text-gray-400">
          {idea.visibility === 'all' ? (
            <Globe2 className="h-2.5 w-2.5" />
          ) : (
            <Lock className="h-2.5 w-2.5" />
          )}
          {IDEA_VISIBILITY_LABEL[idea.visibility]}
        </span>
        {mentionedMe && (
          <span
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-950"
            title="想法里 @ 了你"
          >
            <AtSign className="h-2.5 w-2.5" />
            你
          </span>
        )}
        <span className="ml-auto min-w-0 truncate text-[10px] text-gray-400">
          {formatDistanceToNow(new Date(idea.created_at), { addSuffix: true, locale: zhCN })}
        </span>
      </div>
      <h3 className="mb-0.5 line-clamp-2 break-words pl-2 text-[13px] font-semibold leading-[18px] text-gray-800 transition-colors group-hover:font-bold group-hover:text-violet-700 dark:text-gray-100 dark:group-hover:text-violet-300">
        {idea.title}
      </h3>
      <div className="mt-auto flex items-center gap-1.5 pl-2 text-[10px] text-gray-500">
        <span className="truncate">{idea.author?.display_name ?? '未知'}</span>
        {reactions > 0 && <span className="ml-auto shrink-0">💡 {reactions}</span>}
        <span className={cn('text-violet-600', reactions === 0 && 'ml-auto')}>查看 →</span>
      </div>
    </button>
  );
}
