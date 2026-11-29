import { useAuth } from "@/features/auth/useAuth";
import { StudentSubmissionsPage } from "./StudentSubmissionsPage";
import { TeacherSubmissionsPage } from "./TeacherSubmissionsPage";

export function SubmissionsPage() {
  const { user } = useAuth();

  if (user?.role === "teacher") {
    return <TeacherSubmissionsPage />;
  }

  return <StudentSubmissionsPage />;
}

