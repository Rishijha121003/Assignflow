import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { StudentDashboard } from "./StudentDashboard";
import { TeacherDashboard } from "./TeacherDashboard";
import { useDashboardData } from "./dashboardApi";

export function DashboardPage() {
  const { user } = useAuth();
  const dashboardQuery = useDashboardData(user?.id, Boolean(user));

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

  const data = dashboardQuery.data;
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
    return <TeacherDashboard data={data} />;
  }

  return <StudentDashboard data={data} />;
}
