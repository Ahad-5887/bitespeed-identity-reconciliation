import { createInMemoryDb } from "../db";
import { IdentityService } from "../services/identityService";
import Database from "better-sqlite3";

function createService(): { service: IdentityService; db: Database.Database } {
  const db = createInMemoryDb();
  const service = new IdentityService(db);
  return { service, db };
}

describe("IdentityService", () => {
  // ─────────────────────────────────────────────
  // Case 1: Brand new contact
  // ─────────────────────────────────────────────
  describe("Case 1 – Both email and phone are new", () => {
    it("creates a primary contact with both email and phone", () => {
      const { service } = createService();
      const result = service.identify("lorraine@hillvalley.edu", "123456");

      expect(result.contact.primaryContactId).toBe(1);
      expect(result.contact.emails).toEqual(["lorraine@hillvalley.edu"]);
      expect(result.contact.phoneNumbers).toEqual(["123456"]);
      expect(result.contact.secondaryContactIds).toEqual([]);
    });

    it("creates a primary contact with only email", () => {
      const { service } = createService();
      const result = service.identify("only@email.com", null);

      expect(result.contact.emails).toEqual(["only@email.com"]);
      expect(result.contact.phoneNumbers).toEqual([]);
    });

    it("creates a primary contact with only phone", () => {
      const { service } = createService();
      const result = service.identify(null, "9999999999");

      expect(result.contact.emails).toEqual([]);
      expect(result.contact.phoneNumbers).toEqual(["9999999999"]);
    });

    it("throws if neither email nor phone is provided", () => {
      const { service } = createService();
      expect(() => service.identify(null, null)).toThrow();
    });
  });

  // ─────────────────────────────────────────────
  // Case 2A: Both match the same cluster
  // ─────────────────────────────────────────────
  describe("Case 2A – Both email & phone exist in the same cluster", () => {
    it("returns the primary contact without creating a new one", () => {
      const { service } = createService();
      service.identify("mcfly@hillvalley.edu", "123456");
      const result = service.identify("mcfly@hillvalley.edu", "123456");

      expect(result.contact.primaryContactId).toBe(1);
      expect(result.contact.secondaryContactIds).toEqual([]);
    });
  });

  // ─────────────────────────────────────────────
  // Case 3: One is new → secondary contact created
  // ─────────────────────────────────────────────
  describe("Case 3 – One of email/phone is new → secondary created", () => {
    it("creates secondary when new email arrives with existing phone", () => {
      const { service } = createService();
      service.identify("lorraine@hillvalley.edu", "123456");
      const result = service.identify("mcfly@hillvalley.edu", "123456");

      expect(result.contact.primaryContactId).toBe(1);
      expect(result.contact.emails).toContain("lorraine@hillvalley.edu");
      expect(result.contact.emails).toContain("mcfly@hillvalley.edu");
      expect(result.contact.secondaryContactIds).toContain(2);
    });

    it("creates secondary when new phone arrives with existing email", () => {
      const { service } = createService();
      service.identify("lorraine@hillvalley.edu", "123456");
      const result = service.identify("lorraine@hillvalley.edu", "999999");

      expect(result.contact.primaryContactId).toBe(1);
      expect(result.contact.phoneNumbers).toContain("123456");
      expect(result.contact.phoneNumbers).toContain("999999");
      expect(result.contact.secondaryContactIds).toContain(2);
    });
  });

  // ─────────────────────────────────────────────
  // Case 4: Two separate clusters → merge
  // ─────────────────────────────────────────────
  describe("Case 4 – Email and phone belong to different clusters → merge", () => {
    it("merges two primary contacts, older one wins", () => {
      const { service } = createService();
      // Create contact A (id=1, primary)
      service.identify("george@hillvalley.edu", "919191");
      // Create contact B (id=2, primary)
      service.identify("biffsucks@hillvalley.edu", "717171");
      // Now link them: email from A, phone from B
      const result = service.identify(
        "george@hillvalley.edu",
        "717171"
      );

      // Contact 1 is older, so it's the primary
      expect(result.contact.primaryContactId).toBe(1);
      expect(result.contact.emails).toContain("george@hillvalley.edu");
      expect(result.contact.emails).toContain("biffsucks@hillvalley.edu");
      expect(result.contact.phoneNumbers).toContain("919191");
      expect(result.contact.phoneNumbers).toContain("717171");
      expect(result.contact.secondaryContactIds).toContain(2);
    });

    it("re-links all secondaries of merged cluster to the new primary", () => {
      const { service } = createService();
      // Build cluster A: primary id=1, secondary id=2
      service.identify("a@a.com", "111");
      service.identify("a2@a.com", "111"); // secondary id=2

      // Build cluster B: primary id=3
      service.identify("b@b.com", "222");

      // Merge A and B by providing email from A and phone from B
      const result = service.identify("a@a.com", "222");

      expect(result.contact.primaryContactId).toBe(1);
      expect(result.contact.secondaryContactIds).toContain(2);
      expect(result.contact.secondaryContactIds).toContain(3);
      expect(result.contact.emails).toContain("a@a.com");
      expect(result.contact.emails).toContain("a2@a.com");
      expect(result.contact.emails).toContain("b@b.com");
    });
  });

  // ─────────────────────────────────────────────
  // Official Bitespeed example
  // ─────────────────────────────────────────────
  describe("Official Bitespeed example", () => {
    it("matches the spec example", () => {
      const { service } = createService();

      // Request 1
      service.identify("lorraine@hillvalley.edu", "123456");

      // Request 2 – new email, same phone
      const r2 = service.identify("mcfly@hillvalley.edu", "123456");
      expect(r2.contact.primaryContactId).toBe(1);
      expect(r2.contact.emails).toEqual([
        "lorraine@hillvalley.edu",
        "mcfly@hillvalley.edu",
      ]);
      expect(r2.contact.phoneNumbers).toEqual(["123456"]);
      expect(r2.contact.secondaryContactIds).toEqual([2]);
    });
  });

  // ─────────────────────────────────────────────
  // Edge: exact duplicate request → no new rows
  // ─────────────────────────────────────────────
  describe("Idempotency", () => {
    it("does not create duplicate secondaries on repeated identical requests", () => {
      const { service, db } = createService();
      service.identify("lorraine@hillvalley.edu", "123456");
      service.identify("mcfly@hillvalley.edu", "123456");
      // Repeat the second request
      const r3 = service.identify("mcfly@hillvalley.edu", "123456");

      const total = (
        db.prepare("SELECT COUNT(*) as c FROM Contact").get() as { c: number }
      ).c;
      expect(total).toBe(2); // No extra rows
      expect(r3.contact.primaryContactId).toBe(1);
    });
  });
});
