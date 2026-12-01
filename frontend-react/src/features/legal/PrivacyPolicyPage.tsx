import { ArrowLeft, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/features/auth/useAuth";

export function PrivacyPolicyPage() {
  const { status } = useAuth();
  const backTarget = status === "authenticated" ? "/dashboard" : "/login";
  const backLabel = status === "authenticated" ? "Back to Dashboard" : "Back to Sign In";

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 mb-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Data Protection &amp; Privacy Statement</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              How AssignFlow collects, stores, and protects academic data and user records.
            </p>
          </div>

          <Link
            to={backTarget}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </Link>
        </div>

        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900">
          <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Portfolio / Demonstration Project Disclaimer:</strong> AssignFlow is a
            portfolio and placement demonstration project and is not an officially adopted
            institutional production system. This page describes the actual data handling, storage,
            and access-control behavior implemented in the software. No real institutional operator
            identity, formal retention schedule, or dedicated privacy contact is configured.
          </div>
        </div>

        <div className="space-y-4">
          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">1. Purpose and Scope</h2>
            <p>
              AssignFlow is an academic workflow and assignment management platform designed to
              facilitate coursework distribution, file submissions, instructor grading, and academic
              analytics between instructors (teachers) and enrolled students.
            </p>
            <p>
              This Privacy Policy describes the specific personal and academic data processed by the
              application, how that data is stored, and the strict access boundaries enforced by
              software business logic.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Demonstration Project Scope
              </div>
              <p>
                <strong>Operating Organization:</strong>{" "}
                <span>
                  None — AssignFlow is a portfolio/demonstration project with no real institutional
                  operator configured.
                </span>
              </p>
              <p>
                <strong>Effective Date:</strong>{" "}
                <span>
                  Applies to the demonstration deployment only; no formal institutional effective date
                  is defined.
                </span>
              </p>
            </div>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">2. Information We Collect</h2>
            <p>
              AssignFlow collects and processes only the data strictly necessary for academic
              assignment administration:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Account Credentials:</strong> Full name, email address, and an encrypted
                password hash (salted using bcrypt; plaintext passwords are never stored or logged).
              </li>
              <li>
                <strong>Role Designation:</strong> User account classification as either a{" "}
                <em>Teacher</em> (course creator and evaluator) or a <em>Student</em> (course
                participant).
              </li>
              <li>
                <strong>Course &amp; Enrollment Records:</strong> Class names, course join codes,
                academic semester association, subject codes, and class enrollment rosters.
              </li>
              <li>
                <strong>Assignment Materials:</strong> Assignment titles, descriptions, due dates,
                late submission penalty policies, grace periods, and syllabus/assignment PDF
                attachments uploaded by teachers.
              </li>
              <li>
                <strong>Student Submissions &amp; Files:</strong> Uploaded coursework files (in
                supported formats including PDF, DOCX, DOC, TXT, and ZIP up to 10MB), submission
                timestamps, and attempt counts.
              </li>
              <li>
                <strong>Evaluation Records:</strong> Instructor feedback notes, awarded scores,
                grade revision histories, student re-evaluation requests, and deadline extensions.
              </li>
            </ul>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              3. Privacy Wall and Access Controls
            </h2>
            <p>
              AssignFlow enforces strict data isolation and privacy boundaries in application code
              and database queries:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="font-bold text-slate-900 text-xs mb-1">
                  Student Submission Isolation
                </h3>
                <p className="text-xs text-slate-600">
                  Students can view and download only their own uploaded submissions. Cross-student
                  file inspection or download is strictly forbidden and rejected by server
                  authorization guards.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="font-bold text-slate-900 text-xs mb-1">Draft Grade Privacy Wall</h3>
                <p className="text-xs text-slate-600">
                  Instructor grading remarks and provisional scores remain completely invisible to
                  students until the instructor explicitly publishes them through the &ldquo;Release
                  Grades&rdquo; action.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="font-bold text-slate-900 text-xs mb-1">Anonymous Peer Rankings</h3>
                <p className="text-xs text-slate-600">
                  Class leaderboard and comparative analytics anonymize student identities,
                  displaying peer rankings without exposing personal student names or individual
                  scores to classmates.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <h3 className="font-bold text-slate-900 text-xs mb-1">Course Ownership Guard</h3>
                <p className="text-xs text-slate-600">
                  Instructors can only access assignments, submissions, and rosters for classes they
                  created or have been explicitly granted ownership of.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              4. Data Storage, Security, and File Retention
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Database Storage:</strong> All structured relational records (users,
                classes, assignments, submissions, and audit logs) are stored in PostgreSQL within
                an isolated database schema (<code className="font-mono">assignflow</code>).
              </li>
              <li>
                <strong>File Upload Security:</strong> Uploaded assignment documents and student
                submissions are validated by file size (maximum 10MB) and magic-byte inspection
                (%PDF- verification for PDF documents). Uploaded files are stored in the configured
                local storage directory or S3-compatible object storage using cryptographically
                random UUID identifiers to prevent directory traversal and filename collisions.
              </li>
              <li>
                <strong>Session Authentication:</strong> Authentication is handled using JSON Web
                Tokens (JWT) stored in HTTP-only, SameSite-restricted cookies and Bearer headers. In
                production environments, cookies are strictly marked with the{" "}
                <code className="font-mono">Secure</code> flag over HTTPS.
              </li>
              <li>
                <strong>Temporary Export Cleanup:</strong> Bulk export archives (such as ZIP files
                of student submissions) are generated in temporary storage and automatically unlinked
                from the server filesystem immediately following file transmission.
              </li>
              <li>
                <strong>Data Retention:</strong> Course records, submissions, and grade audit
                histories remain stored in the configured PostgreSQL database and file storage
                backend until removed by an authorized administrator or operator; no automated
                retention or purge schedule is enforced by application code (retention period to be
                confirmed by the deploying operator).
              </li>
            </ul>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              5. Data Sharing and Third Parties
            </h2>
            <p>
              AssignFlow does not sell, rent, monetize, or share student or instructor personal data
              with third-party advertisers, data brokers, or external analytics networks.
            </p>
            <p>
              Data processing occurs within the configured demonstration hosting environment
              (frontend, API server, PostgreSQL database, and configured file/object storage).
              In-app notifications are stored in the application database, whereas outbound email
              notifications (SMTP delivery) are deferred to a future version and are not actively
              sent in this release.
            </p>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              6. User Rights and Data Deletion Requests
            </h2>
            <p>
              Users may inspect their profile and course records within the application. Because
              AssignFlow v1.0.0 is a portfolio/demonstration project, no formal institutional
              recordkeeping workflow or automated deletion portal is implemented:
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Administrator Contact
              </div>
              <p>
                No dedicated privacy-officer email is configured in this demonstration project. To
                request inspection or removal of demonstration records, contact the project
                maintainer or environment operator directly.
              </p>
            </div>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              7. Contact and Administrative Governance
            </h2>
            <p>
              Questions regarding the technical operation or privacy practices of this AssignFlow
              installation should be directed to the technical administrator or department head
              responsible for the course management system.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Governance &amp; Contact Scope
              </div>
              <p>
                <strong>Department / Office:</strong>{" "}
                <span>
                  None — no institutional department or administrative office is affiliated with
                  this demonstration project.
                </span>
              </p>
              <p>
                <strong>Address:</strong>{" "}
                <span>
                  Not configured — no physical institutional address is associated with this
                  demonstration deployment.
                </span>
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

