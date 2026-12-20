import { HandDrawnSvg, ICON_PALETTE as C, type MabsIconProps } from './base';

export function ArrowDown(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M10.4 4.2C10.3 7.8 10.2 10.8 10.2 13.2L6.6 12.8C8.4 15.8 10.3 18.2 12 20.1C13.8 18.1 15.7 15.7 17.5 12.8L13.8 13.2C13.8 10.8 13.7 7.8 13.5 4.2C12.5 3.9 11.4 3.9 10.4 4.2Z"
        fill={C.sageSoft}
      />
      <path d="M12 6.8V16.6" stroke={C.sage} strokeWidth="1.4" />
      <circle cx="12" cy="17.2" r="0.9" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function ArrowRight(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.1 10.4C7.7 10.3 10.8 10.2 13.2 10.2L12.8 6.6C15.8 8.4 18.2 10.3 20.1 12C18.1 13.8 15.7 15.7 12.8 17.5L13.2 13.8C10.8 13.8 7.7 13.7 4.1 13.5C3.8 12.5 3.8 11.4 4.1 10.4Z"
        fill={C.gold}
      />
      <path d="M6.8 12H16.6" stroke={C.wood} strokeWidth="1.2" />
      <circle cx="16.9" cy="12" r="0.8" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function ArrowUp(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M10.4 19.8C10.3 16.2 10.2 13.2 10.2 10.8L6.6 11.2C8.4 8.2 10.3 5.8 12 3.9C13.8 5.9 15.7 8.3 17.5 11.2L13.8 10.8C13.8 13.2 13.7 16.2 13.5 19.8C12.5 20.1 11.4 20.1 10.4 19.8Z"
        fill={C.blushSoft}
      />
      <path d="M12 17.2V7.4" stroke={C.blushDeep} strokeWidth="1.4" />
      <circle cx="12" cy="6.8" r="0.9" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function ArrowUpDown(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M6.4 19.2C6.4 15.5 6.3 12.1 6.3 9.7L3.8 10C5.1 7.6 6.4 5.6 7.8 4.1C9.2 5.6 10.5 7.6 11.7 10L9.2 9.7C9.2 12.1 9.1 15.5 9.1 19.2Z"
        fill={C.sageSoft}
      />
      <path
        d="M14.9 4.8C14.9 8.5 14.8 11.9 14.8 14.3L12.3 14C13.5 16.4 14.8 18.4 16.2 19.9C17.6 18.4 18.9 16.4 20.2 14L17.7 14.3C17.7 11.9 17.6 8.5 17.6 4.8Z"
        fill={C.blush}
      />
    </HandDrawnSvg>
  );
}

export function CalendarDays(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.2 8.8H19.8V18.2C19.8 19.7 18.8 20.6 17.3 20.6H6.7C5.2 20.6 4.2 19.7 4.2 18.2V8.8Z"
        fill={C.cream}
      />
      <path
        d="M4.2 8.8C4.2 6.8 5.2 5.4 7 5.4H17C18.8 5.4 19.8 6.8 19.8 8.8V10.1H4.2V8.8Z"
        fill={C.blush}
      />
      <path d="M8.1 3.3V6.8" stroke={C.goldWarm} strokeWidth="2.1" />
      <path d="M15.9 3.3V6.8" stroke={C.goldWarm} strokeWidth="2.1" />
      <path d="M8.1 3.3V6.8" strokeWidth="1.2" />
      <path d="M15.9 3.3V6.8" strokeWidth="1.2" />
      <circle cx="8.2" cy="13.5" r="1.2" fill={C.sage} stroke="none" />
      <circle cx="12" cy="13.5" r="1.2" fill={C.gold} stroke="none" />
      <circle cx="15.8" cy="13.5" r="1.2" fill={C.lavender} stroke="none" />
      <circle cx="8.2" cy="17.2" r="1.2" fill={C.olive} stroke="none" />
      <path
        d="M12 18.3C11.1 17.6 10.2 16.9 10.2 16C10.2 15.4 10.7 15 11.2 15C11.6 15 11.9 15.2 12 15.5C12.1 15.2 12.4 15 12.8 15C13.3 15 13.8 15.4 13.8 16C13.8 16.9 12.9 17.6 12 18.3Z"
        fill={C.blushDeep}
        stroke="none"
      />
      <circle cx="15.8" cy="17.2" r="1.2" fill={C.sky} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Check(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.2 12.8C5.9 14.6 7.8 16.6 9.5 18.7C12.6 14.1 16.1 9.8 19.8 5.9"
        stroke={C.sage}
        strokeWidth="4.6"
      />
      <path d="M4.2 12.8C5.9 14.6 7.8 16.6 9.5 18.7C12.6 14.1 16.1 9.8 19.8 5.9" />
      <circle cx="18.2" cy="4.4" r="1.2" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function CheckCheck(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M2.6 12.9C4.1 14.4 5.5 16 6.9 17.7C9.5 13.6 12.3 9.9 15.2 6.4"
        stroke={C.blush}
        strokeWidth="4"
      />
      <path
        d="M9.1 15.3C9.9 16.2 10.6 17 11.4 17.8C14.1 13.6 17.2 9.9 20.6 6.4"
        stroke={C.sage}
        strokeWidth="4"
      />
      <path d="M2.6 12.9C4.1 14.4 5.5 16 6.9 17.7C9.5 13.6 12.3 9.9 15.2 6.4" />
      <path d="M9.1 15.3C9.9 16.2 10.6 17 11.4 17.8C14.1 13.6 17.2 9.9 20.6 6.4" />
    </HandDrawnSvg>
  );
}

export function CheckSquare(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5.4 3.6H18.4C19.8 3.6 20.5 4.4 20.5 5.8V14.8L14.8 20.5H5.8C4.4 20.5 3.6 19.7 3.6 18.3V5.8C3.6 4.4 4.3 3.6 5.4 3.6Z"
        fill={C.cream}
      />
      <path d="M14.8 20.5V16.4C14.8 15.4 15.4 14.8 16.4 14.8H20.5L14.8 20.5Z" fill={C.blushSoft} />
      <path
        d="M7.5 11.8C8.8 13.1 10 14.5 11 15.8C13.1 12.8 15.2 10.1 17.2 7.8"
        stroke={C.sage}
        strokeWidth="3.2"
      />
      <path d="M7.5 11.8C8.8 13.1 10 14.5 11 15.8C13.1 12.8 15.2 10.1 17.2 7.8" />
    </HandDrawnSvg>
  );
}

export function ChevronDown(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5.8 8.8C7.9 10.9 10 12.9 12 14.8C14 12.9 16.1 10.9 18.2 8.8C18.9 9.5 18.9 10.6 18.1 11.3C16.1 13.3 14 15.2 12 17.1C10 15.2 7.9 13.3 5.9 11.3C5.1 10.6 5.1 9.5 5.8 8.8Z"
        fill={C.sageSoft}
      />
      <circle cx="12" cy="7.4" r="1" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function ChevronLeft(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M15.2 5.8C13.1 7.9 11.1 10 9.2 12C11.1 14 13.1 16.1 15.2 18.2C14.5 18.9 13.4 18.9 12.7 18.1C10.7 16.1 8.8 14 6.9 12C8.8 10 10.7 7.9 12.7 5.9C13.4 5.1 14.5 5.1 15.2 5.8Z"
        fill={C.blushSoft}
      />
      <circle cx="16.6" cy="12" r="1" fill={C.blush} stroke="none" />
    </HandDrawnSvg>
  );
}

export function ChevronRight(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M8.8 5.8C10.9 7.9 12.9 10 14.8 12C12.9 14 10.9 16.1 8.8 18.2C9.5 18.9 10.6 18.9 11.3 18.1C13.3 16.1 15.2 14 17.1 12C15.2 10 13.3 7.9 11.3 5.9C10.6 5.1 9.5 5.1 8.8 5.8Z"
        fill={C.blushSoft}
      />
      <circle cx="7.4" cy="12" r="1" fill={C.blush} stroke="none" />
    </HandDrawnSvg>
  );
}

export function ChevronUp(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5.8 15.2C7.9 13.1 10 11.1 12 9.2C14 11.1 16.1 13.1 18.2 15.2C18.9 14.5 18.9 13.4 18.1 12.7C16.1 10.7 14 8.8 12 6.9C10 8.8 7.9 10.7 5.9 12.7C5.1 13.4 5.1 14.5 5.8 15.2Z"
        fill={C.sageSoft}
      />
      <circle cx="12" cy="16.6" r="1" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function CloudOff(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M6.8 18.2H17.6C19.6 18.1 20.9 16.7 20.9 14.8C20.9 13 19.6 11.7 17.8 11.5C17.5 8.1 15.1 5.9 11.9 5.9C9 5.9 6.6 7.8 6.1 10.7C4.2 11.1 3.1 12.5 3.1 14.4C3.1 16.6 4.6 18.2 6.8 18.2Z"
        fill={C.sky}
      />
      <path d="M9.6 9.5C10.5 8.1 12.1 7.6 13.5 8.1" stroke={C.cream} strokeWidth="1.3" />
      <path d="M3.2 3.3C9.1 9.1 15 14.9 20.8 20.7" stroke={C.blushDeep} strokeWidth="3.2" />
      <path d="M3.2 3.3C9.1 9.1 15 14.9 20.8 20.7" />
    </HandDrawnSvg>
  );
}

export function Home(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Puffing chimney & tiny smoke curl */}
      <path d="M15.4 6.2V3.8H17.9V8.5" fill={C.woodLight} />
      <path d="M16.9 2.4C17.7 1.7 18.7 2.1 19 2.8" stroke={C.lavender} strokeWidth="1.3" />
      {/* Cream cottage walls */}
      <path
        d="M5.1 10.8L12 4.6L18.9 10.8V18.8C18.9 19.8 18.2 20.5 17.2 20.5H6.8C5.8 20.5 5.1 19.8 5.1 18.8V10.8Z"
        fill={C.cream}
      />
      {/* Blush scalloped cottage roof */}
      <path
        d="M2.9 11.9L11.2 4.5C11.7 4.1 12.3 4.1 12.8 4.5L21.1 11.9C20.2 12.8 18.6 12.6 17.6 11.6L12 6.8L6.4 11.6C5.4 12.6 3.8 12.8 2.9 11.9Z"
        fill={C.blush}
      />
      {/* Arched wooden front door */}
      <path
        d="M9.7 20.5V15.4C9.7 13.8 10.7 12.9 12 12.9C13.3 12.9 14.3 13.8 14.3 15.4V20.5H9.7Z"
        fill={C.wood}
      />
      <circle cx="13.1" cy="17" r="0.6" fill={C.gold} stroke="none" />
      {/* Cozy sage garden bush */}
      <path
        d="M3.2 20.4C2.8 18.7 3.8 17.4 5.2 17.6C5.7 16.5 7.4 16.6 7.8 17.9C8.8 18 9.2 19.3 8.5 20.4H3.2Z"
        fill={C.sage}
      />
    </HandDrawnSvg>
  );
}

