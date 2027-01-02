-- [hand-written] A generated column: PostgreSQL computes it from the content on every insert, and now for the
-- existing rows too. Without it, every question would split all the chunks into words again (about a second).
-- No index: a search reads only one user's chunks, a few thousand rows.
ALTER TABLE "Chunk"
  ADD COLUMN "searchWords" tsvector GENERATED ALWAYS AS (to_tsvector('english'::regconfig, "content")) STORED;
