import { useId } from 'react';
import type { MabelMood } from '@/lib/types/domain';

export interface MabelIllustrationProps {
  mood: MabelMood;
  size?: number;
  className?: string;
  label?: string;
}

const DEFAULT_LABELS: Record<MabelMood, string> = {
  happy: 'Mabel sitting happily',
  loaf: 'Mabel curled into a cozy loaf',
  peeking: 'Mabel peeking over a ledge',
  celebrating: 'Mabel celebrating with confetti',
  groceries: 'Mabel with a grocery tote bag',
  popcorn: 'Mabel peeking behind a popcorn bucket',
  sleepy: 'Mabel feeling sleepy',
  offline: 'Mabel waiting calmly while offline',
  'nudge-home': 'Mabel heading home',
  'nudge-store': 'Mabel asking if anything is needed from the store',
  'nudge-lap': 'Mabel cozy on a lap',
  'nudge-love': 'Mabel sending floating hearts',
  'nudge-dinner': 'Mabel asking for dinner ideas',
};

const FUR = 'var(--mabel-fur, #FFFFFF)';
const SHADE = 'var(--mabel-shade, #E8E4EC)';
const INK = '#2B2830';
const STROKE = 'var(--mabel-stroke, #3A3540)';
const PINK = '#F2A7B5';
const OLIVE = '#A8B44A';
const SAGE_SOFT = 'var(--sage-soft, #CBDCD7)';
const SAGE = 'var(--sage, #5F8575)';

const HEAD_PATH =
  'M-48 6C-50-22-30-38 0-38S50-22 48 6C46 30 26 42 0 42S-46 30-48 6Z';

function MabelEar({ mirror = false }: { mirror?: boolean }) {
  return (
    <g transform={mirror ? 'scale(-1 1)' : undefined}>
      <path d="M-42-10Q-47-46-38-60Q-35-64-31-61Q-16-50-8-35Z" fill={FUR} />
      <path
        d="M-35-19Q-38-42-34-52Q-23-44-16-36Z"
        fill={PINK}
        stroke="none"
      />
    </g>
  );
}

function MabelEyes({
  variant = 'open',
}: {
  variant?: 'open' | 'happy' | 'sleepy';
}) {
  if (variant === 'sleepy') {
    return (
      <g>
        <ellipse cx="-19" cy="2" rx="7.2" ry="5" fill={OLIVE} />
        <ellipse cx="-19" cy="3" rx="2.6" ry="3" fill={INK} stroke="none" />
        <path d="M-27-1Q-19-5-11-1" fill={FUR} stroke={STROKE} strokeWidth="2" />
        <ellipse cx="19" cy="2" rx="7.2" ry="5" fill={OLIVE} />
        <ellipse cx="19" cy="3" rx="2.6" ry="3" fill={INK} stroke="none" />
        <path d="M11-1Q19-5 27-1" fill={FUR} stroke={STROKE} strokeWidth="2" />
      </g>
    );
  }

  return (
    <g>
      <ellipse cx="-19" cy="0" rx="7.5" ry="8.5" fill={OLIVE} />
      <ellipse
        cx="-19"
        cy={variant === 'happy' ? 0 : 0.5}
        rx="3"
        ry={variant === 'happy' ? 4.8 : 5.5}
        fill={INK}
        stroke="none"
      />
      <circle cx="-16.8" cy="-3" r="2" fill="#FFFFFF" stroke="none" />
      <ellipse cx="19" cy="0" rx="7.5" ry="8.5" fill={OLIVE} />
      <ellipse
        cx="19"
        cy={variant === 'happy' ? 0 : 0.5}
        rx="3"
        ry={variant === 'happy' ? 4.8 : 5.5}
        fill={INK}
        stroke="none"
      />
      <circle cx="21.2" cy="-3" r="2" fill="#FFFFFF" stroke="none" />
    </g>
  );
}

