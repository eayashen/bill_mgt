import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import type { AllowedMode, User } from '../types';

export const MODE_PRIORITY: AllowedMode[] = ['Approved', 'Checked', 'Received'];

export function sortModesByPriority(modes: AllowedMode[]): AllowedMode[] {
  return MODE_PRIORITY.filter((m) => modes.includes(m));
}

export function getDefaultMode(modes: AllowedMode[]): AllowedMode | null {
  return MODE_PRIORITY.find((m) => modes.includes(m)) ?? null;
}

interface AuthContextValue {
  user: User | null;
  activeMode: AllowedMode | null;
  setActiveMode: (mode: AllowedMode) => void;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  setUserDirect: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [activeMode, setActiveModeState] = useState<AllowedMode | null>(null);
  const [loading, setLoading] = useState(true);

  const syncModeForUser = useCallback((u: User | null, forceDefault = false) => {
    if (!u || !u.allowed_modes.length) {
      setActiveModeState(null);
      return;
    }
    const defaultMode = getDefaultMode(u.allowed_modes);
    setActiveModeState((prev) =>
      !forceDefault && prev && u.allowed_modes.includes(prev) ? prev : defaultMode
    );
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setActiveModeState(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.me();
      setUser(me);
      syncModeForUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
      setActiveModeState(null);
    } finally {
      setLoading(false);
    }
  }, [syncModeForUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (identifier: string, password: string) => {
    const res = await api.login(identifier, password);
    setStoredToken(res.access_token);
    setUser(res.user);
    syncModeForUser(res.user, true);
    return res.user;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setActiveModeState(null);
  };

  const setActiveMode = (mode: AllowedMode) => {
    if (user && user.allowed_modes.includes(mode)) {
      setActiveModeState(mode);
    }
  };

  const setUserDirect = (updated: User) => {
    setUser(updated);
    syncModeForUser(updated);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        activeMode,
        setActiveMode,
        loading,
        login,
        logout,
        refreshUser,
        setUserDirect,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
