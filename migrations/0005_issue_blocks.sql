-- Issue blocking: blocked_id is blocked by blocker_id. Same project enforced in service.
CREATE TABLE issue_blocks (
    blocked_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    blocker_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocked_id, blocker_id),
    CHECK (blocked_id <> blocker_id)
);
CREATE INDEX idx_issue_blocks_blocker_id ON issue_blocks (blocker_id);
