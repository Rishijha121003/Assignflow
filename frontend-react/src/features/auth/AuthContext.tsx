import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { registerUnauthorizedHandler, setStoredToken } from "@/lib/api/client";
import type { LoginPayload, RegisterPayload, UserResponse } from "@/types/auth";
import {
  fetchCurrentUser,
  loginWithCredentials,
  logoutSession,
  registerAccount,
} from "./authApi";
import { AuthContext, type AuthStatus } from "./useAuth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("checking");
  const [user, setUser] = useState<UserResponse | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const queryClient = useQueryClient();
  const statusRef = useRef<AuthStatus>(status);
  const handlingUnauthorizedRef = useRef(false);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      if (statusRef.current !== "authenticated" || handlingUnauthorizedRef.current) {
        return;
      }
      handlingUnauthorizedRef.current = true;
      statusRef.current = "unauthenticated";
      setStoredToken(null);
      setUser(null);
      setStatus("unauthenticated");
      setSessionExpired(true);
      queryClient.clear();
    });
  }, [queryClient]);

  const refreshSession = useCallback(async () => {
    setStatus("checking");
    try {
      const me = await fetchCurrentUser();
      setUser(me);
      setStatus("authenticated");
      setSessionExpired(false);
      handlingUnauthorizedRef.current = false;
    } catch {
      setStoredToken(null);
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await loginWithCredentials(payload);
      setUser(res.user);
      setStatus("authenticated");
      setSessionExpired(false);
      handlingUnauthorizedRef.current = false;
      queryClient.clear();
      return res.user;
    },
    [queryClient]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const res = await registerAccount(payload);
      setUser(res.user);
      setStatus("authenticated");
      setSessionExpired(false);
      handlingUnauthorizedRef.current = false;
      queryClient.clear();
      return res.user;
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    await logoutSession();
    setUser(null);
    setStatus("unauthenticated");
    setSessionExpired(false);
    handlingUnauthorizedRef.current = false;
    queryClient.clear();
  }, [queryClient]);

  return (
    <AuthContext.Provider value={{ status, user, sessionExpired, login, register, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

