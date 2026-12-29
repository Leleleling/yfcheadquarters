import type { IdeaCategory } from '../types/database';

/** 后续阶段接入的 AI 能力：清晰化 / 分类建议 / 脑暴。 */
export type IdeaAiAction = 'clarify' | 'classify' | 'brainstorm';

export interface IdeaAiRequest {
  action: IdeaAiAction;
  /** 已发布想法传 id，脑暴草稿可不传。 */
  ideaId?: string;
  text: string;
  category?: IdeaCategory;
}

/** AI 返回的建议只作参考，是否采纳由用户决定，不自动覆盖原文或发布。 */
export interface IdeaAiSuggestion {
  category?: IdeaCategory;
  tags?: string[];
  clarified?: string;
  brainstorm?: string[];
}

/**
 * AI 接口预留位。
 * 第三阶段接入时，在此处通过 supabase.functions.invoke('idea-ai', { body: req })
 * 调用服务端函数（密钥留在服务端，不进前端），页面与交互无需改动。
 * 第一阶段不调用：想法箱发帖、分类、筛选、编辑完全不依赖 AI。
 */
export async function requestIdeaAi(_req: IdeaAiRequest): Promise<IdeaAiSuggestion> {
  throw new Error('AI 能力尚未开放，将在后续阶段接入');
}
