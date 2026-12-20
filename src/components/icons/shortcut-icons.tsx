import { HandDrawnSvg, type MabsIconProps } from './base';

export function Bike(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <circle
        cx="6.1"
        cy="16.4"
        r="3.6"
        fill="currentColor"
        fillOpacity="0.11"
        stroke="none"
      />
      <circle
        cx="18"
        cy="16.4"
        r="3.6"
        fill="currentColor"
        fillOpacity="0.11"
        stroke="none"
      />
      <path d="M6.1 12.8C8.1 12.8 9.7 14.4 9.7 16.4C9.7 18.4 8.1 20 6.1 20C4.1 20 2.5 18.4 2.5 16.4C2.5 14.4 4.1 12.8 6.1 12.8Z" />
      <path d="M18 12.8C20 12.8 21.6 14.4 21.6 16.4C21.6 18.4 20 20 18 20C16 20 14.4 18.4 14.4 16.4C14.4 14.4 16 12.8 18 12.8Z" />
      <path d="M6.1 16.2C7.4 13.7 8.7 11.4 9.9 9.2H14.5C15.7 11.6 16.8 14 18 16.2" />
      <path d="M12.2 16.1C11.4 13.8 10.6 11.5 9.9 9.2" />
      <path d="M14.4 9.1C14.8 7.8 15.1 6.7 15.4 5.8C16.3 5.8 17.2 5.9 18 6" />
      <path d="M8.6 9.1H11.2" />
    </HandDrawnSvg>
  );
}

export function Cake(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect
        x="3.6"
        y="12"
        width="16.8"
        height="8.4"
        rx="2.4"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M5.6 11.8C9.8 11.6 14.2 11.7 18.4 11.9C19.8 12 20.5 12.8 20.4 14.2C20.3 15.7 20.5 17.2 20.4 18.4C20.3 19.8 19.5 20.4 18.1 20.5C14 20.4 10 20.6 5.9 20.4C4.5 20.3 3.6 19.6 3.6 18.2C3.7 16.8 3.5 15.4 3.7 14C3.8 12.7 4.4 12 5.6 11.8Z" />
      <path d="M3.8 15.5C5.2 16.7 6.8 16.7 8.1 15.5C9.4 16.7 10.8 16.7 12 15.5C13.3 16.7 14.7 16.7 16 15.5C17.3 16.7 18.8 16.7 20.2 15.5" />
      <path d="M12 11.6V8.4" />
      <path
        d="M12 3.3C13.1 4.8 13.7 5.7 13.7 6.6C13.7 7.6 12.9 8.3 12 8.3C11.1 8.3 10.3 7.6 10.3 6.6C10.3 5.7 10.9 4.8 12 3.3Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
    </HandDrawnSvg>
  );
}

export function Car(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.2 11.2L6.2 6.4C6.6 5.5 7.4 5 8.4 5H15.6C16.6 5 17.4 5.5 17.8 6.4L19.8 11.2V17.4H4.2V11.2Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M4.2 11.4C4.9 9.7 5.5 8 6.2 6.4C6.6 5.5 7.4 5 8.4 5C10.8 4.9 13.2 4.9 15.6 5C16.6 5 17.4 5.5 17.8 6.4C18.5 8 19.1 9.7 19.8 11.4" />
      <path d="M3.1 12.5C3.1 11.5 3.8 10.9 4.8 10.9C9.6 10.8 14.4 10.8 19.2 10.9C20.2 10.9 20.9 11.5 20.9 12.5C20.9 14.2 20.8 15.7 20.8 17C20.8 17.9 20.1 18.4 19.2 18.4C14.4 18.3 9.6 18.5 4.8 18.4C3.9 18.4 3.2 17.9 3.2 17C3.2 15.6 3.1 14.1 3.1 12.5Z" />
      <circle cx="7.4" cy="14.7" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16.6" cy="14.7" r="1.2" fill="currentColor" stroke="none" />
      <path d="M6.4 18.6V20" />
      <path d="M17.6 18.6V20" />
    </HandDrawnSvg>
  );
}

