import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

import { clearChatView, refreshChatView } from './chat-api';

// Serialize view changes across screens, including a new room opening before the old clear completes.
let requests = Promise.resolve();

function enqueue(action: () => Promise<void>) {
  requests = requests.then(action).catch(() => {
    // A failed refresh is retried on the next heartbeat; failed clears expire on the server.
  });
  return requests;
}

export function useChatViewPresence(token: string, roomId: number, enabled: boolean) {
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let viewId: string | undefined;
    let pendingView: string | undefined;

    function refresh() {
      const current = viewId;
      if (!current || pendingView === current) return;
      pendingView = current;
      void enqueue(async () => {
        if (viewId === current) await refreshChatView(token, roomId, current);
      }).finally(() => { if (pendingView === current) pendingView = undefined; });
    }

    function start() {
      if (viewId) return;
      viewId = randomUUID();
      refresh();
    }

    function stop() {
      const previous = viewId;
      viewId = undefined;
      if (previous) void enqueue(() => clearChatView(token, previous));
    }

    if (AppState.currentState === 'active' || AppState.currentState === null) start();
    const timer = setInterval(refresh, 8000);
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') start();
      else stop();
    });
    return () => {
      clearInterval(timer);
      listener.remove();
      stop();
    };
  }, [enabled, roomId, token]));
}
