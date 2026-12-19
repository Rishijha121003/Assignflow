import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAssignmentsList } from "@/features/assignments/hooks/useAssignments";
import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import { useInstitutionOverview } from "@/features/institution/hooks/useInstitution";
import { useSemesters } from "@/features/semesters/hooks/useSemesters";
import { StudentDashboard } from "./StudentDashboard";
import { TeacherDashboard } from "./TeacherDashboard";
import { useDashboardData } from "./dashboardApi";

export function DashboardPage() {
  const { user } = useAuth();
  const isAcademicRole = user?.role === "teacher" || user?.role === "student";
  const dashboardQuery = useDashboardData(user?.id, Boolean(user && isAcademicRole));
  const data = dashboardQuery.data;

  const isTeacherPayload = data?.role === "teacher";
  const assignmentsQuery = useAssignmentsList(Boolean(user && isAcademicRole));
  const assignedClassSubjects = useMemo(
    () => (isTeacherPayload ? data.assigned_class_subjects ?? [] : []),
    [isTeacherPayload, data]
  );

  const hasAssignedSemesters = useMemo(
    () => isTeacherPayload && assignedClassSubjects.some((item) => item.semester_id !== null),
    [isTeacherPayload, assignedClassSubjects]
  );
  const semestersQuery = useSemesters(undefined, hasAssignedSemesters);

  const shouldCheckInstitution = Boolean(
    isTeacherPayload && data.my_classes.length === 0 && assignedClassSubjects.length === 0
  );
  const institutionQuery = useInstitutionOverview(shouldCheckInstitution);

  const semesterNames = useMemo(() => {
    const map: Record<number, string> = {};
    for (const sem of semestersQuery.data ?? []) {
      map[sem.id] = sem.name;
    }
    return map;
  }, [semestersQuery.data]);

  if (!isAcademicRole) {
    return <AccessRestrictedView role={user?.role} />;
  }

  if (dashboardQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <LoadingState message="Loading your AssignFlow dashboard..." />
        </CardContent>
      </Card>
    );
  }

  if (dashboardQuery.isError) {
    return (
      <Card>
        <CardContent className="py-10">
          <ErrorState
            message={dashboardQuery.error.message || "Unable to load dashboard data."}
            onRetry={() => void dashboardQuery.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-10">
          <EmptyState
            title="Dashboard unavailable"
            description="No dashboard payload was returned for your account."
          />
        </CardContent>
      </Card>
    );
  }

  if (data.role === "teacher") {
    const hasInstitutionalAssignments =
      assignedClassSubjects.length > 0 &&
      assignedClassSubjects.some((item) => item.academic_unit_id !== null);
    const isInstitutional =
      hasInstitutionalAssignments ||
      assignedClassSubjects.length > 0 ||
      Boolean(institutionQuery.data?.institution) ||
      (shouldCheckInstitution && institutionQuery.isError);

    return (
      <TeacherDashboard
        data={data}
        semesterNames={semesterNames}
        isInstitutional={isInstitutional}
        isCheckingInstitutionScope={shouldCheckInstitution && institutionQuery.isLoading}
        assignments={assignmentsQuery.data}
        isLoadingAssignments={assignmentsQuery.isLoading}
        assignmentsError={
          assignmentsQuery.isError ? assignmentsQuery.error.message : null
        }
        onRetryAssignments={() => void assignmentsQuery.refetch()}
      />
    );
  }

  if (data.role === "student") {
    return <StudentDashboard data={data} assignments={assignmentsQuery.data} />;
  }

  return <AccessRestrictedView role={user?.role} />;
}
