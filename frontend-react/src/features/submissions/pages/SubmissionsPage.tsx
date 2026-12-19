import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import { StudentSubmissionsPage } from "./StudentSubmissionsPage";
import { TeacherSubmissionsPage } from "./TeacherSubmissionsPage";

export function SubmissionsPage() {
  const { user } = useAuth();

  if (user?.role === "teacher") {
    return <TeacherSubmissionsPage />;
  }

  if (user?.role === "student") {
    return <StudentSubmissionsPage />;
  }

  return <AccessRestrictedView role={user?.role} />;
}