function MabelHead({
  clipId,
  transform,
  eyeVariant = 'open',
  smileOpen = false,
}: {
  clipId: string;
  transform: string;
  eyeVariant?: 'open' | 'happy' | 'sleepy';
  smileOpen?: boolean;
}) {
  return (
    <g transform={transform} strokeWidth="2.1">
      <clipPath id={clipId}>
        <path d={HEAD_PATH} />
      </clipPath>
      <MabelEar />
      <MabelEar mirror />
      <path d={HEAD_PATH} fill={FUR} stroke="none" />
      <path
        d="M-40 22C-30 38-12 42 0 42S30 38 40 22C30 32 14 36 0 36S-30 32-40 22Z"
        fill={SHADE}
        stroke="none"
      />
      <path
        d="M2-40C12-44 36-40 41-30C43-22 37-15 31-18C25-13 19-19 14-16C8-15 4-21 2-27ZM-3-40C-1-32-7-27-14-23C-21-19-28-18-33-12C-36-15-33-21-27-25C-19-30-13-34-10-40Z"
        fill={INK}
        stroke="none"
        clipPath={`url(#${clipId})`}
      />
      <path d={HEAD_PATH} />
      <path
        d="M-40 13L-60 8M-40 19L-59 21M40 13L60 8M40 19L59 21"
        strokeWidth="1.4"
      />
      <ellipse
        cx="-31"
        cy="15"
        rx="7"
        ry="4"
        fill={PINK}
        opacity="0.6"
        stroke="none"
      />
      <ellipse
        cx="31"
        cy="15"
        rx="7"
        ry="4"
        fill={PINK}
        opacity="0.6"
        stroke="none"
      />
      <MabelEyes variant={eyeVariant} />
      <path
        d="M-5.5 11Q0 9 5.5 11Q4 16 0 17Q-4 16-5.5 11Z"
        fill={PINK}
        strokeWidth="1.5"
      />
      <path
        d="M1.5 15.5Q5 12.5 8.5 14.5Q9.5 18.5 5 19.8Q1.8 19 1.5 15.5Z"
        fill={INK}
        stroke="none"
      />
      <circle cx="-7" cy="21" r="1.4" fill={INK} stroke="none" />
      {smileOpen ? (
        <path
          d="M0 17V19.5M-7 19.5Q-3.5 24 0 19.5Q3.5 24 7 19.5M-4.5 21.5Q0 29 4.5 21.5"
          fill={PINK}
        />
      ) : (
        <path d="M0 17V20M-7 20Q-3.5 25 0 20Q3.5 25 7 20" />
      )}
    </g>
  );
}

/**
 * Mabel's signature black-banded tail with a white tip.
 */
function MabelTail({ d, bands }: { d: string; bands: string[] }) {
  return (
    <g>
      <path d={d} stroke={STROKE} strokeWidth="17" fill="none" />
      <path d={d} stroke={FUR} strokeWidth="12" fill="none" />
      {bands.map((band, index) => (
        <path
          key={index}
          d={band}
          stroke={INK}
          strokeWidth="11.5"
          strokeLinecap="butt"
          fill="none"
        />
      ))}
    </g>
  );
}

