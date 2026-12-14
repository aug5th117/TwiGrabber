CREATE TABLE download_tasks (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    screen_name TEXT NOT NULL,
    save_dir TEXT NOT NULL,
    started_at INTEGER NOT NULL
);

CREATE TABLE download_files (
    task_id TEXT NOT NULL REFERENCES download_tasks(id),
    position INTEGER NOT NULL,
    post_id TEXT NOT NULL,
    media_id TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK (media_type IN ('photo', 'video', 'animated_gif')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'publishing', 'saved', 'failed', 'skipped', 'cancelled', 'interrupted')
    ),
    path TEXT,
    format TEXT,
    size INTEGER NOT NULL DEFAULT 0,
    reason TEXT,
    finished_at INTEGER,
    staged_path TEXT,
    PRIMARY KEY (task_id, position)
) WITHOUT ROWID;

CREATE INDEX download_tasks_by_date ON download_tasks(started_at DESC, id DESC);

CREATE VIEW download_summaries AS
WITH counts AS (
    SELECT task_id, count(*) AS selected_count,
           sum(status = 'saved') AS saved_count,
           sum(CASE WHEN status = 'saved' THEN size ELSE 0 END) AS saved_bytes,
           sum(status = 'skipped') AS skipped_count,
           sum(status = 'failed') AS failed_count,
           sum(status = 'cancelled') AS cancelled_count,
           sum(status = 'interrupted') AS interrupted_count,
           sum(status IN ('pending', 'publishing')) AS pending_count,
           sum(status = 'saved' AND reason IS NOT NULL) AS fallback_count,
           max(finished_at) AS last_finished_at
    FROM download_files
    GROUP BY task_id
)
SELECT *,
    CASE WHEN pending_count > 0 THEN 'running'
         WHEN failed_count + cancelled_count + interrupted_count = 0 THEN 'completed'
         WHEN saved_count > 0 THEN 'partial'
         WHEN interrupted_count > 0 THEN 'interrupted'
         WHEN failed_count > 0 THEN 'failed'
         ELSE 'cancelled' END AS status,
    CASE WHEN pending_count = 0 THEN last_finished_at END AS finished_at
FROM counts;
