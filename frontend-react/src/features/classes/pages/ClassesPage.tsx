import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import { StudentClassesPage } from "./StudentClassesPage";
import { TeacherClassesPage } from "./TeacherClassesPage";

export function ClassesPage() {
  const { user } = useAuth();

  if (user?.role === "teacher") {
    return <TeacherClassesPage />;
  }

  if (user?.role === "student") {
    return <StudentClassesPage />;
  }

  return <AccessRestrictedView role={user?.role} />;
}

