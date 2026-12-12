import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  ApiError,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
  TOKEN_STORAGE_KEY,
} from "../api/client";
import type {
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  UserOut,
} from "../api/types";

export interface AuthContextValue {
  user: UserOut | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  login: (payload: LoginRequest) => Promise<UserOut>;
  register: (payload: RegisterRequest) => Promise<UserOut>;
  logout: () => void;
  refreshUser: () => Promise<UserOut | null>;
  updateProfile: (payload: UpdateProfileRequest) => Promise<UserOut>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const authSyncSeqRef = useRef(0);

  const handleSessionExpiry = useCallback(() => {
    authSyncSeqRef.current += 1;
    clearStoredToken();
    setUser(null);
    setSessionExpired(true);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpiry);
    return () => setUnauthorizedHandler(null);
  }, [handleSessionExpiry]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setIsLoading(false);
      return;
    }

    let active = true;
    api.auth
      .getMe()
      .then((verifiedUser) => {
        if (!active) {
          return;
        }
        setUser(verifiedUser);
        setSessionExpired(false);
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          handleSessionExpiry();
        } else {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [handleSessionExpiry]);

  const login = useCallback(async (payload: LoginRequest): Promise<UserOut> => {
    const syncId = ++authSyncSeqRef.current;
    const result = await api.auth.login(payload);
    if (authSyncSeqRef.current !== syncId) {
      return result.user;
    }
    setStoredToken(result.access_token);
    setUser(result.user);
    setSessionExpired(false);
    return result.user;
  }, []);

  const register = useCallback(async (payload: RegisterRequest): Promise<UserOut> => {
    const syncId = ++authSyncSeqRef.current;
    const result = await api.auth.register(payload);
    if (authSyncSeqRef.current !== syncId) {
      return result.user;
    }
    setStoredToken(result.access_token);
    setUser(result.user);
    setSessionExpired(false);
    return result.user;
  }, []);

  const logout = useCallback(() => {
    authSyncSeqRef.current += 1;
    clearStoredToken();
    setUser(null);
    setSessionExpired(false);
  }, []);

  const refreshUser = useCallback(async (): Promise<UserOut | null> => {
    const syncId = ++authSyncSeqRef.current;
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return null;
    }
    const verifiedUser = await api.auth.getMe();
    if (authSyncSeqRef.current !== syncId) {
      return verifiedUser;
    }
    setUser(verifiedUser);
    return verifiedUser;
  }, []);

  const updateProfile = useCallback(async (payload: UpdateProfileRequest): Promise<UserOut> => {
    const syncId = ++authSyncSeqRef.current;
    const updatedUser = await api.auth.updateMe(payload);
    if (authSyncSeqRef.current !== syncId) {
      return updatedUser;
    }
    setUser(updatedUser);
    return updatedUser;
  }, []);

  useEffect(() => {
    function handleStorageChange(event: StorageEvent) {
      if (event.key !== null && event.key !== TOKEN_STORAGE_KEY) {
        return;
      }
      const nextToken = getStoredToken();
      if (!nextToken) {
        authSyncSeqRef.current += 1;
        setUser(null);
        setSessionExpired(false);
        return;
      }
      const syncId = ++authSyncSeqRef.current;
      setIsLoading(true);
      api.auth
        .getMe()
        .then((verifiedUser) => {
          if (authSyncSeqRef.current === syncId) {
            setUser(verifiedUser);
            setSessionExpired(false);
          }
        })
        .catch((error) => {
          if (authSyncSeqRef.current !== syncId) {
            return;
          }
          if (error instanceof ApiError && error.status === 401) {
            handleSessionExpiry();
          } else {
            setUser(null);
          }
        })
        .finally(() => {
          if (authSyncSeqRef.current === syncId) {
            setIsLoading(false);
          }
        });
    }

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [handleSessionExpiry]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      sessionExpired,
      login,
      register,
      logout,
      refreshUser,
      updateProfile,
    }),
    [user, isLoading, sessionExpired, login, register, logout, refreshUser, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
