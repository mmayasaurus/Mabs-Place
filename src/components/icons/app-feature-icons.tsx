import { HandDrawnSvg, ICON_PALETTE as C, type MabsIconProps } from './base';

export function Bell(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cute blush ribbon bow on top of cat-collar bell */}
      <path d="M12 5.4C10.1 5.3 8.2 4.9 8.1 3.5C8 2.4 9.5 2.1 10.7 3.1C11.4 3.7 11.8 4.6 12 5.4Z" fill={C.blush} />
      <path d="M12 5.4C13.9 5.3 15.8 4.9 15.9 3.5C16 2.4 14.5 2.1 13.3 3.1C12.6 3.7 12.2 4.6 12 5.4Z" fill={C.blush} />
      {/* Round golden brass cat-collar bell */}
      <circle cx="12" cy="12.6" r="7.2" fill={C.gold} />
      <path d="M5 13.2C9.6 14 14.4 14 19 13.2" stroke={C.goldWarm} strokeWidth="1.4" />
      <circle cx="12" cy="16" r="1.4" fill="currentColor" stroke="none" />
      <path d="M12 17.4V19.6" />
      <path d="M8.6 9C9.4 8 10.6 7.5 11.8 7.5" stroke={C.cream} strokeWidth="1.5" />
    </HandDrawnSvg>
  );
}

export function Calendar(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.2 8.8H19.8V18.2C19.8 19.6 18.8 20.6 17.3 20.6H6.7C5.2 20.6 4.2 19.6 4.2 18.2V8.8Z"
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
      <circle cx="12" cy="15.2" r="2.1" fill={C.sageSoft} stroke="none" />
    </HandDrawnSvg>
  );
}

export function CalendarCheck2(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4 8.6H18.8V17.4C18.8 18.8 17.9 19.7 16.5 19.7H6.3C4.9 19.7 4 18.8 4 17.4V8.6Z"
        fill={C.cream}
      />
      <path
        d="M4 8.6C4 6.6 5 5.3 6.8 5.3H16C17.8 5.3 18.8 6.6 18.8 8.6V9.9H4V8.6Z"
        fill={C.blush}
      />
      <path d="M7.8 3.2V6.6" strokeWidth="2" />
      <path d="M14.8 3.2V6.6" strokeWidth="2" />
      <circle cx="17.2" cy="16.8" r="4.1" fill={C.sage} />
      <path d="M15.2 16.8L16.6 18.2L19.4 15.3" stroke={C.cream} strokeWidth="1.9" />
    </HandDrawnSvg>
  );
}

export function CalendarPlus(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4 8.6H18.8V17.4C18.8 18.8 17.9 19.7 16.5 19.7H6.3C4.9 19.7 4 18.8 4 17.4V8.6Z"
        fill={C.cream}
      />
      <path
        d="M4 8.6C4 6.6 5 5.3 6.8 5.3H16C17.8 5.3 18.8 6.6 18.8 8.6V9.9H4V8.6Z"
        fill={C.blush}
      />
      <path d="M7.8 3.2V6.6" strokeWidth="2" />
      <path d="M14.8 3.2V6.6" strokeWidth="2" />
      <circle cx="17.2" cy="16.8" r="4.1" fill={C.gold} />
      <path d="M17.2 14.9V18.7" />
      <path d="M15.3 16.8H19.1" />
    </HandDrawnSvg>
  );
}

