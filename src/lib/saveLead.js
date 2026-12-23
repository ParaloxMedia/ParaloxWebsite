// Keeps a copy of a website enquiry in the CMS (/admin → Leads). The form's email
// through Formspree stays the main delivery, so this never blocks or fails the form.
export function saveLead(lead) {
  try {
    fetch('/api/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...lead, page: window.location.pathname }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* old browsers: the email still goes out */ }
}
