# 🔌 Enactus Portal — API Connections Map

> Current source-verified contracts and authorization (2026-10-09): [API_REFERENCE](docs/API_REFERENCE.md), [ROLE_PERMISSION_MATRIX](docs/ROLE_PERMISSION_MATRIX.md), and [CODEBASE_MAP](docs/CODEBASE_MAP.md). This earlier map is preserved context; verify current source before relying on its scope/security descriptions.

## Architecture Overview

```mermaid
graph TD
    subgraph "Client (Next.js 16)"
        A["Browser"] --> B["Supabase Auth (Direct)"]
        A --> C["Axios API Client (lib/api.ts)"]
        A --> D["Edge Middleware (proxy.ts)"]
    end

    subgraph "Auth Layer"
        B -->|"signInWithPassword"| S["Supabase Auth Service"]
        B -->|"signOut / getSession"| S
        D -->|"getUser (refresh)"| S
        C -->|"Bearer JWT (auto-injected)"| E
    end

    subgraph "Server (Express.js 5)"
        E["protect middleware"] -->|"validates JWT via Supabase"| F["authorize / authorizeHROnly"]
        F --> G["Controller Logic"]
        G -->|"SERVICE_ROLE_KEY"| H["Supabase PostgreSQL"]
    end

    S -->|"JWT Token"| C
```

---

## 1. Authentication Pipeline

### Login Flow
```
LoginForm.tsx
  │
  ├─ 1. supabase.auth.signInWithPassword({ email, password })  ──→  Supabase Auth
  │     └─ Returns: JWT session (stored in cookies automatically)
  │
  ├─ 2. api.get('/auth/me')  ──→  Express: protect → authController.getMe
  │     └─ Server: validates JWT → fetches profiles row → maps to camelCase
  │     └─ Returns: { id, name, email, role, department, team, position, ... }
  │
  └─ 3. sessionStorage.setItem('user', JSON.stringify(profile))
        └─ Used by dashboard layout + all pages for client-side auth
```

### Token Injection (Every API Call)
```
lib/api.ts — Axios Request Interceptor
  │
  ├─ 1. supabase.auth.getSession()  →  Gets current access_token
  ├─ 2. config.headers.Authorization = `Bearer ${token}`
  └─ 3. Adds Cache-Control: no-cache headers
```

### Edge Middleware (proxy.ts)
```
Every page navigation
  │
  ├─ 1. supabase.auth.getUser()  →  Refreshes session if expired
  ├─ 2. If "Invalid Refresh Token" → clears all sb-* cookies
  ├─ 3. If /dashboard/* and !user → redirect to /
  └─ 4. Passes response with updated cookies
```

### Logout Flow
```
Sidebar.tsx → handleLogout()
  │
  ├─ 1. supabase.auth.signOut()  →  Clears Supabase session
  ├─ 2. sessionStorage.removeItem('token', 'user', 'lastTaskCheck', ...)
  └─ 3. router.replace('/')
```

---

## 2. Complete Client→Server API Map

### Auth Routes (`/api/auth`)

