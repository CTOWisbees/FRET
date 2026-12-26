"""Who sees an announcement, who is emailed, and the background send."""
import base64
import logging
import re
import threading
import time

from django.db import close_old_connections
from django.db.models import F, Q
from django.utils.html import escape

from hrms.models import Announcement, Employee
from hrms.utils import get_active_email_config, get_graph_token

logger = logging.getLogger(__name__)

AUDIENCES = ('Everyone', 'Employees', 'Interns', 'Department')
SEND_INTERVAL = 2.1  # Microsoft allows about 30 messages a minute per mailbox
MAX_THROTTLE_RETRIES = 3


def visible_to(employee):
    """Query for the announcements this employee should see."""
    q = Q(audience__iexact='Everyone') | Q(audience__iexact='All')
    if (employee.emp_type or '').strip().lower() == 'intern':
        q |= Q(audience__in=['Intern', 'Interns', 'intern', 'interns'])
    else:
        q |= Q(audience__in=['Normal', 'Employee', 'Employees', 'normal', 'employee', 'employees'])
    department = (employee.department or '').strip()
    if department:
        q |= Q(audience='Department', department__iexact=department)
    return q


def recipient_emails(announcement):
    """One address per person, Active records only. The end date is deliberately ignored."""
    people = Employee.objects.filter(status__iexact='Active')
    if announcement.audience == 'Interns':
        people = people.filter(emp_type__iexact='intern')
    elif announcement.audience == 'Employees':
        people = people.exclude(emp_type__iexact='intern')
    elif announcement.audience == 'Department':
        people = [p for p in people if (p.department or '').strip().lower() == announcement.department.strip().lower()]
    emails = {}
    for person in people:
        email = (person.email or '').strip()
        if email:
            emails.setdefault(email.lower(), email)
    return list(emails.values())


def _linkify_urls(escaped_html):
    return re.sub(
        r'(https?://[^\s<>"\']+)',
        r'<a href="\1" style="color:#047857;font-weight:600;text-decoration:underline;">\1</a>',
        escaped_html,
    )


def _body(announcement, has_poster=False):
    message = _linkify_urls(escape(announcement.message).replace('\n', '<br>'))
    poster_html = (
        '<div style="margin:20px 0;"><img src="cid:announcement_poster" alt="WisBees Meeting Poster" '
        'style="max-width:640px;width:100%;height:auto;border-radius:12px;border:1px solid #e2e8f0;" /></div>'
        if has_poster else ''
    )
    return (f'<h2>{escape(announcement.title)}</h2><p>{message}</p>'
            f'{poster_html}'
            f'<p style="color:#666">Posted by {escape(announcement.posted_by or "HR Team")} on FRET.</p>')


def send_announcement_emails(announcement_id):
    # Imported here: newsletter_views imports views, which imports this module.
    from hrms.newsletter_views import Throttled, _send_one

    announcement = Announcement.objects.get(id=announcement_id)
    record = Announcement.objects.filter(id=announcement_id)
    emails = recipient_emails(announcement)
    record.update(email_total=len(emails), email_sent=0, email_failed=0)
    subject = announcement.title if announcement.priority == 'Normal' else f'[{announcement.priority}] {announcement.title}'
    attachments = None
    try:
        from hrms.announcement_poster import create_announcement_poster
        poster_bytes = create_announcement_poster(
            title=announcement.title,
            message=announcement.message,
            posted_by=announcement.posted_by or 'HR Team',
            audience=announcement.department if announcement.audience == 'Department' and announcement.department else announcement.audience,
        )
        encoded = base64.b64encode(poster_bytes).decode('ascii')
        attachments = [
            {
                "@odata.type": "#microsoft.graph.fileAttachment",
                "name": "WisBees_Meeting_Poster.png",
                "contentType": "image/png",
                "contentId": "announcement_poster",
                "isInline": True,
                "contentBytes": encoded,
            },
            {
                "@odata.type": "#microsoft.graph.fileAttachment",
                "name": "WisBees_Meeting_Poster.png",
                "contentType": "image/png",
                "contentBytes": encoded,
            },
        ]
    except Exception:
        logger.exception('Announcement %s: poster generation failed, sending text-only', announcement_id)

    body = _body(announcement, has_poster=bool(attachments))
    try:
        sender = get_active_email_config().sender_email
        token, token_at = get_graph_token(), time.monotonic()
    except Exception:
        logger.exception('Announcement %s: company mailbox is not available', announcement_id)
        record.update(email_failed=len(emails))
        return

    for email in emails:
        if not record.exists():
            return  # HR deleted it while it was sending
        try:
            if time.monotonic() - token_at > 45 * 60:
                token, token_at = get_graph_token(), time.monotonic()
            for attempt in range(MAX_THROTTLE_RETRIES + 1):
                try:
                    _send_one(token, sender, email, subject, body, attachments=attachments)
                    break
                except Throttled as wait:
                    if attempt == MAX_THROTTLE_RETRIES:
                        raise
                    time.sleep(wait.retry_after)
            record.update(email_sent=F('email_sent') + 1)
        except Exception:
            logger.exception('Announcement %s: one email failed', announcement_id)
            record.update(email_failed=F('email_failed') + 1)
        time.sleep(SEND_INTERVAL)


def _run(announcement_id):
    close_old_connections()
    try:
        send_announcement_emails(announcement_id)
    except Exception:
        logger.exception('Announcement %s: email job stopped', announcement_id)
    finally:
        close_old_connections()


def start_email_job(announcement_id):
    threading.Thread(target=_run, args=(announcement_id,), daemon=True).start()
