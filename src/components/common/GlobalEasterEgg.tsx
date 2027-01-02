import { useEffect, useRef, useState } from 'react';
import { onEasterEgg } from '../../lib/easterEggBus';

interface Piece {
  id: number;
  left: number;
  delay: number;
  dur: number;
  color: string;
  size: number;
  rot: number;
  round: boolean;
}

interface Show {
  id: number;
  pieces: Piece[];
  message: string;
}

const COLORS = ['#F59E0B', '#EF4444', '#D9584C', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#FBBF24'];
const MESSAGES = [
  '🎉 被你发现啦！这是隐藏彩蛋',
  '✨ 叮！彩蛋 +1，继续加油',
  '😄 别点啦，快去干活～',
  '🚀 YFC 加油！今天也要顺利',
  '🍀 送你一点好运气',
];

/**
 * 全站彩蛋层：目前承载「连续点 5 下侧边栏 Logo」掉彩纸雨的隐藏彩蛋。
 * 纯装饰、pointer-events-none，不拦截任何操作，约 2.6 秒后自动消失。
 */
export function GlobalEasterEgg() {
  const [show, setShow] = useState<Show | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    let timer: number | undefined;
    const off = onEasterEgg((e) => {
      if (e.kind !== 'logo-confetti') return;
      const id = Date.now();
      const pieces: Piece[] = Array.from({ length: 36 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.round(Math.random() * 450),
        dur: 1500 + Math.round(Math.random() * 900),
        color: COLORS[i % COLORS.length],
        size: 6 + Math.round(Math.random() * 6),
        rot: Math.round((Math.random() - 0.5) * 720),
        round: i % 3 === 0,
      }));
      const message = MESSAGES[seqRef.current % MESSAGES.length];
      seqRef.current += 1;
      setShow({ id, pieces, message });
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setShow(null), 2600);
    });
    return () => {
      off();
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!show) return null;

  return (
    <div
      data-testid="easter-egg-layer"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
    >
      {show.pieces.map((p) => (
        <span
          key={`${show.id}-${p.id}`}
          className="tp-egg-fall absolute top-[-24px] block"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.round ? p.size : Math.max(3, p.size * 0.5),
            backgroundColor: p.color,
            borderRadius: p.round ? 9999 : 2,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.dur}ms`,
            ['--rot' as string]: `${p.rot}deg`,
          }}
        />
      ))}
      <div className="absolute inset-x-0 top-[22%] flex justify-center px-4">
        <div
          data-testid="easter-egg-message"
          className="tp-award-in rounded-2xl border border-amber-300/80 bg-[var(--tp-surface)] px-5 py-3 text-center text-sm font-bold text-amber-700 shadow-lift ring-1 ring-amber-400/30 dark:border-amber-500/40 dark:text-amber-300"
        >
          {show.message}
        </div>
      </div>
    </div>
  );
}
