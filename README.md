# Conveyance Bill Management, Multi-Stage Approval & PDF Generation

A full-stack Conveyance Bill Management web application built with **React + TypeScript + Tailwind CSS** on the frontend, **Python FastAPI** on the backend, **MongoDB** (`motor` async driver) as the primary database, and an integrated **`conveyance.pdf`** official A4 voucher template.

---

## Features

- **Crisp Light Administrative UI**: High-contrast `#F8FAFC` / `#FFFFFF` / `#0F172A` palette with `#2563EB` corporate blue accents, `tabular-nums` alignment, and semantic status pills (`Draft`, `In Review`, `Rejected`, `Checked`, `Pending Approval`, `Approved`).
- **`conveyance.pdf` Template Integration**:
  - Official A4 template stored at `backend/templates/conveyance.pdf`.
  - `GET /api/templates/conveyance/preview` & `GET /api/templates/conveyance/schema` expose the raw PDF and layout schema.
  - Both the **Live A4 PDF Voucher Preview** and **Downloaded PDFs** (`GET /api/bills/{id}/pdf`) mirror `conveyance.pdf` with dynamic itemized rows, totals in figures & words, rejection/approval notes, and embedded PNG signatures (`Received`, `Checked`, `Approved`).
- **4-Role Multi-Mode Architecture**:
  - **Super Admin**: Create accounts, assign/edit permitted modes (`Received`, `Checked`, `Approved`, or multi-role combinations), activate/deactivate accounts, and reset passwords.
  - **Received User**: `Received` mode only (create/edit drafts, preview A4 voucher, download PDF, final submit, edit & resubmit rejected bills).
  - **Checked User**: `Received` + `Checked` modes with top-bar Mode Switcher (verify `In Review` bills, attach Checked signature, reject with required comment, or `Forward to Next` -> `Pending Approval`).
  - **Approved User**: `Received` + `Checked` + `Approved` modes with top-bar Mode Switcher (review `Pending Approval` bills, reject with comment, or approve with signature and download final signed PDF).
- **Profile & Digital Signature**: Every user can edit Employee Name, Employee ID, Designation, Budget Code, A/C No, Bank Name & Branch, and draw (HTML5 canvas) or upload (PNG/JPG) their signature anytime.

---

## MongoDB Setup (Local `mongod` or MongoDB Atlas)

### Option A: Local MongoDB (`mongod`)
1. Install MongoDB Community Server (e.g. via Homebrew on macOS: `brew tap mongodb/brew && brew install mongodb-community`).
2. Start MongoDB:
   ```bash
   brew services start mongodb-community
   # or run directly:
   mongod --dbpath /path/to/data
   ```
3. Ensure `backend/.env` contains:
   ```env
   MONGODB_URI=mongodb://localhost:27017
   MONGODB_DB_NAME=conveyance_bill_db
   USE_MOCK_DB=false
   ```

### Option B: MongoDB Atlas (Cloud)
1. Create a free M0 cluster on [MongoDB Atlas](https://www.mongodb.com/atlas), add a database user, and allowlist your IP.
2. Copy the SRV connection string and update `backend/.env`:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB_NAME=conveyance_bill_db
   USE_MOCK_DB=false
   ```

> **Note for Offline Development without `mongod`**: If you want to preview the app locally without a MongoDB server running, you can temporarily set `USE_MOCK_DB=true` in `backend/.env` to use an in-memory Motor mock client.

---

## Running the Application

### 1. Backend (FastAPI)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # adjust MONGODB_URI if needed
uvicorn app.main:app --reload --port 8000
```
API docs are available at `http://localhost:8000/docs`.

### 2. Frontend (React + Vite + Tailwind CSS)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Initial Super Admin Setup

On first startup with an empty `users` collection, the backend creates a bootstrap Super Admin account (`superadmin` / `superadmin@icddrb.org`). Change the default password after signing in via **Profile -> Change Password**, then create employee accounts in **User Management**.

---

## Production Build

```bash
cd frontend
npm run build
```
