-- Uploads started by old replicas during the rollout also need a timer.
CREATE TABLE upload_expiry_backfill (deadline INTEGER NOT NULL);
INSERT INTO upload_expiry_backfill VALUES (unixepoch() + 90000);
