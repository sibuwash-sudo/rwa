# Sign-in and roles

RWA Sewa has a sign-in page at `/login`. Each person signs in with a username and password and gets one **role**. The role decides which tabs they see, which records they can open, and what they can change. The server enforces this on every request. The browser only hides what the role cannot use.

Source of truth: `server/auth.js` (roles, permissions, passwords, sessions). Routes apply it in `server/app.js`. Tests: `server/test/auth.test.js` (`npm test` in `server/`).

## Roles

Built from the 8 role experiences in [`PRODUCT_SPEC.md`](PRODUCT_SPEC.md). Roles marked *Next* are listed but have no login yet.

| Role | Who | Live |
|---|---|---|
| **RWA committee & office** (`rwa_admin`) | Office-bearers who run the society | ✅ |
| **Flat owner** (`owner`) | Owner who lives in the flat or lives elsewhere | ✅ |
| **Tenant** (`tenant`) | Resident renting a flat | ✅ |
| **Service provider** (`service_provider`) | Electrician, plumber, maid, painter, doctor | ✅ |
| **Guard / gig worker** (`gig_worker`) | Security guard, night staff, gig worker | ✅ |
| Flat manager | Manages several flats for owners | 📅 Next |
| Property dealer | Lists flats for rent or sale | 📅 Next |

### What each role can and cannot do

- **Committee:** everything. Dues and receipts, flat registry, notices, complaint status, all visitors and duty check-ins, guard roster, prepaid meters, users and roles. Cannot remove their own admin role or disable their own login, and the society must keep at least one active committee login.
- **Owner:** sees their own flat's dues and prints receipts for paid dues. Raises complaints for their flat, pre-registers visitors, books services, posts suggestions, reads notices, and recharges their flat's meter. Cannot see other flats, change dues or complaint status, or deduct meter usage.
- **Tenant:** like an owner, but **cannot see dues or receipts**. Maintenance dues are the owner's responsibility.
- **Service provider:** lists and updates their own service. Sees and confirms or completes bookings for **their own listing only**. Cannot see residents' flats, dues, complaints or visitors.
- **Guard / gig worker:** sees the duty roster, the expected visitors, and **their own** check-ins. Records check-ins (GPS + photo) for themselves only, and marks visitors entered or exited. Cannot see complaints, dues, flats or meters.

## Permission matrix

Each route checks one of these permissions. Record scope is applied in the route: `.all` = every record, `.own` = records for the user's flat, `.provider` = bookings for the provider's own listing.

| Permission | Roles |
|---|---|
| `society.view` | RWA committee & office, Flat owner (incl. non-resident), Tenant, Service provider, Guard / gig worker |
| `notices.read` | RWA committee & office, Flat owner (incl. non-resident), Tenant, Service provider, Guard / gig worker |
| `notices.manage` | RWA committee & office |
| `services.read` | RWA committee & office, Flat owner (incl. non-resident), Tenant, Service provider, Guard / gig worker |
| `services.create` | RWA committee & office, Service provider |
| `complaints.read.all` | RWA committee & office |
| `complaints.read.own` | Flat owner (incl. non-resident), Tenant |
| `complaints.create` | RWA committee & office, Flat owner (incl. non-resident), Tenant |
| `complaints.update` | RWA committee & office |
| `bookings.read.all` | RWA committee & office |
| `bookings.read.own` | Flat owner (incl. non-resident), Tenant |
| `bookings.read.provider` | Service provider |
| `bookings.create` | RWA committee & office, Flat owner (incl. non-resident), Tenant |
| `bookings.update` | RWA committee & office, Service provider |
| `visitors.read.all` | RWA committee & office, Guard / gig worker |
| `visitors.read.own` | Flat owner (incl. non-resident), Tenant |
| `visitors.create` | RWA committee & office, Flat owner (incl. non-resident), Tenant |
| `visitors.update` | RWA committee & office, Guard / gig worker |
| `flats.read.all` | RWA committee & office |
| `flats.read.own` | Flat owner (incl. non-resident), Tenant |
| `flats.manage` | RWA committee & office |
| `dues.read.all` | RWA committee & office |
| `dues.read.own` | Flat owner (incl. non-resident) |
| `dues.manage` | RWA committee & office |
| `suggestions.read` | RWA committee & office, Flat owner (incl. non-resident), Tenant |
| `suggestions.create` | RWA committee & office, Flat owner (incl. non-resident), Tenant |
| `suggestions.update` | RWA committee & office |
| `duty.read.all` | RWA committee & office |
| `duty.read.own` | Guard / gig worker |
| `duty.checkin` | RWA committee & office, Guard / gig worker |
| `duty.roster` | RWA committee & office |
| `meters.read.all` | RWA committee & office |
| `meters.read.own` | Flat owner (incl. non-resident), Tenant |
| `meters.recharge.own` | Flat owner (incl. non-resident), Tenant |
| `meters.manage` | RWA committee & office |
| `users.manage` | RWA committee & office |

