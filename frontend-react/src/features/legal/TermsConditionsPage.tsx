import { ArrowLeft, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/features/auth/useAuth";

export function TermsConditionsPage() {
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
              <span>Platform Terms of Service</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Terms &amp; Conditions
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Rules, guidelines, and responsibilities governing use of the AssignFlow platform.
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
            institutional production system. These terms describe the platform workflows and
            validation rules implemented in software; no real institutional honor code, legal
            entity, or governing jurisdiction is configured.
          </div>
        </div>

        <div className="space-y-4">
          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">1. Acceptance of Terms</h2>
            <p>
              By registering for, accessing, or using AssignFlow, instructors and students agree to
              comply with and be bound by these Terms and Conditions and the accompanying Privacy
              Policy. If you do not agree to these terms, you must not access or use the platform.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Demonstration Project Scope
              </div>
              <p>
                <strong>Institution / Operator:</strong>{" "}
                <span>
                  None — AssignFlow is a portfolio/demonstration project with no real institutional
                  operator configured.
                </span>
              </p>
              <p>
                <strong>Academic Unit:</strong>{" "}
                <span>
                  Simulated course, semester, and assignment workflows for demonstration purposes.
                </span>
              </p>
            </div>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              2. Account Registration and Security
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Account Integrity:</strong> Users must register with valid email addresses
                for demonstration use. You are responsible for all activities conducted under your
                user account.
              </li>
              <li>
                <strong>Role Boundaries:</strong> Users must register under their legitimate
                academic role (Teacher or Student). Impersonating an instructor, using false
                credentials, or attempting to register as an instructor without authorization is
                strictly prohibited.
              </li>
              <li>
                <strong>Credential Confidentiality:</strong> You are responsible for maintaining the
                confidentiality of your password. You must notify the administrator immediately if
                you suspect unauthorized access to your account.
              </li>
            </ul>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              3. Coursework Submissions and Academic Integrity
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Academic Honesty:</strong> Coursework, code, essays, and files submitted
                through AssignFlow are expected to follow course instructions and applicable
                academic integrity standards.
              </li>
              <li>
                <strong>File Formats &amp; Limits:</strong> Uploaded submission files must strictly
                comply with supported file extensions (.pdf, .docx, .doc, .txt, .zip) and must not
                exceed the maximum file size limit (10MB). Submissions containing non-conforming or
                unparseable formats may be rejected by system validation.
              </li>
              <li>
                <strong>Submission Deadlines &amp; Policies:</strong> Coursework submissions are
                subject to deadlines configured by the instructor. Assignments configured to reject
                late work will automatically reject attempts after the specified due date and grace
                period. Late submissions, where permitted by policy, are subject to automated
                deduction percentages set by the instructor.
              </li>
              <li>
                <strong>Audit Logging:</strong> All submissions, resubmission attempts, timestamped
                receipts, and file replacements are recorded in immutable audit logs accessible to
                course instructors.
              </li>
            </ul>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              4. Instructor Authority and Evaluation
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Course Administration:</strong> Instructors have full authority to create
                classes, issue enrollment codes, publish assignments, set submission policies,
                extend deadlines, and evaluate student work.
              </li>
              <li>
                <strong>Grading &amp; Grade Release:</strong> Evaluative marks, rubrics, and
                feedback entered by instructors remain drafts until explicitly released by the
                instructor. Once released, grades are finalized in accordance with course syllabus
                rules.
              </li>
              <li>
                <strong>Re-evaluation &amp; Corrections:</strong> Students may submit re-evaluation
                requests through the platform subject to instructor review. Instructors retain final
                authority on all grade adjustments and corrections, which are recorded in the system
                audit log.
              </li>
            </ul>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">5. Prohibited Activities</h2>
            <p>Users of AssignFlow must strictly refrain from any of the following activities:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Uploading executable files, scripts, viruses, malware, or corrupted archives
                designed to compromise server infrastructure or peer devices.
              </li>
              <li>
                Attempting directory traversal, SQL injection, CSV formula manipulation, or
                unauthorized API bypass to access other students&apos; files or instructor grading
                dashboards.
              </li>
              <li>
                Sharing course join codes or assignment materials with unauthorized individuals
                outside the enrolled class.
              </li>
              <li>
                Running automated scrapers, denial-of-service tools, or load-testing scripts against
                the application without prior written authorization from the system administrator.
              </li>
            </ul>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">
              6. Service Availability and Disclaimers
            </h2>
            <p>
              AssignFlow is provided to the academic community on an &ldquo;as is&rdquo; and
              &ldquo;as available&rdquo; basis. While system architecture includes automated health
              checks, database connection recovery, and transactional data integrity safeguards, the
              platform operators do not guarantee uninterrupted or error-free operation.
            </p>
            <p>
              Students are strongly encouraged to retain local copies of all submitted coursework
              and to submit assignments well in advance of published deadlines to prevent
              unexpected network or technical disruptions.
            </p>
          </Card>

          <Card className="p-6 space-y-3 text-sm text-slate-700">
            <h2 className="text-base font-bold text-slate-900">7. Suspension and Termination</h2>
            <p>
              The environment operator reserves the right to suspend or remove demonstration
              accounts, course enrollments, or uploaded test data for misuse or violations of these
              Terms and Conditions.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                Jurisdiction &amp; Inquiries
              </div>
              <p>
                <strong>Governing Law &amp; Jurisdiction:</strong>{" "}
                <span>
                  Not configured — AssignFlow is a portfolio/demonstration project without a
                  specified institutional governing jurisdiction.
                </span>
              </p>
              <p>
                <strong>Appeals &amp; Inquiries:</strong>{" "}
                <span>
                  No institutional appeals email is configured; inquiries regarding the demonstration
                  environment should be directed to the project maintainer.
                </span>
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

