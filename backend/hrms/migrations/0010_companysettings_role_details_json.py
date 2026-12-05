from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hrms', '0009_attendance_auto_checked_out'),
    ]

    operations = [
        migrations.AddField(
            model_name='companysettings',
            name='role_details_json',
            field=models.TextField(blank=True, null=True),
        ),
    ]
