"""
WisBees — Illustrated Meeting & Announcement Poster Generator
Overlays the announcement title, date/time/venue, meeting link, and agenda
points onto the WisBees watercolor boardroom poster template (1500 x 2000 px).
"""

import io
import re
import textwrap
from datetime import datetime, timedelta, timezone as dt_timezone
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from django.conf import settings


def _load_font(candidates, size):
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            continue
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def _ist_now():
    return datetime.now(dt_timezone(timedelta(hours=5, minutes=30)))


def _parse_meeting_fields(title, message):
    """Extract Date, Time, Venue, Meeting Link, and Agenda bullet items from announcement text."""
    raw = str(message or "").strip()
    lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]

    date_val = ""
    time_val = ""
    venue_val = ""
    links = re.findall(r'https?://[^\s<>"\']+', raw)
    agenda_items = []

    for ln in lines:
        low = ln.lower()
        if low.startswith("date:") and not date_val:
            date_val = ln.split(":", 1)[1].strip()
        elif low.startswith("time:") and not time_val:
            time_val = ln.split(":", 1)[1].strip()
        elif (low.startswith("venue:") or low.startswith("location:")) and not venue_val:
            venue_val = ln.split(":", 1)[1].strip()
        elif low.startswith("agenda:"):
            rest = ln.split(":", 1)[1].strip()
            if rest:
                agenda_items.append(rest)
        else:
            cleaned = re.sub(r'^[\-\*\•\d\.\)\s]+', '', ln).strip()
            if cleaned:
                agenda_items.append(cleaned)

    if not date_val:
        date_val = _ist_now().strftime("%d %b %Y")
    if not time_val:
        m_time = re.search(r'\b(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm))\b', raw)
        time_val = m_time.group(1).upper() if m_time else "As Scheduled"
    if not venue_val:
        venue_val = "Online (Link in Mail)" if links else "WisBees Office / Online"

    if not agenda_items and title:
        agenda_items = [str(title).strip()]

    # Wrap cleanly without breaking URLs or hyphenated meeting codes mid-word
    expanded = []
    for item in agenda_items:
        for chunk in textwrap.wrap(item, width=44, break_long_words=False, break_on_hyphens=False):
            expanded.append(chunk)
    return date_val, time_val, venue_val, links, expanded[:12]


def create_announcement_poster(title, message, posted_by="HR Team", audience="Everyone", output_path=None):
    """
    Generate a meeting/announcement poster PNG using the WisBees watercolor
    boardroom template, filled with title, date/time/venue, meeting link, and agenda.
    Returns PNG bytes (and optionally writes to output_path).
    """
    template_path = Path(settings.BASE_DIR) / "static" / "announcements" / "meeting_poster_template.jpg"
    img = Image.open(template_path).convert("RGBA")
    draw = ImageDraw.Draw(img)

    bold_sans = ["arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
    reg_sans = ["arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    font_title = _load_font(bold_sans, 30)
    font_meta = _load_font(bold_sans, 23)
    font_item = _load_font(reg_sans, 23)
    font_footer = _load_font(reg_sans, 20)

    date_val, time_val, venue_val, links, agenda_items = _parse_meeting_fields(title, message)

    # Title centered cleanly above "Meeting Agenda" (between illustration and heading)
    title_str = str(title or "").strip()
    if len(title_str) > 60:
        title_str = title_str[:57].rstrip() + "..."
    if title_str:
        try:
            tb = draw.textbbox((0, 0), title_str, font=font_title)
            tw = tb[2] - tb[0]
        except Exception:
            tw = len(title_str) * 16
        draw.text(((1500 - tw) / 2, 1200), title_str, fill=(4, 120, 87), font=font_title)

    # Date / Time / Venue on the template's blank lines (underline at y=1382)
    draw.text((148, 1344), date_val[:22], fill=(30, 41, 59), font=font_meta)
    draw.text((622, 1344), time_val[:22], fill=(30, 41, 59), font=font_meta)
    draw.text((1112, 1344), venue_val[:24], fill=(30, 41, 59), font=font_meta)

    # Two-column Agenda bullet rows (exact 64px spacing matching lines at 1501..1821)
    row_ys = [1471, 1535, 1599, 1663, 1727, 1791]
    for idx, text in enumerate(agenda_items[:12]):
        col_x = 152 if idx < 6 else 812
        row_y = row_ys[idx % 6]
        draw.text((col_x, row_y), text, fill=(30, 41, 59), font=font_item)

    # Footer note (Meeting Link / Posted By)
    footer_parts = [f"Posted by: {posted_by or 'HR Team'}", f"Audience: {audience or 'Everyone'}"]
    if links:
        footer_parts.append(f"Join: {links[0][:55]}")
    footer_text = "   |   ".join(footer_parts)
    try:
        fb = draw.textbbox((0, 0), footer_text, font=font_footer)
        fw = fb[2] - fb[0]
    except Exception:
        fw = len(footer_text) * 10
    draw.text(((1500 - fw) / 2, 1905), footer_text, fill=(71, 85, 105), font=font_footer)

    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG", optimize=True)
    png_bytes = buf.getvalue()

    if output_path:
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "wb") as f:
            f.write(png_bytes)

    return png_bytes
