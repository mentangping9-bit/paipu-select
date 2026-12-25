CREATE TABLE IF NOT EXISTS paipu_private.daily_usage (
    day date NOT NULL,
    source text NOT NULL,
    visitor text NOT NULL,
    attempts bigint NOT NULL CHECK (attempts > 0),
    successes bigint NOT NULL CHECK (successes BETWEEN 0 AND attempts),
    limited bigint CHECK (limited BETWEEN 0 AND attempts - successes),
    PRIMARY KEY (day, source, visitor),
    CHECK ((source = 'visit' AND visitor ~ '^[0-9a-f]{64}$' AND attempts = 1 AND successes = 0)
        OR (source IN ('miai', 'majsoul', 'gokujan', 'tenhou', 'json', 'mortal') AND visitor = ''))
);
REVOKE ALL ON paipu_private.daily_usage FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON paipu_private.daily_usage TO paipu_runtime;
