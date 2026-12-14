use crate::portable::{
    check_local_file, download_metadata, ensure_local_directory, restore_download_path, PortableStorage,
};
use std::{
    fs::{self, File, OpenOptions},
    path::Path,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::{params, Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

const DATABASE_NAME: &str = "download-history.sqlite3";
const LOCK_NAME: &str = "download-history.sqlite3.lock";

#[derive(Default)]
pub struct History(Mutex<Option<Database>>);

struct Database {
    connection: Connection,
    _lock: File,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileKey {
    pub task_id: String,
    pub position: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTask {
    id: String,
    author_id: String,
    author_name: String,
    screen_name: String,
    #[serde(default)]
    source: TaskSource,
    #[serde(skip_deserializing)]
    save_dir: String,
    files: Vec<NewFile>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewFile {
    post_id: String,
    media_id: String,
    media_type: String,
    posted_day: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "snake_case")]
enum TaskSource {
    #[default]
    Author,
    Bookmarks,
    Likes,
}

impl TaskSource {
    fn as_str(&self) -> &'static str {
        match self {
            Self::Author => "author",
            Self::Bookmarks => "bookmarks",
            Self::Likes => "likes",
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Outcome {
    Failed,
    Skipped,
    Cancelled,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileOutcome {
    #[serde(flatten)]
    key: FileKey,
    status: Outcome,
    path: Option<String>,
    reason: String,
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn db_error(error: rusqlite::Error) -> String {
    format!("无法写入或读取下载历史：{error}")
}

fn migrate_history(connection: &Connection) -> Result<(), String> {
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(db_error)?;
    match version {
        0 => connection
            .execute_batch(include_str!("history.sql"))
            .map_err(db_error)?,
        1 => (),
        2 => return Ok(()),
        _ => return Err("下载历史由较新的应用版本创建".into()),
    }
    connection
        .execute_batch(
            "ALTER TABLE download_tasks ADD COLUMN source TEXT NOT NULL DEFAULT 'author'
               CHECK (source IN ('author', 'bookmarks', 'likes'));
             ALTER TABLE download_files ADD COLUMN posted_day TEXT;",
        )
        .map_err(db_error)?;
    connection
        .pragma_update(None, "user_version", 2)
        .map_err(db_error)
}

impl Database {
    fn open(dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(dir)
            .map_err(|e| format!("无法创建下载历史目录 {}：{e}", dir.display()))?;
        ensure_local_directory(dir).map_err(|e| format!("无法检查历史数据库：{e}"))?;
        for name in [
            LOCK_NAME,
            DATABASE_NAME,
            "download-history.sqlite3-journal",
            "download-history.sqlite3-wal",
            "download-history.sqlite3-shm",
        ] {
            check_local_file(&dir.join(name)).map_err(|e| format!("无法检查历史数据库：{e}"))?;
        }
        let lock = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(dir.join(LOCK_NAME))
            .map_err(|e| format!("无法写入下载历史目录 {}：{e}", dir.display()))?;
        lock.try_lock()
            .map_err(|e| format!("无法锁定下载历史，请检查是否已打开另一个窗口：{e}"))?;

        let mut connection = Connection::open(dir.join(DATABASE_NAME)).map_err(db_error)?;
        connection
            .pragma_update(None, "temp_store", "MEMORY")
            .map_err(db_error)?;
        let transaction = connection.transaction().map_err(db_error)?;
        migrate_history(&transaction)?;
        let downloads = dir.parent().unwrap_or(dir).join("downloads");
        recover_interrupted(&transaction, &downloads).map_err(db_error)?;
        transaction.commit().map_err(db_error)?;
        connection
            .pragma_update(None, "foreign_keys", true)
            .map_err(db_error)?;
        Ok(Self {
            connection,
            _lock: lock,
        })
    }
}

// A process may exit just after the file was moved but before SQLite marked it saved.
fn recover_interrupted(connection: &Connection, downloads: &Path) -> rusqlite::Result<()> {
    let mut statement = connection.prepare(
        "SELECT task_id, position, staged_path, path, size
         FROM download_files WHERE status = 'publishing'",
    )?;
    let files = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, u32>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (task_id, position, source, target, size) in files {
        let Some(source) = restore_download_path(downloads, &source) else {
            continue;
        };
        let Some(target) = restore_download_path(downloads, &target) else {
            continue;
        };
        if matches!(
            download_metadata(downloads, &source),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound
        ) && download_metadata(downloads, &target)
            .is_ok_and(|meta| meta.is_file() && i64::try_from(meta.len()) == Ok(size))
        {
            set_saved(connection, &FileKey { task_id, position })?;
        }
    }
    connection.execute(
        "UPDATE download_files SET status = 'interrupted', path = NULL, format = NULL, size = 0,
           reason = '应用关闭前下载未完成', finished_at = ?1, staged_path = NULL
         WHERE status IN ('pending', 'publishing')",
        [now()],
    )?;
    Ok(())
}

impl History {
    fn with_db<T>(
        &self,
        app: &AppHandle,
        operation: impl FnOnce(&mut Connection) -> rusqlite::Result<T>,
    ) -> Result<T, String> {
        let mut database = self.0.lock().map_err(|_| "无法锁定下载历史")?;
        if database.is_none() {
            let portable = app.state::<PortableStorage>();
            *database = Some(Database::open(&portable.data)?);
        }
        operation(&mut database.as_mut().unwrap().connection).map_err(db_error)
    }

    pub fn prepare_publish(
        &self,
        app: &AppHandle,
        key: &FileKey,
        source: &Path,
        target: &Path,
        size: u64,
        warning: Option<&str>,
    ) -> Result<(), String> {
        let size = i64::try_from(size).map_err(|_| "文件大小超出下载历史支持的范围")?;
        let portable = app.state::<PortableStorage>();
        let saved_path = portable
            .stored_download_path(target)
            .ok_or("文件必须保存在便携下载目录内")?;
        let staged_path = portable
            .stored_download_path(source)
            .ok_or("临时文件必须保存在便携下载目录内")?;
        self.with_db(app, |connection| {
            let format = target
                .extension()
                .map(|ext| ext.to_string_lossy().to_ascii_lowercase());
            let changed = connection.execute(
                "UPDATE download_files SET status = 'publishing', path = ?3, format = ?4,
                   size = ?5, reason = ?6, staged_path = ?7
                 WHERE task_id = ?1 AND position = ?2 AND status IN ('pending', 'publishing')",
                params![
                    key.task_id,
                    key.position,
                    saved_path,
                    format,
                    size,
                    warning,
                    staged_path
                ],
            )?;
            if changed == 1 {
                Ok(())
            } else {
                Err(rusqlite::Error::QueryReturnedNoRows)
            }
        })
    }

    pub fn clear_publish(&self, app: &AppHandle, key: &FileKey) -> Result<(), String> {
        self.with_db(app, |connection| {
            connection.execute(
                "UPDATE download_files SET status = 'pending', path = NULL, format = NULL,
                   size = 0, reason = NULL, staged_path = NULL
                 WHERE task_id = ?1 AND position = ?2 AND status = 'publishing'",
                params![key.task_id, key.position],
            )?;
            Ok(())
        })
    }

    pub fn saved(&self, app: &AppHandle, key: &FileKey) -> Result<(), String> {
        self.with_db(app, |connection| set_saved(connection, key))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deletes_only_selected_terminal_tasks_and_their_file_rows() {
        let mut database = Connection::open_in_memory().unwrap();
        database.pragma_update(None, "foreign_keys", true).unwrap();
        migrate_history(&database).unwrap();
        database.execute_batch(
            "INSERT INTO download_tasks (id, author_id, author_name, screen_name, save_dir, started_at) VALUES
             ('finished', '1', 'Fixture', 'fixture', 'fixture', 1),
             ('kept', '1', 'Fixture', 'fixture', 'fixture', 1),
             ('running', '1', 'Fixture', 'fixture', 'fixture', 1),
             ('publishing', '1', 'Fixture', 'fixture', 'fixture', 1);
             INSERT INTO download_files (task_id, position, post_id, media_id, media_type, status) VALUES
             ('finished', 0, '1', '1', 'photo', 'saved'),
             ('finished', 1, '1', '2', 'photo', 'failed'),
             ('kept', 0, '1', '3', 'photo', 'skipped'),
             ('running', 0, '1', '4', 'photo', 'pending'),
             ('publishing', 0, '1', '5', 'photo', 'publishing');",
        ).unwrap();
        for active in ["running", "publishing"] {
            assert_eq!(
                delete_tasks(&mut database, &["finished".into(), active.into()]).unwrap(),
                None
            );
            assert_eq!(list_files(&database, "finished", 10, 0).unwrap().len(), 2);
        }

        let ids = ["finished".into(), "missing".into(), "finished".into()];
        assert_eq!(delete_tasks(&mut database, &ids).unwrap(), Some(1));
        assert_eq!(delete_tasks(&mut database, &ids).unwrap(), Some(0));
        assert!(list_files(&database, "finished", 10, 0).unwrap().is_empty());
        let tasks = list_tasks(&database, 10, 0).unwrap();
        assert_eq!(tasks.len(), 3);
        assert!(tasks.iter().any(|task| task.id == "kept"));
    }

    #[test]
    fn upgrades_v1_and_counts_only_saved_post_dates_in_a_large_collection() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("history.sql")).unwrap();
        db.pragma_update(None, "user_version", 1).unwrap();
        db.execute_batch(
            "INSERT INTO download_tasks VALUES ('legacy', '1', 'Legacy', 'fixture', 'downloads', 1);
             INSERT INTO download_files (task_id, position, post_id, media_id, media_type, status)
             VALUES ('legacy', 0, '1', '1', 'photo', 'saved');",
        )
        .unwrap();
        for _ in 0..2 {
            let transaction = db.transaction().unwrap();
            migrate_history(&transaction).unwrap();
            transaction.commit().unwrap();
        }

        start_task(
            &mut db,
            NewTask {
                id: "large-likes".into(),
                author_id: String::new(),
                author_name: String::new(),
                screen_name: String::new(),
                source: TaskSource::Likes,
                save_dir: "downloads".into(),
                files: (0..2400)
                    .map(|position| NewFile {
                        post_id: position.to_string(),
                        media_id: position.to_string(),
                        media_type: "photo".into(),
                        posted_day: match position {
                            0 => Some("2024-12-31".into()),
                            1..=2397 => Some("2025-03-15".into()),
                            2398 => Some("2025-06-20".into()),
                            _ => None,
                        },
                    })
                    .collect(),
            },
        )
        .unwrap();
        db.execute_batch(
            "UPDATE download_files
             SET status = CASE WHEN position = 0 THEN 'failed' ELSE 'saved' END
             WHERE task_id = 'large-likes';",
        )
        .unwrap();
        let tasks = list_tasks(&db, 10, 0).unwrap();
        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].source, "likes");
        assert_eq!(tasks[0].selected_count, 2400);
        assert_eq!(tasks[0].saved_count, 2399);
        assert_eq!(tasks[0].first_saved_post_day.as_deref(), Some("2025-03-15"));
        assert_eq!(tasks[0].last_saved_post_day.as_deref(), Some("2025-06-20"));
        assert_eq!(tasks[0].saved_without_post_day, 1);
        assert_eq!(
            list_files(&db, "large-likes", 1, 2399).unwrap()[0].position,
            2399
        );
        assert_eq!(tasks[1].source, "author");
        assert_eq!(tasks[1].author_name, "Legacy");
        assert_eq!(tasks[1].saved_count, 1);
        assert!(tasks[1].first_saved_post_day.is_none());
    }

    #[test]
    fn fresh_portable_history_is_empty_when_another_directory_has_history() {
        let root = std::env::temp_dir().join(format!(
            "twigrabber-history-isolation-{}-{}",
            std::process::id(),
            now()
        ));
        let legacy = root.join("previous");
        let destination = root.join("TwiGrabber").join("data");
        let mut old = Database::open(&legacy).unwrap();
        start_task(
            &mut old.connection,
            NewTask {
                id: "archive-1".into(),
                author_id: "11".into(),
                author_name: "Fixture".into(),
                screen_name: "fixture".into(),
                source: TaskSource::Author,
                save_dir: "fixture".into(),
                files: vec![NewFile {
                    post_id: "12".into(),
                    media_id: "13".into(),
                    media_type: "photo".into(),
                    posted_day: None,
                }],
            },
        )
        .unwrap();
        record_outcomes(
            &mut old.connection,
            vec![FileOutcome {
                key: FileKey {
                    task_id: "archive-1".into(),
                    position: 0,
                },
                status: Outcome::Skipped,
                path: None,
                reason: "同名文件已存在".into(),
            }],
        )
        .unwrap();
        let portable = Database::open(&destination).unwrap();
        assert!(list_tasks(&portable.connection, 50, 0).unwrap().is_empty());
        drop(portable);
        drop(old);

        let original = fs::read(legacy.join(DATABASE_NAME)).unwrap();
        let reopened = Database::open(&destination).unwrap();
        assert!(list_tasks(&reopened.connection, 50, 0).unwrap().is_empty());
        drop(reopened);
        assert_eq!(original, fs::read(legacy.join(DATABASE_NAME)).unwrap());

        let reopened = Database::open(&legacy).unwrap();
        let summaries = list_tasks(&reopened.connection, 50, 0).unwrap();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].id, "archive-1");
        assert_eq!(summaries[0].skipped_count, 1);
        drop(reopened);

        for dir in [&destination, &legacy] {
            fs::remove_file(dir.join(DATABASE_NAME)).unwrap();
            fs::remove_file(dir.join(LOCK_NAME)).unwrap();
            fs::remove_dir(dir).unwrap();
        }
        fs::remove_dir(destination.parent().unwrap()).unwrap();
        fs::remove_dir(root).unwrap();
    }

    #[test]
    fn reopening_history_recovers_a_published_file_and_marks_pending_items_interrupted() {
        let root = std::env::temp_dir().join(format!(
            "twigrabber-history-{}-{}",
            std::process::id(),
            now()
        ));
        fs::create_dir(&root).unwrap();
        let data = root.join("data");
        let downloads = root.join("downloads");
        fs::create_dir(&downloads).unwrap();
        let mut database = Database::open(&data).unwrap();
        assert!(Database::open(&data).is_err());
        let task_id = "recovery";
        let task = NewTask {
            id: task_id.into(),
            author_id: "1".into(),
            author_name: "Fixture".into(),
            screen_name: "fixture".into(),
            source: TaskSource::Author,
            save_dir: downloads.to_string_lossy().into_owned(),
            files: (0..4)
                .map(|position| NewFile {
                    post_id: "11".into(),
                    media_id: position.to_string(),
                    media_type: "animated_gif".into(),
                    posted_day: None,
                })
                .collect(),
        };
        start_task(&mut database.connection, task).unwrap();
        let source = downloads.join("source.part");
        let saved = downloads.join("result.mp4");
        let blocked = downloads.join("preexisting.mp4");
        let external = root.join("external.mp4");
        fs::write(&source, b"fixture").unwrap();
        fs::write(&blocked, b"fixture").unwrap();
        fs::write(&external, b"fixture").unwrap();
        let moved = downloads.join("moved.part");
        for (position, target, staged) in [(0, &saved, &moved), (1, &blocked, &source), (3, &external, &moved)] {
            database
                .connection
                .execute(
                    "UPDATE download_files SET status = 'publishing', path = ?1, format = 'mp4',
                    size = 7, reason = 'GIF 转换失败', staged_path = ?2 WHERE position = ?3",
                    params![target.to_string_lossy(), staged.to_string_lossy(), position],
                )
                .unwrap();
        }
        fs::write(&moved, b"fixture").unwrap();
        fs::rename(&moved, &saved).unwrap();
        drop(database);

        let reopened = Database::open(&data).unwrap();
        let summaries = list_tasks(&reopened.connection, 50, 0).unwrap();
        assert_eq!(summaries.len(), 1);
        let summary = &summaries[0];
        assert_eq!(summary.status, "partial");
        assert_eq!(summary.saved_count, 1);
        assert_eq!(summary.saved_bytes, 7);
        assert_eq!(summary.fallback_count, 1);
        assert_eq!(summary.interrupted_count, 3);
        assert_eq!(summary.media_types, ["animated_gif"]);
        assert_eq!(summary.saved_by_type.video, 1);
        assert_eq!(summary.saved_by_type.gif, 0);
        let files = list_files(&reopened.connection, task_id, 50, 0).unwrap();
        assert_eq!(files[0].path.as_deref(), saved.to_str());
        assert_eq!(files[0].format.as_deref(), Some("mp4"));
        assert_eq!(files[1].status, "interrupted");
        assert_eq!(files[1].size, 0);
        assert_eq!(files[2].status, "interrupted");
        assert_eq!(files[3].status, "interrupted");
        assert_eq!(fs::read(&external).unwrap(), b"fixture");
        drop(reopened);
        for path in [data.join(DATABASE_NAME), data.join(LOCK_NAME), saved, blocked, source, external] {
            fs::remove_file(path).unwrap();
        }
        fs::remove_dir(data).unwrap();
        fs::remove_dir(downloads).unwrap();
        fs::remove_dir(root).unwrap();
    }
}

fn set_saved(connection: &Connection, key: &FileKey) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE download_files SET status = 'saved', finished_at = ?3, staged_path = NULL
         WHERE task_id = ?1 AND position = ?2 AND status = 'publishing'",
        params![key.task_id, key.position, now()],
    )?;
    Ok(())
}

fn start_task(connection: &mut Connection, task: NewTask) -> rusqlite::Result<()> {
    let transaction = connection.transaction()?;
    transaction.execute(
        "INSERT INTO download_tasks (id, author_id, author_name, screen_name, save_dir, started_at, source)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            task.id,
            task.author_id,
            task.author_name,
            task.screen_name,
            task.save_dir,
            now(),
            task.source.as_str()
        ],
    )?;
    {
        let mut insert = transaction.prepare(
            "INSERT INTO download_files (task_id, position, post_id, media_id, media_type, posted_day)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for (position, file) in task.files.into_iter().enumerate() {
            insert.execute(params![
                task.id,
                position as i64,
                file.post_id,
                file.media_id,
                file.media_type,
                file.posted_day
            ])?;
        }
    }
    transaction.commit()
}

