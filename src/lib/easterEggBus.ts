export type EasterEggEvent = { kind: 'logo-confetti' };

type Listener = (e: EasterEggEvent) => void;

const listeners = new Set<Listener>();

/** 触发一个全站彩蛋（由全局 GlobalEasterEgg 层统一渲染，不改动业务数据）。 */
export function emitEasterEgg(e: EasterEggEvent) {
  listeners.forEach((fn) => {
    try {
      fn(e);
    } catch {
      /* 彩蛋失败不影响主流程 */
    }
  });
}

export function onEasterEgg(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