export function Camera(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cream & blush retro Polaroid camera */}
      <rect x="3.2" y="5.2" width="17.6" height="14.6" rx="3.4" fill={C.cream} />
      <path d="M3.2 9.4C3.2 7 4.4 5.2 6.8 5.2H17.2C19.6 5.2 20.8 7 20.8 9.4V11.2H3.2V9.4Z" fill={C.blush} />
      {/* Gold flash & rainbow accent stripe */}
      <rect x="15.8" y="6.8" width="2.8" height="2" rx="0.7" fill={C.gold} />
      <path d="M6.4 12.6V19.6" stroke={C.blush} strokeWidth="1.5" />
      <path d="M8.1 12.6V19.6" stroke={C.gold} strokeWidth="1.5" />
      {/* Sky lens */}
      <circle cx="12.6" cy="13.2" r="3.9" fill={C.sky} />
      <circle cx="11.4" cy="12" r="1.1" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Clock(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Twin vintage gold bells & tiny feet */}
      <path d="M6.2 20.4L7.7 18.2" strokeWidth="2.1" />
      <path d="M17.8 20.4L16.3 18.2" strokeWidth="2.1" />
      <path d="M4.2 7.2C3.7 5.2 5.4 3.4 7.4 3.9L4.2 7.2Z" fill={C.gold} />
      <path d="M19.8 7.2C20.3 5.2 18.6 3.4 16.6 3.9L19.8 7.2Z" fill={C.gold} />
      {/* Cream dial */}
      <circle cx="12" cy="12.6" r="7.4" fill={C.cream} />
      <circle cx="12" cy="12.6" r="7.4" stroke={C.blush} strokeWidth="2.2" fill="none" />
      <circle cx="12" cy="12.6" r="7.4" />
      <path d="M12 8.2V12.7L15.1 14.3" strokeWidth="1.9" />
      <circle cx="12" cy="12.6" r="1" fill={C.blushDeep} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Dices(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Tumbling lucky blush die behind */}
      <path
        d="M11.6 3.8L19.4 5.7C20.5 6 21.1 7 20.8 8.1L18.9 15.6C18.6 16.7 17.6 17.3 16.5 17L8.7 15.1L11.6 3.8Z"
        fill={C.blushSoft}
      />
      <circle cx="15.8" cy="8.4" r="1.1" fill={C.blushDeep} stroke="none" />
      <circle cx="17.5" cy="12.4" r="1.1" fill={C.blushDeep} stroke="none" />
      {/* Foreground cream lucky die */}
      <rect x="3.2" y="9" width="11.2" height="11.2" rx="2.8" fill={C.cream} />
      <circle cx="6.5" cy="12.2" r="1.1" fill={C.sage} stroke="none" />
      <circle cx="8.8" cy="14.6" r="1.1" fill={C.goldWarm} stroke="none" />
      <circle cx="11.1" cy="17" r="1.1" fill={C.sage} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Download(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M10.4 3.6H13.6V10.6L16.4 10.2L12 15.4L7.6 10.2L10.4 10.6V3.6Z"
        fill={C.sage}
      />
      <path
        d="M3.6 14.8H20.4L19 19.3C18.7 20.1 18 20.6 17.1 20.6H6.9C6 20.6 5.3 20.1 5 19.3L3.6 14.8Z"
        fill={C.woodLight}
      />
      <path d="M8.4 17.7H15.6" stroke={C.wood} strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function ExternalLink(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect x="3.4" y="6.2" width="14.4" height="14.2" rx="3" fill={C.cream} />
      <path d="M12.4 11.6L19.6 4.4" stroke={C.goldWarm} strokeWidth="2.6" />
      <path d="M14.2 3.8H20.2V9.8" fill={C.gold} />
      <path d="M11.6 12.4L19.8 4.2" />
    </HandDrawnSvg>
  );
}

export function FileText(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M6.2 3.4H14.4L19.2 8.2V18.6C19.2 19.8 18.4 20.6 17.2 20.6H6.2C5 20.6 4.2 19.8 4.2 18.6V5.4C4.2 4.2 5 3.4 6.2 3.4Z"
        fill={C.cream}
      />
      <path d="M14.4 3.4V8.2H19.2L14.4 3.4Z" fill={C.blushSoft} />
      <path d="M7.6 12.1C9.5 11.4 11.5 12.8 13.4 12.1C14.3 11.8 15.1 11.8 16 12" stroke={C.sage} strokeWidth="1.7" />
      <path d="M7.6 16.1C9.5 15.4 11.5 16.8 13.4 16.1C14.3 15.8 15 15.8 15.8 16" stroke={C.blushDeep} strokeWidth="1.7" />
    </HandDrawnSvg>
  );
}