fn record_outcomes(
    connection: &mut Connection,
    outcomes: Vec<FileOutcome>,
) -> rusqlite::Result<()> {
    let transaction = connection.transaction()?;
    {
        let mut update = transaction.prepare(
            "UPDATE download_files SET status = ?3, path = ?4, reason = ?5, finished_at = ?6
             WHERE task_id = ?1 AND position = ?2 AND status = 'pending'",
        )?;
        let finished_at = now();
        for result in outcomes {
            let status = match result.status {
                Outcome::Failed => "failed",
                Outcome::Skipped => "skipped",
                Outcome::Cancelled => "cancelled",
            };
            update.execute(params![
                result.key.task_id,
                result.key.position,
                status,
                result.path,
                result.reason,
                finished_at
            ])?;
        }
    }
    transaction.commit()
}

fn delete_tasks(
    connection: &mut Connection,
    task_ids: &[String],
) -> rusqlite::Result<Option<usize>> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let mut deleted = 0;
    {
        let mut is_pending = transaction.prepare(
            "SELECT EXISTS (SELECT 1 FROM download_files
             WHERE task_id = ?1 AND status IN ('pending', 'publishing'))",
        )?;
        let mut delete_files =
            transaction.prepare("DELETE FROM download_files WHERE task_id = ?1")?;
        let mut delete_task = transaction.prepare("DELETE FROM download_tasks WHERE id = ?1")?;
        for task_id in task_ids {
            if is_pending.query_row([task_id], |row| row.get::<_, bool>(0))? {
                return Ok(None);
            }
            delete_files.execute([task_id])?;
            deleted += delete_task.execute([task_id])?;
        }
    }
    transaction.commit()?;
    Ok(Some(deleted))
}

