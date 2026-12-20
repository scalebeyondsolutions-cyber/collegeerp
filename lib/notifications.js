import { json, positiveId, readBody, requireUser } from "./api.js";

export async function handleNotificationRoutes(db, req, res, parts, method) {
  const user = await requireUser(req, res, db);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Notifications are available only to college accounts." }), true;

  if (method === "GET" && parts.length === 0) {
    const [notifications] = await db.execute(
      `SELECT id, notification_type, title, message, is_read, created_at
       FROM notifications WHERE college_id = ? AND recipient_user_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [user.college_id, user.id],
    );
    const [[count]] = await db.execute(
      "SELECT COUNT(*) AS unread_count FROM notifications WHERE college_id = ? AND recipient_user_id = ? AND is_read = FALSE",
      [user.college_id, user.id],
    );
    return json(res, 200, { notifications, unread_count: Number(count.unread_count) }), true;
  }

  if (method === "POST" && parts[0] === "read" && parts.length === 1) {
    const body = await readBody(req);
    const hasId = Object.prototype.hasOwnProperty.call(body, "notification_id")
      && body.notification_id !== null && body.notification_id !== "";
    const id = hasId ? positiveId(body.notification_id) : null;
    if (hasId && !id) return json(res, 400, { error: "Invalid notification ID." }), true;
    const [result] = id
      ? await db.execute(
        "UPDATE notifications SET is_read = TRUE WHERE id = ? AND college_id = ? AND recipient_user_id = ?",
        [id, user.college_id, user.id],
      )
      : await db.execute(
        "UPDATE notifications SET is_read = TRUE WHERE college_id = ? AND recipient_user_id = ? AND is_read = FALSE",
        [user.college_id, user.id],
      );
    if (id && !result.affectedRows) return json(res, 404, { error: "Notification not found." }), true;
    return json(res, 200, { ok: true, updated: result.affectedRows }), true;
  }
  return json(res, 405, { error: "Unsupported notification operation." }), true;
}
