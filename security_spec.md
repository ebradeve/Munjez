# Munjiz (مُنجز) Firestore Security Specification

## Data Invariants
1. **Fixed 7 Accounts**: Only IDs `collector_1..4`, `admin_owner`, `admin_manager`, `admin_main` are valid accounts. Role cannot be altered via update.
2. **Exact Fee Math**: Every `collections` document enforces `expectedAmount == housesCount * 7000` and `shortageAmount == expectedAmount - actualAmount`.
3. **Valid Pairing**: When `collectionMode == 'pair'`, `partnerId` must be a valid collector ID distinct from `collectorId`.
4. **Immutable Audit Trail**: `audit_logs` documents are append-only (`update` and `delete` are denied unconditionally).
5. **Immutable Ownership & Timestamps**: `collections`, `handovers`, and `reports` lock `id`, `collectorId`, and creation timestamp on updates.
6. **Field Size & Schema Hardening**: Every collection enforces exact `hasAll` / `hasOnly` keys and bounded string lengths / numeric ranges.

## Red-Team Verification Notes
- Shadow fields rejected via `hasOnly`.
- Negative amounts or tampered `expectedAmount` rejected.
- Paired entry with self (`partnerId == collectorId`) rejected.
- Modifying/deleting `audit_logs` rejected.
- Public deployment note: upgrade from Phone+PIN client lookup to Firebase Auth custom tokens or Google Sign-In before exposing sensitive financial data publicly outside the internal team.
