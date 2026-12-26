"""
WisBees — Illustrated Meeting & Announcement Poster Generator
Creates a drawn-style corporate boardroom meeting poster (1200 x 720 px)
featuring the WisBees logo, announcement title, agenda/details, and an
illustrated boardroom scene with diverse WisBees employees (girls & boys)
discussing around a conference table.
"""

import io
import textwrap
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


def _draw_person(draw, cx, cy, skin, hair, shirt, is_girl=False, facing_right=True):
    """Draw a stylized illustrated employee seated at the boardroom table."""
    # Shoulders / torso
    draw.rounded_rectangle([cx - 28, cy + 16, cx + 28, cy + 68], radius=14, fill=shirt, outline=(30, 41, 59), width=2)
    # Neck
    draw.rectangle([cx - 6, cy + 8, cx + 6, cy + 20], fill=skin)
    # Hair back (for girls with long hair)
    if is_girl:
        draw.ellipse([cx - 22, cy - 26, cx + 22, cy + 20], fill=hair)
    # Head
    draw.ellipse([cx - 18, cy - 22, cx + 18, cy + 14], fill=skin, outline=(30, 41, 59), width=2)
    # Hair top
    if is_girl:
        draw.chord([cx - 19, cy - 25, cx + 19, cy + 2], start=180, end=360, fill=hair)
    else:
        draw.chord([cx - 19, cy - 25, cx + 19, cy - 2], start=175, end=365, fill=hair)
    # Eyes
    eye_dx = 5 if facing_right else -5
    draw.ellipse([cx - 7 + eye_dx // 3, cy - 8, cx - 3 + eye_dx // 3, cy - 4], fill=(30, 41, 59))
    draw.ellipse([cx + 3 + eye_dx // 3, cy - 8, cx + 7 + eye_dx // 3, cy - 4], fill=(30, 41, 59))
    # Smile
    draw.arc([cx - 6, cy - 3, cx + 6, cy + 5], start=15, end=165, fill=(30, 41, 59), width=2)


def _draw_boardroom_scene(draw, box):
    """Draw an illustrated boardroom meeting scene inside (x0, y0, x1, y1)."""
    x0, y0, x1, y1 = box
    # Room background
    draw.rounded_rectangle([x0, y0, x1, y1], radius=18, fill=(241, 245, 249), outline=(203, 213, 225), width=2)

    # Wall whiteboard on top-center
    wb_x0, wb_y0, wb_x1, wb_y1 = x0 + 360, y0 + 18, x1 - 360, y0 + 105
    draw.rounded_rectangle([wb_x0, wb_y0, wb_x1, wb_y1], radius=8, fill=(255, 255, 255), outline=(148, 163, 184), width=2)
    # Mini chart on whiteboard
    draw.line([(wb_x0 + 25, wb_y1 - 22), (wb_x0 + 75, wb_y1 - 45), (wb_x0 + 125, wb_y1 - 35), (wb_x0 + 180, wb_y1 - 62)], fill=(16, 185, 129), width=3)
    draw.rectangle([wb_x0 + 220, wb_y0 + 24, wb_x1 - 24, wb_y0 + 34], fill=(203, 213, 225))
    draw.rectangle([wb_x0 + 220, wb_y0 + 44, wb_x1 - 48, wb_y0 + 54], fill=(226, 232, 240))

    # Back-row employees seated behind the table (alternating girls & boys)
    people_back = [
        (x0 + 170, y0 + 115, (245, 208, 181), (45, 30, 25), (16, 185, 129), True, True),
        (x0 + 350, y0 + 110, (224, 172, 135), (30, 25, 25), (59, 130, 246), False, True),
        (x0 + 560, y0 + 108, (248, 214, 190), (88, 48, 28), (245, 158, 11), True, False),
        (x0 + 760, y0 + 110, (210, 158, 120), (25, 25, 30), (99, 102, 241), False, False),
        (x0 + 950, y0 + 115, (242, 200, 172), (35, 25, 22), (236, 72, 153), True, False),
    ]
    for p in people_back:
        _draw_person(draw, *p)

    # Discussion speech bubbles
    draw.rounded_rectangle([x0 + 215, y0 + 52, x0 + 275, y0 + 82], radius=10, fill=(255, 255, 255), outline=(16, 185, 129), width=2)
    draw.line([(x0 + 228, y0 + 64), (x0 + 262, y0 + 64)], fill=(100, 116, 139), width=2)
    draw.line([(x0 + 228, y0 + 72), (x0 + 252, y0 + 72)], fill=(148, 163, 184), width=2)

    draw.rounded_rectangle([x0 + 815, y0 + 52, x0 + 875, y0 + 82], radius=10, fill=(255, 255, 255), outline=(59, 130, 246), width=2)
    draw.line([(x0 + 828, y0 + 64), (x0 + 862, y0 + 64)], fill=(100, 116, 139), width=2)
    draw.line([(x0 + 828, y0 + 72), (x0 + 852, y0 + 72)], fill=(148, 163, 184), width=2)

    # Boardroom Conference Table (2.5D trapezoid)
    table_poly = [
        (x0 + 105, y0 + 162),
        (x1 - 105, y0 + 162),
        (x1 - 55, y1 - 16),
        (x0 + 55, y1 - 16),
    ]
    draw.polygon(table_poly, fill=(217, 167, 115), outline=(120, 78, 38))
    draw.line([(x0 + 55, y1 - 16), (x1 - 55, y1 - 16)], fill=(146, 94, 46), width=5)

    # Laptops & notebooks on the table
    for lx in [x0 + 230, x0 + 520, x0 + 790]:
        draw.rounded_rectangle([lx, y0 + 178, lx + 74, y0 + 206], radius=4, fill=(51, 65, 85), outline=(15, 23, 42), width=2)
        draw.rectangle([lx + 6, y0 + 182, lx + 68, y0 + 200], fill=(224, 242, 254))
    # Notepads & coffee mugs
    draw.rectangle([x0 + 380, y0 + 184, x0 + 425, y0 + 208], fill=(255, 255, 255), outline=(148, 163, 184), width=1)
    draw.ellipse([x0 + 660, y0 + 184, x0 + 682, y0 + 204], fill=(255, 255, 255), outline=(100, 116, 139), width=2)
    draw.ellipse([x0 + 665, y0 + 189, x0 + 677, y0 + 199], fill=(120, 65, 30))


def create_announcement_poster(title, message, posted_by="HR Team", audience="Everyone", output_path=None):
    """
    Generate a 1200x720 PNG meeting/announcement poster with WisBees logo,
    title, agenda/details, and an illustrated boardroom meeting scene.
    Returns PNG bytes (and optionally writes to output_path).
    """
    width, height = 1200, 720
    img = Image.new("RGBA", (width, height), (248, 250, 252, 255))
    draw = ImageDraw.Draw(img)

    # Top accent bar
    draw.rectangle([0, 0, width, 10], fill=(4, 120, 87, 255))

    bold_sans = ["arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
    reg_sans = ["arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    font_badge = _load_font(bold_sans, 16)
    font_title = _load_font(bold_sans, 34)
    font_label = _load_font(bold_sans, 16)
    font_body = _load_font(reg_sans, 20)
    font_meta = _load_font(reg_sans, 15)

    # Header: WisBees Logo (left) + Badge (right)
    logo_path = Path(settings.BASE_DIR) / "static" / "logo.png"
    if logo_path.exists():
        try:
            logo = Image.open(logo_path).convert("RGBA")
            logo.thumbnail((180, 54), Image.Resampling.LANCZOS)
            img.paste(logo, (48, 28), logo)
        except Exception:
            draw.text((48, 34), "WisBees", fill=(4, 120, 87), font=font_title)
    else:
        draw.text((48, 34), "WisBees", fill=(4, 120, 87), font=font_title)

    badge_text = "MEETING & ANNOUNCEMENT"
    draw.rounded_rectangle([width - 310, 32, width - 48, 68], radius=18, fill=(236, 253, 245), outline=(16, 185, 129), width=2)
    draw.text((width - 288, 41), badge_text, fill=(4, 120, 87), font=font_badge)

    # Agenda / Title Card
    draw.rounded_rectangle([48, 96, width - 48, 420], radius=16, fill=(255, 255, 255), outline=(226, 232, 240), width=2)

    title_lines = textwrap.wrap(str(title or "WisBees Team Announcement").strip(), width=54)[:2]
    y_cursor = 116
    for line in title_lines:
        draw.text((76, y_cursor), line, fill=(15, 23, 42), font=font_title)
        y_cursor += 42

    draw.line([(76, y_cursor + 8), (width - 76, y_cursor + 8)], fill=(226, 232, 240), width=2)
    y_cursor += 22
    draw.text((76, y_cursor), "AGENDA / DETAILS", fill=(4, 120, 87), font=font_label)
    y_cursor += 28

    raw_msg = " ".join(str(message or "").split())
    msg_lines = textwrap.wrap(raw_msg, width=92)[:5]
    if len(textwrap.wrap(raw_msg, width=92)) > 5 and msg_lines:
        msg_lines[-1] = msg_lines[-1][:88].rstrip() + "..."
    for line in msg_lines:
        draw.text((76, y_cursor), line, fill=(51, 65, 85), font=font_body)
        y_cursor += 28

    meta_text = f"Posted by: {posted_by or 'HR Team'}   |   Audience: {audience or 'Everyone'}"
    draw.text((76, 386), meta_text, fill=(100, 116, 139), font=font_meta)

    # Drawn Boardroom Meeting Scene at bottom
    _draw_boardroom_scene(draw, (48, 438, width - 48, height - 24))

    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG", optimize=True)
    png_bytes = buf.getvalue()

    if output_path:
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "wb") as f:
            f.write(png_bytes)

    return png_bytes
