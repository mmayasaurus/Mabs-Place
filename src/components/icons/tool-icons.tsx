import { HandDrawnSvg, ICON_PALETTE as C, type MabsIconProps } from './base';

export function Wrench(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cozy storybook red-blush toolbox with handle */}
      <path d="M8.6 8.2V5.8C8.6 4.7 9.5 4 10.6 4H13.4C14.5 4 15.4 4.7 15.4 5.8V8.2" strokeWidth="2.1" />
      <rect x="3.2" y="8.2" width="17.6" height="12" rx="3" fill={C.blush} />
      <path d="M3.2 12.6H20.8" />
      <rect x="10.2" y="10.8" width="3.6" height="3.6" rx="0.9" fill={C.gold} />
      <circle cx="6.6" cy="16.4" r="0.9" fill={C.cream} stroke="none" />
      <circle cx="17.4" cy="16.4" r="0.9" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Calculator(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect x="4.4" y="3" width="15.2" height="18" rx="3.2" fill={C.cream} />
      <rect x="6.8" y="5.4" width="10.4" height="4.4" rx="1.2" fill={C.sageSoft} />
      <circle cx="8.2" cy="12.9" r="1.2" fill={C.blush} stroke="none" />
      <circle cx="12" cy="12.9" r="1.2" fill={C.gold} stroke="none" />
      <circle cx="15.8" cy="12.9" r="1.2" fill={C.sage} stroke="none" />
      <circle cx="8.2" cy="16.9" r="1.2" fill={C.lavender} stroke="none" />
      <circle cx="12" cy="16.9" r="1.2" fill={C.blushSoft} stroke="none" />
      <rect x="14.5" y="15.7" width="2.6" height="2.6" rx="0.8" fill={C.goldWarm} stroke="none" />
    </HandDrawnSvg>
  );
}

export function CloudSun(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Golden sun peeking behind fluffy cream cloud */}
      <circle cx="15.2" cy="8.2" r="4" fill={C.gold} />
      <path d="M15.2 2.4V3.5" stroke={C.goldWarm} />
      <path d="M20.2 8.2H21.2" stroke={C.goldWarm} />
      <path d="M18.9 4.3L19.7 3.5" stroke={C.goldWarm} />
      <path
        d="M6.4 18.8H16.8C18.8 18.8 20.2 17.5 20.2 15.6C20.2 13.8 18.8 12.6 17.1 12.5C16.7 9.6 14.3 7.8 11.4 7.8C8.6 7.8 6.4 9.7 6 12.4C4.2 12.7 3 14.1 3 15.8C3 17.6 4.5 18.8 6.4 18.8Z"
        fill={C.cream}
      />
      <path d="M7.6 14.8C8.4 13.8 9.6 13.4 10.8 13.6" stroke={C.sky} strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function BookHeart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.6 5.6C4.6 4.3 5.7 3.4 7 3.4H18.4C19.3 3.4 19.9 4 19.9 4.9V17.4H7C5.7 17.4 4.6 18.1 4.6 19.2V5.6Z"
        fill={C.blush}
      />
      <path
        d="M4.6 18.8C4.6 17.6 5.7 16.8 7 16.8H19.8V20.6H7C5.7 20.6 4.6 19.9 4.6 18.8Z"
        fill={C.cream}
      />
      <path
        d="M12.6 12.8C11.1 11.6 9.5 10.2 9.5 8.6C9.5 7.6 10.3 7 11.2 7C11.8 7 12.3 7.3 12.6 7.8C12.9 7.3 13.4 7 14 7C14.9 7 15.7 7.6 15.7 8.6C15.7 10.2 14.1 11.6 12.6 12.8Z"
        fill={C.cream}
      />
      <path d="M7.4 3.4V16.8" strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function FolderHeart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M3.2 6.8C3.2 5.4 4.2 4.5 5.6 4.5H9.6L11.4 6.6H18.6C19.9 6.6 20.8 7.6 20.8 8.9V17.8C20.8 19.2 19.8 20.2 18.4 20.2H5.6C4.2 20.2 3.2 19.2 3.2 17.8V6.8Z"
        fill={C.woodLight}
      />
      <path
        d="M12 16.8C10.3 15.4 8.5 13.9 8.5 12C8.5 10.8 9.4 10 10.5 10C11.2 10 11.7 10.4 12 11C12.3 10.4 12.8 10 13.5 10C14.6 10 15.5 10.8 15.5 12C15.5 13.9 13.7 15.4 12 16.8Z"
        fill={C.blush}
      />
    </HandDrawnSvg>
  );
}

export function KeyRound(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <circle cx="8.2" cy="11.2" r="4.8" fill={C.gold} />
      <circle cx="7.4" cy="10.4" r="1.5" fill={C.cream} />
      <path d="M12.4 13.4L20.4 18.2L19.1 20.1L16.8 18.7L15.8 20.3L13.7 19L14.7 17.4L11.4 15.4" fill={C.goldWarm} />
      <path d="M13 13.8L20 18" />
    </HandDrawnSvg>
  );
}

