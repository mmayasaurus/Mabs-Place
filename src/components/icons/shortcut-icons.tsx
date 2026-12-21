import { HandDrawnSvg, ICON_PALETTE as C, type MabsIconProps } from './base';

export function Bike(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Wicker handlebar basket */}
      <path d="M16.2 7.2H20.4L19.6 10.6H16.6L16.2 7.2Z" fill={C.woodLight} />
      {/* Vintage tires */}
      <circle cx="6" cy="16.5" r="3.7" fill={C.cream} />
      <circle cx="18" cy="16.5" r="3.7" fill={C.cream} />
      {/* Blush Dutch bike frame */}
      <path d="M6 16.5L10.1 9.6H14.8L18 16.5" stroke={C.blushDeep} strokeWidth="2.2" />
      <path d="M12.2 16.5L10.1 9.6" stroke={C.blushDeep} strokeWidth="2.2" />
      <path d="M6 16.5L10.1 9.6H14.8L18 16.5" strokeWidth="1.2" />
      <path d="M14.8 9.6L15.6 5.9H18.1" />
      <path d="M8.5 9.5H11.5" strokeWidth="2.1" />
    </HandDrawnSvg>
  );
}

export function Cake(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Candle & sunny flame */}
      <path d="M12 11.4V8.1" stroke={C.sage} strokeWidth="2.4" />
      <path d="M12 3.2C13.2 4.7 13.7 5.7 13.7 6.5C13.7 7.5 12.9 8.2 12 8.2C11.1 8.2 10.3 7.5 10.3 6.5C10.3 5.7 10.8 4.7 12 3.2Z" fill={C.gold} />
      {/* Cream cake body */}
      <rect x="3.6" y="11.6" width="16.8" height="8.8" rx="2.4" fill={C.cream} />
      {/* Dripping blush strawberry frosting */}
      <path
        d="M3.6 13.6C3.6 12.4 4.5 11.6 5.8 11.6H18.2C19.5 11.6 20.4 12.4 20.4 13.6V15.2C19.2 16.4 17.6 16.4 16.4 15.2C15.1 16.6 13.3 16.6 12 15.2C10.7 16.6 8.9 16.6 7.6 15.2C6.4 16.4 4.8 16.4 3.6 15.2V13.6Z"
        fill={C.blush}
      />
    </HandDrawnSvg>
  );
}

export function Car(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Cute bubbly vintage blush beetle car */}
      <path d="M4.6 12.4C5.4 7.6 8.2 5 12 5C15.8 5 18.6 7.6 19.4 12.4H4.6Z" fill={C.blush} />
      <path d="M7.2 11.4C7.8 8.3 9.7 6.8 12 6.8C14.3 6.8 16.2 8.3 16.8 11.4H7.2Z" fill={C.cream} />
      <rect x="2.8" y="11.4" width="18.4" height="6.8" rx="3" fill={C.blush} />
      <circle cx="6.8" cy="14.8" r="1.4" fill={C.gold} />
      <circle cx="17.2" cy="14.8" r="1.4" fill={C.gold} />
      <path d="M6.4 18.4V20.2" strokeWidth="2.2" />
      <path d="M17.6 18.4V20.2" strokeWidth="2.2" />
    </HandDrawnSvg>
  );
}

export function CarFront(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M4.8 11.2L6.8 5.8C7.2 4.9 8.1 4.4 9.1 4.4H14.9C15.9 4.4 16.8 4.9 17.2 5.8L19.2 11.2H4.8Z" fill={C.sageSoft} />
      <path d="M7.2 10.6L8.2 6.6H15.8L16.8 10.6H7.2Z" fill={C.cream} />
      <rect x="3.8" y="10.6" width="16.4" height="7.4" rx="2.8" fill={C.sage} />
      <circle cx="7.4" cy="14.3" r="1.3" fill={C.gold} />
      <circle cx="16.6" cy="14.3" r="1.3" fill={C.gold} />
      <path d="M10.4 15.8Q12 16.9 13.6 15.8" strokeWidth="1.4" />
      <path d="M6.2 18.2V20.2" strokeWidth="2.2" />
      <path d="M17.8 18.2V20.2" strokeWidth="2.2" />
    </HandDrawnSvg>
  );
}