#[tauri::command]
pub async fn delete_download_history(
    app: AppHandle,
    history: State<'_, History>,
    task_ids: Vec<String>,
) -> Result<usize, String> {
    if task_ids.is_empty() {
        return Ok(0);
    }
    history
        .with_db(&app, |connection| delete_tasks(connection, &task_ids))?
        .ok_or_else(|| "选中的历史包含进行中的任务，请等待任务结束后再删除。".into())
}

#[tauri::command]
pub async fn start_download_history(
    app: AppHandle,
    history: State<'_, History>,
    mut task: NewTask,
) -> Result<(), String> {
    if task.files.is_empty() {
        return Err("下载任务至少需要一个文件".into());
    }
    task.save_dir = "downloads".into();
    history.with_db(&app, |connection| start_task(connection, task))
}

#[tauri::command]
pub async fn record_download_outcomes(
    app: AppHandle,
    history: State<'_, History>,
    mut outcomes: Vec<FileOutcome>,
) -> Result<(), String> {
    let portable = app.state::<PortableStorage>();
    for outcome in &mut outcomes {
        outcome.path = outcome
            .path
            .as_deref()
            .and_then(|path| portable.stored_download_path(Path::new(path)));
    }
    history.with_db(&app, |connection| record_outcomes(connection, outcomes))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskSummary {
    id: String,
    author_id: String,
    author_name: String,
    screen_name: String,
    source: String,
    save_dir: String,
    started_at: i64,
    finished_at: Option<i64>,
    first_saved_post_day: Option<String>,
    last_saved_post_day: Option<String>,
    saved_without_post_day: u32,
    status: String,
    selected_count: u32,
    saved_count: u32,
    saved_bytes: i64,
    skipped_count: u32,
    failed_count: u32,
    cancelled_count: u32,
    interrupted_count: u32,
    pending_count: u32,
    fallback_count: u32,
    media_types: Vec<String>,
    saved_by_type: SavedMediaCounts,
}

#[derive(Serialize)]
struct SavedMediaCounts {
    photo: u32,
    video: u32,
    gif: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileResult {
    position: u32,
    post_id: String,
    media_id: String,
    media_type: String,
    status: String,
    path: Option<String>,
    format: Option<String>,
    size: i64,
    reason: Option<String>,
    finished_at: Option<i64>,
}

fn list_tasks(
    connection: &Connection,
    limit: u32,
    offset: u32,
) -> rusqlite::Result<Vec<TaskSummary>> {
    // Read formats by task ID for this page, with tasks as the outer loop.
    let mut statement = connection.prepare(
        "WITH tasks AS (
           SELECT * FROM download_tasks ORDER BY started_at DESC, id DESC LIMIT ?1 OFFSET ?2
         ), formats AS (
           SELECT task_id, group_concat(DISTINCT media_type) AS media_types,
                  count(*) FILTER (WHERE status = 'saved' AND media_type = 'photo'
                    AND format IS NOT 'gif') AS photos,
                  count(*) FILTER (WHERE status = 'saved' AND media_type <> 'photo'
                    AND format IS NOT 'gif') AS videos,
                  count(*) FILTER (WHERE status = 'saved' AND format = 'gif') AS gifs,
                  min(posted_day) FILTER (WHERE status = 'saved') AS first_post_day,
                  max(posted_day) FILTER (WHERE status = 'saved') AS last_post_day,
                  count(*) FILTER (WHERE status = 'saved' AND posted_day IS NULL) AS undated
           FROM tasks CROSS JOIN download_files ON tasks.id = download_files.task_id
           GROUP BY task_id
         )
         SELECT id, author_id, author_name, screen_name, save_dir, started_at, finished_at,
                status, selected_count, saved_count, saved_bytes, skipped_count, failed_count,
                cancelled_count, interrupted_count, pending_count, fallback_count,
                formats.media_types, formats.photos, formats.videos, formats.gifs,
                source, formats.first_post_day, formats.last_post_day, formats.undated
         FROM tasks
         JOIN download_summaries ON tasks.id = download_summaries.task_id
         JOIN formats ON tasks.id = formats.task_id
         ORDER BY started_at DESC, id DESC",
    )?;
    let rows = statement.query_map(params![limit, offset], |row| {
        Ok(TaskSummary {
            id: row.get(0)?,
            author_id: row.get(1)?,
            author_name: row.get(2)?,
            screen_name: row.get(3)?,
            save_dir: row.get(4)?,
            started_at: row.get(5)?,
            finished_at: row.get(6)?,
            status: row.get(7)?,
            selected_count: row.get(8)?,
            saved_count: row.get(9)?,
            saved_bytes: row.get(10)?,
            skipped_count: row.get(11)?,
            failed_count: row.get(12)?,
            cancelled_count: row.get(13)?,
            interrupted_count: row.get(14)?,
            pending_count: row.get(15)?,
            fallback_count: row.get(16)?,
            media_types: row
                .get::<_, String>(17)?
                .split(',')
                .map(str::to_owned)
                .collect(),
            saved_by_type: SavedMediaCounts {
                photo: row.get(18)?,
                video: row.get(19)?,
                gif: row.get(20)?,
            },
            source: row.get(21)?,
            first_saved_post_day: row.get(22)?,
            last_saved_post_day: row.get(23)?,
            saved_without_post_day: row.get(24)?,
        })
    })?;
    rows.collect()
}

fn list_files(
    connection: &Connection,
    task_id: &str,
    limit: u32,
    offset: u32,
) -> rusqlite::Result<Vec<FileResult>> {
    let mut statement = connection.prepare(
        "SELECT position, post_id, media_id, media_type,
                CASE WHEN status = 'publishing' THEN 'pending' ELSE status END,
                CASE WHEN status <> 'publishing' THEN path END,
                CASE WHEN status = 'saved' THEN format END,
                CASE WHEN status = 'saved' THEN size ELSE 0 END,
                CASE WHEN status <> 'publishing' THEN reason END, finished_at
         FROM download_files WHERE task_id = ?1 ORDER BY position LIMIT ?2 OFFSET ?3",
    )?;
    let rows = statement.query_map(params![task_id, limit, offset], |row| {
        Ok(FileResult {
            position: row.get(0)?,
            post_id: row.get(1)?,
            media_id: row.get(2)?,
            media_type: row.get(3)?,
            status: row.get(4)?,
            path: row.get(5)?,
            format: row.get(6)?,
            size: row.get(7)?,
            reason: row.get(8)?,
            finished_at: row.get(9)?,
        })
    })?;
    rows.collect()
}

#[tauri::command]
pub async fn list_download_history(
    app: AppHandle,
    history: State<'_, History>,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<Vec<TaskSummary>, String> {
    let portable = app.state::<PortableStorage>();
    history.with_db(&app, |connection| {
        let mut tasks = list_tasks(
            connection,
            limit.unwrap_or(50).clamp(1, 200),
            offset.unwrap_or_default(),
        )?;
        for task in &mut tasks {
            task.save_dir = restore_download_path(&portable.downloads, &task.save_dir)
                .map(|path| path.to_string_lossy().into_owned())
                .unwrap_or_default();
        }
        Ok(tasks)
    })
}

#[tauri::command]
pub async fn list_download_history_files(
    app: AppHandle,
    history: State<'_, History>,
    task_id: String,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<Vec<FileResult>, String> {
    let portable = app.state::<PortableStorage>();
    history.with_db(&app, |connection| {
        let mut files = list_files(
            connection,
            &task_id,
            limit.unwrap_or(100).clamp(1, 500),
            offset.unwrap_or_default(),
        )?;
        for file in &mut files {
            file.path = file.path.as_deref()
                .and_then(|path| restore_download_path(&portable.downloads, path))
                .map(|path| path.to_string_lossy().into_owned());
        }
        Ok(files)
    })
}
