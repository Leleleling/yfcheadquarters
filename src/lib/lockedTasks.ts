import { useEffect, useState } from 'react';

/** 卡片「锁定展开」按用户存本机；同源页面通过自定义事件即时同步。 */
const LOCKED_EVENT = 'yfc-locked-tasks-changed';
const storageKey = (userId: string) => `yfc-locked-tasks-${userId}`;

function read(userId?: string): Set<string> {
  if (!userId) return new Set();
  try {
    const raw = localStorage.getItem(storageKey(userId));
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function write(userId: string | undefined, ids: Set<string>) {
  if (!userId) return;
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify([...ids]));
  } catch {
    // 隐私模式下 localStorage 不可用时仍可在当前页面内生效
  }
  window.dispatchEvent(new CustomEvent(LOCKED_EVENT, { detail: userId }));
}

export function useLockedTasks(userId?: string) {
  const [ids, setIds] = useState<Set<string>>(() => read(userId));

  useEffect(() => {
    setIds(read(userId));
  }, [userId]);

  useEffect(() => {
    const onChange = (e: Event) => {
      if ((e as CustomEvent<string>).detail === userId) setIds(read(userId));
    };
    window.addEventListener(LOCKED_EVENT, onChange);
    return () => window.removeEventListener(LOCKED_EVENT, onChange);
  }, [userId]);

  const toggle = (taskId: string) => {
    const next = new Set(ids);
    if (next.has(taskId)) next.delete(taskId);
    else next.add(taskId);
    setIds(next);
    write(userId, next);
  };

  const clearAll = () => {
    const empty = new Set<string>();
    setIds(empty);
    write(userId, empty);
  };

  return { ids, toggle, clearAll };
}
