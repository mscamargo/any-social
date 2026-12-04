CREATE TABLE follows (
  follower_id integer NOT NULL,
  followee_id integer NOT NULL,
  created_at datetime NOT NULL,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id),
  FOREIGN KEY (follower_id) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (followee_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX follows_followee_id ON follows (followee_id);
