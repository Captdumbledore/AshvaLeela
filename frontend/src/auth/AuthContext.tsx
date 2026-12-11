import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
} from "../api/client";
import type { LoginRequest, RegisterRequest, UserOut } from "../api/types";

export interface AuthContextValue {
  user: UserOut | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  login: (payload: LoginRequest) => Promise<UserOut>;
  register: (payload: RegisterRequest) => Promise<UserOut>;
  logout: () => void;
  refreshUser: () => Promise<UserOut | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);

  const handleSessionExpiry = useCallback(() => {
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
    const result = await api.auth.login(payload);
    setStoredToken(result.access_token);
    setUser(result.user);
    setSessionExpired(false);
    return result.user;
  }, []);

  const register = useCallback(async (payload: RegisterRequest): Promise<UserOut> => {
    const result = await api.auth.register(payload);
    setStoredToken(result.access_token);
    setUser(result.user);
    setSessionExpired(false);
    return result.user;
  }, []);

  const logout = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setSessionExpired(false);
  }, []);

  const refreshUser = useCallback(async (): Promise<UserOut | null> => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return null;
    }
    const verifiedUser = await api.auth.getMe();
    setUser(verifiedUser);
    return verifiedUser;
  }, []);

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
    }),
    [user, isLoading, sessionExpired, login, register, logout, refreshUser]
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
