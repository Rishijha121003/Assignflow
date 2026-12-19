import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { registerUnauthorizedHandler, setStoredToken } from "@/lib/api/client";
import type { LoginPayload, RegisterPayload, UserResponse } from "@/types/auth";
import {
  MfaChallengeRequiredError,
  fetchCurrentUser,
  loginWithCredentials,
  logoutSession,
  registerAccount,
} from "./authApi";
import { isValidUserRole } from "./roleUtils";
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
      if (!isValidUserRole(me.role)) {
        throw new Error("Unsupported account role returned by server.");
      }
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
      if (res.mfa_required && res.mfa_challenge_token) {
        throw new MfaChallengeRequiredError(
          res.mfa_challenge_token,
          res.mfa_expires_in_seconds ?? 300
        );
      }
      if (!res.user || !isValidUserRole(res.user.role)) {
        setStoredToken(null);
        throw new Error("Unsupported account role returned by server.");
      }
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
      if (!res.user || !isValidUserRole(res.user.role)) {
        setStoredToken(null);
        throw new Error("Unsupported account role returned by server.");
      }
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
    try {
      await logoutSession();
    } catch (err) {
      console.warn("Logout API request failed; local session cleared.", err);
    } finally {
      setStoredToken(null);
      setUser(null);
      setStatus("unauthenticated");
      setSessionExpired(false);
      handlingUnauthorizedRef.current = false;
      queryClient.clear();
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider value={{ status, user, sessionExpired, login, register, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

