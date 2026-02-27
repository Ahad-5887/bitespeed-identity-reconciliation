# identity-reconciliation

Solution for the [Bitespeed Backend Task](https://bitespeed.notion.site/Bitespeed-Backend-Task-Identity-Reconciliation-1fb21bb2a930802eb896d4409460375c). Vibe coded.

The service exposes a single `POST /identify` endpoint. Given an email and/or phone number, it figures out whether the person already exists in the database (possibly under a different contact entry) and links everything together under one primary contact.

**Live:** `https://your-deployment-url.onrender.com/identify`

---

## Stack

- Node.js / TypeScript
- Express
- SQLite (`better-sqlite3`)
- Jest

---

## Running locally

```bash
npm install
cp .env.example .env
npm run dev
```

`http://localhost:3000`

---

## API

```
POST /identify
```

```json
{
  "email": "mcfly@hillvalley.edu",
  "phoneNumber": "123456"
}
```

At least one of the two fields is required. Returns the consolidated contact:

```json
{
  "contact": {
    "primaryContactId": 1,
    "emails": ["lorraine@hillvalley.edu", "mcfly@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": [2]
  }
}
```

---

## How the reconciliation works

Every incoming request goes through four scenarios:

**No existing match** — a new primary contact is created.

**Both fields match the same cluster** — nothing is created, the existing primary is returned.

**One field is new** — a secondary contact is created and linked to the existing primary. The response consolidates everything.

**Fields match two separate clusters** — the clusters get merged. The older contact (by `createdAt`) stays primary. The newer primary is demoted to secondary, and any contacts that were linked to it get re-pointed to the winner. This handles chains of indirectly linked identities.

### Example merge

Two contacts exist independently:

```
id=1  email=george@hillvalley.edu   phone=919191  (primary)
id=2  email=biffsucks@hillvalley.edu  phone=717171  (primary)
```

Request comes in with `george`'s email and `biff`'s phone — they're the same person. Contact 2 gets demoted:

```
id=1  email=george@hillvalley.edu     phone=919191  linkPrecedence=primary
id=2  email=biffsucks@hillvalley.edu  phone=717171  linkPrecedence=secondary  linkedId=1
```

Response:

```json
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

## Tests

```bash
npm test
```

---

## Project structure

```
src/
├── index.ts
├── app.ts
├── db.ts
├── models/contact.ts
├── routes/identify.ts
├── services/identityService.ts
└── __tests__/identityService.test.ts
```
