export type PointsToastVariant = 'plain' | 'gold' | 'violet' | 'cheer';
export type PointsBurstKind = 'confetti' | 'sparkles' | 'emoji';

export interface EggParticle {
  dx: number;
  dy: number;
  rot: number;
  delay: number;
  dur: number;
  color?: string;
  char?: string;
  size: number;
}

export interface PointsEasterEgg {
  variant: PointsToastVariant;
  burst: PointsBurstKind | null;
  tag: string | null;
  line: string | null;
  emojis: string[];
  particles: EggParticle[];
  /** 是否为随机触发的小彩蛋（升级庆祝不算） */
  lucky: boolean;
}

/** 每次加分约 1/4 概率触发随机彩蛋；升级必定庆祝。 */
export const EGG_CHANCE = 0.25;

const BURSTS: PointsBurstKind[] = ['confetti', 'sparkles', 'emoji'];

const VARIANTS: {
  variant: PointsToastVariant;
  tag: string;
  lines: string[];
  emojis: string[];
}[] = [
  {
    variant: 'gold',
    tag: '手气不错',
    lines: ['今天欧气在线 ✨', '好运藏在努力里 🍀', '加分到账，继续加油！'],
    emojis: ['🍀', '✨', '🌟', '🎉'],
  },
  {
    variant: 'violet',
    tag: '欧气满满',
    lines: ['灵感来了挡不住 💡', '状态在线，保持住 🔥'],
    emojis: ['💫', '✨', '🔥', '🌟'],
  },
  {
    variant: 'cheer',
    tag: '干得漂亮',
    lines: ['又推进了一步 👏', '稳稳的，很棒！', '这波操作很顺 😎'],
    emojis: ['👏', '💪', '🎉', '🔥'],
  },
];

const CONFETTI_COLORS = ['#F59E0B', '#EF4444', '#D9584C', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#FBBF24'];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)] ?? arr[0];
}

/** 时段 / 周末专属文案（有时比普通彩蛋更应景）。 */
function contextual(now: Date): {
  variant: PointsToastVariant;
  tag: string;
  line: string;
  emojis: string[];
} | null {
  const h = now.getHours();
  const day = now.getDay();
  if (h >= 5 && h < 9) {
    return { variant: 'gold', tag: '早起鸟', line: '早起的鸟儿有分加 🌅', emojis: ['🌅', '✨', '🍀', '🌟'] };
  }
  if (h >= 23 || h < 2) {
    return { variant: 'violet', tag: '夜猫子', line: '夜深了，加分也别忘了休息 🌙', emojis: ['🌙', '✨', '💫', '⭐'] };
  }
  if (day === 5) {
    return { variant: 'cheer', tag: '周五啦', line: '周五啦，干得漂亮 🎉', emojis: ['🎉', '✨', '🔥', '🥳'] };
  }
  if (day === 0 || day === 6) {
    return { variant: 'gold', tag: '周末加练', line: '周末还在努力，佩服 💪', emojis: ['💪', '✨', '🍀', '🌟'] };
  }
  return null;
}

export function makeBurstParticles(burst: PointsBurstKind | null, emojis: string[]): EggParticle[] {
  if (!burst) return [];
  if (burst === 'confetti') {
    return Array.from({ length: 14 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.5;
      const dist = 46 + Math.random() * 56;
      return {
        dx: Math.round(Math.cos(angle) * dist),
        dy: Math.round(Math.sin(angle) * dist * 0.72 - 16 - Math.random() * 18),
        rot: Math.round((Math.random() - 0.5) * 540),
        delay: Math.round(Math.random() * 90),
        dur: 900 + Math.round(Math.random() * 450),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        size: 5 + Math.round(Math.random() * 4),
      };
    });
  }
  if (burst === 'sparkles') {
    return Array.from({ length: 9 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 9 + Math.random() * 0.4;
      const dist = 34 + Math.random() * 42;
      return {
        dx: Math.round(Math.cos(angle) * dist),
        dy: Math.round(Math.sin(angle) * dist * 0.8),
        rot: 0,
        delay: Math.round(Math.random() * 160),
        dur: 800 + Math.round(Math.random() * 420),
        char: i % 2 === 0 ? '✦' : '✧',
        size: 10 + Math.round(Math.random() * 6),
      };
    });
  }
  return Array.from({ length: 5 }, (_, i) => ({
    dx: Math.round(-26 + Math.random() * 52),
    dy: -34 - Math.round(Math.random() * 46),
    rot: Math.round((Math.random() - 0.5) * 50),
    delay: i * 70 + Math.round(Math.random() * 40),
    dur: 1100 + Math.round(Math.random() * 350),
    char: emojis[i % Math.max(1, emojis.length)] ?? '✨',
    size: 14 + Math.round(Math.random() * 6),
  }));
}

/**
 * 决定一次加分提示的彩蛋：
 * - 升级：必定金色 + 彩纸（非随机）
 * - 其余：约 25% 概率触发随机小彩蛋（随机配色 / 文案 / 粒子动效；有周末或时段语境时一定概率用专属文案）
 */
export function pickPointsEasterEgg(opts: { leveledUp: boolean; now?: Date }): PointsEasterEgg {
  if (opts.leveledUp) {
    const emojis = ['🎉', '🎊', '✨', '🌟'];
    return {
      variant: 'gold',
      burst: 'confetti',
      tag: null,
      line: null,
      emojis,
      particles: makeBurstParticles('confetti', emojis),
      lucky: false,
    };
  }
  if (Math.random() >= EGG_CHANCE) {
    return { variant: 'plain', burst: null, tag: null, line: null, emojis: [], particles: [], lucky: false };
  }
  const burst = pick(BURSTS);
  const now = opts.now ?? new Date();
  const ctx = contextual(now);
  let variant: PointsToastVariant;
  let tag: string;
  let line: string;
  let emojis: string[];
  if (ctx && Math.random() < 0.55) {
    ({ variant, tag, line, emojis } = ctx);
  } else {
    const v = pick(VARIANTS);
    variant = v.variant;
    tag = v.tag;
    line = pick(v.lines);
    emojis = v.emojis;
  }
  return { variant, burst, tag, line, emojis, particles: makeBurstParticles(burst, emojis), lucky: true };
}
