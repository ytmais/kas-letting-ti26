import { googleLogout } from '@react-oauth/google';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiUnauthorizedError,
  fetchCurrentUser,
  loginStudentQuick,
  loginWithGoogleToken,
  updateProfileNim,
} from '../services/kasApi';
import type { UserProfile } from '../types/kas';

const USER_TOKEN_KEY = 'kas_ti26_user_token';
const USER_PROFILE_KEY = 'kas_ti26_user_profile';

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(USER_TOKEN_KEY) || sessionStorage.getItem(USER_TOKEN_KEY);
  } catch {
    return null;
  }
}

function readStoredProfile(): UserProfile | null {
  try {
    if (!readStoredToken()) {
      localStorage.removeItem(USER_PROFILE_KEY);
      sessionStorage.removeItem(USER_PROFILE_KEY);
      return null;
    }
    const raw =
      localStorage.getItem(USER_PROFILE_KEY) || sessionStorage.getItem(USER_PROFILE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  user: UserProfile | null;
  userToken: string | null;
  badges: string[];
  loadingAuth: boolean;
  authError: string | null;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  clearAuthError: () => void;
  loginWithGoogleCredential: (credential: string, nim?: string) => Promise<void>;
  loginWithStudentForm: (input: { email: string; nama: string; nim: string }) => Promise<void>;
  updateNim: (nim: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [userToken, setUserToken] = useState<string | null>(() => readStoredToken());
  const [user, setUser] = useState<UserProfile | null>(() => readStoredProfile());
  const [badges, setBadges] = useState<string[]>([]);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(Boolean(userToken));
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const activeTokenRef = useRef<string | null>(userToken);

  useEffect(() => {
    activeTokenRef.current = userToken;
  }, [userToken]);

  const persistSession = useCallback((token: string | null, profile: UserProfile | null) => {
    try {
      if (token && profile) {
        const serialized = JSON.stringify(profile);
        localStorage.setItem(USER_TOKEN_KEY, token);
        localStorage.setItem(USER_PROFILE_KEY, serialized);
        sessionStorage.setItem(USER_TOKEN_KEY, token);
        sessionStorage.setItem(USER_PROFILE_KEY, serialized);
      } else {
        localStorage.removeItem(USER_TOKEN_KEY);
        localStorage.removeItem(USER_PROFILE_KEY);
        sessionStorage.removeItem(USER_TOKEN_KEY);
        sessionStorage.removeItem(USER_PROFILE_KEY);
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  const logout = useCallback(() => {
    activeTokenRef.current = null;
    persistSession(null, null);
    try {
      googleLogout();
    } catch {
      // Ignore if Google OAuth script is not loaded
    }
    setUserToken(null);
    setUser(null);
    setBadges([]);
    setAuthError(null);
    setLoadingAuth(false);
    setAuthModalOpen(false);
  }, [persistSession]);

  const refreshUser = useCallback(async () => {
    const tokenSnapshot = activeTokenRef.current;
    if (!tokenSnapshot) {
      setLoadingAuth(false);
      return;
    }
    try {
      const data = await fetchCurrentUser(tokenSnapshot);
      if (activeTokenRef.current !== tokenSnapshot) return;
      setUser(data.user);
      setBadges(data.badges || []);
      persistSession(tokenSnapshot, data.user);
    } catch (err) {
      if (activeTokenRef.current !== tokenSnapshot) return;
      if (err instanceof ApiUnauthorizedError) {
        logout();
      }
    } finally {
      if (activeTokenRef.current === tokenSnapshot || !activeTokenRef.current) {
        setLoadingAuth(false);
      }
    }
  }, [logout, persistSession]);

  useEffect(() => {
    if (!userToken) {
      setLoadingAuth(false);
      return;
    }
    void refreshUser();
  }, [userToken, refreshUser]);

  const loginWithGoogleCredential = useCallback(
    async (credential: string, nim?: string) => {
      setAuthError(null);
      setLoadingAuth(true);
      try {
        const res = await loginWithGoogleToken(credential, nim);
        activeTokenRef.current = res.userToken;
        setUserToken(res.userToken);
        setUser(res.user);
        persistSession(res.userToken, res.user);
        setAuthModalOpen(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
        setAuthError(msg);
        throw err;
      } finally {
        setLoadingAuth(false);
      }
    },
    [persistSession]
  );

  const loginWithStudentForm = useCallback(
    async (input: { email: string; nama: string; nim: string }) => {
      setAuthError(null);
      setLoadingAuth(true);
      try {
        const res = await loginStudentQuick(input);
        activeTokenRef.current = res.userToken;
        setUserToken(res.userToken);
        setUser(res.user);
        persistSession(res.userToken, res.user);
        setAuthModalOpen(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal masuk ke akun mahasiswa.';
        setAuthError(msg);
        throw err;
      } finally {
        setLoadingAuth(false);
      }
    },
    [persistSession]
  );

  const updateNim = useCallback(
    async (nim: string) => {
      if (!userToken) throw new Error('Belum login.');
      const res = await updateProfileNim(userToken, nim);
      setUser(res.user);
      persistSession(userToken, res.user);
    },
    [userToken, persistSession]
  );

  const openAuthModal = useCallback(() => {
    setAuthError(null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthError(null);
    setAuthModalOpen(false);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        userToken,
        badges,
        loadingAuth,
        authError,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        clearAuthError,
        loginWithGoogleCredential,
        loginWithStudentForm,
        updateNim,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  }
  return ctx;
}
