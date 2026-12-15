ALTER TABLE user_accounts ADD COLUMN google_sub TEXT;
ALTER TABLE user_accounts ADD COLUMN created_at TEXT;
ALTER TABLE user_accounts ADD COLUMN last_login_at TEXT;
ALTER TABLE user_accounts ADD COLUMN author_id TEXT REFERENCES authors(id);

CREATE UNIQUE INDEX idx_user_accounts_google_sub
  ON user_accounts(google_sub);

CREATE UNIQUE INDEX idx_user_accounts_email_nocase
  ON user_accounts(email COLLATE NOCASE);

CREATE UNIQUE INDEX idx_user_accounts_author_id
  ON user_accounts(author_id)
  WHERE author_id IS NOT NULL;

ALTER TABLE stories ADD COLUMN owner_id TEXT REFERENCES user_accounts(id);

CREATE INDEX idx_stories_owner_id
  ON stories(owner_id);