export function CarFront(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5 10.8L6.8 6C7.2 5.1 8 4.6 9 4.6H15C16 4.6 16.8 5.1 17.2 6L19 10.8V16.6H5V10.8Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M4.8 10.7C5.5 9.1 6.1 7.5 6.8 6C7.2 5.1 8 4.6 9 4.6C11 4.5 13 4.5 15 4.6C16 4.6 16.8 5.1 17.2 6C17.9 7.5 18.5 9.1 19.2 10.7" />
      <path d="M3.2 8.9L4.7 10" />
      <path d="M20.8 8.9L19.3 10" />
      <path d="M4.1 12.2C4.1 11.2 4.8 10.6 5.9 10.6C9.9 10.5 14.1 10.5 18.1 10.6C19.2 10.6 19.9 11.2 19.9 12.2C19.9 13.7 19.8 15.1 19.8 16.4C19.8 17.3 19.1 17.9 18.1 17.9C14 17.8 10 18 5.9 17.9C4.9 17.9 4.2 17.3 4.2 16.4C4.2 15 4.1 13.6 4.1 12.2Z" />
      <path d="M6.3 18.1V20" />
      <path d="M17.7 18.1V20" />
      <path d="M7.3 14.1H8.7" />
      <path d="M15.3 14.1H16.7" />
    </HandDrawnSvg>
  );
}

export function Coffee(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M4.2 9.4H16.2V14.4C16.2 17.6 13.6 20 10.2 20C6.8 20 4.2 17.6 4.2 14.4V9.4Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M4.2 9.3C8.2 9.1 12.2 9.2 16.2 9.3C16.1 11 16.2 12.7 16.2 14.4C16.2 17.6 13.6 20.1 10.2 20.1C6.8 20.1 4.2 17.6 4.2 14.4C4.2 12.7 4.3 11 4.2 9.3Z" />
      <path d="M16.4 10.2C18.6 10 20.2 11.3 20.2 13.1C20.2 14.9 18.6 16.1 16.3 15.9" />
      <path d="M7.4 3.4C7 4.4 7.7 5.2 7.3 6.2" />
      <path d="M11 3C10.6 4.1 11.4 5 11 6.1" />
      <path d="M14.3 3.7C13.9 4.5 14.6 5.2 14.2 6.1" />
    </HandDrawnSvg>
  );
}

export function DollarSign(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M12.1 2.9C11.9 9 12.1 15 12 21.1" />
      <path d="M16.6 7.5C15.9 5.9 14.2 5.1 12 5.1C9.2 5.1 7.2 6.5 7.2 8.5C7.2 10.6 9.1 11.4 12 12C15 12.6 17 13.5 17 15.7C17 17.9 14.8 19.3 11.9 19.3C9.4 19.3 7.6 18.4 6.9 16.7" />
    </HandDrawnSvg>
  );
}

export function Gift(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect
        x="4.5"
        y="10.8"
        width="15"
        height="9.4"
        rx="2"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M3.4 7.8C9.1 7.6 14.9 7.7 20.6 7.8C20.6 8.8 20.6 9.8 20.5 10.9C14.8 11 9.2 10.8 3.5 10.9C3.4 9.8 3.4 8.8 3.4 7.8Z" />
      <path d="M4.8 11.1C4.7 13.8 4.8 16.5 4.8 18.9C4.8 19.8 5.5 20.4 6.6 20.4C10.2 20.3 13.8 20.5 17.4 20.4C18.5 20.4 19.2 19.8 19.2 18.9C19.2 16.5 19.3 13.8 19.2 11.1" />
      <path d="M12.1 7.8V20.4" />
      <path d="M12 7.5C10.2 7.4 8.1 7.1 7.7 5.5C7.4 4.2 8.5 3.3 9.7 3.6C11.1 4 11.7 5.8 12 7.5Z" />
      <path d="M12 7.5C13.8 7.4 15.9 7.1 16.3 5.5C16.6 4.2 15.5 3.3 14.3 3.6C12.9 4 12.3 5.8 12 7.5Z" />
    </HandDrawnSvg>
  );
}

