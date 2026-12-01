# SpendGuard AI — Enterprise Expense Governance & Fraud Detection System

SpendGuard AI is a full-stack enterprise expense management and compliance platform built with **Next.js 16 (App Router)**, **TypeScript**, **MongoDB Atlas**, and **Groq Vision AI**. It automates receipt verification via OCR, enforces real-time policy limits, detects duplicate or split-bill fraud, and routes claims through a strict role-based approval workflow.

---

## Key Features

- **AI-Powered Receipt OCR & Verification:** Extracts merchant name, date, and payable total from uploaded receipt images and PDFs using **Groq Vision AI** (with automatic **Tesseract.js** fallback). Blocks submissions if the entered claim amount does not match the receipt total.
- **Cryptographic Fraud & Duplicate Prevention:**
  - **SHA-256 Receipt Hashing:** Prevents re-uploading the exact same bill image or document across multiple claims.
  - **Metadata Duplicate Detection:** Flags identical merchant, date, and amount submissions.
  - **7-Day Split-Bill Evasion Detection:** Identifies multiple split claims submitted within a 7-day window to bypass single-claim policy caps.
- **Automated Policy Engine:** Enforces category-specific spending caps (`Meals: ₹1,500`, `Travel: ₹8,000`, `Software: ₹5,000`, `Lodging: ₹10,000`, `Client Entertainment: ₹4,000`) and auto-escalates high-value claims (`> ₹15,000`) to Admin review.
- **Role-Based Access Control (RBAC) & Separation of Duties:**
  - **Employee (`USER`):** Submit claims with mandatory receipts, track live policy-cap utilization, and revise/resubmit rejected claims (`v2` audit history).
  - **Manager (`MANAGER`):** Review team claims with mandatory approval/rejection remarks; blocked from self-approving own expenses.
  - **Admin (`ADMIN`):** Authorize escalated claims (`> ₹15,000`), review manager self-claims, approve new user onboarding, and export executive spend reports (MoM & YoY analytics).
- **Resilient Persistence:** Connects directly to **MongoDB Atlas** with seamless local persistent fallback support.

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons
- **Backend & Auth:** Next.js Route Handlers, NextAuth, Role-Based Session Middleware
- **Database:** MongoDB Atlas (Mongoose) with local JSON persistence fallback
- **AI & OCR Pipeline:** Groq Vision & LLM APIs (`Llama 4 Maverick` / `Llama 3.3 70B`), Tesseract.js
- **Security:** Client & server-side SHA-256 hashing (`crypto` / Web Crypto API)

---

## Project Structure

```text
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/            # Authentication & session endpoints
│   │   │   ├── expenses/        # Claim creation, policy evaluation & v2 resubmission
│   │   │   └── ocr-receipt/     # Groq Vision + Tesseract OCR extraction pipeline
│   │   ├── employee/            # Employee workspace & live policy-cap meter
│   │   ├── manager/             # Manager review queue
│   │   └── admin/               # Admin governance, escalations & analytics
│   ├── components/              # Navbar, AuthGateway, and approval queue UI
│   ├── lib/                     # MongoDB connector, policy engine & session helpers
│   └── types/                   # TypeScript interfaces for expenses, flags & audit trails
└── .env.local                   # Environment configuration
```

---

## Getting Started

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
Create a `.env.local` file in the root directory and add the following keys:

```env
MONGODB_URI=your_mongodb_atlas_connection_string
GROQ_API_KEY=your_groq_api_key
NEXTAUTH_SECRET=your_random_secret_key
NEXTAUTH_URL=http://localhost:3000
```

### 4. Run the Development Server
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to access the application.