function SeatedBody({
  x = 100,
  y = 132,
}: {
  x?: number;
  y?: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="34" rx="44" ry="8" fill={SHADE} stroke="none" opacity="0.7" />
      {/* Raised black-banded tail with white tip */}
      <MabelTail
        d="M28 18C52 16 62-4 54-24C50-34 54-42 60-44"
        bands={['M42 10L49 5', 'M53-6L58-12', 'M53-24L57-30']}
      />
      {/* Body torso */}
      <path
        d="M-30 28C-34 4-24-22 0-22C24-22 34 4 30 28C22 34-22 34-30 28Z"
        fill={FUR}
      />
      <path
        d="M-24 22C-18 30 18 30 24 22C16 26-16 26-24 22Z"
        fill={SHADE}
        stroke="none"
      />
      {/* Black right hind sock with white toes */}
      <path
        d="M15 2C27 0 35 12 31 28L18 28C16 18 14 10 15 2Z"
        fill={INK}
      />
      <ellipse cx="26" cy="29" rx="9" ry="5" fill={FUR} />
      <path d="M22 27V31M27 27V31" strokeWidth="1.6" />
      {/* Left hind paw */}
      <ellipse cx="-20" cy="29" rx="9" ry="5" fill={FUR} />
      {/* Front paws */}
      <path
        d="M-14 6V29C-14 33-5 33-5 29V12M5 12V29C5 33 14 33 14 29V6"
        fill={FUR}
      />
      <ellipse cx="-9.5" cy="30" rx="6" ry="4.5" fill={FUR} />
      <ellipse cx="9.5" cy="30" rx="6" ry="4.5" fill={FUR} />
    </g>
  );
}

function LoafBody({ x = 100, y = 136 }: { x?: number; y?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="28" rx="58" ry="9" fill={SHADE} stroke="none" opacity="0.7" />
      <MabelTail
        d="M42 18C62 20 68 4 58-10"
        bands={['M53 18L58 14', 'M61 5L62-2']}
      />
      <path
        d="M-50 18C-54-6-32-24 0-24C34-24 54-4 50 18C44 28-44 28-50 18Z"
        fill={FUR}
      />
      {/* Black right hind sock peeking on side with white toes */}
      <path d="M24 2C38 2 45 12 40 22L22 22C20 14 20 6 24 2Z" fill={INK} />
      <ellipse cx="26" cy="22" rx="7" ry="4" fill={FUR} />
      {/* Tucked front paws */}
      <ellipse cx="-16" cy="21" rx="9" ry="5" fill={FUR} />
      <ellipse cx="2" cy="21" rx="9" ry="5" fill={FUR} />
    </g>
  );
}

function Heart({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 10C-12 2-14-10-5-11C-2-11 0-8 0-6C0-8 2-11 5-11C14-10 12 2 0 10Z"
      fill={PINK}
      stroke={STROKE}
      strokeWidth="2.2"
    />
  );
}

