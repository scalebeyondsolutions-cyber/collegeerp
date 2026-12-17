let activeStudentId = null;

export function setActiveStudentContext(studentId) {
  activeStudentId = studentId ? String(studentId) : null;
}

export async function api(path, options = {}) {
  const endpoint = new URLSearchParams({ __path: path });
  const response = await fetch(`/api/index?${endpoint}`, {
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(activeStudentId ? { "X-Active-Student-Id": activeStudentId } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}

export const send = (path, method, data) => api(path, {
  method,
  ...(data ? { body: JSON.stringify(data) } : {}),
});