export function LayoutGrid(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.8 3.6H9.3C10.1 3.6 10.6 4.2 10.5 5L10.3 9.4C10.2 10.1 9.7 10.6 8.9 10.6H4.6C3.8 10.6 3.3 10.1 3.4 9.3L3.6 4.9C3.7 4.1 4.1 3.6 4.8 3.6Z"
        fill={C.sage}
      />
      <path
        d="M14.7 3.5H19.4C20.2 3.5 20.7 4.1 20.6 4.9L20.4 9.3C20.3 10.1 19.8 10.5 19 10.5H14.5C13.7 10.5 13.3 10 13.4 9.2L13.6 4.8C13.7 4 14 3.5 14.7 3.5Z"
        fill={C.blush}
      />
      <path
        d="M4.9 13.5H9.4C10.2 13.5 10.6 14 10.5 14.8L10.3 19.3C10.2 20.1 9.7 20.5 8.9 20.5H4.5C3.7 20.5 3.3 20 3.4 19.2L3.6 14.7C3.7 14 4.1 13.5 4.9 13.5Z"
        fill={C.gold}
      />
      <path
        d="M14.8 13.4H19.2C20 13.4 20.5 14 20.4 14.8L20.2 19.2C20.1 20 19.6 20.4 18.8 20.4H14.6C13.8 20.4 13.4 19.9 13.5 19.1L13.7 14.7C13.8 13.9 14.1 13.4 14.8 13.4Z"
        fill={C.lavender}
      />
    </HandDrawnSvg>
  );
}

