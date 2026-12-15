from django.db import migrations, models


def mark_first_hr_super(apps, schema_editor):
    """The default admin account is the super HR; if it does not exist, the first HR created is."""
    HR = apps.get_model('hrms', 'HR')
    chosen = HR.objects.filter(email__iexact='hr@wisbees.com').order_by('id').first() or HR.objects.order_by('id').first()
    if chosen:
        chosen.is_super = True
        chosen.save(update_fields=['is_super'])


class Migration(migrations.Migration):

    dependencies = [
        ('hrms', '0012_merge_20261215_1957'),
    ]

    operations = [
        migrations.AddField(
            model_name='hr',
            name='is_super',
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(mark_first_hr_super, migrations.RunPython.noop),
    ]
