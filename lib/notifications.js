import { json, positiveId, readBody, requireUser } from "./api.js";

async function createPortalReminders(db, collegeId) {
  await db.execute(
    `INSERT IGNORE INTO notifications
       (college_id, recipient_user_id, notification_type, title, message, event_key)
     SELECT w.college_id, COALESCE(s.student_user_id, s.parent_user_id), 'classroom_work',
            IF(w.type = 'assignment', 'New assignment', 'New class activity'),
            CONCAT(w.title, ' was posted by ', COALESCE(NULLIF(CONCAT_WS(' ', st.first_name, st.last_name), ''), 'your staff member'), '.'),
            CONCAT('classroom:', w.id, ':', s.id)
     FROM classroom_work_items w
     JOIN staff st ON st.id = w.staff_id AND st.college_id = w.college_id
     JOIN students s ON s.college_id = w.college_id AND s.status = 'Active'
       AND s.academic_year_id = w.academic_year_id AND s.semester_id = w.semester_id
       AND (w.class_name = '' OR s.class_name = w.class_name)
       AND (w.section = '' OR s.section = w.section)
     WHERE w.college_id = ? AND w.is_published = TRUE
       AND w.type IN ('assignment', 'activity')
       AND COALESCE(s.student_user_id, s.parent_user_id) IS NOT NULL
       AND (w.type = 'activity' OR COALESCE(w.start_date, DATE(w.created_at)) <= CURRENT_DATE)`,
    [collegeId],
  );
  await db.execute(
    `INSERT IGNORE INTO notifications
       (college_id, recipient_user_id, notification_type, title, message, event_key)
     SELECT e.college_id, COALESCE(s.student_user_id, s.parent_user_id), 'exam_reminder',
            'Upcoming exam', CONCAT(e.name, ' · ', sb.name, ' is scheduled for ', DATE_FORMAT(sc.exam_date, '%d %b %Y'), '.'),
            CONCAT('exam:', sc.id, ':', s.id)
     FROM exam_schedules sc
     JOIN exams e ON e.id = sc.exam_id AND e.is_published = TRUE
     JOIN subjects sb ON sb.id = sc.subject_id
     JOIN exam_schedule_sections ess ON ess.schedule_id = sc.id
     JOIN exam_sections es ON es.exam_id = e.id AND es.section = ess.section
     JOIN students s ON s.college_id = e.college_id AND s.status = 'Active'
       AND s.academic_year_id = e.academic_year_id AND s.semester_id = e.semester_id
       AND (e.class_name = '*' OR s.class_name = e.class_name)
       AND (ess.section = '*' OR s.section = ess.section)
       AND (es.section = '*' OR s.section = es.section)
     WHERE e.college_id = ? AND sc.exam_date BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 7 DAY)
       AND COALESCE(s.student_user_id, s.parent_user_id) IS NOT NULL`,
    [collegeId],
  );
  await db.execute(
    `INSERT IGNORE INTO notifications
       (college_id, recipient_user_id, notification_type, title, message, event_key)
     SELECT a.college_id, COALESCE(s.student_user_id, s.parent_user_id), 'club_activity_reminder',
            'Upcoming club activity', CONCAT(a.name, ' · ', c.name, ' is scheduled for ', DATE_FORMAT(a.activity_date, '%d %b %Y'), '.'),
            CONCAT('club-activity:', a.id, ':', s.id)
     FROM club_activities a
     JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id AND c.status = 'Active'
     JOIN club_memberships cm ON cm.club_id = a.club_id AND cm.college_id = a.college_id AND cm.status = 'Approved'
     JOIN students s ON s.id = cm.student_id AND s.college_id = cm.college_id AND s.status = 'Active'
     WHERE a.college_id = ? AND a.status = 'Published'
       AND a.activity_date BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 3 DAY)
       AND COALESCE(s.student_user_id, s.parent_user_id) IS NOT NULL`,
    [collegeId],
  );
  await db.execute(
    `INSERT IGNORE INTO notifications
       (college_id, recipient_user_id, notification_type, title, message, event_key)
     SELECT a.college_id, u.id, 'club_activity_reminder', 'Upcoming club activity',
            CONCAT(a.name, ' · ', c.name, ' is scheduled for ', DATE_FORMAT(a.activity_date, '%d %b %Y'), '.'),
            CONCAT('club-activity:', a.id, ':staff:', st.id)
     FROM club_activities a
     JOIN clubs c ON c.id = a.club_id AND c.college_id = a.college_id
     JOIN club_staff_coordinators csc ON csc.club_id = a.club_id AND csc.college_id = a.college_id
     JOIN staff st ON st.id = csc.staff_id AND st.college_id = csc.college_id AND st.is_active = TRUE
     JOIN users u ON u.id = st.user_id AND u.college_id = st.college_id AND u.is_active = TRUE
     WHERE a.college_id = ? AND a.status = 'Published'
       AND a.activity_date BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 3 DAY)`,
    [collegeId],
  );
  await db.execute(
    `INSERT IGNORE INTO notifications
       (college_id, recipient_user_id, notification_type, title, message, event_key)
     SELECT s.college_id, u.id, 'student_birthday', 'Student birthday',
            CONCAT(COALESCE(NULLIF(s.name, ''), s.student_no), ' has a birthday today.'),
            CONCAT('student-birthday:', s.id, ':', DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d'))
     FROM students s
     JOIN staff st ON st.college_id = s.college_id AND st.is_active = TRUE
     JOIN users u ON u.id = st.user_id AND u.college_id = st.college_id AND u.is_active = TRUE
     WHERE s.college_id = ? AND s.status = 'Active' AND s.date_of_birth IS NOT NULL
       AND DATE_FORMAT(s.date_of_birth, '%m-%d') = DATE_FORMAT(CURRENT_DATE, '%m-%d')`,
    [collegeId],
  );
}

export async function handleNotificationRoutes(db, req, res, parts, method) {
  const user = await requireUser(req, res, db);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Notifications are available only to college accounts." }), true;

  if (method === "GET" && parts.length === 0) {
    await createPortalReminders(db, user.college_id);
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