export function ListChecks(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cream notepad page */}
      <path
        d="M5.2 4.8H18.8C19.8 4.8 20.4 5.4 20.4 6.4V18.8C20.4 20.1 19.6 20.8 18.3 20.8H5.7C4.4 20.8 3.6 20.1 3.6 18.8V6.4C3.6 5.4 4.2 4.8 5.2 4.8Z"
        fill={C.cream}
      />
      {/* Wooden clipboard top clip */}
      <rect x="8.2" y="2.8" width="7.6" height="3.6" rx="1.6" fill={C.wood} />
      {/* Colorful checkmarks & handwritten lines */}
      <path d="M6.4 10.2L7.7 11.5L9.8 9" stroke={C.sage} strokeWidth="2.1" />
      <path d="M12.2 10.4H17.3" stroke={C.wood} strokeWidth="1.6" />
      <path d="M6.4 14.3L7.7 15.6L9.8 13.1" stroke={C.blushDeep} strokeWidth="2.1" />
      <path d="M12.2 14.5H17.3" stroke={C.wood} strokeWidth="1.6" />
      <circle cx="7.9" cy="18.1" r="1" fill={C.gold} stroke="none" />
      <path d="M12.2 18.1H16.2" stroke={C.olive} strokeWidth="1.6" />
    </HandDrawnSvg>
  );
}

