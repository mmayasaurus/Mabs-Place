import { Phone, PhoneCall, Video } from '@/components/icons';

export interface PartnerCallBarProps {
  partnerName: string;
  phone: string | null;
  facetimeHandle: string | null;
}

export function buildCallHref(
  kind: 'facetime' | 'facetime-audio' | 'tel',
  handle: string | null,
): string | null {
  if (!handle) return null;
  const trimmed = handle.trim();
  if (!trimmed) return null;

  if (kind === 'tel') {
    const cleaned = trimmed.replace(/[\s().-]/g, '');
    if (!cleaned) return null;
    if (/^\d{10}$/.test(cleaned)) {
      return `tel:+1${cleaned}`;
    }
    return `tel:${cleaned}`;
  }

  const cleaned = trimmed.includes('@')
    ? trimmed.replace(/\s+/g, '')
    : trimmed.replace(/[\s().-]/g, '');
  if (!cleaned) return null;
  if (!cleaned.includes('@') && /^\d{10}$/.test(cleaned)) {
    return `${kind}://+1${cleaned}`;
  }

  return `${kind}://${cleaned}`;
}

export function PartnerCallBar({
  partnerName,
  phone,
  facetimeHandle,
}: PartnerCallBarProps) {
  const faceTimeTarget = facetimeHandle?.trim() ? facetimeHandle : phone;
  const videoHref = buildCallHref('facetime', faceTimeTarget);
  const audioHref = buildCallHref('facetime-audio', faceTimeTarget);
  const phoneHref = buildCallHref('tel', phone);

  const controls = [
    {
      key: 'video',
      href: videoHref,
      label: `FaceTime Video ${partnerName}`,
      Icon: Video,
    },
    {
      key: 'audio',
      href: audioHref,
      label: `FaceTime Audio ${partnerName}`,
      Icon: PhoneCall,
    },
    {
      key: 'phone',
      href: phoneHref,
      label: `Call ${partnerName}`,
      Icon: Phone,
    },
  ];

  return (
    <div
      role="group"
      aria-label={`Quick call controls for ${partnerName}`}
      className="flex items-center gap-1 rounded-full border border-border-subtle bg-surface-muted/80 p-1"
    >
      {controls.map(({ key, href, label, Icon }) => {
        const baseClasses =
          'inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage';

        if (!href) {
          return (
            <button
              key={key}
              type="button"
              disabled
              aria-label={label}
              title={`${label} (not configured)`}
              className={`${baseClasses} cursor-not-allowed text-ink-muted/50`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          );
        }

        return (
          <a
            key={key}
            href={href}
            aria-label={label}
            title={label}
            className={`${baseClasses} text-sage-ink hover:bg-sage-soft hover:text-ink`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </a>
        );
      })}
    </div>
  );
}
