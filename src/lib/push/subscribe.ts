export const IOS_ADD_TO_HOME_SCREEN_TIP =
  'Tap Share → Add to Home Screen to unlock iPhone push notifications!';

export type PushOnboardingStatus =
  | 'ios_needs_install'
  | 'unsupported'
  | 'denied'
  | 'granted'
  | 'prompt';

export interface PushEnvironmentInput {
  userAgent?: string;
  maxTouchPoints?: number;
  isStandalone?: boolean;
  hasPushSupport?: boolean;
  permission?: NotificationPermission;
}

export interface PushOnboardingState {
  status: PushOnboardingStatus;
  tip: string | null;
}

export interface SubscribePushResult {
  status: PushOnboardingStatus | 'subscribed' | 'missing_vapid_key' | 'error';
  tip: string | null;
  subscription?: PushSubscription;
  error?: string;
}

function readNavigatorStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(mediaStandalone || nav.standalone === true);
}

export function isIosDevice(
  userAgent?: string,
  maxTouchPoints?: number
): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints =
    maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);

  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports a desktop Macintosh user agent with multi-touch support.
  if (/Macintosh/i.test(ua) && touchPoints > 1) return true;
  return false;
}

export function isIosNonStandalone(env: PushEnvironmentInput = {}): boolean {
  const standalone = env.isStandalone ?? readNavigatorStandalone();
  if (standalone) return false;
  return isIosDevice(env.userAgent, env.maxTouchPoints);
}

export function hasBrowserPushSupport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getPushOnboardingState(
  env: PushEnvironmentInput = {}
): PushOnboardingState {
  if (isIosNonStandalone(env)) {
    return {
      status: 'ios_needs_install',
      tip: IOS_ADD_TO_HOME_SCREEN_TIP,
    };
  }

  const supported = env.hasPushSupport ?? hasBrowserPushSupport();
  if (!supported) {
    return { status: 'unsupported', tip: null };
  }

  const permission =
    env.permission ??
    (typeof Notification !== 'undefined' ? Notification.permission : 'default');

  if (permission === 'denied') {
    return { status: 'denied', tip: null };
  }
  if (permission === 'granted') {
    return { status: 'granted', tip: null };
  }
  return { status: 'prompt', tip: null };
}

export function urlBase64ToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
  const trimmed = base64String.trim();
  const padding = '='.repeat((4 - (trimmed.length % 4)) % 4);
  const base64 = (trimmed + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

const SW_READY_TIMEOUT_MS = 8000;

async function waitForServiceWorkerReady(): Promise<ServiceWorkerRegistration> {
  if (typeof navigator.serviceWorker.getRegistration === 'function') {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (!existing && typeof navigator.serviceWorker.register === 'function') {
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration>((_, reject) => {
        timeoutId = setTimeout(
          () =>
            reject(
              new Error(
                'Service worker took too long to initialize. Try reloading the app.'
              )
            ),
          SW_READY_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

export async function subscribeToPushNotifications(options: {
  vapidPublicKey?: string;
} = {}): Promise<SubscribePushResult> {
  const state = getPushOnboardingState();
  if (state.status === 'ios_needs_install') {
    return { status: 'ios_needs_install', tip: state.tip };
  }
  if (state.status === 'unsupported') {
    return { status: 'unsupported', tip: null };
  }
  if (state.status === 'denied') {
    return { status: 'denied', tip: null };
  }

  const vapidPublicKey =
    options.vapidPublicKey ?? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
  if (!vapidPublicKey.trim()) {
    return {
      status: 'missing_vapid_key',
      tip: null,
      error: 'Push notifications are not configured yet.',
    };
  }

  try {
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return {
        status: permission === 'denied' ? 'denied' : 'prompt',
        tip: null,
      };
    }

    const registration = await waitForServiceWorkerReady();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
    }

    const json = subscription.toJSON();
    const endpoint = json.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!endpoint || !p256dh || !auth) {
      return {
        status: 'error',
        tip: null,
        error: 'Incomplete push subscription returned by browser.',
      };
    }

    const response = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh, auth },
        userAgent: navigator.userAgent,
      }),
    });

    if (!response.ok) {
      return {
        status: 'error',
        tip: null,
        error: 'Failed to save push subscription.',
      };
    }

    return { status: 'subscribed', tip: null, subscription };
  } catch (error) {
    return {
      status: 'error',
      tip: null,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to subscribe to push notifications.',
    };
  }
}

export async function unsubscribeFromPushNotifications(): Promise<boolean> {
  if (!hasBrowserPushSupport()) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return true;

    const endpoint = subscription.endpoint;
    const response = await fetch('/api/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    const unsubscribed = await subscription.unsubscribe();
    return response.ok && unsubscribed;
  } catch {
    return false;
  }
}