export function Loader2(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M12 3.5C16.7 3.5 20.5 7.3 20.5 12C20.5 16.7 16.7 20.5 12 20.5C7.9 20.5 4.4 17.5 3.7 13.5"
        stroke={C.sage}
        strokeWidth="2.6"
      />
      <path d="M12 3.5C16.7 3.5 20.5 7.3 20.5 12" />
      <path
        d="M19.8 10.8C21.3 10.4 22.1 11.8 20.9 13.1C19.8 14.1 18.5 13.3 18.6 12.1C18.6 11.4 19.2 11 19.8 10.8Z"
        fill={C.olive}
      />
      <circle cx="11.9" cy="3.5" r="1.5" fill={C.blush} />
    </HandDrawnSvg>
  );
}

export function Lock(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M8.3 10.4C8.2 7.5 8.5 5.6 9.5 4.4C10.2 3.5 11.1 3.1 12 3.1C12.9 3.1 13.8 3.5 14.5 4.4C15.5 5.6 15.8 7.5 15.7 10.4" strokeWidth="2.2" />
      <rect x="4.8" y="10.2" width="14.4" height="10.4" rx="3.4" fill={C.gold} />
      <path
        d="M12 17.6C10.9 16.7 9.7 15.7 9.7 14.6C9.7 13.9 10.3 13.4 10.9 13.4C11.4 13.4 11.8 13.7 12 14.1C12.2 13.7 12.6 13.4 13.1 13.4C13.7 13.4 14.3 13.9 14.3 14.6C14.3 15.7 13.1 16.7 12 17.6Z"
        fill={C.blushDeep}
        stroke="none"
      />
      <circle cx="7.4" cy="12.6" r="0.8" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function LogOut(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M3.8 4.4C3.8 3.8 4.3 3.4 4.9 3.4H11.8C12.4 3.4 12.8 3.8 12.8 4.4V19.6C12.8 20.2 12.4 20.6 11.8 20.6H4.9C4.3 20.6 3.8 20.2 3.8 19.6V4.4Z"
        fill={C.woodLight}
      />
      <circle cx="10.4" cy="12.1" r="0.9" fill={C.gold} stroke="none" />
      <path
        d="M13 10.6H16.9L16.5 8.1C18.2 9.4 19.6 10.7 20.9 12C19.6 13.3 18.2 14.6 16.5 15.9L16.9 13.4H13Z"
        fill={C.blush}
      />
    </HandDrawnSvg>
  );
}

export function MessageCircleHeart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M12.2 3.6C17 3.5 20.7 6.8 20.5 11.4C20.4 15.9 16.8 19.1 12.1 19.1C10.5 19.1 9 18.7 7.6 18L3.7 19.8L4.9 15.8C4 14.5 3.5 13 3.6 11.4C3.6 6.9 7.2 3.7 12.2 3.6Z"
        fill={C.cream}
      />
      <path
        d="M12 15.1C10.1 13.6 8.3 12 8.3 10C8.3 8.8 9.2 8 10.4 8C11.1 8 11.7 8.4 12 9C12.3 8.4 12.9 8 13.6 8C14.8 8 15.7 8.8 15.7 10C15.7 12 13.9 13.6 12 15.1Z"
        fill={C.blush}
      />
      <circle cx="10.2" cy="9.7" r="0.7" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Monitor(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect x="2.9" y="3.8" width="18.2" height="12.6" rx="3" fill={C.sageSoft} />
      <rect x="5" y="5.7" width="14" height="8.6" rx="1.6" fill={C.cream} />
      <path
        d="M12 7.4L12.5 8.8L13.9 9.3L12.5 9.8L12 11.2L11.5 9.8L10.1 9.3L11.5 8.8L12 7.4Z"
        fill={C.gold}
        stroke="none"
      />
      <path d="M10.4 16.4H13.6L14.2 20.1H9.8L10.4 16.4Z" fill={C.wood} />
      <path d="M7.6 20.2H16.4" strokeWidth="2" />
    </HandDrawnSvg>
  );
}

