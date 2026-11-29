import glob
import io
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent.parent
REACT_DIR = ROOT / "frontend-react"
VENV_PY = ROOT / ".venv" / "bin" / "python"

CHROME_BINS = glob.glob("/home/rishi/.cache/ms-playwright/chromium-1234/**/chrome", recursive=True)
if not CHROME_BINS:
    raise RuntimeError("Cached Chromium binary not found")
CHROME_BIN = CHROME_BINS[0]

SAMPLE_PDF = (
    b"%PDF-1.4\n"
    b"1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
    b"2 0 obj<</Type/Pages/Count 2/Kids[3 0 R 4 0 R]>>endobj\n"
    b"3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\n"
    b"4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\n"
    b"xref\n0 5\n"
    b"0000000000 65535 f \n"
    b"0000000009 00000 n \n"
    b"0000000054 00000 n \n"
    b"0000000113 00000 n \n"
    b"0000000176 00000 n \n"
    b"trailer<</Size 5/Root 1 0 R>>\nstartxref\n239\n%%EOF\n"
)


def build_minimal_docx(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            "</Relationships>",
        )
        zf.writestr(
            "word/_rels/document.xml.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" '
            'Target="javascript:window.parent.__docxLinkMarker=\'EXECUTED\'" TargetMode="External"/>'
            "</Relationships>",
        )
        wide_cells = "".join(
            f"<w:tc><w:p><w:r><w:t>COL{i}_LONG_UNBROKEN_CELL_VALUE_1234567890</w:t></w:r></w:p></w:tc>"
            for i in range(1, 9)
        )
        wide_table = f"<w:tbl><w:tr>{wide_cells}</w:tr><w:tr>{wide_cells}</w:tr></w:tbl>"
        long_unbroken = "https://assignflow.example.com/" + ("unbrokenSegment_" * 10)
        zf.writestr(
            "word/document.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            f"<w:body>"
            f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>"
            f"<w:p><w:r><w:t>{long_unbroken}</w:t></w:r></w:p>"
            f"{wide_table}"
            "<w:p><w:r><w:t>&lt;script&gt;window.parent.__docxScriptMarker='EXECUTED';&lt;/script&gt;</w:t></w:r></w:p>"
            "<w:p><w:r><w:t>&lt;img src=x onerror=\"window.parent.__docxEventMarker='EXECUTED'\"&gt;</w:t></w:r></w:p>"
            '<w:p><w:hyperlink r:id="rId2"><w:r><w:t>Malicious Link</w:t></w:r></w:hyperlink></w:p>'
            "</w:body>"
            "</w:document>",
        )
    return buf.getvalue()


