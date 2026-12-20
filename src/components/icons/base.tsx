import type { ComponentType, SVGProps } from 'react';

export interface MabsIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number;
}

export type MabsIcon = ComponentType<MabsIconProps>;
export type LucideIcon = MabsIcon;

export const ICON_PALETTE = {
  blush: '#F2A7B5',
  blushDeep: '#DC7A8F',
  blushSoft: '#FCE5EA',
  sage: '#7EA896',
  sageSoft: '#CBDCD7',
  olive: '#A8B44A',
  gold: '#F4CE6A',
  goldWarm: '#E5B24A',
  wood: '#B68055',
  woodLight: '#E6C9A2',
  cream: '#FFF6E8',
  lavender: '#B8A9D9',
  sky: '#B7D8E8',
} as const;

export function HandDrawnSvg({
  size = 24,
  strokeWidth = 1.75,
  className,
  children,
  ...props
}: MabsIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}
