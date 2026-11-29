-- ═══════════════════════════════════════════════════════════════════════════
-- Immutability and state rules enforced by Postgres itself.
-- These mirror src/domain (stateMachine.ts, agreement.ts, extras.ts) so that a bug in
-- the app, a script, or a manual SQL session (admins included) still cannot change
-- signed data. Every error message starts with a domain error code ("CODE: detail");
-- src/server/db-errors.ts maps it back to a DomainError for the UI.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Append-only tables: no UPDATE, no DELETE, no TRUNCATE ───────────────
CREATE OR REPLACE FUNCTION vr_block_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE: % is append-only (% blocked)', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER snapshot_append_only  BEFORE UPDATE OR DELETE ON "AgreementSnapshot" FOR EACH ROW EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER addendum_append_only  BEFORE UPDATE OR DELETE ON "Addendum"          FOR EACH ROW EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER chat_append_only      BEFORE UPDATE OR DELETE ON "ChatMessage"       FOR EACH ROW EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER event_append_only     BEFORE UPDATE OR DELETE ON "JobEvent"          FOR EACH ROW EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER review_append_only    BEFORE UPDATE OR DELETE ON "Review"            FOR EACH ROW EXECUTE FUNCTION vr_block_change();

CREATE TRIGGER snapshot_no_truncate  BEFORE TRUNCATE ON "AgreementSnapshot" FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER addendum_no_truncate  BEFORE TRUNCATE ON "Addendum"          FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER chat_no_truncate      BEFORE TRUNCATE ON "ChatMessage"       FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER event_no_truncate     BEFORE TRUNCATE ON "JobEvent"          FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER review_no_truncate    BEFORE TRUNCATE ON "Review"            FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER payment_no_truncate   BEFORE TRUNCATE ON "Payment"           FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();
CREATE TRIGGER extra_no_truncate     BEFORE TRUNCATE ON "ExtraItem"         FOR EACH STATEMENT EXECUTE FUNCTION vr_block_change();

-- ─── 2. Job: legal transitions only, terminal states, write-once fields ─────
CREATE OR REPLACE FUNCTION vr_job_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE: jobs are never deleted (hide them instead)';
  END IF;

  IF NEW.state <> OLD.state AND NOT (
       (OLD.state = 'OPEN'                  AND NEW.state IN ('PENDING_AGREEMENT', 'CANCELLED'))
    OR (OLD.state = 'PENDING_AGREEMENT'     AND NEW.state IN ('OPEN', 'LOCKED', 'CANCELLED'))
    OR (OLD.state = 'LOCKED'                AND NEW.state = 'AWAITING_CONFIRMATION')
    OR (OLD.state = 'AWAITING_CONFIRMATION' AND NEW.state = 'AWAITING_PAYMENT')
    OR (OLD.state = 'AWAITING_PAYMENT'      AND NEW.state = 'COMPLETED')
  ) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: % -> %', OLD.state, NEW.state;
  END IF;

  IF NEW.state = 'LOCKED' AND OLD.state <> 'LOCKED'
     AND NOT EXISTS (SELECT 1 FROM "AgreementSnapshot" WHERE "jobId" = NEW.id) THEN
    RAISE EXCEPTION 'NOT_BOTH_APPROVED: job % cannot lock without a signed snapshot', NEW.id;
  END IF;

  IF OLD.state IN ('LOCKED', 'AWAITING_CONFIRMATION', 'AWAITING_PAYMENT', 'COMPLETED')
     AND (NEW."masterId" IS DISTINCT FROM OLD."masterId" OR NEW."clientId" <> OLD."clientId") THEN
    RAISE EXCEPTION 'AGREEMENT_LOCKED: the parties of a signed job never change';
  END IF;

  IF NEW."clientId" <> OLD."clientId" THEN
    RAISE EXCEPTION 'IMMUTABLE: a job never changes owner';
  END IF;

  IF OLD."frozenTotal" IS NOT NULL AND NEW."frozenTotal" IS DISTINCT FROM OLD."frozenTotal" THEN
    RAISE EXCEPTION 'IMMUTABLE: the final total is write-once';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER job_guard BEFORE UPDATE OR DELETE ON "Job" FOR EACH ROW EXECUTE FUNCTION vr_job_guard();