export function Coffee(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M16.2 10.2C18.5 10 20.1 11.3 20.1 13.1C20.1 14.9 18.5 16.1 16.1 15.9" strokeWidth="2.2" />
      <path d="M4.2 9.4H16.2V14.5C16.2 17.7 13.6 20.1 10.2 20.1C6.8 20.1 4.2 17.7 4.2 14.5V9.4Z" fill={C.cream} />
      {/* Cozy blush stripe & warm cocoa rim */}
      <path d="M4.3 13H16.1V15.6H4.3V13Z" fill={C.blush} stroke="none" />
      <ellipse cx="10.2" cy="9.4" rx="6" ry="1.4" fill={C.wood} />
      <path d="M4.2 9.4H16.2V14.5C16.2 17.7 13.6 20.1 10.2 20.1C6.8 20.1 4.2 17.7 4.2 14.5V9.4Z" fill="none" />
      <path d="M7.6 3.5C7.1 4.6 8 5.4 7.5 6.4" stroke={C.lavender} strokeWidth="1.5" />
      <path d="M11.8 2.9C11.3 4.1 12.2 5 11.7 6.2" stroke={C.lavender} strokeWidth="1.5" />
    </HandDrawnSvg>
  );
}

export function DollarSign(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <circle cx="12" cy="12" r="8.4" fill={C.olive} />
      <circle cx="12" cy="12" r="6.2" fill={C.sageSoft} stroke="none" />
      <path d="M12 6.8V17.2" stroke={C.goldWarm} strokeWidth="2" />
      <path d="M14.7 8.8C14.1 7.8 13.1 7.3 11.9 7.3C10.3 7.3 9.2 8.2 9.2 9.5C9.2 10.8 10.3 11.3 12 11.8C13.7 12.2 14.9 12.8 14.9 14.2C14.9 15.6 13.6 16.6 11.9 16.6C10.5 16.6 9.5 16 9 15" stroke={C.goldWarm} strokeWidth="2" />
    </HandDrawnSvg>
  );
}

export function Gift(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M12 7.5C10.1 7.4 8 7 7.6 5.4C7.3 4.1 8.5 3.2 9.8 3.6C11.1 4.1 11.7 5.8 12 7.5Z" fill={C.blush} />
      <path d="M12 7.5C13.9 7.4 16 7 16.4 5.4C16.7 4.1 15.5 3.2 14.2 3.6C12.9 4.1 12.3 5.8 12 7.5Z" fill={C.blush} />
      <rect x="4.6" y="10.8" width="14.8" height="9.6" rx="2" fill={C.cream} />
      <rect x="3.4" y="7.8" width="17.2" height="3.2" rx="1.2" fill={C.gold} />
      <rect x="10.6" y="7.8" width="2.8" height="12.6" fill={C.blush} stroke="none" />
      <path d="M10.6 7.8V20.4" />
      <path d="M13.4 7.8V20.4" />
    </HandDrawnSvg>
  );
}

export function Heart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M12 19.9C9 17.6 3.7 13.5 3.7 8.8C3.7 5.9 5.9 3.9 8.5 3.9C10.2 3.9 11.3 4.8 12 6.1C12.7 4.8 13.8 3.9 15.5 3.9C18.1 3.9 20.3 5.9 20.3 8.8C20.3 13.5 15 17.6 12 19.9Z"
        fill={C.blush}
      />
      <circle cx="8.2" cy="8.1" r="1.3" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Music(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M9.1 17.4V5.4L19.4 3.4V15.9" strokeWidth="2.1" />
      <path d="M9.1 8.8L19.4 6.8" stroke={C.lavender} strokeWidth="2.4" />
      <circle cx="6.4" cy="17.8" r="2.9" fill={C.blush} />
      <circle cx="16.7" cy="16.1" r="2.9" fill={C.lavender} />
      <path d="M4.6 6.2L5 7.4L6.2 7.8L5 8.2L4.6 9.4L4.2 8.2L3 7.8L4.2 7.4L4.6 6.2Z" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Plane(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M3.2 13.8L8.4 12.1L14.6 5.2C16.1 3.7 18.2 3.3 19.4 4.5C20.6 5.7 20.2 7.8 18.7 9.3L11.8 15.5L10.1 20.7L7.8 19.2L7.7 15.9L4.7 15.8L3.2 13.8Z"
        fill={C.sky}
      />
      <path d="M3.2 13.8L8.4 12.1L7.7 15.9L4.7 15.8L3.2 13.8Z" fill={C.blush} stroke="none" />
      <circle cx="17.8" cy="6.1" r="1.4" fill={C.gold} stroke="none" />
      <path
        d="M3.2 13.8L8.4 12.1L14.6 5.2C16.1 3.7 18.2 3.3 19.4 4.5C20.6 5.7 20.2 7.8 18.7 9.3L11.8 15.5L10.1 20.7L7.8 19.2L7.7 15.9L4.7 15.8L3.2 13.8Z"
        fill="none"
      />
      <path d="M5.2 6.6L11.6 8.3" />
      <path d="M15.6 12.3L17.3 18.7" />
    </HandDrawnSvg>
  );
}

