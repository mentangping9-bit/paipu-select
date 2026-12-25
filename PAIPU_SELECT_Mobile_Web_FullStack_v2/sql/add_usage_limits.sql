-- Previous rows have no reliable limit classification. Leave them NULL.
ALTER TABLE paipu_private.daily_usage
    ADD COLUMN IF NOT EXISTS limited bigint
    CHECK (limited BETWEEN 0 AND attempts - successes);