-- ─── 3. Bids: only while the job is OPEN ────────────────────────────────────
CREATE OR REPLACE FUNCTION vr_bid_guard() RETURNS trigger AS $$
DECLARE s "JobState";
BEGIN
  SELECT state INTO s FROM "Job" WHERE id = COALESCE(NEW."jobId", OLD."jobId");
  IF s IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: bids can change only while the job is OPEN (now %)', s;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER bid_guard BEFORE INSERT OR UPDATE OR DELETE ON "Bid" FOR EACH ROW EXECUTE FUNCTION vr_bid_guard();

-- ─── 4. Agreement draft: changes only while PENDING_AGREEMENT ───────────────
CREATE OR REPLACE FUNCTION vr_draft_guard() RETURNS trigger AS $$
DECLARE s "JobState";
BEGIN
  SELECT state INTO s FROM "Job" WHERE id = COALESCE(NEW."jobId", OLD."jobId");
  IF s IS DISTINCT FROM 'PENDING_AGREEMENT' THEN
    RAISE EXCEPTION 'AGREEMENT_LOCKED: the draft can change only while PENDING_AGREEMENT (now %)', s;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.version < OLD.version THEN
    RAISE EXCEPTION 'IMMUTABLE: the agreement version never goes back';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER draft_guard BEFORE INSERT OR UPDATE OR DELETE ON "AgreementDraft" FOR EACH ROW EXECUTE FUNCTION vr_draft_guard();

-- ─── 5. Snapshot: must be an exact copy of a draft signed by both sides ─────
CREATE OR REPLACE FUNCTION vr_snapshot_guard() RETURNS trigger AS $$
DECLARE
  s "JobState";
  d "AgreementDraft"%ROWTYPE;
BEGIN
  SELECT state INTO s FROM "Job" WHERE id = NEW."jobId";
  SELECT * INTO d FROM "AgreementDraft" WHERE "jobId" = NEW."jobId";
  IF NOT FOUND
     OR s IS DISTINCT FROM 'PENDING_AGREEMENT'
     OR d."clientApprovedVersion" IS DISTINCT FROM d.version
     OR d."masterApprovedVersion" IS DISTINCT FROM d.version
     OR NEW.version         <> d.version
     OR NEW.price           <> d.price
     OR NEW.days            <> d.days
     OR NEW."startDate"     <> d."startDate"
     OR NEW.scope           <> d.scope
     OR NEW."materialsBy"   <> d."materialsBy"
     OR NEW."materialsNote" <> d."materialsNote" THEN
    RAISE EXCEPTION 'NOT_BOTH_APPROVED: the snapshot must match a draft signed by both sides';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER snapshot_guard BEFORE INSERT ON "AgreementSnapshot" FOR EACH ROW EXECUTE FUNCTION vr_snapshot_guard();

