-- Lists the posts a user likes, most recent like first. It covers the old
-- likes_user_id index too.
CREATE INDEX likes_user_id_created_at ON likes (user_id, created_at);
DROP INDEX likes_user_id;
