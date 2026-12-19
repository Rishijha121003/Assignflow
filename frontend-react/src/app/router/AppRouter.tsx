import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { RouteErrorBoundary } from '@/components/ui/RouteErrorBoundary'
import { LoadingState } from '@/components/ui/StateFeedback'
import { AuthPage } from '@/features/auth/AuthPage'
import { ActivateAccountPage } from '@/features/auth/ActivateAccountPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { getRoleHomePath } from '@/features/auth/roleUtils'
import { useAuth } from '@/features/auth/useAuth'
import {
  canRoleAccessNotificationRoute,
  resolveNotificationRoute,
} from '@/features/notifications/types/notification'

const AdminOverviewPage = lazy(() =>
  import('@/features/institution/pages/AdminOverviewPage').then((m) => ({
    default: m.AdminOverviewPage,
  })),
)
const AdminUnitsPage = lazy(() =>
  import('@/features/institution/pages/AdminUnitsPage').then((m) => ({
    default: m.AdminUnitsPage,
  })),
)
const AdminTeachersPage = lazy(() =>
  import('@/features/institution/pages/AdminTeachersPage').then((m) => ({
    default: m.AdminTeachersPage,
  })),
)
const AdminSemestersPage = lazy(() =>
  import('@/features/institution/pages/AdminSemestersPage').then((m) => ({
    default: m.AdminSemestersPage,
  })),
)
const AdminClassesPage = lazy(() =>
  import('@/features/institution/pages/AdminClassesPage').then((m) => ({
    default: m.AdminClassesPage,
  })),
)
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const SemestersPage = lazy(() =>
  import('@/features/semesters/pages/SemestersPage').then((m) => ({ default: m.SemestersPage })),
)
const ClassesPage = lazy(() =>
  import('@/features/classes/pages/ClassesPage').then((m) => ({ default: m.ClassesPage })),
)
const AssignmentsPage = lazy(() =>
  import('@/features/assignments/pages/AssignmentsPage').then((m) => ({
    default: m.AssignmentsPage,
  })),
)
const SubmissionsPage = lazy(() =>
  import('@/features/submissions/pages/SubmissionsPage').then((m) => ({
    default: m.SubmissionsPage,
  })),
)
const TeacherGradingPage = lazy(() =>
  import('@/features/submissions/pages/TeacherGradingPage').then((m) => ({
    default: m.TeacherGradingPage,
  })),
)
const StudentGradesFeedbackPage = lazy(() =>
  import('@/features/submissions/pages/StudentGradesFeedbackPage').then((m) => ({
    default: m.StudentGradesFeedbackPage,
  })),
)
const NotificationsPage = lazy(() =>
  import('@/features/notifications/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
)
const ProfilePage = lazy(() =>
  import('@/features/settings/pages/ProfilePage').then((m) => ({
    default: m.ProfilePage,
  })),
)
const QuickSignPage = lazy(() =>
  import('@/features/verification/pages/QuickSignPage').then((m) => ({ default: m.QuickSignPage })),
)
const ResourcesPage = lazy(() =>
  import('@/features/resources/pages/ResourcesPage').then((m) => ({ default: m.ResourcesPage })),
)
const ReportsPage = lazy(() =>
  import('@/features/reports/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
)
const AnalyticsPage = lazy(() =>
  import('@/features/analytics/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)
const CalendarPage = lazy(() =>
  import('@/features/calendar/pages/CalendarPage').then((m) => ({ default: m.CalendarPage })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const PrivacyPolicyPage = lazy(() =>
  import('@/features/legal/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })),
)
const TermsConditionsPage = lazy(() =>
  import('@/features/legal/TermsConditionsPage').then((m) => ({
    default: m.TermsConditionsPage,
  })),
)

function LazyRoute({ children }: { children: ReactNode }) {
  return (
    <RouteErrorBoundary>
      <Suspense
        fallback={
          <div className="py-12">
            <LoadingState message="Loading page..." />
          </div>
        }
      >
        {children}
      </Suspense>
    </RouteErrorBoundary>
  )
}

function RoleHomeRedirect() {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <LoadingState message="Checking your session..." />
      </div>
    )
  }

  if (status === 'authenticated' && user) {
    if (location.pathname === '/' && location.hash) {
      const hashTarget = resolveNotificationRoute(location.hash)
      if (hashTarget && canRoleAccessNotificationRoute(user.role, hashTarget)) {
        return <Navigate to={hashTarget} replace />
      }
    }
    return <Navigate to={getRoleHomePath(user.role)} replace />
  }

  return <Navigate to="/login" replace />
}

export function AppRoutes() {
  return (
    <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/activate" element={<ActivateAccountPage />} />
        <Route
          path="/privacy"
          element={
            <LazyRoute>
              <PrivacyPolicyPage />
            </LazyRoute>
          }
        />
        <Route
          path="/terms"
          element={
            <LazyRoute>
              <TermsConditionsPage />
            </LazyRoute>
          }
        />

        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<RoleHomeRedirect />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <LazyRoute>
                  <AdminOverviewPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/units"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <LazyRoute>
                  <AdminUnitsPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/teachers"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <LazyRoute>
                  <AdminTeachersPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/semesters"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <LazyRoute>
                  <AdminSemestersPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/classes"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <LazyRoute>
                  <AdminClassesPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <DashboardPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />

          <Route
            path="/semesters"
            element={
              <ProtectedRoute allowedRoles={['teacher']}>
                <LazyRoute>
                  <SemestersPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/classes"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <ClassesPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/assignments"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <AssignmentsPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/submissions"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <SubmissionsPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/grading"
            element={
              <ProtectedRoute allowedRoles={['teacher']}>
                <LazyRoute>
                  <TeacherGradingPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/grades"
            element={
              <ProtectedRoute allowedRoles={['student']}>
                <LazyRoute>
                  <StudentGradesFeedbackPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <LazyRoute>
                <NotificationsPage />
              </LazyRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <LazyRoute>
                <ProfilePage />
              </LazyRoute>
            }
          />
          <Route
            path="/quick-sign"
            element={
              <ProtectedRoute allowedRoles={['teacher']}>
                <LazyRoute>
                  <QuickSignPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/resources"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <ResourcesPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute allowedRoles={['teacher']}>
                <LazyRoute>
                  <ReportsPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <AnalyticsPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/calendar"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'student']}>
                <LazyRoute>
                  <CalendarPage />
                </LazyRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <LazyRoute>
                <SettingsPage />
              </LazyRoute>
            }
          />
        </Route>

        <Route path="*" element={<RoleHomeRedirect />} />
      </Routes>
  )
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}

