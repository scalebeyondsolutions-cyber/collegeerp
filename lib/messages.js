import { cleanText, json, positiveId, readBody, requirePage } from "./api.js";
import { getStudentForUser } from "./portal.js";

function failure(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function staffProfile(db, user) {
  const [[staff]] = await db.execute(
    "SELECT id FROM staff WHERE college_id = ? AND user_id = ? AND is_active = TRUE LIMIT 1",
    [user.college_id, user.id],
  );
  if (!staff) throw failure("Your staff profile is not linked to this account.", 404);
  return staff;
}

async function contactsFor(db, user, audience, student, staff) {
  if (audience === "staff") {
    const [rows] = await db.execute(
      `SELECT DISTINCT s.id AS contact_id, COALESCE(s.student_user_id, s.parent_user_id) AS user_id,
              s.student_no, COALESCE(NULLIF(s.name, ''), CONCAT_WS(' ', s.first_name, s.last_name)) AS name
       FROM students s
       JOIN users recipient ON recipient.id = COALESCE(s.student_user_id, s.parent_user_id)
         AND recipient.college_id = s.college_id AND recipient.is_active = TRUE
       WHERE s.college_id = ? AND s.status = 'Active' AND (
         EXISTS (
           SELECT 1 FROM staff_semester_allocations sa
           WHERE sa.college_id = s.college_id AND sa.staff_id = ?
             AND sa.academic_year_id = s.academic_year_id AND sa.semester_id = s.semester_id
             AND sa.class_name = s.class_name AND sa.section = s.section AND sa.is_active = TRUE
         ) OR EXISTS (
           SELECT 1 FROM staff_subject_allocations ss
           WHERE ss.college_id = s.college_id AND ss.staff_id = ?
             AND ss.academic_year_id = s.academic_year_id AND ss.semester_id = s.semester_id
             AND ss.class_name = s.class_name AND ss.section = s.section AND ss.is_active = TRUE
         ) OR EXISTS (
           SELECT 1 FROM staff_semester_subject_allocations ssa
           WHERE ssa.college_id = s.college_id AND ssa.staff_id = ?
             AND ssa.academic_year_id = s.academic_year_id AND ssa.semester_id = s.semester_id
             AND ssa.is_active = TRUE
         )
       )
       ORDER BY name`,
      [user.college_id, staff.id, staff.id, staff.id],
    );
    return rows;
  }

  const [rows] = await db.execute(
    `SELECT DISTINCT st.id AS contact_id, st.user_id,
            CONCAT_WS(' ', st.first_name, st.last_name) AS name, st.employee_no
     FROM staff st JOIN users recipient ON recipient.id = st.user_id
       AND recipient.college_id = st.college_id AND recipient.is_active = TRUE
     WHERE st.college_id = ? AND st.is_active = TRUE AND (
       EXISTS (
         SELECT 1 FROM staff_semester_allocations sa
         WHERE sa.college_id = st.college_id AND sa.staff_id = st.id
           AND sa.academic_year_id = ? AND sa.semester_id = ?
           AND sa.class_name = ? AND sa.section = ? AND sa.is_active = TRUE
       ) OR EXISTS (
         SELECT 1 FROM staff_subject_allocations ss
         WHERE ss.college_id = st.college_id AND ss.staff_id = st.id
           AND ss.academic_year_id = ? AND ss.semester_id = ?
           AND ss.class_name = ? AND ss.section = ? AND ss.is_active = TRUE
       ) OR EXISTS (
         SELECT 1 FROM staff_semester_subject_allocations ssa
         WHERE ssa.college_id = st.college_id AND ssa.staff_id = st.id
           AND ssa.academic_year_id = ? AND ssa.semester_id = ? AND ssa.is_active = TRUE
       )
     )
     ORDER BY name`,
    [user.college_id,
      student.academic_year_id, student.semester_id, student.class_name || "", student.section || "",
      student.academic_year_id, student.semester_id, student.class_name || "", student.section || "",
      student.academic_year_id, student.semester_id],
  );
  return rows;
}

export async function handleMessageRoutes(db, req, res, parts, method) {
  const audience = parts[0];
  if (!["staff", "student"].includes(audience)) return false;
  const user = await requirePage(req, res, db, [audience === "staff" ? "student-message" : "teacher-message"]);
  if (!user) return true;
  if (!user.college_id) return json(res, 403, { error: "Messages are available only to college accounts." }), true;

  const student = audience === "student" ? await getStudentForUser(db, req, user) : null;
  const staff = audience === "staff" ? await staffProfile(db, user) : null;
  const contacts = await contactsFor(db, user, audience, student, staff);

  if (method === "GET" && parts[1] === "contacts" && parts.length === 2) {
    const [unread] = await db.execute(
      `SELECT ${audience === "staff" ? "student_id" : "staff_id"} AS contact_id, COUNT(*) AS unread_count
       FROM student_staff_messages
       WHERE college_id = ? AND recipient_user_id = ? AND is_read = FALSE
       GROUP BY ${audience === "staff" ? "student_id" : "staff_id"}`,
      [user.college_id, user.id],
    );
    const unreadByContact = new Map(unread.map((row) => [Number(row.contact_id), Number(row.unread_count)]));
    return json(res, 200, {
      contacts: contacts.map((contact) => ({
        ...contact,
        contact_id: Number(contact.contact_id),
        unread_count: unreadByContact.get(Number(contact.contact_id)) || 0,
      })),
    }), true;
  }

  if (method === "GET" && parts[1] === "thread" && parts.length === 2) {
    const contactId = positiveId(new URL(req.url, "http://localhost").searchParams.get("contact_id"));
    const contact = contacts.find((row) => Number(row.contact_id) === contactId);
    if (!contact) return json(res, 404, { error: "Choose an assigned student or staff member." }), true;
    const studentId = audience === "staff" ? contactId : student.id;
    const staffId = audience === "staff" ? staff.id : contactId;
    await db.execute(
      `UPDATE student_staff_messages SET is_read = TRUE
       WHERE college_id = ? AND student_id = ? AND staff_id = ?
         AND recipient_user_id = ? AND is_read = FALSE`,
      [user.college_id, studentId, staffId, user.id],
    );
    const [messages] = await db.execute(
      `SELECT id, sender_user_id, body, created_at
       FROM student_staff_messages
       WHERE college_id = ? AND student_id = ? AND staff_id = ?
       ORDER BY created_at, id`,
      [user.college_id, studentId, staffId],
    );
    return json(res, 200, {
      contact,
      messages: messages.map((message) => ({ ...message, is_mine: Number(message.sender_user_id) === Number(user.id) })),
    }), true;
  }

  if (method === "POST" && parts[1] === "send" && parts.length === 2) {
    const body = await readBody(req);
    const contactId = positiveId(body.contact_id);
    const contact = contacts.find((row) => Number(row.contact_id) === contactId);
    if (!contact) throw failure("Choose an assigned student or staff member.", 403);
    const message = cleanText(body.body, "Message", 3000);
    const studentId = audience === "staff" ? contactId : student.id;
    const staffId = audience === "staff" ? staff.id : contactId;
    const recipientUserId = Number(contact.user_id);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [created] = await connection.execute(
        `INSERT INTO student_staff_messages
           (college_id, student_id, staff_id, sender_user_id, recipient_user_id, body)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [user.college_id, studentId, staffId, user.id, recipientUserId, message],
      );
      await connection.execute(
        `INSERT INTO notifications
           (college_id, recipient_user_id, notification_type, title, message, event_key)
         VALUES (?, ?, 'message', 'New message', ?, ?)`,
        [user.college_id, recipientUserId, `New message from ${user.name}.`, `message:${created.insertId}`],
      );
      await connection.commit();
      return json(res, 201, { id: Number(created.insertId) }), true;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  return json(res, 405, { error: "Unsupported message operation." }), true;
}
