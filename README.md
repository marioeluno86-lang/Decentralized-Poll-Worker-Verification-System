# 🗳️ Decentralized Poll Worker Verification System

Welcome to a transparent and tamper-proof system for managing poll workers during elections! This Web3 project uses the Stacks blockchain and Clarity smart contracts to verify poll worker identities, log shifts and tasks on-chain, and ensure accountability. It solves real-world problems like election fraud, manual record-keeping errors, and lack of transparency in poll worker management, making elections more secure and verifiable for governments, observers, and the public.

## ✨ Features
- 🔒 Secure registration and verification of poll workers' identities
- ⏱️ Immutable logging of shifts, including start/end times and locations
- 📋 On-chain assignment and completion tracking of tasks (e.g., voter check-in, ballot handling)
- 👥 Admin controls for election officials to manage workers and stations
- 🔍 Publicly auditable records for transparency and dispute resolution
- ⚠️ Automated alerts for anomalies, like overlapping shifts or unverified workers
- 📊 Reporting tools to generate summaries of worker activity for post-election audits

## 🛠 How It Works
This project leverages 8 Clarity smart contracts to create a decentralized ecosystem. Each contract handles a specific aspect of the system, ensuring modularity and security. Here's a high-level overview:

### Smart Contracts Overview
1. **WorkerRegistry.clar**: Handles poll worker registration, storing hashed personal info (e.g., ID, credentials) and issuing unique worker IDs.
2. **AdminManager.clar**: Allows authorized election admins to add/remove workers, manage permissions, and oversee the system.
3. **StationRegistry.clar**: Registers polling stations with details like location and capacity, linking them to admins.
4. **ShiftLogger.clar**: Logs worker shifts on-chain, including timestamps, station assignment, and duration verification.
5. **TaskAssigner.clar**: Assigns tasks to workers (e.g., "open polling booth" or "count ballots") and tracks completion status.
6. **VerificationEngine.clar**: Verifies worker authenticity during shifts using on-chain proofs and prevents unauthorized access.
7. **AuditTrail.clar**: Maintains an immutable log of all actions for auditing, with query functions for observers.
8. **DisputeResolver.clar**: Enables flagging and resolving disputes (e.g., shift overlaps) through admin or multi-sig approval.

**For Election Admins**
- Register polling stations via `StationRegistry`.
- Onboard workers using `WorkerRegistry` by submitting hashed credentials.
- Assign shifts and tasks through `ShiftLogger` and `TaskAssigner`.

**For Poll Workers**
- Verify identity on-site by calling `VerificationEngine` with their worker ID.
- Log shift start/end and task completions, which are timestamped immutably.
- All actions are recorded in `AuditTrail` for transparency.

**For Verifiers/Observers**
- Query `AuditTrail` or `ShiftLogger` to view worker logs and verify no tampering.
- Use `DisputeResolver` to flag issues, triggering reviews.

Deployment is straightforward on Stacks: Deploy the contracts in order (starting with registries), then interact via Clarity functions. This ensures elections are fairer, with blockchain providing trustless verification— no more lost paperwork or disputed hours!