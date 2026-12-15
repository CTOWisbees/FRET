from django.db import migrations, models


def add_column_if_missing(apps, schema_editor):
    """The beta branch's migration 0009 already added this column to some databases.
    Adding it again would fail the whole deploy, so skip it when it is there."""
    connection = schema_editor.connection
    table = apps.get_model('hrms', 'Employee')._meta.db_table
    with connection.cursor() as cursor:
        columns = [c.name for c in connection.introspection.get_table_description(cursor, table)]
        if 'date_of_birth' not in columns:
            cursor.execute(f'ALTER TABLE {schema_editor.quote_name(table)} ADD COLUMN date_of_birth date NULL')


def drop_column_if_present(apps, schema_editor):
    connection = schema_editor.connection
    table = apps.get_model('hrms', 'Employee')._meta.db_table
    with connection.cursor() as cursor:
        columns = [c.name for c in connection.introspection.get_table_description(cursor, table)]
        if 'date_of_birth' in columns:
            cursor.execute(f'ALTER TABLE {schema_editor.quote_name(table)} DROP COLUMN date_of_birth')


class Migration(migrations.Migration):

    dependencies = [
        ('hrms', '0010_companysettings_role_details_json'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.AddField(
                    model_name='employee',
                    name='date_of_birth',
                    field=models.DateField(blank=True, null=True),
                ),
            ],
            database_operations=[
                migrations.RunPython(add_column_if_missing, drop_column_if_present),
            ],
        ),
    ]
