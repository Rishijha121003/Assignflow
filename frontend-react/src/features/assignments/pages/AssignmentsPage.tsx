import { useAuth } from "@/features/auth/useAuth";
import { StudentAssignmentsPage } from "./StudentAssignmentsPage";
import { TeacherAssignmentsPage } from "./TeacherAssignmentsPage";

export function AssignmentsPage() {
  const { user } = useAuth();

  if (user?.role === "teacher") {
    return <TeacherAssignmentsPage />;
  }

  return <StudentAssignmentsPage />;
}

