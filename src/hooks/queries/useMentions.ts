import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { buildConversations } from '../../lib/conversation';
import { mentionsUser } from '../../lib/mentions';
import type { Profile } from '../../types/database';

/** 一条 @ 了我的消息（来自近期消息扫描，纯前端识别，无需后端新增通知表字段）。 */
export interface MentionMessage {
  id: string;
  conversation_key: string;
  sender_id: string;
  content: string;
  created_at: string;
  topic_root_id: string | null;
}

const SEEN_EVENT = 'yfc-seen-mentions-changed';
const MAX_SEEN = 400;
const seenKey = (userId: string) => `yfc-seen-mentions-${userId}`;

function readSeen(userId: string | null): string[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(seenKey(userId));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * 扫描最近 300 条聊天消息，筛出别人 @ 我的那些。
 * 仅前端按「@显示名」精确匹配；定时轮询让侧边栏/会话列表角标自动更新。
 */
export function useMentionsOfMe() {
  const { profile } = useAuth();
  const meId = profile?.id ?? null;
  const meName = profile?.display_name ?? null;
  return useQuery({
    queryKey: ['mentions-of-me', meId, meName, profile?.group_id ?? null, profile?.role ?? null],
    enabled: !!profile && !!meId && !!meName,
    staleTime: 15_000,
    refetchInterval: 30_000,
    queryFn: async (): Promise<MentionMessage[]> => {
      const base = 'id, conversation_key, sender_id, content, content_type, created_at';
      type RawRow = {
        id: string;
        conversation_key: string;
        sender_id: string;
        content: string;
        content_type?: string;
        created_at: string;
        topic_root_id?: string | null;
      };
      const [first, profilesRes] = await Promise.all([
        supabase
          .from('messages')
          .select(`${base}, topic_root_id`)
          .order('created_at', { ascending: false })
          .limit(300),
        supabase.from('profiles').select('*'),
      ]);
      let rows: RawRow[] = [];
      if (!first.error) {
        rows = (first.data ?? []) as unknown as RawRow[];
      } else if (/topic_root_id/.test(first.error.message)) {
        // 第二阶段列尚未部署时降级，不影响 @ 提醒
        const second = await supabase
          .from('messages')
          .select(base)
          .order('created_at', { ascending: false })
          .limit(300);
        if (second.error) throw second.error;
        rows = (second.data ?? []) as unknown as RawRow[];
      } else {
        throw first.error;
      }
      // 只统计我当前可进入的会话（总群 / 管理员群 / 本组群 / 我的私聊），避免暴露看不到的会话内容
      const profiles = (profilesRes.data ?? []) as Profile[];
      const allowed = new Set(
        profile ? buildConversations(profile, profiles).map((c) => c.key) : [],
      );
      return rows
        .filter((m) => allowed.has(m.conversation_key))
        .filter((m) => !m.content_type || m.content_type === 'text' || m.content_type === 'emoji')
        .filter((m) => m.sender_id !== meId && mentionsUser(m.content, meName))
        .map((m) => ({
          id: m.id,
          conversation_key: m.conversation_key,
          sender_id: m.sender_id,
          content: m.content,
          created_at: m.created_at,
          topic_root_id: m.topic_root_id ?? null,
        }));
    },
  });
}

/** 本机记录「已看过的 @」，跨组件同步；不依赖后端通知表。 */
export function useSeenMentions() {
  const { profile } = useAuth();
  const userId = profile?.id ?? null;
  const [seen, setSeen] = useState<Set<string>>(() => new Set(readSeen(userId)));

  useEffect(() => {
    setSeen(new Set(readSeen(userId)));
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const sync = () => setSeen(new Set(readSeen(userId)));
    window.addEventListener(SEEN_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SEEN_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const persist = useCallback(
    (next: string[]) => {
      if (!userId) return;
      const trimmed = next.slice(-MAX_SEEN);
      try {
        localStorage.setItem(seenKey(userId), JSON.stringify(trimmed));
      } catch {
        /* 本机存储不可用时仅本次会话生效 */
      }
      setSeen(new Set(trimmed));
      window.dispatchEvent(new Event(SEEN_EVENT));
    },
    [userId],
  );

  const markManySeen = useCallback(
    (ids: string[]) => {
      if (!userId || ids.length === 0) return;
      const cur = readSeen(userId);
      const curSet = new Set(cur);
      const fresh = ids.filter((id) => !curSet.has(id));
      if (fresh.length === 0) return;
      persist([...cur, ...fresh]);
    },
    [userId, persist],
  );

  const markSeen = useCallback((id: string) => markManySeen([id]), [markManySeen]);

  const markUnseen = useCallback(
    (id: string) => {
      if (!userId) return;
      const cur = readSeen(userId);
      if (!cur.includes(id)) return;
      persist(cur.filter((x) => x !== id));
    },
    [userId, persist],
  );

  return useMemo(
    () => ({ seen, markSeen, markManySeen, markUnseen }),
    [seen, markSeen, markManySeen, markUnseen],
  );
}

/** 未读 @ 数量（侧边栏/通知页角标用）。 */
export function useUnreadMentions() {
  const { data: mentions = [] } = useMentionsOfMe();
  const { seen, markSeen, markManySeen, markUnseen } = useSeenMentions();
  const unread = useMemo(() => mentions.filter((m) => !seen.has(m.id)), [mentions, seen]);
  const unreadByConversation = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of unread) {
      map.set(m.conversation_key, (map.get(m.conversation_key) ?? 0) + 1);
    }
    return map;
  }, [unread]);
  return { mentions, unread, unreadByConversation, seen, markSeen, markManySeen, markUnseen };
}