export function Moon(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M15.4 3.5C12.2 4 9.9 6.6 9.9 9.9C9.9 13.5 12.7 16.4 16.4 16.4C17.9 16.4 19.2 15.9 20.3 15.2C19.2 18.4 16.2 20.6 12.5 20.6C7.6 20.6 3.8 16.8 3.8 11.9C3.8 7.1 7.6 3.2 12.5 3.2C13.5 3.2 14.5 3.3 15.4 3.5Z"
        fill={C.gold}
      />
      <path
        d="M17.4 5.2L18 6.8L19.6 7.4L18 8L17.4 9.6L16.8 8L15.2 7.4L16.8 6.8L17.4 5.2Z"
        fill={C.blushSoft}
        strokeWidth="1.2"
      />
    </HandDrawnSvg>
  );
}

export function Pencil(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Golden wooden pencil shaft */}
      <path d="M7.4 12.6L14.8 5.2L18.8 9.2L11.4 16.6L7.4 12.6Z" fill={C.gold} />
      {/* Pink eraser cap */}
      <path d="M14.8 5.2L16.3 3.7C17.1 2.9 18.4 2.9 19.2 3.7L20.3 4.8C21.1 5.6 21.1 6.9 20.3 7.7L18.8 9.2L14.8 5.2Z" fill={C.blush} />
      {/* Sharpened wood tip */}
      <path d="M7.4 12.6L11.4 16.6L4.3 19.7L7.4 12.6Z" fill={C.woodLight} />
      <circle cx="5.1" cy="18.9" r="0.9" fill="currentColor" stroke="none" />
      <path d="M13.6 6.4L17.6 10.4" />
    </HandDrawnSvg>
  );
}

export function Phone(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5.4 4.2C6.4 3.7 7.6 3.9 8.2 4.9L9.8 7.5C10.2 8.2 10 9.1 9.4 9.7L8.2 10.8C9.2 13 10.9 14.7 13.1 15.8L14.3 14.6C14.9 14 15.8 13.8 16.5 14.2L19.1 15.8C20.1 16.4 20.3 17.6 19.8 18.6C18.8 20.4 16.7 20.9 14.6 20.2C9.5 18.4 5.5 14.4 3.8 9.4C3.1 7.3 3.6 5.2 5.4 4.2Z"
        fill={C.sage}
      />
      <circle cx="6.8" cy="7" r="0.9" fill={C.gold} stroke="none" />
      <circle cx="17" cy="17.2" r="0.9" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function PhoneCall(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5.1 4.6C6 4.1 7.1 4.3 7.7 5.2L9.1 7.6C9.5 8.2 9.3 9.1 8.8 9.6L7.7 10.6C8.7 12.7 10.3 14.3 12.4 15.3L13.5 14.2C14.1 13.6 14.9 13.5 15.6 13.9L17.9 15.3C18.8 15.9 19 17 18.5 17.9C17.6 19.6 15.7 20.1 13.8 19.4C9.1 17.7 5.3 13.9 3.7 9.3C3 7.4 3.5 5.5 5.1 4.6Z"
        fill={C.blush}
      />
      <path d="M13.6 6.4C15.1 6.7 16.3 7.9 16.6 9.5" stroke={C.goldWarm} strokeWidth="2.1" />
      <path d="M13.7 3.2C16.9 3.6 19.5 6.1 19.9 9.5" stroke={C.gold} strokeWidth="2.1" />
    </HandDrawnSvg>
  );
}

