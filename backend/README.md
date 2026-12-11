# Anand's Industries: backend API

Node.js + Express + PostgreSQL. Customers book services; workers get auto-assigned or accept open jobs.

## Setup
1. Install PostgreSQL, then create the database and tables:
   ```
   createdb anands_industries
   psql anands_industries -f schema.sql
   ```
2. `cp .env.example .env` and set `DATABASE_URL` and a long random `JWT_SECRET`.
3. `npm install`, then `npm run dev`
4. Check it works: open http://localhost:4000/api/health

## Endpoints (send `Authorization: Bearer <token>` except where noted)
| Method | Path | Who | What |
|---|---|---|---|
| POST | /api/auth/register | public | Sign up as customer or worker |
| POST | /api/auth/login | public | Log in with phone + password |
| GET | /api/auth/me | any | Current user |
| GET | /api/services | public | List services |
| POST | /api/bookings | customer | Create booking (`assignment`: `auto` or `open`) |
| GET | /api/bookings/mine | customer/worker | Own bookings / assigned jobs |
| GET | /api/bookings/open | worker | Unassigned jobs matching their skills |
| POST | /api/bookings/:id/accept | worker | Take an open job |
| PATCH | /api/bookings/:id/status | customer/worker | Cancel / start / complete |
| POST | /api/bookings/:id/review | customer | Rate a completed job |

## Quick test with curl
```
# worker signs up (skills = service ids from /api/services)
curl -X POST localhost:4000/api/auth/register -H "Content-Type: application/json" \
  -d '{"name":"Ravi","phone":"9876543210","password":"secret123","role":"worker","city":"Patna","skills":[1]}'

# customer signs up and books a plumber
curl -X POST localhost:4000/api/auth/register -H "Content-Type: application/json" \
  -d '{"name":"Asha","phone":"9123456780","password":"secret123"}'
curl -X POST localhost:4000/api/bookings -H "Content-Type: application/json" -H "Authorization: Bearer <customer token>" \
  -d '{"service_id":1,"address":"12 Boring Road, Patna","scheduled_at":"2026-12-20T10:00:00+05:30"}'
```

## Renaming the app later
The name lives only in `APP_NAME` in `.env` (and the logo files). Nothing else depends on it.
