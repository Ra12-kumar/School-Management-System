// Listens for "this area changed" signals and re-reads what is on screen. The signal carries no
// records; every re-read is an ordinary permission checked request.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { currentToken, refreshSession } from '../services/api.js';

const MESSAGE_QUERIES = new Set(['inbox', 'announcements', 'message-log']);

export function useLive(userId) {
  const queryClient = useQueryClient();
  useEffect(() => {
    let timer;
    let everything = false;
    let attempts = 0;
    // WebSocket only: long polling would need sticky sessions once there is more than one server.
    const socket = io({ path: '/socket.io', transports: ['websocket'], auth: (cb) => cb({ token: currentToken() }) });

    const flush = () => {
      const all = everything;
      everything = false;
      queryClient.invalidateQueries(all ? {} : { predicate: (q) => MESSAGE_QUERIES.has(q.queryKey[0]) });
    };
    socket.on('changed', ({ area }) => {
      everything ||= area !== 'messages';
      clearTimeout(timer);
      timer = setTimeout(flush, 400);
    });

    // The server ends the connection when the token runs out. Get a new one and return.
    const renew = () => {
      if (attempts >= 5) return;
      attempts += 1;
      setTimeout(() => refreshSession().then(() => socket.connect()).catch(() => {}), attempts * 1000);
    };
    socket.on('connect', () => {
      attempts = 0;
    });
    socket.on('disconnect', (reason) => reason === 'io server disconnect' && renew());
    socket.on('connect_error', (error) => error.message === 'unauthorized' && renew());

    return () => {
      clearTimeout(timer);
      socket.close();
    };
  }, [userId, queryClient]);
}