export function Plus(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Sprouting tiny leaf bud on top right */}
      <path
        d="M14 9.5C14.1 6.6 16.6 4.5 19.1 5C19.6 7.5 17.2 9.8 14 9.5Z"
        fill={C.olive}
      />
      <path d="M12 5C11.9 9.6 12.1 14.3 12 19" strokeWidth="2.4" />
      <path d="M5 12C9.6 11.9 14.3 12.1 19 12" strokeWidth="2.4" />
    </HandDrawnSvg>
  );
}

export function RefreshCw(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M19.8 11.8C19.7 7.6 16.3 4.3 12 4.3C9.4 4.3 7.1 5.6 5.6 7.6"
        stroke={C.sage}
        strokeWidth="2.4"
      />
      <path
        d="M4.2 12.2C4.3 16.4 7.7 19.7 12 19.7C14.7 19.7 17.1 18.4 18.6 16.2"
        stroke={C.wood}
        strokeWidth="2.4"
      />
      <path d="M16.1 4.1L20.1 4.5L19.8 8.6" />
      <path d="M7.9 19.9L3.9 19.5L4.2 15.4" />
      <path d="M7.5 5.4C5.5 5.1 4.5 3.6 6.2 2.8C7.6 2.1 8.8 3.6 7.5 5.4Z" fill={C.olive} strokeWidth="1.2" />
      <path d="M16.5 18.6C18.5 18.9 19.5 20.4 17.8 21.2C16.4 21.9 15.2 20.4 16.5 18.6Z" fill={C.olive} strokeWidth="1.2" />
    </HandDrawnSvg>
  );
}

export function Search(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Wooden handle */}
      <path d="M15.1 14.3L19.8 19C20.5 19.7 19.6 20.8 18.8 20.1L14.1 15.4L15.1 14.3Z" fill={C.wood} />
      {/* Sky glass lens */}
      <circle cx="10.5" cy="10.5" r="6.3" fill={C.sky} />
      <path d="M7.4 8.7C8 7.5 9.2 6.8 10.6 6.8" stroke={C.cream} strokeWidth="1.6" />
    </HandDrawnSvg>
  );
}

export function Settings(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Tiny sage leaf peeking behind daisy */}
      <path d="M17.2 16.5C19.8 16.3 21.3 18.2 20.2 20.2C18.2 21.1 16.4 19.3 17.2 16.5Z" fill={C.sage} />
      {/* 6-petal homemade botanical daisy wheel */}
      <g fill={C.cream}>
        <ellipse cx="12" cy="5.6" rx="2.6" ry="3.2" />
        <ellipse cx="17.5" cy="8.8" rx="2.6" ry="3.2" transform="rotate(60 17.5 8.8)" />
        <ellipse cx="17.5" cy="15.2" rx="2.6" ry="3.2" transform="rotate(120 17.5 15.2)" />
        <ellipse cx="12" cy="18.4" rx="2.6" ry="3.2" />
        <ellipse cx="6.5" cy="15.2" rx="2.6" ry="3.2" transform="rotate(60 6.5 15.2)" />
        <ellipse cx="6.5" cy="8.8" rx="2.6" ry="3.2" transform="rotate(120 6.5 8.8)" />
      </g>
      <circle cx="12" cy="12" r="3.6" fill={C.gold} />
      <circle cx="11" cy="11" r="0.8" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function SlidersHorizontal(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M3.8 6.8H20.2" stroke={C.wood} />
      <path d="M3.8 12.2H20.2" stroke={C.wood} />
      <path d="M3.8 17.6H20.2" stroke={C.wood} />
      <circle cx="13.5" cy="6.8" r="2.6" fill={C.blush} />
      <circle cx="8.6" cy="12.2" r="2.6" fill={C.sage} />
      <circle cx="15.8" cy="17.6" r="2.6" fill={C.gold} />
    </HandDrawnSvg>
  );
}

