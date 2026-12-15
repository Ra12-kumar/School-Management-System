import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, refreshSession, setAccessToken, setSessionEndHandler } from '../services/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({ status: 'loading', user: null });

  const clear = useCallback(() => {
    setAccessToken(null);
    queryClient.clear();
    setState({ status: 'guest', user: null });
  }, [queryClient]);

  const loadUser = useCallback(async () => {
    const user = await api.get('/auth/me');
    setState({ status: 'ready', user });
  }, []);

  useEffect(() => {
    setSessionEndHandler(clear);
    refreshSession().then(loadUser).catch(clear);
  }, [clear, loadUser]);

  const value = useMemo(() => {
    const start = async (path, body) => {
      const { accessToken } = await api.post(path, body);
      queryClient.clear();
      setAccessToken(accessToken);
      await loadUser();
    };
    return {
      ...state,
      can: (permission) => Boolean(state.user?.permissions.includes(permission)),
      login: (body) => start('/auth/login', body),
      registerSchool: (body) => start('/auth/register-school', body),
      logout: async () => {
        await api.post('/auth/logout').catch(() => {});
        clear();
      },
      logoutAll: async () => {
        await api.post('/auth/logout-all');
        clear();
      },
      reload: loadUser,
    };
  }, [state, queryClient, loadUser, clear]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
