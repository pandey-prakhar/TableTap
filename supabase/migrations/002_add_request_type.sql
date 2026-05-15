-- Distinguish "need an attendant" from "bring the bill" in the same table.
ALTER TABLE attendant_calls
  ADD COLUMN request_type text NOT NULL DEFAULT 'attendant'
  CHECK (request_type IN ('attendant', 'bill'));