export function Sun(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M12 2.8L12.5 5.1" stroke={C.goldWarm} strokeWidth="2.2" />
      <path d="M12 18.9L11.5 21.2" stroke={C.goldWarm} strokeWidth="2.2" />
      <path d="M2.8 12L5.1 11.5" stroke={C.goldWarm} strokeWidth="2.2" />
      <path d="M18.9 12.5L21.2 12" stroke={C.goldWarm} strokeWidth="2.2" />
      <path d="M5.4 5.4L7.1 7.1" stroke={C.goldWarm} strokeWidth="2" />
      <path d="M16.9 16.9L18.6 18.6" stroke={C.goldWarm} strokeWidth="2" />
      <path d="M18.6 5.4L16.9 7.1" stroke={C.goldWarm} strokeWidth="2" />
      <path d="M7.1 16.9L5.4 18.6" stroke={C.goldWarm} strokeWidth="2" />
      <circle cx="12" cy="12" r="5" fill={C.gold} />
      <circle cx="9.9" cy="12.7" r="0.9" fill={C.blush} stroke="none" />
      <circle cx="14.1" cy="12.7" r="0.9" fill={C.blush} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Trash2(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Little crumpled cream paper ball peeking out */}
      <circle cx="12" cy="7.2" r="2.1" fill={C.cream} />
      {/* Jaunty tilted blush wastebasket lid */}
      <path
        d="M4.2 7.2L18.9 4.5C19.6 4.4 20.1 5.3 19.3 5.7L5.1 8.6C4.2 8.8 3.6 7.4 4.2 7.2Z"
        fill={C.blush}
      />
      <path d="M10.1 5.8L10.3 4.3C10.4 3.8 12.3 3.4 12.6 3.9L13.1 5.2" />
      {/* Woven wicker basket body */}
      <path
        d="M6.4 9.1H17.6L16.6 18.9C16.5 20 15.7 20.7 14.6 20.7H9.4C8.3 20.7 7.5 20 7.4 18.9L6.4 9.1Z"
        fill={C.woodLight}
      />
      <path d="M10.1 11.9L10.3 17.8" stroke={C.wood} strokeWidth="1.4" />
      <path d="M13.9 11.9L13.7 17.8" stroke={C.wood} strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function Video(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Twin vintage film reel bumps */}
      <circle cx="7.4" cy="6.4" r="2.6" fill={C.cream} />
      <circle cx="12.6" cy="6.4" r="2.4" fill={C.cream} />
      {/* Lavender movie camera body */}
      <rect x="3.2" y="8.2" width="12.6" height="10.2" rx="2.8" fill={C.lavender} />
      <path d="M15.8 11.2L20.7 8.4V18.2L15.8 15.4V11.2Z" fill={C.gold} />
      <circle cx="9.4" cy="13.3" r="2" fill={C.cream} />
    </HandDrawnSvg>
  );
}

export function Wifi(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M3.2 9.4C8.4 4.8 15.6 4.8 20.8 9.4" stroke={C.sky} strokeWidth="2.8" />
      <path d="M6.4 12.8C9.8 9.8 14.2 9.8 17.6 12.8" stroke={C.sage} strokeWidth="2.6" />
      <path d="M9.5 16C11 14.6 13 14.6 14.5 16" stroke={C.olive} strokeWidth="2.4" />
      <path d="M3.2 9.4C8.4 4.8 15.6 4.8 20.8 9.4" strokeWidth="1.2" />
      <circle cx="12" cy="18.9" r="1.8" fill={C.gold} />
    </HandDrawnSvg>
  );
}

export function WifiOff(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M3.2 9.4C5.1 7.7 7.3 6.6 9.6 6.1" stroke={C.sky} strokeWidth="2.5" />
      <path d="M14.2 6.1C16.6 6.6 18.9 7.7 20.8 9.4" stroke={C.sky} strokeWidth="2.5" />
      <path d="M6.4 12.8C7.6 11.7 9 11 10.5 10.6" stroke={C.sage} strokeWidth="2.3" />
      <path d="M14.8 11C15.9 11.4 16.8 12 17.6 12.8" stroke={C.sage} strokeWidth="2.3" />
      <circle cx="12" cy="18.9" r="1.7" fill={C.gold} />
      <path d="M3.3 3.4C9.1 9.2 14.9 14.9 20.7 20.7" stroke={C.blushDeep} strokeWidth="3.2" />
      <path d="M3.3 3.4C9.1 9.2 14.9 14.9 20.7 20.7" />
    </HandDrawnSvg>
  );
}

export function X(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M5.8 5.8L18.2 18.2" stroke={C.woodLight} strokeWidth="4.4" />
      <path d="M18.2 5.8L5.8 18.2" stroke={C.woodLight} strokeWidth="4.4" />
      <path d="M5.8 5.8L18.2 18.2" />
      <path d="M18.2 5.8L5.8 18.2" />
      <circle cx="12" cy="12" r="1.5" fill={C.blush} />
    </HandDrawnSvg>
  );
}