export function Timer(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M9.6 3H14.4" strokeWidth="2.1" />
      <path d="M12 3V5.4" strokeWidth="2" />
      <path d="M18 6.4L19.6 4.8" strokeWidth="2" />
      <circle cx="12" cy="13.2" r="7.6" fill={C.sageSoft} />
      <circle cx="12" cy="13.2" r="5.6" fill={C.cream} stroke="none" />
      <path d="M12 13.2L15.2 10.2" stroke={C.blushDeep} strokeWidth="2.2" />
      <circle cx="12" cy="13.2" r="1.2" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Copy(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect x="3.4" y="3.4" width="11.6" height="13.4" rx="2.4" fill={C.sageSoft} />
      <rect x="8.8" y="7.2" width="11.8" height="13.4" rx="2.4" fill={C.cream} />
      <path d="M11.6 11.4H17.6" stroke={C.sage} strokeWidth="1.5" />
      <path d="M11.6 15H16.2" stroke={C.blush} strokeWidth="1.5" />
    </HandDrawnSvg>
  );
}

export function Pause(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect x="5.4" y="4.2" width="4.8" height="15.6" rx="2" fill={C.gold} />
      <rect x="13.8" y="4.2" width="4.8" height="15.6" rx="2" fill={C.blush} />
    </HandDrawnSvg>
  );
}

export function RotateCcw(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.6 12C4.6 16.1 7.9 19.4 12 19.4C16.1 19.4 19.4 16.1 19.4 12C19.4 7.9 16.1 4.6 12 4.6C9.5 4.6 7.3 5.8 6 7.6"
        stroke={C.sage}
        strokeWidth="2.5"
      />
      <path d="M4.2 4.6L5.6 8.2L9.4 7.4" />
      <path d="M15.8 18.4C17.8 18.7 18.8 20.1 17.3 20.8C15.9 21.4 14.8 20 15.8 18.4Z" fill={C.olive} strokeWidth="1.2" />
    </HandDrawnSvg>
  );
}

export function Navigation(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M3.4 11.4L20.4 3.6L12.6 20.6L10.6 13.4L3.4 11.4Z"
        fill={C.blush}
      />
      <path d="M10.6 13.4L20.4 3.6L12.6 20.6L10.6 13.4Z" fill={C.cream} stroke="none" />
      <path
        d="M3.4 11.4L20.4 3.6L12.6 20.6L10.6 13.4L3.4 11.4Z"
        fill="none"
      />
    </HandDrawnSvg>
  );
}

export function ChefHat(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cozy puffy storybook chef hat with sage ribbon */}
      <path
        d="M6.4 13.8C4.4 13.5 3.1 11.9 3.4 9.9C3.7 8.1 5.2 6.8 7 6.9C7.8 4.6 9.8 3.2 12 3.2C14.2 3.2 16.2 4.6 17 6.9C18.8 6.8 20.3 8.1 20.6 9.9C20.9 11.9 19.6 13.5 17.6 13.8V19.6C17.6 20.3 17 20.8 16.3 20.8H7.7C7 20.8 6.4 20.3 6.4 19.6V13.8Z"
        fill={C.cream}
      />
      <rect x="6.4" y="15.8" width="11.2" height="3.2" rx="0.8" fill={C.sageSoft} stroke="none" />
      <path d="M6.4 15.8H17.6" stroke={C.sage} strokeWidth="1.5" />
      <path d="M6.4 18.8H17.6" stroke={C.sage} strokeWidth="1.5" />
      <path d="M9.6 10.6V13.2M12 9.8V13.2M14.4 10.6V13.2" stroke={C.blush} strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function Store(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cozy striped market storefront awning */}
      <rect x="4" y="10.4" width="16" height="9.8" rx="2" fill={C.cream} />
      <rect x="9.6" y="14" width="4.8" height="6.2" rx="1" fill={C.woodLight} />
      <path d="M3 9.4L4.8 4.2H19.2L21 9.4C21 10.9 19.7 12 18.2 12C17 12 16 11.3 15.6 10.3C15.1 11.3 14.1 12 12.9 12C11.7 12 10.7 11.3 10.2 10.3C9.8 11.3 8.8 12 7.6 12C6.1 12 4.8 10.9 4.8 9.4H3Z" fill={C.blush} />
      <path d="M9 4.2L8.4 9.6M15 4.2L15.6 9.6" stroke={C.cream} strokeWidth="2.2" />
      <path d="M3 9.4L4.8 4.2H19.2L21 9.4" fill="none" />
      <circle cx="13.2" cy="17.2" r="0.6" fill={C.goldWarm} stroke="none" />
    </HandDrawnSvg>
  );
}
