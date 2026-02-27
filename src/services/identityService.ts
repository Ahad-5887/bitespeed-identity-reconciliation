import Database from "better-sqlite3";
import { Contact, ContactResponse } from "../models/contact";

/**
 * Identity Reconciliation Service
 *
 * Business rules:
 * 1. If neither email nor phone exists → create new primary contact
 * 2. If both email & phone belong to same contact cluster → return primary
 * 3. If only one of email/phone exists → create secondary contact linked to the primary
 * 4. If email & phone belong to DIFFERENT clusters → merge: older becomes primary,
 *    newer primary is demoted to secondary, all secondaries of the newer cluster
 *    are re-linked to the older primary
 */
export class IdentityService {
  constructor(private db: Database.Database) {}

  /**
   * Find all contacts (including those linked transitively) that share
   * the given email or phoneNumber. Returns the full "cluster".
   */
  private findContactsByEmailOrPhone(
    email: string | null,
    phoneNumber: string | null
  ): Contact[] {
    const conditions: string[] = [];
    const params: (string | null)[] = [];

    if (email) {
      conditions.push("email = ?");
      params.push(email);
    }
    if (phoneNumber) {
      conditions.push("phoneNumber = ?");
      params.push(phoneNumber);
    }

    if (conditions.length === 0) return [];

    const whereClause = conditions.join(" OR ");
    return this.db
      .prepare(
        `SELECT * FROM Contact WHERE (${whereClause}) AND deletedAt IS NULL`
      )
      .all(...params) as Contact[];
  }

  /**
   * Given a contact (which may be secondary), return its primary contact.
   */
  private getPrimary(contact: Contact): Contact {
    if (contact.linkPrecedence === "primary") return contact;
    return this.db
      .prepare(
        `SELECT * FROM Contact WHERE id = ? AND deletedAt IS NULL`
      )
      .get(contact.linkedId) as Contact;
  }

  /**
   * Return all contacts in a cluster (primary + all secondaries).
   */
  private getCluster(primaryId: number): Contact[] {
    return this.db
      .prepare(
        `SELECT * FROM Contact 
         WHERE (id = ? OR linkedId = ?) AND deletedAt IS NULL 
         ORDER BY createdAt ASC`
      )
      .all(primaryId, primaryId) as Contact[];
  }

  /**
   * Build the standard ContactResponse from a primary contact id.
   */
  private buildResponse(primaryId: number): ContactResponse {
    const cluster = this.getCluster(primaryId);
    const primary = cluster.find((c) => c.id === primaryId)!;
    const secondaries = cluster.filter((c) => c.id !== primaryId);

    // Deduplicate, primary values come first
    const emails: string[] = [];
    const phoneNumbers: string[] = [];
    const secondaryContactIds: number[] = [];

    if (primary.email) emails.push(primary.email);
    if (primary.phoneNumber) phoneNumbers.push(primary.phoneNumber);

    for (const c of secondaries) {
      secondaryContactIds.push(c.id);
      if (c.email && !emails.includes(c.email)) emails.push(c.email);
      if (c.phoneNumber && !phoneNumbers.includes(c.phoneNumber))
        phoneNumbers.push(c.phoneNumber);
    }

    return {
      contact: {
        primaryContactId: primaryId,
        emails,
        phoneNumbers,
        secondaryContactIds,
      },
    };
  }

  /**
   * Create a new primary contact.
   */
  private createPrimary(
    email: string | null,
    phoneNumber: string | null
  ): Contact {
    const result = this.db
      .prepare(
        `INSERT INTO Contact (email, phoneNumber, linkedId, linkPrecedence) 
         VALUES (?, ?, NULL, 'primary')`
      )
      .run(email, phoneNumber);
    return this.db
      .prepare(`SELECT * FROM Contact WHERE id = ?`)
      .get(result.lastInsertRowid) as Contact;
  }

