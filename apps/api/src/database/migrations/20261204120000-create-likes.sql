CREATE TABLE likes (
  post_id integer NOT NULL,
  user_id integer NOT NULL,
  created_at datetime NOT NULL,
  PRIMARY KEY (post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX likes_user_id ON likes (user_id);