export function Film(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Fluffy golden popcorn puffs overflowing on top */}
      <circle cx="8" cy="7.4" r="3" fill={C.gold} />
      <circle cx="12" cy="5.8" r="3.4" fill={C.cream} />
      <circle cx="16" cy="7.6" r="2.9" fill={C.gold} />
      <circle cx="10.2" cy="8.2" r="2.1" fill={C.cream} stroke="none" />
      {/* Retro blush & cream striped popcorn bucket */}
      <path
        d="M5.4 9.6H18.6L17.1 19.5C16.9 20.3 16.2 20.8 15.4 20.8H8.6C7.8 20.8 7.1 20.3 6.9 19.5L5.4 9.6Z"
        fill={C.cream}
      />
      <path d="M8.8 9.6L9.4 20.8H11.6L11.2 9.6H8.8Z" fill={C.blush} stroke="none" />
      <path d="M13.6 9.6L13.1 20.8H15.3L16 9.6H13.6Z" fill={C.blush} stroke="none" />
      <path
        d="M5.4 9.6H18.6L17.1 19.5C16.9 20.3 16.2 20.8 15.4 20.8H8.6C7.8 20.8 7.1 20.3 6.9 19.5L5.4 9.6Z"
        fill="none"
      />
    </HandDrawnSvg>
  );
}

export function Image(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Mini Polaroid frame */}
      <rect x="3.2" y="3.6" width="17.6" height="16.8" rx="2.6" fill={C.cream} />
      {/* Sky top inside photo */}
      <path d="M5.4 5.8H18.6V14.4H5.4V5.8Z" fill={C.sky} />
      <circle cx="15.2" cy="8.6" r="1.7" fill={C.gold} stroke="none" />
      {/* Rolling sage hills */}
      <path d="M5.4 14.4C7.6 11.4 10.6 11.2 12.8 13.6C14.8 11.8 16.9 11.8 18.6 13.4V15.4H5.4V14.4Z" fill={C.sage} />
      <path d="M5.4 5.8H18.6V15.4H5.4V5.8Z" fill="none" />
    </HandDrawnSvg>
  );
}

export function Link2(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M9.6 16.4H6.8C4.4 16.4 2.8 14.7 2.8 12.5C2.8 10.3 4.4 8.6 6.8 8.6H9.6"
        stroke={C.sage}
        strokeWidth="4.2"
      />
      <path
        d="M14.4 8.6H17.2C19.6 8.6 21.2 10.3 21.2 12.5C21.2 14.7 19.6 16.4 17.2 16.4H14.4"
        stroke={C.blush}
        strokeWidth="4.2"
      />
      <path d="M9.6 16.4H6.8C4.4 16.4 2.8 14.7 2.8 12.5C2.8 10.3 4.4 8.6 6.8 8.6H9.6" />
      <path d="M14.4 8.6H17.2C19.6 8.6 21.2 10.3 21.2 12.5C21.2 14.7 19.6 16.4 17.2 16.4H14.4" />
      <path d="M8.6 12.5H15.4" strokeWidth="2.1" />
    </HandDrawnSvg>
  );
}

export function MapPin(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Little sage hill ring underneath */}
      <ellipse cx="12" cy="19.6" rx="6.2" ry="2.2" fill={C.sageSoft} />
      {/* Plump blush heart-topped pin */}
      <path
        d="M12 19.4C8.8 16.3 5.2 12.7 5.2 8.7C5.2 5.4 7.7 3.2 10.4 3.6C11.1 3.7 11.7 4.2 12 4.8C12.3 4.2 12.9 3.7 13.6 3.6C16.3 3.2 18.8 5.4 18.8 8.7C18.8 12.7 15.2 16.3 12 19.4Z"
        fill={C.blush}
      />
      <circle cx="12" cy="9.6" r="2.6" fill={C.cream} />
    </HandDrawnSvg>
  );
}

export function NotebookPen(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Tiny blush cat-ear bookmark tabs */}
      <path d="M6.4 4.2L7.4 2.1L9.2 4.2Z" fill={C.blush} />
      <path d="M11.6 4.2L13.2 2.1L14.2 4.2Z" fill={C.blush} />
      {/* Cream diary page */}
      <rect x="4.2" y="4.2" width="13.2" height="16.2" rx="2.6" fill={C.cream} />
      <path d="M3.1 8.4H5.6" />
      <path d="M3.1 12.4H5.6" />
      <path d="M3.1 16.4H5.6" />
      {/* Mini gold pencil */}
      <path d="M13 18.8L13.9 15.5L19.1 10.3C19.7 9.7 20.6 9.7 21.1 10.3C21.6 10.8 21.6 11.7 21 12.3L15.8 17.5L13 18.8Z" fill={C.gold} />
    </HandDrawnSvg>
  );
}

