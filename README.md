# 💊 RxSync

<p align="center">
  <img src="https://img.shields.io/badge/RxSync-Pharmacy%20Operating%20System-0f172a?style=for-the-badge&logo=medusa&logoColor=white" />
</p>

<h3 align="center">
  The smarter way to run a modern pharmacy.
</h3>

<p align="center">
  <strong>Billing · Inventory · Batches · Expiry · GST · Customers · Reports</strong>
</p>

<p align="center">
  <a href="https://rxsync.vercel.app/">🌐 Live Demo</a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="https://github.com/sonnarsuraj/RxSync">💻 Source Code</a>
</p>

<br/>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Active%20Development-22c55e?style=flat-square" />
  <img src="https://img.shields.io/badge/Product-SaaS-6366f1?style=flat-square" />
  <img src="https://img.shields.io/badge/Focus-Pharmacy%20Tech-06b6d4?style=flat-square" />
</p>

---

## ✦ One Platform. Every Pharmacy Workflow.

Pharmacies shouldn't have to jump between billing software, spreadsheets, notebooks and separate reporting tools.

**RxSync brings the core pharmacy workflow together in one connected platform.**

```text
                         ┌───────────────────┐
                         │      💊 RxSync    │
                         │ Pharmacy Platform │
                         └─────────┬─────────┘
                                   │
          ┌────────────────────────┼────────────────────────┐
          │                        │                        │
          ▼                        ▼                        ▼
      🧾 BILLING               📦 INVENTORY             👥 CUSTOMERS
          │                        │                        │
          ▼                        ▼                        ▼
      💰 GST                  🔄 FEFO                  💳 UDHAAR
          │                        │                        │
          └────────────────────────┼────────────────────────┘
                                   │
                                   ▼
                             📊 INSIGHTS
                                   │
                                   ▼
                         🚀 BETTER OPERATIONS
```

---

# ⚡ Built Around the Pharmacy Counter

RxSync follows the real workflow of a pharmacy.

```mermaid
flowchart LR

A["🔎 Search / Scan"] --> B["💊 Medicine"]
B --> C["📦 Select Batch"]

C --> D{"⏳ Expiry"}

D -->|Valid| E["🔄 FEFO"]
D -->|Near Expiry| F["⚠️ Warning"]
D -->|Expired| G["🚫 Block / Review"]

E --> H["🧾 Add to Bill"]
H --> I["🧮 GST"]
I --> J["💳 Payment"]
J --> K["🧾 Invoice"]
K --> L["📦 Stock Updated"]
L --> M["📊 Reports"]

style A fill:#0f172a,color:#fff
style H fill:#2563eb,color:#fff
style K fill:#16a34a,color:#fff
style M fill:#7c3aed,color:#fff
```

---

# ✨ Product Highlights

<table>
<tr>
<td width="33%" align="center">

### 🧾

### Smart Billing

Fast POS workflow designed around pharmacy sales.

</td>

<td width="33%" align="center">

### 🔄

### FEFO

Prioritize inventory based on earliest expiry.

</td>

<td width="33%" align="center">

### ⏳

### Expiry Control

Keep approaching and expired stock visible.

</td>
</tr>

<tr>
<td align="center">

### 📦

### Batch Management

Track stock at batch level.

</td>

<td align="center">

### 🧮

### GST

GST-aware billing and reporting workflows.

</td>

<td align="center">

### 👥

### Udhaar

Track customer credit and outstanding balances.

</td>
</tr>

<tr>
<td align="center">

### 📊

### Analytics

Understand sales and pharmacy performance.

</td>

<td align="center">

### 📑

### Exports

Export operational and GST-related data.

</td>

<td align="center">

### 👨‍💼

### Staff Roles

Separate access based on pharmacy responsibilities.

</td>
</tr>
</table>

---

# 🧠 The RxSync Difference

### Before RxSync

```text
        🧾 Bills
           +
        📗 Udhaar Diary
           +
        📊 Excel
           +
        📦 Manual Stock
           +
        ⏳ Expiry Checking
           +
        📑 GST Work
           │
           ▼
     ❌ Fragmented Data
```

### With RxSync

```text
                  💊
               RxSync
                  │
       ┌──────────┼──────────┐
       ▼          ▼          ▼
      🧾         📦         👥
    Billing    Inventory   Customers
       │          │          │
       └──────────┼──────────┘
                  ▼
             📊 Unified
                Data
                  │
        ┌─────────┼─────────┐
        ▼         ▼         ▼
       GST      Reports   Insights
```

---

# 🧩 Core Modules