export function MabelIllustration({
  mood,
  size = 120,
  className,
  label,
}: MabelIllustrationProps) {
  const reactId = useId();
  const clipId = `mabel-clip-${reactId.replace(/:/g, '')}`;
  const titleId = `mabel-title-${reactId.replace(/:/g, '')}`;
  const accessibleLabel = label ?? DEFAULT_LABELS[mood];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 200"
      width={size}
      height={size}
      role="img"
      aria-labelledby={titleId}
      className={className ? `mabel-svg ${className}` : 'mabel-svg'}
    >
      <title id={titleId}>{accessibleLabel}</title>
      <g
        fill="none"
        stroke={STROKE}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {mood === 'happy' && (
          <>
            <SeatedBody x={96} y={134} />
            <MabelHead clipId={clipId} transform="translate(96 84) scale(0.95)" />
          </>
        )}

        {mood === 'loaf' && (
          <>
            <LoafBody x={98} y={138} />
            <MabelHead clipId={clipId} transform="translate(90 92) scale(0.92)" />
          </>
        )}

        {mood === 'peeking' && (
          <>
            <MabelTail
              d="M142 124C158 112 162 92 156 76"
              bands={['M152 114L156 108', 'M158 96L158 88']}
            />
            <MabelHead clipId={clipId} transform="translate(100 102) scale(1.06)" />
            <rect
              x="22"
              y="132"
              width="156"
              height="34"
              rx="10"
              fill={SAGE_SOFT}
            />
            <ellipse cx="64" cy="133" rx="11" ry="7" fill={FUR} />
            <ellipse cx="136" cy="133" rx="11" ry="7" fill={FUR} />
          </>
        )}

        {mood === 'celebrating' && (
          <>
            {/* Confetti accents */}
            <circle cx="34" cy="48" r="5" fill={PINK} stroke="none" />
            <circle cx="166" cy="54" r="5.5" fill={OLIVE} stroke="none" />
            <path d="M52 28L58 40M146 26L140 38M28 96L40 90M172 94L160 88" stroke={SAGE} strokeWidth="3.5" />
            <path d="M168 122L174 130L166 134Z" fill={PINK} stroke="none" />
            <path d="M28 134L36 128L38 138Z" fill={OLIVE} stroke="none" />
            <SeatedBody x={98} y={138} />
            {/* Joyful raised paws */}
            <path d="M68 118C54 106 50 92 56 84" stroke={STROKE} strokeWidth="14" />
            <path d="M68 118C54 106 50 92 56 84" stroke={FUR} strokeWidth="9" />
            <path d="M128 118C142 106 146 92 140 84" stroke={STROKE} strokeWidth="14" />
            <path d="M128 118C142 106 146 92 140 84" stroke={FUR} strokeWidth="9" />
            <MabelHead
              clipId={clipId}
              transform="translate(98 86) scale(0.95)"
              eyeVariant="happy"
              smileOpen
            />
          </>
        )}

        {mood === 'groceries' && (
          <>
            <SeatedBody x={80} y={134} />
            <MabelHead clipId={clipId} transform="translate(80 86) scale(0.88)" />
            {/* Canvas grocery tote bag */}
            <path d="M134 108C134 86 156 86 156 108" stroke={SAGE} strokeWidth="4" />
            <path d="M138 106L134 82" stroke="#D9A86C" strokeWidth="8" />
            <circle cx="156" cy="96" r="8" fill={OLIVE} />
            <path d="M150 96Q156 82 165 90" fill={SAGE} stroke="none" />
            <path
              d="M122 108H168L164 166C164 170 160 172 156 172H134C130 172 126 170 126 166Z"
              fill={SAGE_SOFT}
            />
            <path d="M134 134H156" stroke={SAGE} strokeWidth="2.5" />
          </>
        )}

        {mood === 'popcorn' && (
          <>
            <MabelHead clipId={clipId} transform="translate(96 86) scale(0.96)" />
            {/* Fluffy popcorn cloud */}
            <g fill="#FFF7DF">
              <circle cx="72" cy="116" r="10" />
              <circle cx="88" cy="111" r="11" />
              <circle cx="104" cy="112" r="10" />
              <circle cx="120" cy="116" r="9.5" />
              <circle cx="132" cy="122" r="8" />
            </g>
            {/* Striped popcorn bucket */}
            <path d="M62 120H138L128 176H72Z" fill={FUR} />
            <path d="M77 120L83 176H93L89 120Z" fill={PINK} stroke="none" />
            <path d="M107 120L105 176H115L120 120Z" fill={PINK} stroke="none" />
            <path d="M62 120H138L128 176H72Z" />
          </>
        )}

        {mood === 'sleepy' && (
          <>
            {/* Cozy cushion */}
            <ellipse cx="100" cy="154" rx="76" ry="22" fill={SAGE_SOFT} />
            <LoafBody x={98} y={136} />
            <MabelHead
              clipId={clipId}
              transform="translate(90 94) rotate(-6) scale(0.9)"
              eyeVariant="sleepy"
            />
            {/* Soft Zzz */}
            <path d="M142 62H154L142 74H154" stroke={SAGE} strokeWidth="3" />
            <path d="M160 40H170L160 50H170" stroke={SAGE} strokeWidth="2.5" />
          </>
        )}

        {mood === 'offline' && (
          <>
            {/* Calm dashed cloud badge */}
            <path
              d="M126 52C126 42 136 36 146 39C152 30 168 32 170 43C179 44 182 56 174 62H132C125 62 122 56 126 52Z"
              fill={SAGE_SOFT}
              strokeDasharray="5 4"
            />
            <circle cx="144" cy="52" r="2.2" fill={SAGE} stroke="none" />
            <circle cx="154" cy="52" r="2.2" fill={SAGE} stroke="none" />
            <circle cx="164" cy="52" r="2.2" fill={SAGE} stroke="none" />
            <SeatedBody x={86} y={134} />
            <MabelHead
              clipId={clipId}
              transform="translate(86 86) rotate(8) scale(0.92)"
            />
          </>
        )}

        {mood === 'nudge-home' && (
          <>
            {/* Cozy little house */}
            <path d="M132 104L154 84L176 104" fill={SAGE_SOFT} />
            <rect x="137" y="104" width="34" height="28" rx="3" fill={FUR} />
            <rect x="149" y="114" width="10" height="18" rx="2" fill={PINK} />
            {/* Motion puffs */}
            <path d="M24 140H40M18 152H36" stroke={SAGE} strokeWidth="3" />
            <SeatedBody x={86} y={134} />
            <MabelHead
              clipId={clipId}
              transform="translate(88 86) rotate(4) scale(0.92)"
              eyeVariant="happy"
            />
          </>
        )}

        {mood === 'nudge-store' && (
          <>
            <SeatedBody x={80} y={134} />
            <MabelHead clipId={clipId} transform="translate(80 86) scale(0.88)" />
            {/* Mini shopping basket */}
            <path d="M130 124L144 104L160 124" stroke={SAGE} strokeWidth="3.5" />
            <path d="M122 124H170L164 162H128Z" fill={SAGE_SOFT} />
            <path d="M136 134V152M146 134V152M156 134V152" stroke={SAGE} strokeWidth="2.5" />
            <path d="M158 76L161 84L169 87L161 90L158 98L155 90L147 87L155 84Z" fill={OLIVE} stroke="none" />
          </>
        )}

        {mood === 'nudge-lap' && (
          <>
            {/* Soft blanket */}
            <path
              d="M24 152C44 134 148 134 176 152L172 174C138 180 62 180 28 174Z"
              fill={PINK}
              opacity="0.45"
              stroke="none"
            />
            <LoafBody x={88} y={136} />
            <MabelHead
              clipId={clipId}
              transform="translate(82 94) scale(0.9)"
              eyeVariant="sleepy"
            />
            {/* Tiny water glass */}
            <path d="M148 92H172L168 128H152Z" fill={FUR} />
            <path d="M150 106H170L168 126H152Z" fill={SAGE_SOFT} stroke="none" />
            <path d="M160 72C160 72 167 80 167 84C167 88 164 90 160 90C156 90 153 88 153 84C153 80 160 72 160 72Z" fill={SAGE_SOFT} />
          </>
        )}

        {mood === 'nudge-love' && (
          <>
            <Heart x={42} y={62} s={0.95} />
            <Heart x={158} y={56} s={1.1} />
            <Heart x={144} y={92} s={0.65} />
            <SeatedBody x={96} y={134} />
            <MabelHead
              clipId={clipId}
              transform="translate(96 86) scale(0.95)"
              eyeVariant="happy"
            />
          </>
        )}

        {mood === 'nudge-dinner' && (
          <>
            <SeatedBody x={80} y={134} />
            <MabelHead clipId={clipId} transform="translate(80 86) scale(0.88)" />
            {/* Warm dinner bowl with steam */}
            <path d="M138 118C136 112 142 108 140 102" stroke={SAGE} strokeWidth="2.5" />
            <path d="M154 118C152 112 158 108 156 102" stroke={SAGE} strokeWidth="2.5" />
            <path d="M122 134H172C170 158 158 168 147 168C136 168 124 158 122 134Z" fill={SAGE_SOFT} />
            <ellipse cx="147" cy="134" rx="25" ry="6" fill={FUR} />
            <circle cx="142" cy="133" r="3" fill={OLIVE} stroke="none" />
            <circle cx="152" cy="134" r="3" fill={PINK} stroke="none" />
          </>
        )}
      </g>
    </svg>
  );
}
