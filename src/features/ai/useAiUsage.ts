import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { aiApi } from './aiApi';
import { isAiUsage } from './quota';
import { getCurrentSessionId } from '@/shared/api/httpClient';

const usageEventName = 'accoffice:ai-usage-invalidated';
const usageChannelName = 'accoffice_ai_usage';

export function notifyAiUsageChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(usageEventName));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(usageChannelName);
    channel.postMessage({ type: 'refresh' });
    channel.close();
  }
}

export function useAiUsage(enabled = true) {
  const usageQueryKey = ['ai', 'usage', getCurrentSessionId()];
  const query = useQuery({
    queryKey: usageQueryKey,
    queryFn: async () => {
      const usage: unknown = await aiApi.usage();
      if (!isAiUsage(usage)) {
        throw new Error('API chưa trả đủ thông tin hạn mức mới. Không thể hiển thị số dư chính xác.');
      }
      return usage;
    },
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: enabled ? 60_000 : false,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { void query.refetch(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(usageChannelName);
        channel.onmessage = event => {
          if (event.data?.type === 'refresh') refresh();
        };
      }
    } catch {
      channel = null;
    }
    window.addEventListener(usageEventName, refresh);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener(usageEventName, refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      channel?.close();
    };
  }, [enabled, query.refetch]);

  useEffect(() => {
    const resetAt = query.data?.resetAt;
    if (!enabled || !resetAt) return;
    const delay = Date.parse(resetAt) - Date.now();
    if (delay <= 0) {
      void query.refetch();
      return;
    }
    const timer = window.setTimeout(() => { void query.refetch(); }, Math.min(delay + 100, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [enabled, query.data?.resetAt, query.refetch]);

  return query;
}