-- ─── 6. Extra items: proposed/decided only while LOCKED, frozen once decided ─
CREATE OR REPLACE FUNCTION vr_extra_guard() RETURNS trigger AS $$
DECLARE s "JobState";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE: extra items are never deleted';
  END IF;
  SELECT state INTO s FROM "Job" WHERE id = NEW."jobId";

  IF TG_OP = 'INSERT' THEN
    IF s IS DISTINCT FROM 'LOCKED' THEN
      RAISE EXCEPTION 'EXTRAS_CLOSED: extra work can be proposed only while LOCKED (now %)', s;
    END IF;
    IF NEW.status <> 'PENDING' THEN
      RAISE EXCEPTION 'IMMUTABLE: new extra items start as PENDING';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'IMMUTABLE: extra item % is already %', OLD.id, OLD.status;
  END IF;
  IF s IS DISTINCT FROM 'LOCKED' THEN
    RAISE EXCEPTION 'EXTRAS_CLOSED: extra items can be decided only while LOCKED (now %)', s;
  END IF;
  IF NEW.description <> OLD.description OR NEW.price <> OLD.price
     OR NEW."proposedBy" <> OLD."proposedBy" OR NEW."jobId" <> OLD."jobId" THEN
    RAISE EXCEPTION 'IMMUTABLE: an extra item''s description and price never change';
  END IF;
  IF NEW.status = 'APPROVED' AND (NEW."clientApprovedAt" IS NULL OR NEW."masterApprovedAt" IS NULL) THEN
    RAISE EXCEPTION 'NOT_BOTH_APPROVED: an extra item needs both approvals';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER extra_guard BEFORE INSERT OR UPDATE OR DELETE ON "ExtraItem" FOR EACH ROW EXECUTE FUNCTION vr_extra_guard();

-- ─── 7. Payments: exact frozen total, finished payments are final ───────────
CREATE OR REPLACE FUNCTION vr_payment_guard() RETURNS trigger AS $$
DECLARE
  s "JobState";
  total integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE: payments are never deleted';
  END IF;
  SELECT state, "frozenTotal" INTO s, total FROM "Job" WHERE id = NEW."jobId";

  IF TG_OP = 'INSERT' THEN
    IF s IS DISTINCT FROM 'AWAITING_PAYMENT' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: payments are possible only in AWAITING_PAYMENT (now %)', s;
    END IF;
    IF NEW.amount IS DISTINCT FROM total THEN
      RAISE EXCEPTION 'AMOUNT_MISMATCH: payment % does not equal the final total %', NEW.amount, total;
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('SUCCEEDED', 'FAILED') THEN
    RAISE EXCEPTION 'IMMUTABLE: payment % is already %', OLD.id, OLD.status;
  END IF;
  IF NEW.amount <> OLD.amount OR NEW.method <> OLD.method OR NEW."jobId" <> OLD."jobId" THEN
    RAISE EXCEPTION 'IMMUTABLE: a payment''s amount and method never change';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER payment_guard BEFORE INSERT OR UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION vr_payment_guard();

-- ─── 8. Reviews only for completed jobs ─────────────────────────────────────
CREATE OR REPLACE FUNCTION vr_review_guard() RETURNS trigger AS $$
BEGIN
  IF (SELECT state FROM "Job" WHERE id = NEW."jobId") IS DISTINCT FROM 'COMPLETED' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: reviews are possible only after completion';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER review_guard BEFORE INSERT ON "Review" FOR EACH ROW EXECUTE FUNCTION vr_review_guard();

-- ─── 9. Plain value checks ──────────────────────────────────────────────────
ALTER TABLE "Bid"               ADD CONSTRAINT bid_price_valid    CHECK ("priceMin" > 0 AND "priceMax" >= "priceMin" AND days BETWEEN 1 AND 365);
ALTER TABLE "AgreementDraft"    ADD CONSTRAINT draft_terms_valid  CHECK (price > 0 AND days BETWEEN 1 AND 365 AND version >= 1);
ALTER TABLE "AgreementSnapshot" ADD CONSTRAINT snap_terms_valid   CHECK (price > 0 AND days BETWEEN 1 AND 365);
ALTER TABLE "ExtraItem"         ADD CONSTRAINT extra_price_valid  CHECK (price > 0);
ALTER TABLE "Payment"           ADD CONSTRAINT payment_amount_ok  CHECK (amount > 0);
ALTER TABLE "Review"            ADD CONSTRAINT review_stars_valid CHECK (stars BETWEEN 1 AND 5);
ALTER TABLE "MasterProfile"     ADD CONSTRAINT master_years_valid CHECK ("yearsExperience" BETWEEN 0 AND 70);
ALTER TABLE "Job"               ADD CONSTRAINT job_total_valid    CHECK ("frozenTotal" IS NULL OR "frozenTotal" > 0);
