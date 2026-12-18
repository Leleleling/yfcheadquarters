/** 四种任务种类各有独立浅色调，和左侧「与我的关系」色条互不冲突。 */
export const CATEGORY_TONE: Record<string, string> = {
  剪辑: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300',
  配音: 'bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300',
  脚本: 'bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300',
  审核: 'bg-teal-500/10 text-teal-700 ring-teal-500/20 dark:text-teal-300',
};

export function categoryTone(category: string): string {
  return CATEGORY_TONE[category] ?? 'bg-black/5 text-gray-600 ring-black/10';
}