| Module                  | What it handles                        |
| :---------------------- | :------------------------------------- |
| 🧾 **POS Billing**      | Pharmacy sales and invoice generation  |
| 💊 **Medicine Master**  | Medicine information and configuration |
| 📦 **Inventory**        | Stock quantities and movement          |
| 🔄 **Batch Management** | Batch-level inventory tracking         |
| ⏳ **Expiry Management** | Expiry monitoring and warnings         |
| 👥 **Customers**        | Customer records                       |
| 💳 **Udhaar**           | Credit and outstanding balances        |
| 🚚 **Suppliers**        | Supplier-related transactions          |
| 📊 **Reports**          | Business and operational reporting     |
| 🧮 **GST**              | GST-aware billing workflows            |
| 📑 **Excel Export**     | Data and GST-oriented exports          |
| 👨‍💼 **Staff**         | Role-based access                      |
| 📋 **Schedule H/H1**    | Regulated medicine records             |

---

# 🎯 Designed for Different Pharmacy Roles

```mermaid
graph TD

R["🏪 Pharmacy"]

R --> O["👑 Store Owner"]
R --> P["💊 Pharmacist"]
R --> A["📊 Accountant"]
R --> S["🧾 Sales Staff"]

O --> O1["Business Overview"]
O --> O2["Reports"]
O --> O3["Staff"]

P --> P1["Billing"]
P --> P2["Inventory"]
P --> P3["Batches"]

A --> A1["GST"]
A --> A2["Exports"]
A --> A3["Financial Data"]

S --> S1["POS"]
S --> S2["Customers"]
```

---

# 📸 Product Experience

> Replace the sections below with actual RxSync screenshots as the product evolves.

### 🏠 Dashboard

```text
┌──────────────────────────────────────────────────────────────┐
│  💊 RxSync                              🔔    👤 Store Owner │
├───────────────┬──────────────────────────────────────────────┤
│               │                                              │
│  Overview     │     Good morning 👋                          │
│               │                                              │
│  🧾 Billing   │     ┌────────┐ ┌────────┐ ┌────────┐        │
│  💊 Medicines │     │ ₹ Sales│ │ Stock  │ │Udhar   │        │
│  📦 Inventory │     │12,450  │ │ 2,840  │ │ 48,200 │        │
│  👥 Customers │     └────────┘ └────────┘ └────────┘        │
│  🚚 Suppliers │                                              │
│  📊 Reports   │              📈 Sales Overview                │
│  ⚙️ Settings  │                                              │
│               │                                              │
└───────────────┴──────────────────────────────────────────────┘
```

### 🧾 Point of Sale

```text
┌──────────────────────────────────────────────────────────────┐
│                     NEW SALE                                 │
├──────────────────────────────────────────────────────────────┤
│ 🔎  Search medicine / Scan barcode                            │
├──────────────────────────────────────────────────────────────┤
│ Medicine        Batch        Qty       Price        Total     │
│ ──────────────────────────────────────────────────────────── │
│ Paracetamol     PCM102        2        ₹25.00       ₹50.00   │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│                                      Subtotal     ₹47.62      │
│                                      GST           ₹2.38      │
│                                      ─────────────────────   │
│                                      TOTAL        ₹50.00      │
│                                                              │
│                         [ 💳 COMPLETE SALE ]                 │
└──────────────────────────────────────────────────────────────┘
```

---

# 🔬 FEFO Intelligence

One of RxSync's pharmacy-focused concepts is **FEFO — First Expiry, First Out**.

Instead of simply selecting whichever batch was added first:

```text
Medicine: Paracetamol

Batch A ───────────── Expiry: Jan 2027
Batch B ───────────── Expiry: Nov 2026  ← SELECT
Batch C ───────────── Expiry: Mar 2027
```

RxSync can prioritize the batch with the **earliest expiry**, helping pharmacies move stock more intelligently.

---

# 📊 From Transaction → Insight

Every sale contributes to the bigger picture.

```mermaid
flowchart LR

A["🧾 Sale"] --> B["📦 Inventory"]
B --> C["💰 Revenue"]
B --> D["📊 Reports"]
C --> E["📈 Business Insights"]
D --> E
```

The objective is simple:

> **Don't just record transactions. Understand the pharmacy.**

---

# 🏗️ Architecture

```mermaid
graph TB

USER["👨‍💼 Pharmacy User"]

APP["🌐 RxSync Web Application"]

AUTH["🔐 Authentication"]
POS["🧾 POS"]
INV["📦 Inventory"]
CRM["👥 Customers"]
REPORT["📊 Reports"]

DB[("🗄️ Database")]

EXPORT["📑 Excel / GST Export"]

USER --> APP

APP --> AUTH
APP --> POS
APP --> INV
APP --> CRM
APP --> REPORT

POS --> DB
INV --> DB
CRM --> DB
REPORT --> DB

APP --> EXPORT
```

---

