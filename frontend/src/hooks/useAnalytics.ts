import { useEffect } from 'react';
import { dataSourceConfig } from '../config/kasConfig';

const SESSION_KEY = 'kas_ti26_session_id';

export function getOrCreateSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `ses_${crypto.randomUUID().slice(0, 12)}`
        : `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(SESSION_KEY, generated);
    return generated;
  } catch {
    return `ses_temp_${Date.now().toString(36)}`;
  }
}

function detectDeviceInfo(): { deviceType: 'Mobile' | 'Desktop'; browser: string } {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'Desktop', browser: 'Browser' };
  }

  const ua = navigator.userAgent;
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return {
    deviceType: isMobile ? 'Mobile' : 'Desktop',
    browser,
  };
}

export interface TrackPayload {
  action: string;
  label: string;
  page: string;
  nama?: string;
  nim?: string;
}

export async function trackActivity(payload: TrackPayload): Promise<void> {
  if (dataSourceConfig.mode === 'sheets') return;

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 5000);

  try {
    const sessionId = getOrCreateSessionId();
    const { deviceType, browser } = detectDeviceInfo();
    const base = dataSourceConfig.backendUrl || '';

    await fetch(`${base}/api/analytics/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        action: payload.action,
        label: payload.label,
        page: payload.page,
        deviceType,
        browser,
        nama: payload.nama,
        nim: payload.nim,
      }),
      keepalive: true,
      signal: controller.signal,
    });
  } catch {
    // Silent fail: background analytics never disrupts UX
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export function useTrackPageView(page: string, label: string): void {
  useEffect(() => {
    void trackActivity({
      action: 'page_view',
      label,
      page,
    });
  }, [page, label]);
}
