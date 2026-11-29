import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/StateFeedback";
import type { UserRole } from "@/types/auth";
import { useAuth } from "./useAuth";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { status, user } = useAuth();

  if (status === "checking") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <LoadingState message="Checking your session..." />
      </div>
    );
  }

  if (status === "unauthenticated" || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="p-6">
        <Card className="max-w-lg mx-auto flex flex-col items-center text-center gap-3 py-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Access Restricted</h2>
          <p className="text-sm text-slate-600">
            Your current role (<span className="font-semibold capitalize">{user.role}</span>) does not have permission to view this section.
          </p>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}