# 🛠️ Technology

<p align="center">

<img src="https://img.shields.io/badge/Frontend-Web%20Application-2563eb?style=for-the-badge" />
<img src="https://img.shields.io/badge/Deployment-Vercel-111827?style=for-the-badge&logo=vercel" />
<img src="https://img.shields.io/badge/Database-Supabase-16a34a?style=for-the-badge&logo=supabase" />
<img src="https://img.shields.io/badge/Version%20Control-GitHub-181717?style=for-the-badge&logo=github" />

</p>

> Update this section with the exact framework, libraries and services used by the current production build.

---

# 🚀 Getting Started

### 01 — Clone

```bash
git clone https://github.com/sonnarsuraj/RxSync.git
cd RxSync
```

### 02 — Install

```bash
npm install
```

### 03 — Configure

Create your local environment file:

```bash
.env.local
```

Add the required project environment variables.

### 04 — Run

```bash
npm run dev
```

Then open:

```text
http://localhost:3000
```

---

# 🧪 Quality First

RxSync is designed for a workflow where **data accuracy matters**.

Testing areas include:

```text
🔐 Authentication
       ↓
🏪 Store Setup
       ↓
💊 Medicine Master
       ↓
📦 Inventory
       ↓
🔄 Batch / FEFO
       ↓
🧾 Billing
       ↓
🧮 GST
       ↓
💳 Payments / Udhaar
       ↓
📊 Reports
       ↓
📑 Exports
       ↓
👨‍💼 Roles & Permissions
```

### Critical scenarios

* Multiple batches of the same medicine
* Near-expiry inventory
* Already-expired inventory
* Zero-stock billing
* Duplicate medicines
* Duplicate barcodes
* GST rounding
* Returns and cancellations
* Customer credit
* Excel import validation
* Role permissions
* Store data isolation
* Concurrent transactions

---

# 🗺️ Roadmap

### 🟢 Now

* [x] Pharmacy-focused product foundation
* [x] Billing workflow
* [x] Inventory management
* [x] Batch tracking
* [x] FEFO workflow
* [x] Customer credit
* [x] GST-oriented workflows
* [ ] Production hardening
* [ ] Comprehensive QA
* [ ] Security audit

### 🔵 Next

* [ ] Advanced analytics
* [ ] Better onboarding
* [ ] Multi-store management
* [ ] Supplier automation
* [ ] Advanced audit logs
* [ ] Improved mobile experience

### 🟣 Future

* [ ] AI-powered pharmacy insights
* [ ] Smart stock forecasting
* [ ] Purchase recommendations
* [ ] Mobile application
* [ ] Advanced WhatsApp automation
* [ ] Pharmacy ecosystem integrations

---

# 🔐 Security Philosophy

RxSync deals with business-critical pharmacy information.

The platform should therefore prioritize:

```text
🔐 Authentication
       +
🛡️ Authorization
       +
🏪 Store Isolation
       +
🔒 Secure Data
       +
🧾 Auditability
       +
💾 Reliable Backups
```

Frontend visibility should never be considered sufficient protection for sensitive operations.

---

# 💡 The Vision

RxSync isn't just another billing application.

The bigger idea is:

```text
                TODAY
                  │
        ┌─────────┴─────────┐
        ▼                   ▼
   Billing Software     Excel Files
        │                   │
        └─────────┬─────────┘
                  ▼
              RxSync
                  │
        ┌─────────┼─────────┐
        ▼         ▼         ▼
     BILLING   INVENTORY   CUSTOMERS
        │         │         │
        └─────────┼─────────┘
                  ▼
              INSIGHTS
                  │
                  ▼
        ┌───────────────────┐
        │  PHARMACY OS      │
        └───────────────────┘
```

### The long-term ambition:

> **Build a complete digital operating system for independent pharmacies.**

---

# 🌐 Explore RxSync

<p align="center">

### 🚀 Try the product

<a href="https://rxsync.vercel.app/">
<img src="https://img.shields.io/badge/OPEN%20RXSYNC-2563eb?style=for-the-badge&logo=vercel&logoColor=white" />
</a>

  

<a href="https://github.com/sonnarsuraj/RxSync">
<img src="https://img.shields.io/badge/VIEW%20SOURCE-111827?style=for-the-badge&logo=github&logoColor=white" />
</a>

</p>

---

# 👨‍💻 Built by

<p align="center">

### **Suraj Sonnar**

**Product • QA • Research & Development**

</p>

RxSync is an independently built product focused on simplifying pharmacy operations through modern software.

---

<p align="center">

## 💊 RxSync

### **Scan. Bill. Track. Sync.**

*The pharmacy workflow, connected.*

<br/>

⭐ If you find the project interesting, consider starring the repository.

</p>
