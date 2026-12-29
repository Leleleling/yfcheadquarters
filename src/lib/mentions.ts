/** @提及 解析：前端与后端约定用「@显示名」纯文本表示，显示名可含空格。 */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 提及后面允许的边界：结尾、空白或常见中英文标点（避免 @张三 误命中 @张三丰）。 */
const BOUNDARY = '(?=$|[\\s，。！？、；：,.!?;:）)】」』》"”\'’])';
/** 通用规则下 @ 后名字允许的字符（遇到空白/标点即结束）。 */
const NAME_CHARS = '[^\\s@，。！？、；：,.!?;:）)】」』》"”\'’]';

export interface MentionSegment {
  text: string;
  mention: boolean;
  isMe: boolean;
}

/**
 * 把文本拆成普通片段与 @提及 片段。
 * names 为空时退回通用规则（@ 后跟非空白/标点，最长 24 字），仅用于无成员列表的场景。
 * @ 前面不要求空格/标点（兼容「请@张三 看一下」），只校验名字后面的边界。
 */
export function splitMentions(
  text: string,
  names: string[] = [],
  meName?: string | null,
): MentionSegment[] {
  if (!text) return [];
  const cleanNames = [...new Set([...names, ...(meName ? [meName] : [])])]
    .map((n) => n.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  const re =
    cleanNames.length > 0
      ? new RegExp(`@(${cleanNames.map(escapeRegExp).join('|')})${BOUNDARY}`, 'g')
      : new RegExp(`@(${NAME_CHARS}{1,24})${BOUNDARY}`, 'g');

  const out: MentionSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    const name = m[1] ?? '';
    if (idx > last) {
      out.push({ text: text.slice(last, idx), mention: false, isMe: false });
    }
    out.push({
      text: `@${name}`,
      mention: true,
      isMe: !!meName && name === meName.trim(),
    });
    last = idx + 1 + name.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), mention: false, isMe: false });
  return out;
}

/** 文本是否 @ 了指定用户（按显示名精确匹配并校验边界）。 */
export function mentionsUser(text: string | null | undefined, displayName: string | null | undefined): boolean {
  const name = displayName?.trim();
  if (!text || !name) return false;
  const re = new RegExp(`@${escapeRegExp(name)}${BOUNDARY}`);
  return re.test(text);
}

/** 文本里被 @ 到的显示名列表（用于提示条数/测试）。 */
export function extractMentionedNames(text: string | null | undefined, names: string[]): string[] {
  if (!text) return [];
  return splitMentions(text, names)
    .filter((s) => s.mention)
    .map((s) => s.text.slice(1));
}