## How sign-in works

- **Password:** stored as an `scrypt` hash with a random salt (Node's built-in `crypto`). No endpoint returns a password or hash.
- **Session:** a signed token in an `HttpOnly`, `SameSite=Lax` cookie (`rwa_session`), valid 12 hours. `Secure` is set on Vercel.
- **Role changes apply immediately:** the role is read from the database on every request, not stored in the token. Disabling a login ends its sessions.
- **Logout and password change revoke sessions.** Each user has a `sessionVersion`. Logout and a password change increase it, which invalidates older tokens. A password change keeps the current browser signed in.
- **Brute force:** after 5 failed sign-ins for the same username from the same IP within 15 minutes, further attempts get `429`. This counter lives in one server instance, so on serverless it is best effort.
- **Signing key:** `AUTH_SECRET` (32+ characters) if set. Otherwise a key derived from `SUPABASE_SERVICE_ROLE_KEY` with HMAC, so no extra setup is needed. If neither is set in production, sign-in is **unavailable** (503). It never falls back to an insecure key. In local development a temporary random key is used.
- **Public API routes:** `/api/health`, `/api/stats` (aggregate counts only), `/api/auth/roles`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`. All other `/api` routes need a session.

## Demo accounts (sample society only)

The sample society "Green Valley Heights" has one demo login per live role. The passwords are on the sign-in page, so anyone can try each role.

| Username | Password | Role | Person in sample data |
|---|---|---|---|
| `committee` | `Committee@2026` | RWA committee & office | Amit Verma |
| `owner` | `Owner@2026` | Flat owner | Sunita Sharma, A-103 |
| `tenant` | `Tenant@2026` | Tenant | Rohit Jain, B-402 |
| `provider` | `Provider@2026` | Service provider | Rakesh Kumar, Electrician |
| `guard` | `Guard@2026` | Guard / gig worker | Surender Singh |

**Before a real society uses the app:** delete these accounts or change their passwords (committee → Users & Roles), and create real accounts for each person. Do not reuse these passwords.

## Managing users

The committee signs in and opens the **Users & Roles** tab. From there it can:
- add a user (name, username, role, flat for owners and tenants, a temporary password of 8+ characters);
- change a user's role;
- disable or re-enable a login.

Users change their own password with **Change password** in the signed-in bar.

API (committee only): `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id`. Password hashes are never returned.

## Storage and migration

Users live in the `users` array of the app document (see [`DATABASE.md`](DATABASE.md)). Before login existed, the array held demo rows without password hashes. On first load, `server/db.js` (`ensureUsers`) replaces them with the five demo accounts above, links the sample electrician's listing to the provider account, and saves the change once.

## Known limits (be honest about these)

- **No OTP or mobile-number login yet.** Indian RWAs usually expect OTP over phone. Plan this before a real pilot.
- **No password reset by email or SMS.** The committee resets a password through the API for now.
- **Brute-force counter is per instance.** Add a shared store (for example Supabase table or Upstash) for stronger limits.
- **Public demo passwords** are for the sample society only.
- **The `users` array lives in one document** with the rest of the data. A separate table with row-level security is the right next step.
- **Public stats** (`/api/stats`) show aggregate counts to anyone, including the landing page's dues total. Remove the dues fields from that endpoint if the landing page should not show them.
