<div align="center">

# 🛡️ SpendGuard AI
### Enterprise Expense Governance, OCR Verification & Fraud Detection Platform

[![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB_Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Groq AI](https://img.shields.io/badge/Groq_Vision_AI-F55036?style=for-the-badge&logo=fastapi&logoColor=white)](https://groq.com/)

*Automating corporate expense compliance with real-time Vision OCR, cryptographic duplicate detection, and multi-tier role governance.*

</div>

---

## ✨ Core Capabilities

- 🔍 **AI Receipt OCR & Mismatch Blocking**  
  Automatically extracts **merchant name, date, and payable total** from uploaded receipt images and PDFs using **Groq Vision AI** (with automatic **Tesseract.js** fallback). Automatically blocks claim submission if the entered amount differs from the bill total.
- 🔐 **Cryptographic Fraud & Split-Bill Detection**  
  - **SHA-256 Receipt Fingerprinting:** Generates a unique cryptographic hash of every uploaded receipt file/text to prevent duplicate bill re-submissions across claims.
  - **Metadata Duplicate Check:** Flags identical merchant, date, and amount entries.
  - **7-Day Split-Bill Evasion Engine:** Detects multiple split claims submitted within a rolling 7-day window designed to bypass single-claim category limits.
- ⚖️ **Real-Time Policy & Escalation Engine**  
  Enforces dynamic category spending caps with live progress meters and automatically escalates high-value claims (`> ₹15,000`) to Admin review.
- 👥 **Strict Role-Based Access Control (RBAC) & Separation of Duties**  
  - **Employee (`USER`):** Submit claims with mandatory receipt bills, monitor live cap utilization, and revise/resubmit rejected claims with full `v2` audit trails.
  - **Manager (`MANAGER`):** Review department claims with mandatory remarks; strictly blocked from approving or rejecting their own expenses.
  - **Admin (`ADMIN`):** Authorize escalated claims (`> ₹15,000`), audit manager self-claims, approve new user onboarding, and export executive **MoM & YoY** spend reports.
- 💾 **Zero-Downtime Hybrid Persistence**  
  Connects directly to **MongoDB Atlas** with automatic local persistent fallback support.

---

## 📊 Expense Policy Matrix

| Category | Single-Claim Cap | Escalation Trigger | Receipt Requirement |
| :--- | :---: | :---: | :---: |
| 🍽️ **Meals** | `₹1,500` | Flagged if exceeded | Mandatory (Image / PDF) |
| ✈️ **Travel** | `₹8,000` | Flagged if exceeded | Mandatory (Image / PDF) |
| 💻 **Software** | `₹5,000` | Flagged if exceeded | Mandatory (Image / PDF) |
| 🏨 **Lodging** | `₹10,000` | Flagged if exceeded | Mandatory (Image / PDF) |
| 🤝 **Client Entertainment** | `₹4,000` | Flagged if exceeded | Mandatory (Image / PDF) |
| 🚨 **High-Value Override** | Any Category | **`> ₹15,000` Auto-Escalates to Admin** | Mandatory + Audit Remark |

---

## 🔄 Governance & Approval Workflow

```text
[Employee Submits Claim + Receipt]
               │
               ▼
   ┌───────────────────────┐
   │  Groq Vision OCR +    │ ──► Mismatch / Duplicate Hash? ──► [Submission Blocked]
   │  SHA-256 Policy Check │
   └───────────┬───────────┘
               │
        ┌──────┴──────┐
        ▼             ▼
 [Manager Claim] [Employee Claim <= ₹15k] ──► [Manager Review] ──► Approved / Rejected (v2 Resubmit)
        │             │
        │             └──► [Amount > ₹15,000]
        ▼                         │
   ┌──────────────────────────────▼───┐
   │      Admin Governance Queue      │ ──► Final Audit & Executive Analytics (MoM / YoY)
   └──────────────────────────────────┘
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 16 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons |
| **Backend & Auth** | Next.js Route Handlers, NextAuth, Role-Based Middleware |
| **Database** | MongoDB Atlas (Mongoose) + Local Persistent Fallback |
| **AI & OCR** | Groq Vision & LLM APIs (`Llama 4 Maverick` / `Llama 3.3 70B`), Tesseract.js |
| **Security** | SHA-256 Hashing (`crypto` & Web Crypto API), Separation of Duties (SoD) |

---

## 📂 Project Architecture

```text
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/            # Login, signup & session handlers
│   │   │   ├── expenses/        # Claim creation, policy evaluation & v2 resubmission
│   │   │   └── ocr-receipt/     # Groq Vision + Tesseract OCR extraction pipeline
│   │   ├── employee/            # Employee workspace & live policy-cap meter
│   │   ├── manager/             # Manager review queue
│   │   └── admin/               # Admin governance, escalations & executive reports
│   ├── components/              # Navbar, AuthGateway & approval queue components
│   ├── lib/                     # MongoDB connector, policy engine & session utilities
│   └── types/                   # TypeScript interfaces for claims, flags & audit trails
└── .env.local                   # Environment variables (ignored in Git)
```

---

## 🚀 Quick Start

### 1. Clone the Repository
```bash
git clone [https://github.com/vishalsukhwall/spendguard-ai.git](https://github.com/vishalsukhwall/spendguard-ai.git)
cd spendguard-ai
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env.local` file in the root directory:

```env
MONGODB_URI=your_mongodb_atlas_connection_string
GROQ_API_KEY=your_groq_api_key
NEXTAUTH_SECRET=your_random_secret_key
NEXTAUTH_URL=http://localhost:3000
```

### 4. Run Locally
```bash
npm run dev
```

Visit **[http://localhost:3000](http://localhost:3000)** in your browser to launch the workspace.

---

<div align="center">
  <sub>Built with Next.js, TypeScript, MongoDB Atlas & Groq Vision AI</sub>
</div>
