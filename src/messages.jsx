import { useCallback, useEffect, useState } from "react";
import { api, send } from "./api.js";

function Header({ audience }) {
  return <header className="page-header">
    <div><p className="eyebrow">{audience === "staff" ? "STAFF PORTAL" : "STUDENT PORTAL"}</p>
      <h1>{audience === "staff" ? "Student Messages" : "Staff Messages"}</h1>
      <p className="muted">Private messages with {audience === "staff" ? "students assigned to your classes" : "staff assigned to your class"}.</p>
    </div>
  </header>;
}

export default function MessagesPage({ audience }) {
  const [contacts, setContacts] = useState([]);
  const [contactId, setContactId] = useState("");
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadContacts = useCallback(async () => {
    const result = await api(`messages/${audience}/contacts`);
    setContacts(result.contacts || []);
    setContactId((current) => current && result.contacts?.some((contact) => String(contact.contact_id) === current)
      ? current
      : "");
  }, [audience]);

  useEffect(() => {
    let active = true;
    api(`messages/${audience}/contacts`)
      .then((result) => {
        if (!active) return;
        const nextContacts = result.contacts || [];
        setContacts(nextContacts);
        setContactId((current) => current || (nextContacts[0] ? String(nextContacts[0].contact_id) : ""));
        setError("");
      })
      .catch((issue) => { if (active) setError(issue.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [audience]);

  useEffect(() => {
    if (!contactId) {
      setMessages([]);
      return undefined;
    }
    let active = true;
    api(`messages/${audience}/thread?contact_id=${encodeURIComponent(contactId)}`)
      .then((result) => {
        if (active) {
          setMessages(result.messages || []);
          setError("");
          loadContacts().catch((issue) => setError(issue.message));
        }
      })
      .catch((issue) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [audience, contactId, loadContacts]);

  async function submit(event) {
    event.preventDefault();
    if (!contactId || !body.trim()) return;
    setBusy(true);
    setError("");
    try {
      await send(`messages/${audience}/send`, "POST", { contact_id: Number(contactId), body });
      setBody("");
      const result = await api(`messages/${audience}/thread?contact_id=${encodeURIComponent(contactId)}`);
      setMessages(result.messages || []);
      await loadContacts();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }

  const displayName = (contact) => contact.name || contact.student_no || "Contact";
  return <>
    <Header audience={audience} />
    {error && <div className="alert" role="alert">{error}</div>}
    <section className="messages-layout panel">
      <aside className="messages-contacts" aria-label="Contacts">
        <h2>Conversations</h2>
        {loading ? <p className="loading">Loading contacts…</p>
          : contacts.length ? contacts.map((contact) => <button
            type="button"
            key={contact.contact_id}
            className={`messages-contact ${String(contact.contact_id) === contactId ? "selected" : ""}`}
            onClick={() => setContactId(String(contact.contact_id))}
          >
            <strong>{displayName(contact)}</strong>
            <span>{audience === "staff" ? contact.student_no : contact.employee_no}</span>
            {contact.unread_count > 0 && <small>{contact.unread_count} unread</small>}
          </button>)
            : <p className="muted">No assigned contacts have portal access yet.</p>}
      </aside>
      <div className="messages-thread">
        <div className="messages-history" aria-live="polite">
          {!contactId ? <p className="muted">Choose a contact to start a conversation.</p>
            : messages.length ? messages.map((message) => <article key={message.id} className={`message-bubble ${message.is_mine ? "mine" : ""}`}>
              <p>{message.body}</p><small>{new Date(message.created_at).toLocaleString()}</small>
            </article>)
              : <p className="muted">No messages yet. Send the first message below.</p>}
        </div>
        <form className="messages-compose" onSubmit={submit}>
          <textarea aria-label="Write a message" rows="3" maxLength="3000" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a message…" disabled={!contactId} />
          <button className="button primary" disabled={!contactId || !body.trim() || busy}>{busy ? "Sending…" : "Send"}</button>
        </form>
      </div>
    </section>
  </>;
}
