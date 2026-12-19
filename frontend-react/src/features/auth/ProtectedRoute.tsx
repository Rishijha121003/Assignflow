import type { ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/StateFeedback";
import type { UserRole } from "@/types/auth";
import { canAccessRoles, getRoleHomePath, isValidUserRole } from "./roleUtils";
import { useAuth } from "./useAuth";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function AccessRestrictedView({ role }: { role?: string | null }) {
  const safeHome = isValidUserRole(role) ? getRoleHomePath(role) : "/login";
  const label = isValidUserRole(role) ? role : "unknown";

  return (
    <div className="p-6">
      <Card className="max-w-lg mx-auto flex flex-col items-center text-center gap-3 py-10">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Access Restricted</h2>
        <p className="text-sm text-slate-600">
          Your current role (<span className="font-semibold capitalize">{label}</span>) does not
          have permission to view this section.
        </p>
        {isValidUserRole(role) ? (
          <Link
            to={safeHome}
            className="mt-1 inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center rounded-lg border border-[#E5ECFA] bg-[#F5F8FF] px-3.5 text-xs font-semibold text-[#111B3A] hover:bg-[#E8F1FF] transition-colors"
          >
            Return to My Workspace
          </Link>
        ) : null}
      </Card>
    </div>
  );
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

  if (!canAccessRoles(user.role, allowedRoles)) {
    return <AccessRestrictedView role={user.role} />;
  }

  return <>{children}</>;
}

