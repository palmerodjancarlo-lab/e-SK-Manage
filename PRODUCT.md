# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, designed for equally; neither outranks the other (confirmed by the team, 2026-11-10).

- **SK officials of Barangay Tawiran** — the SK Chairperson (who is also the system admin), Secretary, Treasurer, and Kagawad. They plan programs, record and approve money, schedule events, take attendance, and prepare official reports.
- **KK members (kabataan), ages 15–30, residents of Barangay Tawiran** — they register, follow announcements and events, check in to events by QR code, earn and redeem points, and view how the SK spends its funds.

## Product Purpose

e-SK Manage is the project and financial management system of the Sangguniang Kabataan of Barangay Tawiran, Sta. Cruz, Marinduque. It replaces the SK's existing manual process with one place where officials create, monitor, and report on programs and funds, and where the youth can see that work.

Success means real, continued use by SK Tawiran after the capstone defense — real officials, real records, long-term upkeep — not only a passing demo.

## Positioning

Built around how this SK actually works: every peso is charged to a PPA (program, project, activity), spending counts only after the Chairperson approves it, and the official documents (ABYIP, CBYDP, Financial Report) are generated from those same records. The youth see the approved result, so transparency is a by-product of the officials' normal work rather than a separate task.

## Operating Context

- Three role-based areas: **Head Console** (Chairperson/admin), **SK Console** (Secretary, Treasurer, Kagawad, each seeing only their modules), **Member Portal** (kabataan).
- Money flow: Chairperson records funds → Treasurer (or Chairperson) records an expense from a receipt (scan, photo, or typed) and charges it to a PPA → Chairperson approves, rejects, or voids with a reason.
- Events: officers create events, show a time-limited QR code at the venue, members scan to check in; officers can mark present someone who cannot scan, and print a blank sign-in sheet as paper backup.
- Residency: the Chairperson verifies each member's residency. Unverified members can attend, but their points are held until verified.
- Rewards: members request a reward, points are deducted, and an officer hands it over in person. Rewards and points are managed by the Secretary and Chairperson.
- Reports are printed or exported to Excel for submission, with signatories (ABYIP: Prepared by SK Secretary, Certified by SK Treasurer, Approved by SK Chairperson).
- Used through a web browser on desktops, laptops, and mobile phones (Software Requirements, Accessibility).

## Capabilities and Constraints

**Capabilities (built):** registration with email verification; role-based login; dashboards per role; programs/projects/activities with ABYIP/CBYDP plan details, progress updates, photos, and files; funds, expenses, receipt reading, PPA linking, budget utilization; published budget for members; announcements; meetings and events with calendar, RSVP, volunteers, QR check-in, attendance downloads, feedback, and minutes; points, leaderboard, rewards and redemption; ABYIP, CBYDP, and Financial Report; audit logs.

**Binding constraints (confirmed):**

- **Official formats.** ABYIP, CBYDP, and financial reports must follow the government formats the SK submits. Their structure, columns, and signatories are not a design decision.
- **Transparency and audit.** Every money action must be traceable. Nothing is deleted: wrong entries are voided with a reason, edits keep the original values, saved expenses cannot be edited, and actions appear in Audit Logs. Report figures come from the records and are not typed over (the beginning balance is the one entered value).
- Members only ever see approved information: approved spending, programs marked "Show to kabataan", and the budget figure the Chairperson publishes.

**Terminology:** PPA; ABYIP; CBYDP; KK member / kabataan; Head Console; SK Console; Member Portal; Audit Logs (not "Audit Trail"); Feedback (not "Saloobin"); Financial report (not "Accomplishment report").

**Stack (existing):** React + Vite + Tailwind frontend on Vercel; Express + MongoDB backend on Render.

**Undecided:** the SK Kagawad's duties and page (kept minimal until the team consults the SK Chairperson); formal testing (UAT, cross-browser, ISO 25010) is scheduled after the pre-defense.

## Brand Commitments

- Product name: **e-SK Manage**. Organization: **Sangguniang Kabataan ng Barangay Tawiran**, Sta. Cruz, Marinduque.
- Slogan: "Kabataang Tawiran, Kaagapay sa Kaunlaran".
- Logo: `frontend/public/sk-logo.svg`.
- The interface is in English (the kabataan greeting was changed from "Kumusta" to English at the team's request).
- An existing visual system is recorded at `design-system/e-sk-manage/MASTER.md`; init did not review or change it.

## Evidence on Hand

- Live system: https://e-sk-manage.vercel.app (API: https://e-sk-manage-api.onrender.com).
- Software Requirements (Deliverable No. 3) and a 75-case test plan written against it.
- Capstone manuscript (appendices outdated).
- The live database currently holds test data only. There are no testimonials, usage statistics, or adoption results yet — future work must not invent any.

## Product Principles

1. **The record is the source.** Reports, dashboards, and the members' view all derive from the same approved records; nothing is retyped or decorated.
2. **Nothing disappears.** Corrections are voids and logged edits, never deletions.
3. **Each role sees its own job.** Officials get the tools for their position; members get a simpler, read-only view of approved information.
4. **Official documents look official.** Government formats are followed exactly; design effort goes into filling them correctly, not restyling them.
5. **Built to be used after the defense.** Decisions favor what SK Tawiran can keep running over what only demos well.

## Accessibility & Inclusion

Must be usable by people with basic computer knowledge, on both phones and laptops (Software Requirements: Usability, Accessibility). No formal accessibility standard has been set.