def wait_for_http(url: str, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status < 500:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError(f"Timed out waiting for {url}")


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="assignflow_e2e_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        db_file = tmp_path / "e2e.db"
        uploads_dir = tmp_path / "uploads"
        uploads_dir.mkdir(parents=True, exist_ok=True)
        sample_pdf_path = tmp_path / "question.pdf"
        sample_pdf_path.write_bytes(SAMPLE_PDF)
        sample_pdf_v2_path = tmp_path / "question_v2.pdf"
        sample_pdf_v2_path.write_bytes(SAMPLE_PDF + b"%v2\n")
        sample_docx_path = tmp_path / "submission.docx"
        sample_docx_path.write_bytes(build_minimal_docx("AssignFlow DOCX E2E Content"))

        backend_script = tmp_path / "run_backend.py"
        backend_script.write_text(
            f"""
import sys
from pathlib import Path
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
import uvicorn

sys.path.insert(0, {str(ROOT / 'backend')!r})
import app.db.session as db_session_module
import app.main as main_module
from app.core.config import settings
from app.db.session import Base, get_db
from app.main import app

engine = create_engine("sqlite:///{db_file}", connect_args={{"check_same_thread": False}})
@event.listens_for(engine, "connect")
def _attach(dbapi_conn, _):
    dbapi_conn.execute("ATTACH DATABASE '{db_file}' AS assignflow")
    dbapi_conn.execute("PRAGMA foreign_keys=ON")

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
db_session_module.engine = engine
db_session_module.SessionLocal = SessionLocal
main_module.SessionLocal = SessionLocal

def override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_get_db
settings.UPLOAD_DIR = Path({str(uploads_dir / 'assignments')!r})
settings.SUBMISSIONS_UPLOAD_DIR = Path({str(uploads_dir / 'submissions')!r})
settings.STAGING_UPLOAD_DIR = Path({str(uploads_dir / 'staging')!r})
settings.RESOURCES_UPLOAD_DIR = Path({str(uploads_dir / 'resources')!r})
for d in (settings.UPLOAD_DIR, settings.SUBMISSIONS_UPLOAD_DIR, settings.STAGING_UPLOAD_DIR, settings.RESOURCES_UPLOAD_DIR):
    d.mkdir(parents=True, exist_ok=True)

Base.metadata.create_all(bind=engine)
uvicorn.run(app, host="127.0.0.1", port=8011, log_level="warning")
""",
            encoding="utf-8",
        )

        backend_proc = subprocess.Popen([str(VENV_PY), str(backend_script)], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        vite_env = os.environ.copy()
        vite_env["VITE_PROXY_TARGET"] = "http://127.0.0.1:8011"
        vite_proc = subprocess.Popen(
            ["npx", "vite", "--port", "5176", "--host", "127.0.0.1"],
            cwd=str(REACT_DIR),
            env=vite_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        try:
            wait_for_http("http://127.0.0.1:8011/api/health")
            wait_for_http("http://127.0.0.1:5176/login")

            base_url = "http://127.0.0.1:5176"
            results: list[str] = []
            page_errors: list[str] = []

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True, executable_path=CHROME_BIN)
                print(f"BROWSER_VERSION={browser.version}")

                # --- TEACHER CONTEXT (Desktop 1440x900) ---
                t_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
                page = t_ctx.new_page()
                page.on("pageerror", lambda err: page_errors.append(str(err)))

                # 1. Public legal pages & favicon for unauthenticated visitors, then Register Teacher
                page.goto(f"{base_url}/privacy")
                page.get_by_role("heading", name="Privacy Policy").wait_for()
                page.goto(f"{base_url}/terms")
                page.get_by_role("heading", name="Terms & Conditions").wait_for()
                fav_status = page.evaluate("fetch('/favicon.svg').then(r => r.status)")
                assert fav_status == 200, f"Expected favicon 200, got {fav_status}"

                page.goto(f"{base_url}/login")
                page.get_by_role("heading", name="Create your account").wait_for()
                for vw, vh in ((1440, 900), (375, 812)):
                    page.set_viewport_size({"width": vw, "height": vh})
                    assert not page.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                        f"AuthPage overflow at {vw}x{vh}"
                    )
                page.set_viewport_size({"width": 1440, "height": 900})
                # Verify animated split-screen switching: Register (Left) -> Login (Right) -> Register (Left)
                reg_section = page.get_by_role("region", name="Create your account")
                reg_box = reg_section.bounding_box()
                reg_section.get_by_role("button", name="Sign In", exact=True).click()
                login_section = page.get_by_role("region", name="Welcome back")
                login_section.wait_for()
                login_box = login_section.bounding_box()
                assert reg_box and login_box and login_box["x"] > reg_box["x"], (
                    f"Expected Login panel on the right half: reg={reg_box}, login={login_box}"
                )
                login_section.get_by_role("button", name="Create Account", exact=True).click()
                reg_section.wait_for()
                reg_section.get_by_label("Full Name").fill("Dr. Jane Foster")
                reg_section.get_by_label("Email Address").fill("teacher.e2e@assignflow.edu")
                reg_section.get_by_label("Password", exact=True).fill("TeacherPass123!")
                reg_section.get_by_label("Role").select_option("teacher")
                reg_section.locator('button[type="submit"]').click()
                page.wait_for_url("**/dashboard")
                page.get_by_text("Welcome back, Dr.!").wait_for()
                results.append("1. Teacher register & dashboard: PASS")

                # 2. Responsive overflow check across all 6 viewports on Teacher Dashboard
                for vw, vh in ((1440, 900), (1280, 800), (1024, 768), (768, 1024), (390, 844), (375, 812)):
                    page.set_viewport_size({"width": vw, "height": vh})
                    assert not page.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                        f"Teacher dashboard overflow at {vw}x{vh}"
                    )
                page.set_viewport_size({"width": 1440, "height": 900})
                results.append("2. Teacher dashboard 6-viewport no horizontal overflow: PASS")

                # 3. Command palette keyboard accessibility (Ctrl+K, Tab wrap, Shift+Tab wrap, Escape from close & option, focus restoration)
                trigger = page.get_by_role("button", name="Open quick page navigation")
                trigger.focus()
                page.keyboard.press("Control+k")
                pal_input = page.get_by_label("Filter navigation destinations")
                pal_input.wait_for()
                page.wait_for_function("document.activeElement?.getAttribute('aria-label') === 'Filter navigation destinations'")

                # Tab from last element wraps to search input
                close_btn = page.get_by_role("button", name="Close quick navigation")
                last_opt = page.locator('[role="option"]').last
                last_opt.focus()
                page.keyboard.press("Tab")
                assert page.evaluate("document.activeElement.getAttribute('aria-label') === 'Filter navigation destinations'")

                # Shift+Tab from first element wraps to last option
                page.keyboard.press("Shift+Tab")
                assert page.evaluate("document.activeElement.getAttribute('role') === 'option'")

                # Escape from option restores trigger focus & releases focus trap
                page.keyboard.press("Escape")
                page.locator('[role="dialog"]').wait_for(state="detached")
                page.wait_for_function("document.activeElement?.getAttribute('aria-label') === 'Open quick page navigation'")

                # Escape from close button restores trigger focus
                page.keyboard.press("Control+k")
                pal_input.wait_for()
                close_btn.focus()
                page.keyboard.press("Escape")
                page.locator('[role="dialog"]').wait_for(state="detached")
                page.wait_for_function("document.activeElement?.getAttribute('aria-label') === 'Open quick page navigation'")

                # Filter & Enter navigation to /semesters
                page.keyboard.press("Control+k")
                pal_input.fill("Semesters")
                page.keyboard.press("Enter")
                page.wait_for_url("**/semesters")
                results.append("3. Command palette Ctrl+K, Tab/Shift+Tab trap, Escape focus restore & navigation: PASS")

                # 4. Create Semester + Archive/Finalize confirmation dialog checks
                page.get_by_role("button", name="Create Semester").first.click()
                page.get_by_label("Semester Name").fill("Fall 2026")
                page.get_by_label("Academic Year").fill("2026-2027")
                page.get_by_role("button", name="Create Semester").last.click()
                page.get_by_text("Fall 2026").wait_for()
                page.get_by_role("button", name="Finalize").first.click()
                page.get_by_text("permanent", exact=False).first.wait_for()
                page.get_by_role("button", name="Cancel").click()
                results.append("4. Semester create & Finalize confirmation dialog: PASS")

                # 5. Create Class & capture Join Code
                page.goto(f"{base_url}/classes")
                page.get_by_role("button", name="Create Class").first.click()
                page.get_by_label("Class Name").fill("Compiler Design")
                page.get_by_role("button", name="Create Class").last.click()
                page.get_by_text("Compiler Design").wait_for()
                join_code = page.locator("button.tracking-wider").first.inner_text().strip()
                assert len(join_code) >= 4
                results.append(f"5. Class create (join_code={join_code}): PASS")

                # 6. Create Assignment 1 (PDF) + Assignment 2 (DOCX target)
                page.goto(f"{base_url}/assignments")
                page.get_by_role("button", name="Create Assignment").first.click()
                page.get_by_label("Title").fill("Lab 1: Lexical Analysis")
                page.get_by_label("Subject").fill("Compiler Design")
                page.get_by_label("Max Marks").fill("75.5")
                page.get_by_label("Grace Period (mins)").fill("15")
                page.get_by_label("Late Penalty (%)").fill("12.5")
                page.locator('form input[type="file"]').set_input_files(str(sample_pdf_path))
                page.locator('form button[type="submit"]').click()
                page.get_by_text("Lab 1: Lexical Analysis").first.wait_for(timeout=10000)
                results.append("6. Assignment create with PDF & decimal policy fields: PASS")

                # 7. Edit Assignment 1 with replacement PDF
                page.get_by_role("button", name="Edit").first.click()
                page.get_by_label("Max Marks").fill("80")
                page.locator('form input[type="file"]').set_input_files(str(sample_pdf_v2_path))
                page.locator('form button[type="submit"]').click()
                page.get_by_text("80").first.wait_for(timeout=10000)
                results.append("7. Assignment update with replacement PDF: PASS")

                # Create Assignment 2 (Unit 2) for DOCX preview E2E
                page.get_by_role("button", name="Create Assignment").first.click()
                page.get_by_label("Title").fill("Lab 2: DOCX Report")
                page.get_by_label("Subject").fill("Compiler Design")
                page.get_by_label("Unit").fill("2")
                page.get_by_label("Instructions / Description").fill("Upload a DOCX report.")
                page.locator('form button[type="submit"]').click()
                page.get_by_text("Lab 2: DOCX Report").first.wait_for(timeout=10000)

                # --- STUDENT CONTEXT (Tablet 768x1024 -> Mobile 375x812) ---
                s_ctx = browser.new_context(viewport={"width": 768, "height": 1024}, accept_downloads=True)
                spage = s_ctx.new_page()
                spage.on("pageerror", lambda err: page_errors.append(str(err)))

                spage.goto(f"{base_url}/login")
                s_reg = spage.get_by_role("region", name="Create your account")
                s_reg.get_by_label("Full Name").fill("Miles Morales")
                s_reg.get_by_label("Email Address").fill("student.e2e@assignflow.edu")
                s_reg.get_by_label("Password", exact=True).fill("StudentPass123!")
                s_reg.get_by_label("Role").select_option("student")
                s_reg.locator('button[type="submit"]').click()
                spage.wait_for_url("**/dashboard")

                # Join class
                spage.goto(f"{base_url}/classes")
                spage.get_by_role("button", name="Join Class").first.click()
                spage.get_by_label("Invite Code").fill(join_code)
                spage.get_by_role("button", name="Join Class").last.click()
                spage.get_by_text("Compiler Design").wait_for()
                results.append("8. Student register & join class: PASS")

                # Student role guard check
                spage.goto(f"{base_url}/semesters")
                spage.get_by_text("Access Restricted").wait_for()
                results.append("9. Student role guard on /semesters: PASS")

                # Student submits PDF to Lab 1 & DOCX to Lab 2
                spage.goto(f"{base_url}/assignments")
                spage.locator(".af-glass-card", has_text="Lab 1: Lexical Analysis").get_by_role("button", name="Upload Work").click()
                spage.locator('form input[type="file"]').set_input_files(str(sample_pdf_path))
                spage.get_by_role("button", name="Submit Work").click()
                spage.locator('[role="dialog"]').get_by_text("Submitted", exact=False).first.wait_for()
                spage.keyboard.press("Escape")
                spage.locator('[role="dialog"]').wait_for(state="detached")
                spage.locator(".af-glass-card", has_text="Lab 1: Lexical Analysis").get_by_text("View Submission").wait_for()

                spage.locator(".af-glass-card", has_text="Lab 2: DOCX Report").get_by_role("button", name="Upload Work").click()
                spage.locator('form input[type="file"]').set_input_files(str(sample_docx_path))
                spage.get_by_role("button", name="Submit Work").click()
                spage.locator('[role="dialog"]').get_by_text("Submitted", exact=False).first.wait_for()
                spage.keyboard.press("Escape")
                spage.locator('[role="dialog"]').wait_for(state="detached")
                spage.locator(".af-glass-card", has_text="Lab 2: DOCX Report").get_by_text("View Submission").wait_for()
                results.append("10. Student PDF & DOCX submission uploads: PASS")

                # --- QUICK SIGN VERIFY, HISTORY, REVOKE & UNAUTHORIZED STUDENT REJECTION ---
                page.goto(f"{base_url}/quick-sign")
                page.get_by_role("button", name="Verify").first.click()
                page.get_by_role("button", name="Revoke").first.wait_for()

                page.get_by_role("button", name="Audit log for Miles Morales").first.click()
                page.get_by_text("Verified", exact=False).first.wait_for()
                page.get_by_role("button", name="Close").first.click()

                page.get_by_role("button", name="Revoke").first.click()
                page.get_by_label("Mandatory Audit Reason").fill("Needs physical signature check")
                page.get_by_role("button", name="Revoke Verification").click()
                page.get_by_role("button", name="Verify").first.wait_for()

                unauth_verify_status = spage.evaluate(
                    "fetch('/api/submissions/1/verify', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({verification_type:'physical_sign'})}).then(r => r.status)"
                )
                assert unauth_verify_status == 403, f"Expected 403, got {unauth_verify_status}"
                results.append("11. Quick Sign verify, history, revoke & student 403 rejection: PASS")

                # --- TEACHER GRADING (DRAFT -> MASKING -> RELEASE) & DOCX PREVIEW IN CHROMIUM ---
                page.goto(f"{base_url}/assignments")
                # Open Lab 1 Submissions (first or matching row)
                lab1_row = page.locator("tr", has_text="Lab 1: Lexical Analysis")
                lab1_row.get_by_role("button", name="Submissions").click()
                page.locator('[role="dialog"] input[type="number"]').first.fill("72")
                page.get_by_placeholder("Constructive comments...").fill("Private draft feedback")
                page.locator('[role="dialog"] input[type="checkbox"]').first.check()
                page.get_by_role("button", name="Save Grade").click()
                page.get_by_text("Saved as draft grade.").wait_for()

                # Student checks /submissions: draft grade & feedback must be masked
                spage.goto(f"{base_url}/submissions")
                spage.get_by_text("Lab 1: Lexical Analysis").first.wait_for()
                sub_api_data = spage.evaluate("fetch('/api/submissions').then(r => r.json())")
                assert all(item.get("grade") is None and item.get("feedback") is None for item in sub_api_data), f"Draft leaked: {sub_api_data}"
                assert spage.get_by_text("Private draft feedback").count() == 0
                results.append("12. Teacher draft grade saved & masked from student (API + DOM): PASS")

                # Teacher releases grade
                page.get_by_role("button", name="Release", exact=True).first.click()
                page.get_by_text("Grade released to student.").wait_for()
                page.get_by_role("button", name="Close").first.click()

                # Student refreshes /submissions and sees released grade & feedback
                spage.reload()
                spage.get_by_text("72").first.wait_for()
                spage.get_by_text("Private draft feedback").first.wait_for()
                results.append("13. Teacher grade release visible to student after refresh: PASS")

                # Teacher opens Lab 1 Submissions and verifies multi-page PDF preview scaling (desktop & mobile)
                lab1_row.get_by_role("button", name="Submissions").click()
                with page.expect_response(lambda r: "/preview" in r.url and r.status == 200) as pdf_resp_info:
                    page.get_by_role("button", name="Preview").first.click()
                pdf_ct = (pdf_resp_info.value.headers.get("content-type") or "").lower()
                assert "application/pdf" in pdf_ct, f"Expected application/pdf, got {pdf_ct}"
                pdf_iframe = page.locator('[role="dialog"] iframe').last
                pdf_iframe.wait_for()
                assert pdf_iframe.get_attribute("sandbox") is None
                for vw, vh in ((1440, 900), (375, 812)):
                    page.set_viewport_size({"width": vw, "height": vh})
                    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                    assert not page.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                        f"PDF preview modal overflowed at {vw}x{vh}"
                    )
                    iframe_box = pdf_iframe.bounding_box()
                    assert iframe_box and iframe_box["width"] <= vw and iframe_box["height"] > 200
                page.set_viewport_size({"width": 1440, "height": 900})
                page.get_by_role("button", name="Close dialog").last.click()
                page.get_by_role("button", name="Close").first.click()

                # Teacher opens Lab 2 Submissions and previews DOCX (wide table + long unbroken text + XSS) in sandboxed iframe
                page.evaluate(
                    "window.__docxScriptMarker='SAFE'; window.__docxEventMarker='SAFE'; window.__docxLinkMarker='SAFE';"
                )
                lab2_row = page.locator("tr", has_text="Lab 2: DOCX Report")
                lab2_row.get_by_role("button", name="Submissions").click()
                with page.expect_response(lambda r: "/preview" in r.url and r.status == 200) as preview_resp_info:
                    page.get_by_role("button", name="Preview").first.click()
                preview_resp = preview_resp_info.value
                ct = (preview_resp.headers.get("content-type") or "").lower()
                assert "text/html" in ct, f"Expected text/html for {preview_resp.url}, got {ct}"

                iframe_el = page.locator('[role="dialog"] iframe')
                iframe_el.wait_for()
                assert iframe_el.get_attribute("sandbox") == ""
                assert (iframe_el.get_attribute("src") or "").startswith("blob:")
                docx_frame = page.frame_locator('[role="dialog"] iframe')
                docx_frame.get_by_text("AssignFlow DOCX E2E Content").wait_for()
                for vw, vh in ((1440, 900), (375, 812)):
                    page.set_viewport_size({"width": vw, "height": vh})
                    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                    assert not page.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                        f"DOCX preview modal overflowed at {vw}x{vh}"
                    )
                    iframe_box = iframe_el.bounding_box()
                    table_box = docx_frame.locator("table").first.bounding_box()
                    assert iframe_box and table_box, "Missing DOCX iframe or table bounding box"
                    assert table_box["width"] <= iframe_box["width"] + 1, (
                        f"DOCX wide table overflowed iframe at {vw}x{vh}: table={table_box['width']} > iframe={iframe_box['width']}"
                    )
                page.set_viewport_size({"width": 1440, "height": 900})
                # Verify neutralized hyperlink and unchanged parent document markers
                assert docx_frame.locator('a[href^="javascript:"]').count() == 0
                markers = page.evaluate(
                    "[window.__docxScriptMarker, window.__docxEventMarker, window.__docxLinkMarker]"
                )
                assert markers == ["SAFE", "SAFE", "SAFE"], f"Parent markers mutated: {markers}"
                # Close preview dialog
                page.keyboard.press("Escape")
                results.append("14. PDF & DOCX (wide table/unbroken text) preview scaling (desktop & mobile) + sandbox='' XSS block: PASS")

                # All remaining teacher routes + desktop & mobile no-overflow checks
                for route_path in (
                    "/semesters",
                    "/classes",
                    "/assignments",
                    "/submissions",
                    "/quick-sign",
                    "/resources",
                    "/reports",
                    "/analytics",
                    "/calendar",
                    "/settings",
                ):
                    page.goto(f"{base_url}{route_path}")
                    page.wait_for_load_state("networkidle")
                    for vw, vh in ((1440, 900), (375, 812)):
                        page.set_viewport_size({"width": vw, "height": vh})
                        assert not page.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                            f"Teacher route {route_path} overflowed at {vw}x{vh}"
                        )
                page.set_viewport_size({"width": 1440, "height": 900})
                results.append("15. All teacher routes load cleanly without errors or horizontal overflow: PASS")

                page.route("**/api/semesters/9999/archive", lambda route: route.fulfill(status=403, body='{"detail":"Forbidden"}', content_type="application/json"))
                assert page.evaluate("fetch('/api/semesters/9999/archive', {method:'POST'}).then(r => r.status)") == 403
                assert "/login" not in page.url
                results.append("16. 403 does not log out user: PASS")

                page.route("**/api/notifications", lambda route: route.fulfill(status=401, body='{"detail":"Token expired"}', content_type="application/json"))
                page.goto(f"{base_url}/dashboard")
                page.get_by_text("Your session has expired. Please sign in again.").wait_for()
                results.append("17. Protected 401 session-expiry redirect & notice: PASS")

                # Student Dashboard 6-viewport responsive + mobile dialog overflow checks
                for vw, vh in ((1440, 900), (1280, 800), (1024, 768), (768, 1024), (390, 844), (375, 812)):
                    spage.set_viewport_size({"width": vw, "height": vh})
                    assert not spage.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                        f"Student dashboard overflow at {vw}x{vh}"
                    )
                spage.keyboard.press("Control+k")
                spage.get_by_label("Filter navigation destinations").wait_for()
                assert not spage.evaluate("document.documentElement.scrollWidth > window.innerWidth")
                spage.keyboard.press("Escape")
                for route_path in (
                    "/classes",
                    "/assignments",
                    "/submissions",
                    "/resources",
                    "/analytics",
                    "/calendar",
                    "/settings",
                ):
                    spage.goto(f"{base_url}{route_path}")
                    spage.wait_for_load_state("networkidle")
                    spage.set_viewport_size({"width": 375, "height": 812})
                    assert not spage.evaluate("document.documentElement.scrollWidth > window.innerWidth"), (
                        f"Student route {route_path} overflowed at 375x812"
                    )
                results.append("18. Student dashboard 6-viewport, mobile dialog & all student routes no overflow: PASS")

                browser.close()

            assert not page_errors, f"Uncaught page errors: {page_errors}"
            for r in results:
                print(r)
            print("E2E_ALL_PASSED")
        finally:
            vite_proc.terminate()
            backend_proc.terminate()
            vite_proc.wait(timeout=5)
            backend_proc.wait(timeout=5)


if __name__ == "__main__":
    main()
