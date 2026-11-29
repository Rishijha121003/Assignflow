import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { RouteErrorBoundary } from '@/components/ui/RouteErrorBoundary'
import { LoadingState } from '@/components/ui/StateFeedback'
import { AuthPage } from '@/features/auth/AuthPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'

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

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AuthPage />} />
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
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route
            path="/dashboard"
            element={
              <LazyRoute>
                <DashboardPage />
              </LazyRoute>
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
              <LazyRoute>
                <ClassesPage />
              </LazyRoute>
            }
          />
          <Route
            path="/assignments"
            element={
              <LazyRoute>
                <AssignmentsPage />
              </LazyRoute>
            }
          />
          <Route
            path="/submissions"
            element={
              <LazyRoute>
                <SubmissionsPage />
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
              <LazyRoute>
                <ResourcesPage />
              </LazyRoute>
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
              <LazyRoute>
                <AnalyticsPage />
              </LazyRoute>
            }
          />
          <Route
            path="/calendar"
            element={
              <LazyRoute>
                <CalendarPage />
              </LazyRoute>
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

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

