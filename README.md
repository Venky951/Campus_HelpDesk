# 🏫 Campus_HelpDesk

A comprehensive full-stack web application built to streamline campus management processes. This platform provides a centralized and efficient interface for students and staff to manage and resolve campus-related queries effectively.

---

## 🚀 Key Features

* **Query Management System:** Submit, track, and resolve helpdesk tickets in real-time.
* **Role-Based Access:** Dedicated interfaces for students and administrative staff.
* **Responsive UI:** Built with modern CSS frameworks for a seamless experience across devices.
* **Scalable Architecture:** Designed for easy maintenance and future feature integration.

---

## 🛠 Tech Stack

This project leverages modern web technologies to ensure performance and maintainability:

* **Frontend:** HTML5, CSS3, Tailwind CSS, JavaScript (ES6+)
* **Backend:** Node.js, Express.js
* **Database:** MongoDB
* **Development Tools:** Git, PostCSS, NPM

---

## ⚙️ Installation & Setup

Follow these steps to run the project locally:

### 1. Clone the Repository

```bash
git clone https://github.com/Venky951/Campus_HelpDesk.git
cd Campus_HelpDesk
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the root directory and add the following:

```env
MONGO_URI=your_mongodb_connection_string
SESSION_SECRET=replace_with_a_long_random_secret
NODE_ENV=development
PORT=3000
```

Required variables:

- `MONGO_URI`: MongoDB connection string for the application database and session store.
- `SESSION_SECRET`: A long, unique secret used to sign session cookies. Never commit or share this value.

Optional variables:

- `NODE_ENV`: Use `production` for production deployment; defaults to development behavior when omitted.
- `PORT`: HTTP port; defaults to `3000`.

The application validates `MONGO_URI` and `SESSION_SECRET` before initializing the database or session store and exits with a configuration error if either is missing.

GridFS attachments are stored in MongoDB. Orphan cleanup is intentionally not run automatically: uploads create a GridFS file before the ticket reference is saved, so an automatic cleanup job could delete a valid in-progress upload. Use a separately controlled maintenance process with an upload grace period and operational locking before removing confirmed orphaned files.

### Integration tests

Database-backed HTTP tests are intentionally separate from `npm test`. They require an explicit MongoDB URI in `INTEGRATION_MONGO_URI`; the application never falls back to `MONGO_URI` for these tests.

The URI must target a database named `campus_helpdesk_test_<name>`, and it must not target the database named by `MONGO_URI`. The test harness verifies these rules before connecting, drops only the verified disposable database, and closes both the Mongoose and session-store connections afterward.

For example, with a separately configured local MongoDB instance:

```powershell
$env:INTEGRATION_MONGO_URI = "mongodb://127.0.0.1:27017/campus_helpdesk_test_local"
npm run test:integration
```

If `INTEGRATION_MONGO_URI` is not set, the integration tests are reported as skipped because no safe disposable database target is available. A malformed URI, a non-MongoDB URI, a missing database name, a database name outside the `campus_helpdesk_test_<name>` pattern, or a target matching `MONGO_URI` fails closed instead of running destructive cleanup.

The integration suite creates deterministic users and tickets, exercises real HTTP requests with persistent sessions and CSRF tokens, and removes all test data by dropping only the verified test database. Do not point it at production or a normal development database.

### GridFS attachment orphan reports

Attachments use the `attachments` GridFS bucket. Each uploaded file has a metadata record in `attachments.files` and one or more binary chunk records in `attachments.chunks`; the ticket stores the file identifier in `attachment.fileId`.

An orphan can be caused by a failed request after the GridFS upload has finished but before the ticket reference is saved, or by an interrupted/inconsistent GridFS write. A file is not considered a deletion candidate merely because it is old or unreferenced. The report:

- protects files referenced by any ticket;
- reports recent files as protected until the minimum age has elapsed;
- reports recent and older incomplete files in separate categories; neither category is eligible for review because its chunk sequence does not match the file length and chunk size;
- reports chunks whose `files_id` has no corresponding file record separately; and
- treats files owned by another or unknown application as uncertain.

The report is detection-only. It never deletes files or chunks, is never run automatically, and does not expose file contents or filenames. Completed, owned, unreferenced files older than the configured threshold are listed as `eligibleForReview`; this is not permission to delete. The default minimum age is 24 hours; configure a more conservative value with `GRIDFS_ORPHAN_MIN_AGE_HOURS` (at least 1 hour).

To run a dry-run report, use only a disposable database:

```powershell
$env:GRIDFS_CLEANUP_MONGO_URI = "mongodb://127.0.0.1:27017/campus_helpdesk_test_local"
$env:GRIDFS_ORPHAN_MIN_AGE_HOURS = "48"
npm run gridfs:orphan-report
```

The command requires an explicit `GRIDFS_CLEANUP_MONGO_URI` whose database name matches `campus_helpdesk_test_<name>`. It refuses missing, malformed, ordinary development, and production database targets. It also rechecks a candidate's file ownership, chunk completeness, minimum age, and ticket references immediately before reporting `eligibleForReview` through the verification helper. Deletion is intentionally not implemented because the existing upload lifecycle cannot guarantee that an apparently unreferenced file is safe to remove under all concurrent and recovery scenarios.

Known limitations include the inability to prove ownership for files without the application's metadata marker and the inability to recover the intent of an interrupted upload. Those records remain report-only and must be reviewed using a separate, controlled operational process.

### Attachment reliability and consistency diagnostics

Ticket submission validates the form and attachment metadata before creating records. A submission form contains a student-scoped UUID. The ticket has a unique `(student, submissionId)` index, so retrying the same form cannot create a second ticket; opening the form again creates a new UUID and permits an intentional new ticket with identical content.

The ticket is created before its optional GridFS upload because GridFS and the ticket collection are not one transaction in this application. After a successful upload, the ticket is updated with the exact GridFS file identifier. Stream failures and interrupted uploads reject the request, guard against duplicate completion callbacks, and retain the exact current-request identifiers for recovery. Failures after upload attempt to remove only the current file after verifying that no other ticket references it, then remove only the current ticket. If ticket deletion fails, the pending row remains hidden and its retry identifier is cleared when possible so a legitimate retry is not permanently blocked. Rollback failures are logged with sanitized ticket/file identifiers and can be reviewed using the read-only attachment consistency and GridFS orphan reports; inspect and reconcile any pending rows before removing them manually.

The consistency diagnostic is available through the `detectAttachmentConsistency` utility and is not run during startup. It reports only counts and identifiers for tickets that reference missing GridFS files, have invalid or incomplete attachment metadata, or disagree with the GridFS `metadata.ticketId` value. It performs no repair or deletion. Manual investigation should compare the report with the ticket record, `attachments.files`, and `attachments.chunks` in the same disposable database, without downloading file contents.

Known limitations include the lack of a cross-collection transaction between MongoDB ticket writes and GridFS streams, and the possibility that a process interruption leaves a reportable orphan. Automatic repair and orphan cleanup remain disabled.

### 4. Start the Development Server

```bash
npm start
```

The application will be accessible at:

```bash
http://localhost:3000
```

---

## 📂 Project Structure

```plaintext
Campus_HelpDesk/
├── controllers/         # Request handling logic
├── models/              # Database schemas
├── routes/              # API endpoint definitions
├── public/              # Static assets (CSS, Images)
├── views/               # UI templates
├── app.js               # Main application entry point
└── tailwind.config.js   # Tailwind CSS configuration
```

---

## 🤝 Contributing

Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any contributions you make are greatly appreciated.

1. Fork the project
2. Create your feature branch

```bash
git checkout -b feature/AmazingFeature
```

3. Commit your changes

```bash
git commit -m "Add some AmazingFeature"
```

4. Push to the branch

```bash
git push origin feature/AmazingFeature
```

5. Open a Pull Request

---

## 📧 Contact


[Venkatesh Maloth - LinkedIn](https://www.linkedin.com/in/maloth-venkatesh) | [Email Me](mailto:malothvenky12@gmail.com)

---

Built with ❤️ by Venkatesh Maloth
