# Clinic Full Demo (Linden)

**React frontend for Linden — a multi-branch clinic system for front desk, clinical charts, pharmacy, and billing.**

<p align="center">
  <img src="https://img.shields.io/badge/React-19-00ffc6?style=for-the-badge&logo=react&logoColor=00ffc6&labelColor=0d1117" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-7-00ffc6?style=for-the-badge&logo=vite&logoColor=00ffc6&labelColor=0d1117" alt="Vite 7" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-00ffc6?style=for-the-badge&logo=tailwindcss&logoColor=00ffc6&labelColor=0d1117" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/React_Router-7-00ffc6?style=for-the-badge&logo=reactrouter&logoColor=00ffc6&labelColor=0d1117" alt="React Router 7" />
</p>

## Overview

This repository is the **frontend only** for the Linden clinic demo (package name `linden-web`). It is a Vite + React SPA that talks to a REST API via `VITE_API_URL` (default in `.env.example`: `http://localhost:4000`). A Bearer token plus `X-Clinic-Id` and `X-Organization-Id` headers identify the signed-in tenant. The `backend/` folder in this repo is empty — the API lives in [Clinic-Backend-Demo](https://github.com/Moaz007Malik/Clinic-Backend-Demo).

The marketing landing page introduces front desk, the chart, the counter, and multi-clinic tenancy. After login, each role is sent to a default home (for example reception → appointments, pharmacy → pharmacy, patients → the portal). Currency and timestamps in the UI are formatted for OMR / Asia/Muscat.

## Features

**Access**

- Public landing, login, and clinic onboarding (`/start`)
- Session gate around the `/app` shell
- Role-aware landing: patient, receptionist, nurse, pharmacist, lab technician, accountant, and HR admin, plus a dashboard when the user can read reports

**Clinical and front desk**

- Patients (list and chart), appointments, clinical records
- Doctors, laboratory, imaging, and telemedicine visits
- Inbox / notifications

**Operations and finance**

- Pharmacy, inventory, invoices / billing, insurance
- Employees, payroll, vendor bills, and accounting

**Organization**

- Team, people and roles, facilities, audit log, settings, and a platform/tenant area
- Patient portal route

Shared UI includes appointment booking, encounter and invoice wizards, a lab workflow, charts, and a notification bell. Motion helpers (GSAP, Motion, OGL) are used on the landing experience.

## Tech stack

| Area | Technology |
|------|------------|
| UI | React 19, Vite 7, Tailwind CSS 4 |
| Routing | React Router 7 |
| Motion | Motion, GSAP, OGL |
| API | `fetch` client in `frontend/src/lib/api.js` |

## Project structure

```
├── backend/                     # Empty — use Clinic-Backend-Demo
└── frontend/
    ├── index.html
    ├── vite.config.js
    ├── .env.example
    └── src/
        ├── main.jsx
        ├── App.jsx              # Routes and role home redirects
        ├── lib/api.js           # Auth headers + API helper
        ├── lib/auth.jsx         # Session and permissions
        ├── components/          # Shell, wizards, charts
        ├── pages/               # Landing, login, portals, modules
        └── bits/                # Landing motion primitives
```

## Getting started

This app expects the Linden API on the URL in `VITE_API_URL`.

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Then open the Vite dev server (default `http://localhost:5173`). Pair it with [Clinic-Backend-Demo](https://github.com/Moaz007Malik/Clinic-Backend-Demo) running on port 4000, or point `VITE_API_URL` at a deployed API.

```bash
npm run build
npm run preview
```

## Environment variables

| Name | Used for |
|------|----------|
| `VITE_API_URL` | Base URL of the Linden API (no trailing slash) |

The session token and selected clinic/organization IDs are stored in `localStorage` after login, not in the repo. **Do not put secrets in the repo.**

## Author

**Moaz Munawar**

- Portfolio: [moazmalik.com](https://moazmalik.com)
- GitHub: [@Moaz007Malik](https://github.com/Moaz007Malik)
- LinkedIn: [linkedin.com/in/moaz-munawar](https://www.linkedin.com/in/moaz-munawar/)
