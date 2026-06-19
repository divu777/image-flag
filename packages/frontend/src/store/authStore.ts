import { create } from "zustand";
import { api, setAccessToken } from "../api/client";

interface AuthState {
  email: string | null;
  isAuthenticated: boolean;
  initializing: boolean;
  init: () => Promise<void>;
  signup: (email: string, password: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  email: null,
  isAuthenticated: false,
  initializing: true,

  async init() {
    // The access token only ever lives in memory, so a page reload loses it.
    // The refresh token survives as an httpOnly cookie, so silently exchange
    // it for a new access token on app load instead of logging the user out.
    try {
      const res = await api.refresh();
      setAccessToken(res.accessToken);
      set({ email: res.email, isAuthenticated: true, initializing: false });
    } catch {
      set({ isAuthenticated: false, initializing: false });
    }
  },

  async signup(email, password) {
    const res = await api.signup(email, password);
    setAccessToken(res.accessToken);
    set({ email: res.email, isAuthenticated: true });
  },

  async login(email, password) {
    const res = await api.login(email, password);
    setAccessToken(res.accessToken);
    set({ email: res.email, isAuthenticated: true });
  },

  async logout() {
    await api.logout().catch(() => {});
    setAccessToken(null);
    set({ email: null, isAuthenticated: false });
  },
}));
