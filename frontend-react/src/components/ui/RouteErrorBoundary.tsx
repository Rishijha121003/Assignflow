import { Component, type ErrorInfo, type ReactNode } from 'react'

interface RouteErrorBoundaryProps {
  children: ReactNode
}

interface RouteErrorBoundaryState {
  hasError: boolean
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Route loading failed:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-12 max-w-md rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center"
        >
          <h2 className="text-base font-bold text-slate-900">Unable to load this page</h2>
          <p className="mt-2 text-xs text-slate-600">
            A network error or application update may have interrupted loading. Reload the page to
            try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#3478F6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB] cursor-pointer"
          >
            Reload
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

