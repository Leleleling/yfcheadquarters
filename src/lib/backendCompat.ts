/**
 * 后端兼容性判断：新字段 / 新表 / 新 RPC 参数尚未部署时，前端据此自动降级而不报错。
 * 对应《后端改动汇总-待专家统一处理.md》中登记的待后端改动。
 */

export function errCode(e: unknown): string {
  if (e && typeof e === 'object' && 'code' in e) {
    const c = (e as { code?: unknown }).code;
    if (typeof c === 'string') return c;
  }
  return '';
}

export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object') {
    const o = e as { message?: unknown; details?: unknown; hint?: unknown };
    return [o.message, o.details, o.hint].filter((x) => typeof x === 'string').join(' ');
  }
  return '';
}

/** tasks.is_important 字段尚未部署（PostgREST 报找不到列 / schema cache）。 */
export function isMissingImportantColumn(error: unknown): boolean {
  const code = errCode(error);
  const text = errText(error);
  if (code === 'PGRST204' && /is_important/i.test(text)) return true;
  return /is_important/i.test(text) && /(column|schema cache|could not find)/i.test(text);
}

/** 旧版 update_task RPC 还没有 p_is_important 参数（函数签名不匹配）。 */
export function isMissingImportantRpc(error: unknown): boolean {
  const code = errCode(error);
  const text = errText(error);
  if (code === 'PGRST202' && /update_task|p_is_important/i.test(text)) return true;
  return /p_is_important/i.test(text) || (/update_task/i.test(text) && /(could not find|schema cache)/i.test(text));
}

/** task_participation 表尚未部署。 */
export function isMissingParticipationTable(error: unknown): boolean {
  const code = errCode(error);
  if (['PGRST205', '42P01', 'PGRST202', '42883'].includes(code)) return true;
  const text = errText(error);
  return /task_participation/i.test(text) && /(does not exist|schema cache|could not find)/i.test(text);
}