export function Heart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M12 19.9C9 17.6 3.7 13.5 3.7 8.8C3.7 5.9 5.9 3.9 8.5 3.9C10.2 3.9 11.3 4.8 12 6.1C12.7 4.8 13.8 3.9 15.5 3.9C18.1 3.9 20.3 5.9 20.3 8.8C20.3 13.5 15 17.6 12 19.9Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="none"
      />
      <path d="M12 19.9C9 17.6 3.7 13.5 3.7 8.8C3.7 5.9 5.9 3.9 8.5 3.9C10.2 3.9 11.3 4.8 12 6.1C12.7 4.8 13.8 3.9 15.5 3.9C18.1 3.9 20.3 5.9 20.3 8.8C20.3 13.5 15 17.6 12 19.9Z" />
    </HandDrawnSvg>
  );
}

export function Music(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M9.1 17.4C9.1 13.4 9.2 9.4 9.1 5.4C12.6 4.7 16 4 19.5 3.3C19.4 7.5 19.5 11.7 19.4 15.9" />
      <circle
        cx="6.4"
        cy="17.8"
        r="2.8"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <circle
        cx="16.7"
        cy="16.1"
        r="2.8"
        fill="currentColor"
        fillOpacity="0.18"
      />
    </HandDrawnSvg>
  );
}

export function Plane(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M3.2 13.8L8.4 12.1L14.6 5.2C16.1 3.7 18.2 3.3 19.4 4.5C20.6 5.7 20.2 7.8 18.7 9.3L11.8 15.5L10.1 20.7L7.8 19.2L7.7 15.9L4.7 15.8L3.2 13.8Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M3.2 13.8C4.9 13.2 6.7 12.6 8.4 12.1C10.5 9.8 12.5 7.5 14.6 5.2C16.1 3.7 18.2 3.3 19.4 4.5C20.6 5.7 20.2 7.8 18.7 9.3C16.4 11.4 14.1 13.4 11.8 15.5C11.3 17.2 10.7 19 10.1 20.7C9.3 20.2 8.6 19.7 7.8 19.2C7.8 18.1 7.7 17 7.7 15.9C6.7 15.9 5.7 15.8 4.7 15.8C4.2 15.1 3.7 14.5 3.2 13.8Z" />
      <path d="M5.2 6.6L11.6 8.3" />
      <path d="M15.6 12.3L17.3 18.7" />
    </HandDrawnSvg>
  );
}

export function ShoppingBag(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M5.2 7.4H18.8L19.6 18.6C19.7 19.8 18.8 20.6 17.6 20.6H6.4C5.2 20.6 4.3 19.8 4.4 18.6L5.2 7.4Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M5.2 7.3C9.7 7.1 14.3 7.2 18.8 7.3C19.1 11.1 19.4 14.8 19.6 18.6C19.7 19.8 18.8 20.6 17.6 20.6C13.9 20.5 10.1 20.7 6.4 20.6C5.2 20.6 4.3 19.8 4.4 18.6C4.6 14.8 4.9 11.1 5.2 7.3Z" />
      <path d="M8.6 9.8C8.4 7.3 8.8 3.6 12 3.6C15.2 3.6 15.6 7.3 15.4 9.8" />
    </HandDrawnSvg>
  );
}

export function ShoppingCart(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M6.4 7.2H20.3L18.6 14.5H8.1L6.4 7.2Z"
        fill="currentColor"
        fillOpacity="0.13"
        stroke="none"
      />
      <path d="M2.9 4.1C3.9 4.1 4.8 4.2 5.4 4.3C6.3 7.7 7.2 11.1 8.1 14.5C11.6 14.4 15.1 14.5 18.6 14.5C19.2 12.1 19.7 9.6 20.3 7.2C15.7 7.1 11.1 7.2 6.5 7.2" />
      <circle cx="9.2" cy="18.7" r="1.6" fill="currentColor" fillOpacity="0.2" />
      <circle cx="17.5" cy="18.7" r="1.6" fill="currentColor" fillOpacity="0.2" />
    </HandDrawnSvg>
  );
}

