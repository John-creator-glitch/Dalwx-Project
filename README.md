# DAWLX: Digital Marketing & Lead Generation Automation

> **Institution:** Dawley Institute of Technology  
> **Programme:** HCCDA AI | Talent Identification & Industry Readiness Programme  
> **Team 6:** Digital Marketing & Lead Generation Automation  
> **Team Members:** Rimsha Allah Yar, M. Jasim Ali, Inauilah, Nadab Liaquat  

---

## 🌟 Executive Summary

**DAWLX** is an end-to-end digital marketing and automated lead generation platform designed for a bespoke luxury apparel brand expanding internationally. The platform bridges the gap between top-of-funnel customer acquisition and structured CRM pipeline management, augmented by explainable AI and human-in-the-loop safeguards.

---

## 📂 Repository Structure

```
├── 1_Documentation/                      # Final written academic deliverables
│   ├── DAWLX_Written_Deliverables_FINAL.docx
│   └── DAWLX_Written_Deliverables_FINAL.pdf
├── 2_Project/                            # Full production-ready application
│   ├── src/                              # React frontend (Vite, Tailwind, Three.js)
│   ├── server/                           # Express.js REST API (Node.js, MongoDB/FileStore)
│   ├── docs/                             # Technical architecture, security & testing docs
│   ├── e2e/                              # Browser automation and integration suites
│   ├── scripts/                          # Module isolation and contract checkers
│   └── vercel.json                       # Vercel SPA routing configuration
├── 3_Screenshots/                        # 18 high-resolution UI and workflow captures
└── CHANGES.md                            # Version log and iterative architecture notes
```

---

## 🚀 Core Capabilities

1. **Luxury Web Storefront & 3D Interactive Wardrobe:**
   - Bespoke catalog browsing with category filtering.
   - Interactive 3D showroom (`Three.js`) allowing 360° product review.
   - Quick-view drawer and multi-item order request / enquiry bucket.

2. **Lead Capture & GDPR-Compliant Privacy Engine:**
   - Granular dual consent (order/enquiry processing vs. marketing communications).
   - Automated UTM campaign parameter tracking.
   - Public one-click unsubscribe mechanism (`/unsubscribe?token=...`).
   - Admin-controlled automated lead data retention and permanent anonymization.

3. **Intelligent CRM & Automated Pipeline:**
   - Transparent, rules-based lead scoring (0–100) with detailed rationales ("Why this score").
   - Drag-and-drop Kanban pipeline board (`New` -> `Contacted` -> `Qualified` -> `Converted` / `Lost`).
   - Mandatory reason capture for terminal states (Converted / Lost).
   - Round-robin sales rep assignment based on active caseload.
   - Spam quarantine and full audit logging.

4. **AI Studio & Marketing Automation:**
   - Multi-platform content studio (Instagram, LinkedIn, Email, Video scripts, Press releases).
   - Strict brand-voice guardrails preventing unverified claims or fake urgency.
   - AI-generated personalized reply drafts with mandatory human-in-the-loop review.
   - 30-day marketing content calendar.

5. **Analytical Dashboards:**
   - Sales rep caseload and conversion velocity.
   - Marketing funnel metrics (reach, unique visitors, lead volume, opt-in rates, conversion).
   - Fully documented metric definitions and transparent calculations.

---

## 🛠️ Tech Stack

- **Frontend:** React 18, Vite 7, TypeScript, Tailwind CSS, Three.js, Lucide Icons.
- **Backend:** Node.js (v20+), Express.js (v5), Zod, JWT Authentication, Helmet, Rate Limiter.
- **Storage:** Dual-engine support — Zero-setup FileStore (Development) & MongoDB Atlas (Production).
- **AI Integrations:** Google Gemini API (`gemini-2.5-flash`) & OpenAI API (`gpt-4o-mini`).

---

## 💻 Quick Start (Local Development)

### Prerequisites
- Node.js 20+ installed.

### 1. Install Dependencies
```bash
cd 2_Project
npm install
```

### 2. Configure Environment Variables
```bash
cp server/.env.example server/.env
# On Windows PowerShell:
# Copy-Item server/.env.example server/.env
```

### 3. Run Development Servers
```bash
npm run dev
```
- Storefront & Admin Portal: `http://localhost:5173`
- Backend API: `http://localhost:4000`

### 4. Run Test Suite
```bash
npm run check
```
Runs 69 backend tests, 6 client tests, TypeScript typechecking, ESLint, and production Vite build.

---

## 🌐 Deployment Guide (Vercel + Cloud Backend)

### Frontend on Vercel:
1. Connect this GitHub repository to [Vercel](https://vercel.com).
2. Set **Root Directory** to `2_Project`.
3. Set **Framework Preset** to `Vite`.
4. (Optional) Set Environment Variable `VITE_API_URL` to your production backend URL.

### Backend on Render / Railway:
1. Deploy `2_Project/server` as a Node Web Service.
2. Set Environment Variables:
   - `NODE_ENV=production`
   - `JWT_SECRET` (at least 32 characters)
   - `ADMIN_PASSWORD` (at least 12 characters)
   - `CORS_ORIGIN` (Your Vercel URL)
   - `PUBLIC_URL` (Your Vercel URL)
   - `MONGODB_URI` (Your MongoDB Atlas connection string)
   - `GEMINI_API_KEY` (Free key from Google AI Studio)
