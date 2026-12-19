import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import { StudentAssignmentsPage } from "./StudentAssignmentsPage";
import { TeacherAssignmentsPage } from "./TeacherAssignmentsPage";

export function AssignmentsPage() {
  const { user } = useAuth();

  if (user?.role === "teacher") {
    return <TeacherAssignmentsPage />;
  }

  if (user?.role === "student") {
    return <StudentAssignmentsPage />;
  }

  return <AccessRestrictedView role={user?.role} />;
}

