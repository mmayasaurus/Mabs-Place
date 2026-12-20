import { ICON_PALETTE as C } from '@/components/icons/base';
import type { WeatherArtKind } from '@/lib/tools/weather';

export interface WeatherArtProps {
  kind: WeatherArtKind;
  size?: number;
  className?: string;
}

export function WeatherArt({ kind, size = 120, className }: WeatherArtProps) {
  const classes = ['weather-art', className].filter(Boolean).join(' ');
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 96"
      width={size}
      height={Math.round(size * 0.8)}
      fill="none"
      stroke="#3A3540"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={classes}
    >
      {kind === 'sunny' && (
        <g>
          {/* Storybook smiling golden sun */}
          <path d="M60 12V20" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M60 76V84" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M24 48H32" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M88 48H96" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M35 23L41 29" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M79 67L85 73" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M85 23L79 29" stroke={C.goldWarm} strokeWidth="4" />
          <path d="M41 67L35 73" stroke={C.goldWarm} strokeWidth="4" />
          <circle cx="60" cy="48" r="22" fill={C.gold} />
          <circle cx="51" cy="51" r="3.4" fill={C.blush} stroke="none" />
          <circle cx="69" cy="51" r="3.4" fill={C.blush} stroke="none" />
          <circle cx="53" cy="45" r="2.2" fill="#3A3540" stroke="none" />
          <circle cx="67" cy="45" r="2.2" fill="#3A3540" stroke="none" />
          <path d="M55 53Q60 58 65 53" strokeWidth="2.2" />
        </g>
      )}

      {kind === 'partly-cloudy' && (
        <g>
          <path d="M76 12V19" stroke={C.goldWarm} strokeWidth="3.5" />
          <path d="M97 33H104" stroke={C.goldWarm} strokeWidth="3.5" />
          <path d="M92 17L87 22" stroke={C.goldWarm} strokeWidth="3.5" />
          <circle cx="76" cy="34" r="16" fill={C.gold} />
          <path
            d="M32 76H80C90 76 96 70 96 61C96 52 89 46 80 46C77 32 65 24 52 25C39 26 29 36 27 48C19 50 14 56 14 63C14 71 22 76 32 76Z"
            fill={C.cream}
          />
          <circle cx="44" cy="57" r="2.2" fill="#3A3540" stroke="none" />
          <circle cx="60" cy="57" r="2.2" fill="#3A3540" stroke="none" />
          <circle cx="40" cy="61" r="2.8" fill={C.blush} stroke="none" />
          <circle cx="64" cy="61" r="2.8" fill={C.blush} stroke="none" />
          <path d="M49 61Q52 64 55 61" strokeWidth="2" />
        </g>
      )}

      {kind === 'cloudy' && (
        <g>
          <path
            d="M52 58H92C100 58 106 53 106 46C106 39 100 34 93 34C91 23 82 17 72 17C61 17 52 25 51 35C44 37 39 42 39 48C39 54 45 58 52 58Z"
            fill={C.sageSoft}
          />
          <path
            d="M28 76H74C84 76 90 70 90 61C90 52 83 46 74 46C71 33 60 26 48 27C36 28 26 37 24 49C16 51 12 56 12 63C12 71 19 76 28 76Z"
            fill={C.cream}
          />
        </g>
      )}

      {kind === 'rain' && (
        <g>
          <path
            d="M28 58H88C98 58 104 52 104 43C104 34 97 28 88 28C85 15 74 8 61 9C48 10 38 19 36 31C28 33 22 38 22 45C22 53 24 58 28 58Z"
            fill={C.sky}
          />
          <path d="M40 67L35 79" stroke={C.sage} strokeWidth="3.5" />
          <path d="M58 67L53 81" stroke={C.blush} strokeWidth="3.5" />
          <path d="M76 67L71 79" stroke={C.sage} strokeWidth="3.5" />
          <circle cx="35" cy="79" r="2.2" fill={C.sky} stroke="none" />
          <circle cx="53" cy="81" r="2.2" fill={C.sky} stroke="none" />
          <circle cx="71" cy="79" r="2.2" fill={C.sky} stroke="none" />
        </g>
      )}

      {kind === 'storm' && (
        <g>
          <path
            d="M28 56H88C98 56 104 50 104 41C104 32 97 26 88 26C85 14 74 7 61 8C48 9 38 18 36 30C28 32 22 37 22 44C22 51 24 56 28 56Z"
            fill={C.lavender}
          />
          <path d="M62 48L50 67H61L55 86L76 61H63L71 48H62Z" fill={C.gold} />
          <path d="M36 66L32 76" stroke={C.sky} strokeWidth="3.2" />
          <path d="M84 66L80 76" stroke={C.sky} strokeWidth="3.2" />
        </g>
      )}

      {kind === 'snow' && (
        <g>
          <path
            d="M28 58H88C98 58 104 52 104 43C104 34 97 28 88 28C85 15 74 8 61 9C48 10 38 19 36 31C28 33 22 38 22 45C22 53 24 58 28 58Z"
            fill={C.cream}
          />
          <g stroke={C.sky} strokeWidth="2.8">
            <path d="M40 68V78M35 73H45" />
            <path d="M60 72V82M55 77H65" />
            <path d="M80 68V78M75 73H85" />
          </g>
          <circle cx="40" cy="73" r="2.2" fill={C.cream} stroke="none" />
          <circle cx="60" cy="77" r="2.2" fill={C.cream} stroke="none" />
          <circle cx="80" cy="73" r="2.2" fill={C.cream} stroke="none" />
        </g>
      )}

      {kind === 'fog' && (
        <g>
          <path
            d="M30 48H86C94 48 100 42 100 35C100 28 94 22 87 22C84 12 75 7 64 7C52 7 42 14 40 24C32 26 26 31 26 38C26 44 27 48 30 48Z"
            fill={C.sageSoft}
          />
          <path d="M22 60C36 55 52 65 68 60C80 56 90 58 98 61" stroke={C.sage} strokeWidth="4" />
          <path d="M18 73C34 68 50 78 66 73C78 69 92 71 102 74" stroke={C.lavender} strokeWidth="4" />
        </g>
      )}

      {kind === 'clear-night' && (
        <g>
          <path
            d="M68 18C54 20 43 32 43 47C43 63 56 76 72 76C79 76 85 74 90 70C85 81 74 88 61 88C41 88 25 72 25 52C25 33 41 17 60 17C63 17 66 17 68 18Z"
            fill={C.gold}
          />
          <path d="M84 20L87 27L94 30L87 33L84 40L81 33L74 30L81 27L84 20Z" fill={C.blushSoft} />
          <circle cx="96" cy="48" r="3" fill={C.cream} />
          <circle cx="24" cy="24" r="2.6" fill={C.cream} />
        </g>
      )}

      {kind === 'cloudy-night' && (
        <g>
          <path
            d="M78 14C69 16 62 24 62 34C62 45 71 54 82 54C87 54 91 52 95 49C91 57 83 62 74 62C60 62 49 51 49 37C49 23 60 12 74 12C75 12 77 13 78 14Z"
            fill={C.gold}
          />
          <path
            d="M26 76H76C86 76 92 70 92 61C92 52 85 46 76 46C73 33 62 26 50 27C38 28 28 37 26 49C18 51 14 56 14 63C14 71 19 76 26 76Z"
            fill={C.lavender}
          />
          <circle cx="32" cy="22" r="2.6" fill={C.gold} />
        </g>
      )}
    </svg>
  );
}
