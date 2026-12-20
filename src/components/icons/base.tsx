import type { ComponentType, SVGProps } from 'react';

export interface MabsIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number;
}

export type MabsIcon = ComponentType<MabsIconProps>;
export type LucideIcon = MabsIcon;

export function HandDrawnSvg({
  size = 24,
  strokeWidth = 1.85,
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
