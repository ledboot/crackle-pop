export interface SharePayload {
  title: string;
  text: string;
  url?: string;
}

export type ShareResult = 'shared' | 'copied' | 'failed';

/**
 * Shares a cross-platform challenge code/link across iOS, Android, and Web.
 */
export async function shareChallenge(payload: SharePayload): Promise<ShareResult> {
  const fullText = payload.url ? `${payload.text}\n${payload.url}` : payload.text;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url
      });
      return 'shared';
    } catch (err) {
      // User dismissed native share sheet: fall through to clipboard only if not AbortError
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'failed';
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(fullText);
      return 'copied';
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = fullText;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}

export function buildChallengeUrl(seedCode: string): string | undefined {
  if (typeof window === 'undefined') return undefined;
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', seedCode);
    return url.toString();
  }
  return undefined;
}
