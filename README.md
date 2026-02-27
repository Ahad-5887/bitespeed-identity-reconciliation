# Bitespeed Identity Reconciliation

A backend service that identifies and links a customer's identity across multiple purchases using email and phone number.

## Tech Stack

- **Runtime**: Node.js (v18+)
- **Language**: TypeScript
- **Framework**: Express.js
- **Database**: SQLite via `better-sqlite3`
- **Testing**: Jest + ts-jest

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Start development server (with auto-reload)
npm run dev

# 3. OR build and start production server
npm run build && npm start

# 4. Run tests
npm test
```

The server starts on `http://localhost:3000` by default. Set `PORT` env var to change.

---

## API Reference

### `POST /identify`

Identify or create a contact by email and/or phone number.

**Request Body** (JSON):
```json
{
  "email": "lorraine@hillvalley.edu",
  "phoneNumber": "123456"
}
```

Both fields are optional but **at least one must be provided**.

**Response** `200 OK`:
```json
{
  "contact": {
    "primaryContactId": 1,
    "emails": ["lorraine@hillvalley.edu", "mcfly@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": [23]
  }
}
```

**Error Responses**:
- `400` – Neither email nor phoneNumber provided
- `500` – Internal server error

---

## Business Logic

### Contact Schema

```
Contact {
  id              Int       (primary key, auto-increment)
  phoneNumber     String?
  email           String?
  linkedId        Int?      (id of primary contact if secondary)
  linkPrecedence  "primary" | "secondary"
  createdAt       DateTime
  updatedAt       DateTime
  deletedAt       DateTime?
}
```

### Reconciliation Rules

| Scenario | Action |
|---|---|
| Email & phone are both new | Create a new **primary** contact |
| Email & phone exist in the **same** cluster | Return the existing primary |
| Email exists, phone is new (or vice versa) | Create a **secondary** contact linked to the primary |
| Email & phone exist in **different** clusters | **Merge** clusters — the older primary stays primary, the newer primary is demoted to secondary, all its secondaries are re-linked |

### Merge Example

```
BEFORE:
  Contact 1 (primary): email=george@hillvalley.edu, phone=919191
  Contact 2 (primary): email=biffsucks@hillvalley.edu, phone=717171

REQUEST: { email: "george@hillvalley.edu", phoneNumber: "717171" }

AFTER:
  Contact 1 (primary):   email=george@hillvalley.edu, phone=919191
  Contact 2 (secondary): email=biffsucks@hillvalley.edu, phone=717171, linkedId=1

RESPONSE:
  {
    "contact": {
      "primaryContactId": 1,
      "emails": ["george@hillvalley.edu", "biffsucks@hillvalley.edu"],
      "phoneNumbers": ["919191", "717171"],
      "secondaryContactIds": [2]
    }
  }
```

---

## Deployment (Render.com)

1. Push to GitHub
2. Create a new **Web Service** on [render.com](https://render.com)
3. Set:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Environment**: Node
4. For persistent SQLite, add a **Disk** (mount path: `/app/data`, set `DB_PATH=/app/data/contacts.db`)

---

## Project Structure

```
src/
├── index.ts                   # Entry point
├── app.ts                     # Express app setup
├── db.ts                      # DB init & connection
├── models/
│   └── contact.ts             # TypeScript interfaces
├── routes/
│   └── identify.ts            # POST /identify route
├── services/
│   └── identityService.ts     # Core reconciliation logic
└── __tests__/
    └── identityService.test.ts # Jest test suite
```