export function Paperclip(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M19.8 10.4L11.1 19.1C9.2 21 6.2 21 4.4 19.1C2.6 17.2 2.7 14.3 4.6 12.4L13.9 3.3C15.2 2 17.3 2 18.6 3.3C19.9 4.6 19.9 6.6 18.6 8L9.9 16.6C9.1 17.4 7.8 17.4 7 16.6C6.2 15.8 6.2 14.5 7 13.7L14.6 6.2"
        stroke={C.sage}
        strokeWidth="4.2"
      />
      <path d="M19.8 10.4L11.1 19.1C9.2 21 6.2 21 4.4 19.1C2.6 17.2 2.7 14.3 4.6 12.4L13.9 3.3C15.2 2 17.3 2 18.6 3.3C19.9 4.6 19.9 6.6 18.6 8L9.9 16.6C9.1 17.4 7.8 17.4 7 16.6C6.2 15.8 6.2 14.5 7 13.7L14.6 6.2" />
    </HandDrawnSvg>
  );
}

export function Pill(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M5.6 18.4C3.7 16.5 3.7 13.4 5.6 11.5L8.7 8.4L15.6 15.3L12.5 18.4C10.6 20.3 7.5 20.3 5.6 18.4Z" fill={C.blush} />
      <path d="M8.7 8.4L11.5 5.6C13.4 3.7 16.5 3.7 18.4 5.6C20.3 7.5 20.3 10.6 18.4 12.5L15.6 15.3L8.7 8.4Z" fill={C.cream} />
      <circle cx="14.6" cy="7.6" r="0.9" fill={C.blushSoft} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Pin({
  filled = true,
  ...props
}: MabsIconProps & { filled?: boolean }) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M12 13.2V20.8" strokeWidth="2.1" />
      <path
        d="M8.4 4.1H15.6L14.8 9.2L17.9 12.9H6.1L9.2 9.2L8.4 4.1Z"
        fill={filled ? C.blush : 'none'}
      />
      {filled && <circle cx="10.6" cy="7.2" r="1" fill={C.cream} stroke="none" />}
    </HandDrawnSvg>
  );
}

export function Play(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M6.4 5.4C6.4 4.5 7.4 3.9 8.2 4.4L18.4 10.8C19.2 11.3 19.2 12.7 18.4 13.2L8.2 19.6C7.4 20.1 6.4 19.5 6.4 18.6V5.4Z"
        fill={C.blush}
      />
      <path
        d="M19.2 4.2L19.7 5.5L21 6L19.7 6.5L19.2 7.8L18.7 6.5L17.4 6L18.7 5.5L19.2 4.2Z"
        fill={C.gold}
        stroke="none"
      />
    </HandDrawnSvg>
  );
}

export function Repeat(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M3.9 11.2C3.9 8.7 5.6 6.9 8.2 6.9H20" stroke={C.sage} strokeWidth="2.6" />
      <path d="M20.1 12.8C20.1 15.3 18.4 17.1 15.8 17.1H4" stroke={C.blush} strokeWidth="2.6" />
      <path d="M16.8 3.6L20.1 6.9L16.8 10.1" />
      <path d="M7.2 20.4L3.9 17.1L7.2 13.9" />
      <path d="M8.6 6.6C7.3 4.8 8.3 3.1 10.2 3.9C11.1 4.4 10.3 6.2 8.6 6.6Z" fill={C.olive} strokeWidth="1.2" />
    </HandDrawnSvg>
  );
}

export function Send(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Dotted flight trail */}
      <path d="M3.6 18.8C4.4 18.2 5.2 17.4 5.9 16.6" stroke={C.goldWarm} strokeDasharray="1.5 2.3" />
      {/* Hand-folded cream & blush paper airplane */}
      <path d="M3.4 11.4L20.4 3.8L15.4 20.2L11.2 13.4L3.4 11.4Z" fill={C.cream} />
      <path d="M11.2 13.4L20.4 3.8L15.4 20.2L11.2 13.4Z" fill={C.blushSoft} />
      <path d="M11.2 13.4L20.4 3.8" />
    </HandDrawnSvg>
  );
}

