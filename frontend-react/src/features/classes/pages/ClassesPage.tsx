import { useAuth } from "@/features/auth/useAuth";
import { StudentClassesPage } from "./StudentClassesPage";
import { TeacherClassesPage } from "./TeacherClassesPage";

export function ClassesPage() {
  const { user } = useAuth();

  if (user?.role === "teacher") {
    return <TeacherClassesPage />;
  }

  return <StudentClassesPage />;
}