export function Smartphone(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect
        x="6.4"
        y="3.1"
        width="11.2"
        height="17.8"
        rx="2.6"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="none"
      />
      <path d="M8.8 3.1C10.9 2.9 13.1 3 15.2 3.2C16.9 3.3 17.7 4.2 17.6 5.9C17.5 9.9 17.7 13.9 17.5 17.9C17.4 19.8 16.5 20.8 14.7 20.9C12.9 20.8 11.1 21 9.3 20.8C7.4 20.7 6.4 19.7 6.4 17.9C6.5 13.9 6.3 9.9 6.5 5.9C6.6 4.1 7.4 3.2 8.8 3.1Z" />
      <circle cx="12" cy="17.6" r="0.9" fill="currentColor" stroke="none" />
    </HandDrawnSvg>
  );
}

export function Star(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path
        d="M12 3.4L14.6 8.8L20.5 9.6L16.2 13.8L17.3 19.7L12 16.9L6.7 19.7L7.8 13.8L3.5 9.6L9.4 8.8L12 3.4Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="none"
      />
      <path d="M12 3.4C12.9 5.2 13.7 7 14.6 8.8C16.6 9.1 18.5 9.3 20.5 9.6C19.1 11 17.6 12.4 16.2 13.8C16.6 15.8 16.9 17.7 17.3 19.7C15.5 18.8 13.8 17.8 12 16.9C10.2 17.8 8.5 18.8 6.7 19.7C7.1 17.7 7.4 15.8 7.8 13.8C6.4 12.4 4.9 11 3.5 9.6C5.5 9.3 7.4 9.1 9.4 8.8C10.3 7 11.1 5.2 12 3.4Z" />
    </HandDrawnSvg>
  );
}

export function Utensils(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <path d="M5.1 3.4C5 5.4 5 7.4 5.1 9.1C5.2 10.6 6.2 11.6 7.5 11.6C8.8 11.6 9.8 10.6 9.9 9.1C10 7.4 10 5.4 9.9 3.4" />
      <path d="M7.5 3.4C7.4 9 7.6 14.7 7.5 20.5" />
      <path
        d="M17.2 3.5C15.2 4.3 14.4 6.6 14.4 9.8V13.6H17.2V20.5"
        fill="currentColor"
        fillOpacity="0.12"
      />
    </HandDrawnSvg>
  );
}

export function Wallet(props: MabsIconProps) {
  return (
    <HandDrawnSvg {...props}>
      <rect
        x="3.2"
        y="6.2"
        width="17.6"
        height="13.4"
        rx="2.8"
        fill="currentColor"
        fillOpacity="0.13"
        stroke="none"
      />
      <path d="M5.6 6.2C9.8 6 14 6.1 18.2 6.3C19.8 6.4 20.8 7.2 20.8 8.8C20.7 11.6 20.8 14.4 20.7 17.1C20.6 18.8 19.6 19.6 18 19.7C13.9 19.6 9.7 19.8 5.6 19.6C4 19.5 3.2 18.6 3.2 17C3.3 14.2 3.1 11.4 3.3 8.6C3.4 7 4.2 6.3 5.6 6.2Z" />
      <path d="M4.1 6.4C7.9 5.3 11.8 4.4 15.6 3.6C16.7 3.4 17.7 4 17.9 5.1" />
      <path d="M20.7 11.2H16.6C15.5 11.2 14.8 11.9 14.8 13C14.8 14.1 15.5 14.8 16.6 14.8H20.7" />
      <circle cx="16.8" cy="13" r="0.8" fill="currentColor" stroke="none" />
    </HandDrawnSvg>
  );
}