export function ShoppingBasket(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Golden baguette peeking out right */}
      <path d="M13.2 10.4L15.8 4.4C16.4 3.2 18.1 3.6 17.7 5L16 10.4H13.2Z" fill={C.woodLight} />
      {/* Crisp leafy green sprig peeking out left */}
      <path d="M8.6 10.4C6.6 8.8 6.4 6 8.3 5.2C9.5 4.8 10.6 7.4 10.2 10.4Z" fill={C.olive} />
      <path d="M10.1 10.4C10 7.6 11.6 5.6 13.1 6.3C14 6.8 13 9 11.9 10.4Z" fill={C.sage} />
      {/* Woven brown picnic basket */}
      <path d="M3.2 10.4H20.8L18.9 18.8C18.7 19.9 17.8 20.6 16.7 20.6H7.3C6.2 20.6 5.3 19.9 5.1 18.8L3.2 10.4Z" fill={C.wood} />
      <path d="M5.4 14.5H18.6" stroke={C.woodLight} strokeWidth="1.4" />
      <path d="M9.4 10.6L9.8 20.4" stroke={C.woodLight} strokeWidth="1.2" />
      <path d="M14.6 10.6L14.2 20.4" stroke={C.woodLight} strokeWidth="1.2" />
      <path d="M2.9 10.4H21.1" strokeWidth="2.1" />
    </HandDrawnSvg>
  );
}

export function Sparkles(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M11.6 3.5C12.2 6.8 13.2 8.2 16.5 8.8C13.2 9.4 12.2 10.8 11.6 14.1C11 10.8 10 9.4 6.7 8.8C10 8.2 11 6.8 11.6 3.5Z"
        fill={C.gold}
      />
      <path
        d="M18.1 14C18.4 15.7 18.9 16.4 20.6 16.7C18.9 17 18.4 17.7 18.1 19.4C17.8 17.7 17.3 17 15.6 16.7C17.3 16.4 17.8 15.7 18.1 14Z"
        fill={C.blush}
      />
      <path
        d="M5.5 14.5C5.7 15.8 6.1 16.3 7.4 16.6C6.1 16.9 5.7 17.4 5.5 18.7C5.3 17.4 4.9 16.9 3.6 16.6C4.9 16.3 5.3 15.8 5.5 14.5Z"
        fill={C.sage}
      />
    </HandDrawnSvg>
  );
}

export function Tag(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Kraft paper gift tag with blush string */}
      <path
        d="M4.2 4.4H11.4L20.1 13.1C20.8 13.8 20.8 14.9 20.1 15.6L15.6 20.1C14.9 20.8 13.8 20.8 13.1 20.1L4.4 11.4V4.4Z"
        fill={C.woodLight}
      />
      <path d="M7.6 7.6C5.6 5.6 3.8 3.6 3.2 2.4" stroke={C.blushDeep} strokeWidth="1.7" />
      <circle cx="8.3" cy="8.3" r="1.5" fill={C.cream} />
    </HandDrawnSvg>
  );
}

export function Upload(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M10.4 15.2H13.6V8.6L16.4 9L12 3.8L7.6 9L10.4 8.6V15.2Z"
        fill={C.gold}
      />
      <path
        d="M3.6 14.8H20.4L19 19.3C18.7 20.1 18 20.6 17.1 20.6H6.9C6 20.6 5.3 20.1 5 19.3L3.6 14.8Z"
        fill={C.woodLight}
      />
      <path d="M8.4 17.7H15.6" stroke={C.wood} strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function UserRound(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M4.6 20.4C5.1 16.6 8.2 14.4 12 14.4C15.8 14.4 18.9 16.6 19.4 20.4H4.6Z" fill={C.sage} />
      <circle cx="12" cy="8.3" r="4.1" fill={C.cream} />
      <circle cx="10.2" cy="9.1" r="0.7" fill={C.blush} stroke="none" />
      <circle cx="13.8" cy="9.1" r="0.7" fill={C.blush} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Users(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Partner behind in cozy blush sweater */}
      <path d="M12.8 19.9C13.2 16.9 15 15 17.4 15C19.8 15 21 17 21.3 19.9H12.8Z" fill={C.blush} />
      <circle cx="16.4" cy="9.2" r="3" fill={C.cream} />
      {/* Front portrait in cozy sage sweater */}
      <path d="M2.8 20.2C3.3 16.7 5.8 14.6 9.1 14.6C12.4 14.6 14.9 16.7 15.4 20.2H2.8Z" fill={C.sage} />
      <circle cx="9.1" cy="8.2" r="3.6" fill={C.cream} />
    </HandDrawnSvg>
  );
}
