import datetime
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import migrations, models


def assume_end_of_day_for_open_shifts(apps, schema_editor):
    """Shifts checked in but never checked out get the assumed 23:59:59 of their own date."""
    Attendance = apps.get_model('hrms', 'Attendance')
    tz = ZoneInfo(settings.TIME_ZONE)
    open_shifts = Attendance.objects.filter(check_in__isnull=False, check_out__isnull=True)
    for rec in open_shifts.iterator():
        eod = datetime.datetime.combine(rec.date, datetime.time(23, 59, 59), tzinfo=tz)
        Attendance.objects.filter(pk=rec.pk, check_out__isnull=True).update(
            check_out=eod, auto_checked_out=True
        )


class Migration(migrations.Migration):

    dependencies = [
        ('hrms', '0008_offerletterdraft_offer_type'),
    ]

    operations = [
        migrations.AddField(
            model_name='attendance',
            name='auto_checked_out',
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(assume_end_of_day_for_open_shifts, migrations.RunPython.noop),
    ]