export function ShoppingBag(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M8.6 9.8C8.4 7.1 8.8 3.6 12 3.6C15.2 3.6 15.6 7.1 15.4 9.8" strokeWidth="2" />
      <path d="M5.2 7.4H18.8L19.6 18.6C19.7 19.8 18.8 20.6 17.6 20.6H6.4C5.2 20.6 4.3 19.8 4.4 18.6L5.2 7.4Z" fill={C.woodLight} />
      <path
        d="M12 17.1C10.5 15.9 9.1 14.6 9.1 13.2C9.1 12.3 9.8 11.7 10.7 11.7C11.3 11.7 11.8 12.1 12 12.6C12.2 12.1 12.7 11.7 13.3 11.7C14.2 11.7 14.9 12.3 14.9 13.2C14.9 14.6 13.5 15.9 12 17.1Z"
        fill={C.blush}
        stroke="none"
      />
    </HandDrawnSvg>
  );
}

export function ShoppingCart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Colorful parcels inside cart */}
      <rect x="9.2" y="4.1" width="4.4" height="4.2" rx="0.9" fill={C.blush} />
      <rect x="13.8" y="4.8" width="4" height="3.6" rx="0.9" fill={C.olive} />
      {/* SageSoft rounded market cart */}
      <path d="M2.9 4.2H5.4L8.1 14.6H18.6L20.3 7.4H6.4" fill={C.sageSoft} />
      <circle cx="9.2" cy="18.8" r="1.7" fill={C.wood} />
      <circle cx="17.5" cy="18.8" r="1.7" fill={C.wood} />
    </HandDrawnSvg>
  );
}

export function Smartphone(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect x="6" y="2.9" width="12" height="18.2" rx="3" fill={C.lavender} />
      <rect x="7.8" y="5" width="8.4" height="11.2" rx="1.4" fill={C.cream} />
      <path
        d="M12 12.8C10.9 11.9 9.8 11 9.8 9.9C9.8 9.2 10.4 8.7 11 8.7C11.5 8.7 11.8 9 12 9.4C12.2 9 12.5 8.7 13 8.7C13.6 8.7 14.2 9.2 14.2 9.9C14.2 11 13.1 11.9 12 12.8Z"
        fill={C.blush}
        stroke="none"
      />
      <circle cx="12" cy="18.4" r="1" fill={C.cream} stroke="none" />
    </HandDrawnSvg>
  );
}

export function Star({
  filled = true,
  ...props
}: MabsIconProps & { filled?: boolean }) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M12 3.4L14.6 8.8L20.5 9.6L16.2 13.8L17.3 19.7L12 16.9L6.7 19.7L7.8 13.8L3.5 9.6L9.4 8.8L12 3.4Z"
        fill={filled ? C.gold : 'none'}
      />
      {filled && <circle cx="10.4" cy="10.2" r="1.1" fill={C.cream} stroke="none" />}
    </HandDrawnSvg>
  );
}

export function Utensils(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Floating steam curl */}
      <path d="M9.4 4.2C8.8 5.4 10 6.2 9.3 7.5" stroke={C.lavender} strokeWidth="1.6" />
      <path d="M13 3.4C12.4 4.8 13.6 5.6 12.9 7" stroke={C.lavender} strokeWidth="1.6" />
      {/* Wooden spoon tucked in bowl */}
      <path d="M16.2 9.8L19 4.8C19.5 3.9 20.8 4.6 20.3 5.5L17.8 10.6Z" fill={C.woodLight} />
      {/* Cozy blush ceramic bowl with cream rim */}
      <path d="M3.6 11.4H20.4C20.4 16.8 16.8 20.2 12 20.2C7.2 20.2 3.6 16.8 3.6 11.4Z" fill={C.blush} />
      <ellipse cx="12" cy="11.4" rx="8.4" ry="2.2" fill={C.cream} />
      <path d="M7.6 15.8C8.9 16.8 10.4 17.3 12 17.3" stroke={C.cream} strokeWidth="1.4" />
    </HandDrawnSvg>
  );
}

export function Wallet(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      {/* Sage bill peeking out the top */}
      <path d="M6.4 6.4L14.8 3.4L16.4 6.4H6.4Z" fill={C.sage} />
      {/* Stitched brown leather wallet */}
      <rect x="3.2" y="6.2" width="17.6" height="13.4" rx="3" fill={C.wood} />
      <path d="M20.7 11H16.6C15.5 11 14.8 11.8 14.8 12.9C14.8 14 15.5 14.8 16.6 14.8H20.7" fill={C.woodLight} />
      <circle cx="16.9" cy="12.9" r="1.2" fill={C.gold} stroke="none" />
    </HandDrawnSvg>
  );
}