| Client File | Call | Server Route | Controller | Purpose |
|---|---|---|---|---|
| [LoginForm.tsx](file:///d:/E-Portal/enactus-portal/client/components/auth/LoginForm.tsx#L91-L93) | `api.get('/auth/me')` | `GET /api/auth/me` | `authController.getMe` | Fetch authenticated profile |
| [page.tsx (dashboard)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/page.tsx#L55) | `api.get('/auth/me')` | `GET /api/auth/me` | `authController.getMe` | Refresh user data on dashboard load |
| [page.tsx (profile)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/profile/page.tsx#L46) | `api.get('/auth/me')` | `GET /api/auth/me` | `authController.getMe` | Load profile page |
| [page.tsx (users)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/users/page.tsx#L91) | `api.get('/auth/me')` | `GET /api/auth/me` | `authController.getMe` | Refresh current user in squad view |
| [cache.ts](file:///d:/E-Portal/enactus-portal/client/lib/cache.ts#L23) | `api.get('/auth/me')` | `GET /api/auth/me` | `authController.getMe` | Refresh user data (cache util) |
| [ChangePasswordForm.tsx](file:///d:/E-Portal/enactus-portal/client/components/ChangePasswordForm.tsx#L59) | `api.post('/auth/change-password', { newPassword })` | `POST /api/auth/change-password` | `authController.changePassword` | Change password |

---

### Task Routes (`/api/tasks`)

| Client File | Call | Server Route | Controller | Purpose |
|---|---|---|---|---|
| [page.tsx (tasks)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/tasks/page.tsx#L53) | `api.get('/tasks')` | `GET /api/tasks` | `taskController.getTasks` | Fetch user's tasks |
| [useTaskNotifications.ts](file:///d:/E-Portal/enactus-portal/client/hooks/useTaskNotifications.ts#L50) | `api.get('/tasks')` | `GET /api/tasks` | `taskController.getTasks` | Poll tasks for badge count |
| [page.tsx (departments)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/departments/page.tsx#L150) | `api.get('/tasks?view=responsible')` | `GET /api/tasks?view=responsible` | `taskController.getTasks` | Fetch responsible dept tasks |
| [page.tsx (tasks)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/tasks/page.tsx#L80) | `api.post('/tasks', taskData)` | `POST /api/tasks` | `taskController.createTask` | Create task for dept members |
| [page.tsx (tasks)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/tasks/page.tsx#L145) | `api.put('/tasks/${id}', { status, submissionLink })` | `PUT /api/tasks/:id` | `taskController.updateTask` | Submit/approve/reject/unsubmit |
| [page.tsx (tasks)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/tasks/page.tsx#L185) | `api.put('/tasks/${id}/edit', updates)` | `PUT /api/tasks/:id/edit` | `taskController.editTask` | Edit task details |
| [page.tsx (departments)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/departments/page.tsx#L170) | `api.put('/tasks/${id}/edit', updates)` | `PUT /api/tasks/:id/edit` | `taskController.editTask` | Edit task from dept view |
| [page.tsx (tasks)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/tasks/page.tsx#L199) | `api.delete('/tasks/${id}')` | `DELETE /api/tasks/:id` | `taskController.deleteTask` | Delete task + rollback |
| [page.tsx (departments)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/departments/page.tsx#L183) | `api.delete('/tasks/${id}')` | `DELETE /api/tasks/:id` | `taskController.deleteTask` | Delete task from dept view |

---

### Hour Routes (`/api/hours`)

| Client File | Call | Server Route | Controller | Purpose |
|---|---|---|---|---|
| [page.tsx (hours)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/hours/page.tsx#L106) | `api.get('/hours')` or `api.get('/hours?department=X')` | `GET /api/hours` | `hourController.getHours` | Fetch hour logs |
| [page.tsx (hours)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/hours/page.tsx#L157) | `api.post('/hours', { amount, description, targetUserId })` | `POST /api/hours` | `hourController.submitHours` | Submit hour log |
| [page.tsx (hours)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/hours/page.tsx#L209) | `api.post('/hours/recalculate/sync', { userId })` | `POST /api/hours/recalculate/sync` | `hourController.recalculateUserHours` | Recalculate user totals |
| [page.tsx (hours)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/hours/page.tsx#L237) | `api.put('/hours/${id}', { status })` | `PUT /api/hours/:id` | `hourController.updateHourStatus` | Approve/reject hours |
| [page.tsx (hours)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/hours/page.tsx#L189) | `api.delete('/hours/${id}')` | `DELETE /api/hours/:id` | `hourController.deleteHourLog` | Delete hour log |

---

### User Routes (`/api/users`)

| Client File | Call | Server Route | Controller | Purpose |
|---|---|---|---|---|
| [page.tsx (users)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/users/page.tsx#L64) | `api.get('/users')` | `GET /api/users` | `userController.getUsers` | Fetch squad members |
| [page.tsx (hours)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/hours/page.tsx#L93) | `api.get('/users')` | `GET /api/users` | `userController.getUsers` | Load user dropdown for hours |
| [page.tsx (departments)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/departments/page.tsx#L138) | `api.get('/users')` | `GET /api/users` | `userController.getUsers` | Load dept member list |
| [page.tsx (leaderboard)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/leaderboard/page.tsx#L91) | `api.get('/users/leaderboard')` | `GET /api/users/leaderboard` | `userController.getLeaderboard` | Leaderboard ranking |
| [page.tsx (warnings)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/admin/warnings/page.tsx#L20) | `api.get('/users/warnings-insights')` | `GET /api/users/warnings-insights` | `userController.getWarningsInsights` | Warning analytics |
| [MemberHistoryModal.tsx](file:///d:/E-Portal/enactus-portal/client/components/modals/MemberHistoryModal.tsx#L36) | `api.get('/users/${id}/history')` | `GET /api/users/:id/history` | `userController.getMemberHistory` | Full member history |
| [page.tsx (users)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/users/page.tsx#L253) | `api.post('/users', payload)` | `POST /api/users` | `userController.createUser` | Recruit new member |
| [page.tsx (users)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/users/page.tsx#L169) | `api.post('/users/${id}/warning', { reason })` | `POST /api/users/:id/warning` | `userController.addWarning` | Issue warning |
| [page.tsx (profile)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/profile/page.tsx#L82) | `api.put('/users/avatar', { avatar: base64 })` | `PUT /api/users/avatar` | `userController.updateAvatar` | Upload avatar |
| [page.tsx (profile)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/profile/page.tsx#L117) | `api.put('/users/avatar', { avatar: null })` | `PUT /api/users/avatar` | `userController.updateAvatar` | Remove avatar |
| [page.tsx (users)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/users/page.tsx#L189) | `api.delete('/users/${id}/warning/${index}')` | `DELETE /api/users/:id/warning/:index` | `userController.deleteWarning` | Remove warning |
| [page.tsx (users)](file:///d:/E-Portal/enactus-portal/client/app/dashboard/users/page.tsx#L278) | `api.delete('/users/${id}')` | `DELETE /api/users/:id` | `userController.deleteUser` | Remove member |

---

### Supabase Direct Calls (No Express)

| Client File | Call | Service | Purpose |
|---|---|---|---|
| [LoginForm.tsx](file:///d:/E-Portal/enactus-portal/client/components/auth/LoginForm.tsx#L82) | `supabase.auth.signInWithPassword()` | Supabase Auth | Login |
| [LoginForm.tsx](file:///d:/E-Portal/enactus-portal/client/components/auth/LoginForm.tsx#L125) | `supabase.auth.signInWithPassword()` | Supabase Auth | Guest/demo login |
| [Sidebar.tsx](file:///d:/E-Portal/enactus-portal/client/components/layout/Sidebar.tsx#L58) | `supabase.auth.signOut()` | Supabase Auth | Logout |
| [api.ts](file:///d:/E-Portal/enactus-portal/client/lib/api.ts#L25) | `supabase.auth.getSession()` | Supabase Auth | Token extraction (every request) |
| [proxy.ts](file:///d:/E-Portal/enactus-portal/client/proxy.ts#L44) | `supabase.auth.getUser()` | Supabase Auth | Session refresh (edge middleware) |
| [reset-password/page.tsx](file:///d:/E-Portal/enactus-portal/client/app/reset-password/page.tsx#L34) | `supabase.auth.updateUser({ password })` | Supabase Auth | Reset password |

---

## 3. Data Flow Per Page

### `/` — Login Page
```mermaid
sequenceDiagram
    participant U as User
    participant LF as LoginForm
    participant SA as Supabase Auth
    participant API as Express API
    participant DB as PostgreSQL

    U->>LF: Enter email + password
    LF->>SA: signInWithPassword()
    SA-->>LF: JWT session (cookie)
    LF->>API: GET /api/auth/me (Bearer JWT)
    API->>SA: getUser(token) — validate
    SA-->>API: auth user
    API->>DB: SELECT * FROM profiles WHERE id = auth.id
    DB-->>API: profile row
    API-->>LF: camelCase profile JSON
    LF->>LF: sessionStorage.setItem('user')
    LF->>U: Redirect → /dashboard
```

### `/dashboard` — Overview
```
Page Load → sessionStorage check → api.get('/auth/me') → refresh user data
  └─ Displays: Level bar, Hours, Tasks completed, Warnings
```

### `/dashboard/tasks` — Task Management
```
Page Load → api.get('/tasks')
  └─ Role-filtered tasks list

Create → api.post('/tasks', { title, description, ... })
  └─ Server: finds dept members → bulk insert → returns tasks

Submit → api.put('/tasks/:id', { status: 'Submitted', submissionLink })
Approve → api.put('/tasks/:id', { status: 'Completed' })
  └─ Server: increments hours_approved + points + creates hour_log
Reject → api.put('/tasks/:id', { status: 'Rejected' })
  └─ Server: decrements hours_approved + points + deletes hour_log
Unsubmit → api.put('/tasks/:id', { status: 'Pending' })
  └─ Server: clears submission_link (only task owner allowed)

Edit → api.put('/tasks/:id/edit', { title, taskHours, ... })
  └─ Server: updates siblings, retroactive hour sync for Completed tasks

Delete → api.delete('/tasks/:id')
  └─ Server: deducts stats for Completed tasks, deletes group
```

### `/dashboard/hours` — Hour Management
```
Page Load → api.get('/users') + api.get('/hours')
  └─ Users for dropdown, hour logs for table

Submit → api.post('/hours', { amount, description, targetUserId })
  └─ Self: status='Pending' (Member) or 'Approved' (HR/Board)
  └─ Target: status='Approved' + auto-update profile stats

Approve → api.put('/hours/:id', { status: 'Approved' })
  └─ Server: credits hours_approved + points to profile
Reject → api.put('/hours/:id', { status: 'Rejected' })
  └─ Server: debits hours_approved + points if was Approved

Delete → api.delete('/hours/:id')
Recalculate → api.post('/hours/recalculate/sync', { userId })
```

### `/dashboard/users` — Squad Management
```
Page Load → api.get('/users')
Recruit → api.post('/users', { name, email, password, role, ... })
  └─ Server: Supabase Auth create → profile upsert → auto-assign dept tasks
Warning → api.post('/users/:id/warning', { reason })
Unwarning → api.delete('/users/:id/warning/:index')
Delete → api.delete('/users/:id')
  └─ Server: supabase.auth.admin.deleteUser() → cascades
History → api.get('/users/:id/history')
  └─ Returns: { profile, logs[], tasks[] }
```

### `/dashboard/leaderboard` — Rankings
```
Page Load → api.get('/users/leaderboard')
  └─ Server: 15s in-memory cache, returns { topUsers[5], currentUserRank }
```

### `/dashboard/departments` — Department View
```
Page Load → api.get('/users') + api.get('/tasks?view=responsible')
Edit → api.put('/tasks/:id/edit', updates)
Delete → api.delete('/tasks/:id')
```

### `/dashboard/profile` — Identity
```
Page Load → api.get('/auth/me')
Upload Avatar → api.put('/users/avatar', { avatar: base64 })
Remove Avatar → api.put('/users/avatar', { avatar: null })
```

### `/dashboard/admin/warnings` — Warning Insights
```
Page Load → api.get('/users/warnings-insights')
  └─ Returns: [{ id, name, department, warningCount, warnings }]
```

---

## 4. Data Transformation Pipeline

### snake_case (DB) → camelCase (API Response)

The `mapProfile()` function in [authController.ts](file:///d:/E-Portal/enactus-portal/server/src/controllers/authController.ts#L64-L82) handles this:

```
DB Column              →  API Response Key
─────────────────────────────────────────
hours_approved         →  hoursApproved
tasks_completed        →  tasksCompleted
responsible_departments →  responsibleDepartments
is_test                →  isTest
is_highboard           →  isHighboard
```

Task responses are mapped inline in `getTasks()`:

```
DB Column              →  API Response Key
─────────────────────────────────────────
target_position        →  targetPosition
score_value            →  scoreValue
task_hours             →  taskHours
resources_link         →  resourcesLink
submission_link        →  submissionLink
created_at             →  createdAt
task_group_id          →  taskGroupId
assigned_to            →  assignedTo (populated object)
assigned_by            →  assignedBy (populated object)
```

### Time Format Pipeline

```
HR Input ("8.30")
  → parseHRInputToMinutes() → 510 (total minutes)
  → Stored in DB: amount=510 / task_hours=510
  → formatMinutesToPseudoDecimal(510) → "8.30" (display)
  → formatMinutesToDisplay(510) → "+8h 30m" (readable)
```

---

## 5. Middleware Stack (Per Request)

```
Incoming Request
  │
  ├── 1. Helmet (security headers)
  ├── 2. CORS (origin whitelist check)
  ├── 3. OPTIONS preflight handler
  ├── 4. Manual CORS header injection
  ├── 5. Cache-Control: no-store
  ├── 6. Rate limiter (100/15min prod)
  ├── 7. JSON body parser (50MB limit)
  ├── 8. XSS sanitization (strip <script>)
  │
  └── Route Handler
       ├── 9.  protect() → JWT validation via Supabase
       ├── 10. authorize() / authorizeHROnly() → RBAC
       ├── 11. validationMiddleware(zodSchema) → body validation
       └── 12. Controller logic → Supabase queries → response
```
