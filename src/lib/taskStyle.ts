/** 四种任务种类各有独立浅色调，和左侧「与我的关系」色条互不冲突。 */
export const CATEGORY_TONE: Record<string, string> = {
  剪辑: 'bg-violet-500/[0.08] text-violet-700 dark:text-violet-300',
  配音: 'bg-sky-500/[0.08] text-sky-700 dark:text-sky-300',
  脚本: 'bg-amber-500/[0.08] text-amber-700 dark:text-amber-300',
  审核: 'bg-teal-500/[0.08] text-teal-700 dark:text-teal-300',
};

export function categoryTone(category: string): string {
  return CATEGORY_TONE[category] ?? 'bg-black/[0.04] text-gray-600';
}