  /**
   * Create a new secondary contact linked to the given primary.
   */
  private createSecondary(
    email: string | null,
    phoneNumber: string | null,
    linkedId: number
  ): Contact {
    const result = this.db
      .prepare(
        `INSERT INTO Contact (email, phoneNumber, linkedId, linkPrecedence) 
         VALUES (?, ?, ?, 'secondary')`
      )
      .run(email, phoneNumber, linkedId);
    return this.db
      .prepare(`SELECT * FROM Contact WHERE id = ?`)
      .get(result.lastInsertRowid) as Contact;
  }

  /**
   * Merge two clusters. The older primary wins.
   * The newer primary is demoted to secondary and all its secondaries are re-linked.
   */
  private mergeClusters(primaryA: Contact, primaryB: Contact): number {
    // The older one (smaller createdAt) stays primary
    const [winner, loser] =
      primaryA.createdAt <= primaryB.createdAt
        ? [primaryA, primaryB]
        : [primaryB, primaryA];

    // Re-link all secondaries of the loser to the winner
    this.db
      .prepare(
        `UPDATE Contact 
         SET linkedId = ?, linkPrecedence = 'secondary', updatedAt = datetime('now')
         WHERE linkedId = ? AND deletedAt IS NULL`
      )
      .run(winner.id, loser.id);

    // Demote the loser primary to secondary
    this.db
      .prepare(
        `UPDATE Contact 
         SET linkedId = ?, linkPrecedence = 'secondary', updatedAt = datetime('now')
         WHERE id = ?`
      )
      .run(winner.id, loser.id);

    return winner.id;
  }

  /**
   * Main identify logic.
   */
  identify(
    email: string | null | undefined,
    phoneNumber: string | null | undefined
  ): ContactResponse {
    const normalizedEmail = email?.trim() || null;
    const normalizedPhone = phoneNumber?.toString().trim() || null;

    if (!normalizedEmail && !normalizedPhone) {
      throw new Error("At least one of email or phoneNumber must be provided.");
    }

    // Find all directly matching contacts
    const directMatches = this.findContactsByEmailOrPhone(
      normalizedEmail,
      normalizedPhone
    );

    // --- CASE 1: No matches at all → create brand new primary ---
    if (directMatches.length === 0) {
      const newContact = this.createPrimary(normalizedEmail, normalizedPhone);
      return this.buildResponse(newContact.id);
    }

    // Resolve all matched contacts to their primary contacts
    const primariesMap = new Map<number, Contact>();
    for (const match of directMatches) {
      const primary = this.getPrimary(match);
      primariesMap.set(primary.id, primary);
    }

    const uniquePrimaries = Array.from(primariesMap.values());

    // --- CASE 2/3: All matches belong to the same cluster ---
    if (uniquePrimaries.length === 1) {
      const primary = uniquePrimaries[0];

      // Check if we need to create a new secondary (new info being added)
      const cluster = this.getCluster(primary.id);
      const existingEmails = new Set(
        cluster.map((c) => c.email).filter(Boolean)
      );
      const existingPhones = new Set(
        cluster.map((c) => c.phoneNumber).filter(Boolean)
      );

      const hasNewInfo =
        (normalizedEmail && !existingEmails.has(normalizedEmail)) ||
        (normalizedPhone && !existingPhones.has(normalizedPhone));

      if (hasNewInfo) {
        // Create a secondary contact with the new info
        this.createSecondary(normalizedEmail, normalizedPhone, primary.id);
      }

      return this.buildResponse(primary.id);
    }

    // --- CASE 4: Matches belong to different clusters → merge ---
    // Merge them one by one until only one primary remains
    let winnerPrimary = uniquePrimaries[0];
    for (let i = 1; i < uniquePrimaries.length; i++) {
      const mergedId = this.mergeClusters(winnerPrimary, uniquePrimaries[i]);
      // Get the updated winner
      winnerPrimary = this.db
        .prepare(`SELECT * FROM Contact WHERE id = ?`)
        .get(mergedId) as Contact;
    }

    return this.buildResponse(winnerPrimary.id);
  }
}
