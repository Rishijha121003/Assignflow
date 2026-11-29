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
            <strong>Institutional Notice:</strong> This privacy statement reflects the exact
            operational capabilities and technical implementation of the AssignFlow software.
            Specific institutional ownership, governing legal entities, and support contacts must
            be reviewed and customized prior to institutional deployment (marked below with{" "}
            <code className="font-mono">[REVERT/CONFIRM]</code> tags).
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
                Owner Confirmation Required
              </div>
              <p>
                <strong>Operating Organization:</strong>{" "}
                <span>[REVERT/CONFIRM: Educational Institution or Organization Legal Name]</span>
              </p>
              <p>
                <strong>Effective Date:</strong>{" "}
                <span>[REVERT/CONFIRM: Launch Date / Academic Term Start]</span>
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
                <strong>Account Credentials:</strong> Full name, institutional email address, and an
                encrypted password hash (salted using bcrypt; plaintext passwords are never stored
                or logged).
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
                (%PDF- verification for PDF documents). Uploaded files are stored on isolated server
                storage using cryptographically random UUID identifiers to eliminate directory
                traversal risks.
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
                histories are retained for the duration of the active academic period or as mandated
                by the institution&apos;s data retention policy.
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
              Data processing is confined strictly to the operating institution&apos;s designated
              hosting environment. If optional automated email notifications are activated by the
              operator, outbound notification emails (e.g. deadline reminders or grade release
              alerts) are routed via the institution&apos;s configured SMTP provider.
            </p>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              6. User Rights and Data Deletion Requests
            </h2>
            <p>
              Users have the right to access, inspect, and request corrections to their academic
              profile information. Because academic evaluation records may be subject to
              institutional recordkeeping requirements, data deletion and account termination
              requests are handled in coordination with the institutional administrator:
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Owner Confirmation Required
              </div>
              <p>
                To request data inspection, account closure, or removal of submitted files, contact
                the designated system administrator:
              </p>
              <p>
                <strong>Administrator Contact:</strong>{" "}
                <span>
                  [REVERT/CONFIRM: Designated Privacy Officer / Admin Email, e.g.
                  privacy@assignflow.edu]
                </span>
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
                Owner Confirmation Required
              </div>
              <p>
                <strong>Department / Office:</strong>{" "}
                <span>[REVERT/CONFIRM: Department of Academic Computing / IT Services]</span>
              </p>
              <p>
                <strong>Address:</strong> <span>[REVERT/CONFIRM: Campus / Postal Address]</span>
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

