import type { AiImageInput, AiImageMediaType } from '@/lib/ai/claude';

export const MAX_AI_IMAGES = 3;
const MAX_DIMENSION_PX = 1400;
const JPEG_QUALITY = 0.82;

const ALLOWED_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export async function prepareAiImageData(file: File): Promise<AiImageInput> {
  const mime = file.type.toLowerCase();
  if (!mime.startsWith('image/')) {
    throw new Error('Please pick an image file.');
  }

  if (
    typeof window !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    typeof document !== 'undefined'
  ) {
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(
        1,
        MAX_DIMENSION_PX / Math.max(bitmap.width, bitmap.height, 1)
      );
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
        bitmap.close?.();
        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const comma = dataUrl.indexOf(',');
        const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
        return { mediaType: 'image/jpeg', base64 };
      }
      bitmap.close?.();
    } catch {
      // Fall through to FileReader fallback.
    }
  }

  const dataUrl = await readFileAsDataUrl(file);
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const mediaType: AiImageMediaType = ALLOWED_TYPES.has(mime)
    ? (mime as AiImageMediaType)
    : 'image/jpeg';
  return { mediaType, base64 };
}
