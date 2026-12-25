import os
import sys
import threading
import time
from datetime import datetime, timedelta, timezone as dt_timezone
from django.apps import AppConfig
from django.db.backends.signals import connection_created


def configure_sqlite(sender, connection, **kwargs):
    if connection.vendor == 'sqlite':
        try:
            cursor = connection.cursor()
            cursor.execute('PRAGMA journal_mode = WAL;')
            cursor.execute('PRAGMA synchronous = NORMAL;')
            cursor.execute('PRAGMA cache_size = -64000;')
            cursor.execute('PRAGMA temp_store = MEMORY;')
            cursor.execute('PRAGMA mmap_size = 268435456;')
        except Exception:
            pass


_birthday_scheduler_started = False
_scheduler_lock = threading.Lock()


def _should_start_scheduler():
    if os.environ.get('DISABLE_BIRTHDAY_SCHEDULER') == '1':
        return False
    skip_cmds = {'test', 'makemigrations', 'migrate', 'collectstatic', 'shell', 'dbshell', 'send_birthday_wishes'}
    if any(cmd in sys.argv for cmd in skip_cmds):
        return False
    # In Django's runserver autoreloader, only start in the child process (RUN_MAIN == 'true').
    # Under gunicorn/uwsgi, RUN_MAIN is unset, so start normally.
    if 'runserver' in sys.argv and os.environ.get('RUN_MAIN') != 'true':
        return False
    return True


def _run_midnight_birthday_loop():
    ist = dt_timezone(timedelta(hours=5, minutes=30))
    from django.db import close_old_connections
    from hrms.birthday_service import find_birthday_recipients_for_date, send_birthday_wish

    # Ensure only one Gunicorn worker process holds the scheduler lock on Linux
    try:
        import fcntl
        lock_fp = open('/tmp/wisbees_birthday_scheduler.lock', 'w')
        fcntl.flock(lock_fp.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except ImportError:
        pass
    except OSError:
        return

    # Small initial delay so Django & DB finish booting
    time.sleep(5)

    while True:
        try:
            now_ist = datetime.now(ist)
            next_midnight = (now_ist + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
            wait_seconds = max(1.0, (next_midnight - now_ist).total_seconds())
            time.sleep(wait_seconds)

            close_old_connections()
            target_date = datetime.now(ist).date()
            recipients = find_birthday_recipients_for_date(target_date=target_date, force=False)
            for r in recipients:
                try:
                    send_birthday_wish(r, force=False)
                except Exception as send_err:
                    print(f"[BirthdayScheduler] Failed for {r.get('email')}: {send_err}")
        except Exception as loop_err:
            print(f"[BirthdayScheduler] Loop error: {loop_err}")
            time.sleep(60)


class HrmsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'hrms'

    def ready(self):
        global _birthday_scheduler_started
        connection_created.connect(configure_sqlite)

        if _should_start_scheduler():
            with _scheduler_lock:
                if not _birthday_scheduler_started:
                    _birthday_scheduler_started = True
                    t = threading.Thread(target=_run_midnight_birthday_loop, daemon=True, name='wisbees-birthday-scheduler')
                    t.start()
