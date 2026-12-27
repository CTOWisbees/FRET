import datetime
import json
from unittest import mock

from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from hrms.announcements import recipient_emails, send_announcement_emails, visible_to
from hrms.newsletter_views import Throttled
from hrms.models import Announcement, HR, Attendance, Employee, EmployeeAccount, EmployeeDeletionRequest, LeaveRequest


class CheckinCheckoutTests(TestCase):
    """Employee check-in / check-out, called the way the Next.js frontend calls it."""

    def setUp(self):
        # An employee with no login account takes employee id 1, so the logged-in
        # employee ends up with account id 1 but employee id 2, as happens in production.
        self.other = Employee.objects.create(name='No Account', email='other@example.com')
        self.emp = Employee.objects.create(name='Logged In', email='me@example.com')
        self.account = EmployeeAccount.objects.create(
            employee=self.emp, email=self.emp.email, must_change_password=False
        )
        self.assertNotEqual(self.account.id, self.emp.id)

    def post(self, action):
        token = f'emp:{self.account.id}'
        # Same headers frontend/lib/api.ts sends after an employee logs in.
        return self.client.post(
            f'/attendance/{action}',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer {token}',
            HTTP_X_USER_AUTH=token,
            HTTP_X_EMPLOYEE_ID=str(self.account.id),
        )

    def today(self):
        return timezone.localtime(timezone.now()).date()

    def test_checkin_records_attendance_for_the_logged_in_employee(self):
        res = self.post('checkin')
        self.assertEqual(res.status_code, 200)
        self.assertTrue(Attendance.objects.filter(employee=self.emp, date=self.today()).exists())
        self.assertFalse(Attendance.objects.filter(employee=self.other).exists())

    def test_checkout_without_checkin_is_rejected_and_creates_nothing(self):
        res = self.post('checkout')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(res.json()['success'])
        self.assertFalse(Attendance.objects.exists())

    def test_second_checkout_does_not_overwrite_the_first(self):
        self.post('checkin')
        self.post('checkout')
        first = Attendance.objects.get(employee=self.emp).check_out
        res = self.post('checkout')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(Attendance.objects.get(employee=self.emp).check_out, first)

    def test_checkin_after_finished_shift_is_rejected(self):
        self.post('checkin')
        self.post('checkout')
        res = self.post('checkin')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(res.json()['success'])

    def dashboard_today(self):
        token = f'emp:{self.account.id}'
        res = self.client.get(
            '/api/employee-dashboard',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer {token}',
        )
        self.assertEqual(res.status_code, 200)
        return res.json()['today_attendance']

    def test_checkin_assumes_end_of_day_checkout_but_shows_active(self):
        self.post('checkin')
        rec = Attendance.objects.get(employee=self.emp)
        eod = timezone.localtime(rec.check_out)
        self.assertTrue(rec.auto_checked_out)
        self.assertEqual((eod.date(), eod.hour, eod.minute), (self.today(), 23, 59))
        today = self.dashboard_today()
        self.assertTrue(today['is_checked_in'])
        self.assertFalse(today['is_checked_out'])
        self.assertIsNone(today['check_out'])

    def test_manual_checkout_replaces_assumed_time(self):
        self.post('checkin')
        res = self.post('checkout')
        self.assertEqual(res.status_code, 200)
        rec = Attendance.objects.get(employee=self.emp)
        self.assertFalse(rec.auto_checked_out)
        self.assertLess(rec.check_out, timezone.now() + datetime.timedelta(seconds=5))
        self.assertTrue(self.dashboard_today()['is_checked_out'])

    def test_missed_checkout_shows_nothing_and_next_day_starts_at_check_in(self):
        from hrms.utils import end_of_day
        yesterday = self.today() - datetime.timedelta(days=1)
        Attendance.objects.create(
            employee=self.emp, date=yesterday,
            check_in=end_of_day(yesterday) - datetime.timedelta(hours=10),
            check_out=end_of_day(yesterday), auto_checked_out=True,
        )
        token = f'emp:{self.account.id}'
        res = self.client.get('/attendance', HTTP_ACCEPT='application/json',
                              HTTP_AUTHORIZATION=f'Bearer {token}')
        row = res.json()['records'][0]
        self.assertEqual(row['check_out'], '--:--')
        self.assertFalse(row['auto_checked_out'])
        self.assertEqual(row['worked_duration'], '--')
        # Today the employee is back at the Check In state and can check in normally.
        self.assertFalse(self.dashboard_today()['is_checked_in'])
        self.assertTrue(self.post('checkin').json()['success'])

    def test_repeat_checkin_while_active_keeps_original_time(self):
        self.post('checkin')
        first = Attendance.objects.get(employee=self.emp).check_in
        res = self.post('checkin')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(Attendance.objects.get(employee=self.emp).check_in, first)
        self.assertEqual(Attendance.objects.filter(employee=self.emp).count(), 1)


class AssumeEndOfDayMigrationTests(TestCase):
    def test_open_shifts_get_2359_of_their_own_date(self):
        import importlib
        from django.apps import apps
        mig = importlib.import_module('hrms.migrations.0009_attendance_auto_checked_out')
        emp = Employee.objects.create(name='Old Open Shift')
        day = datetime.date(2026, 11, 20)
        open_rec = Attendance.objects.create(
            employee=emp, date=day,
            check_in=timezone.make_aware(datetime.datetime(2026, 11, 20, 10, 0)),
        )
        closed_at = timezone.make_aware(datetime.datetime(2026, 11, 21, 18, 0))
        closed = Attendance.objects.create(
            employee=emp, date=datetime.date(2026, 11, 21),
            check_in=timezone.make_aware(datetime.datetime(2026, 11, 21, 10, 0)), check_out=closed_at,
        )
        mig.assume_end_of_day_for_open_shifts(apps, None)
        open_rec.refresh_from_db(); closed.refresh_from_db()
        out = timezone.localtime(open_rec.check_out)
        self.assertEqual((out.date(), out.hour, out.minute), (day, 23, 59))
        self.assertTrue(open_rec.auto_checked_out)
        self.assertEqual(closed.check_out, closed_at)
        self.assertFalse(closed.auto_checked_out)


class RoleJobDescriptionTests(TestCase):
    IT = 'IT Intern – Web & Automation Developer'

    def setUp(self):
        self.hr = HR.objects.create(name='Settings HR', email='settings.hr@example.com')

    def get(self):
        return self.client.get('/api/master-data', HTTP_AUTHORIZATION=f'Bearer hr:{self.hr.id}').json()

    def save(self, payload):
        import json
        res = self.client.post('/api/settings/master-data', json.dumps(payload),
                               content_type='application/json', HTTP_AUTHORIZATION=f'Bearer hr:{self.hr.id}')
        self.assertEqual(res.status_code, 200)
        return res.json()

    def test_settings_jd_for_offer_letter_roles_starts_as_the_exact_letter_text(self):
        from pdf_generator import ROLE_DATA
        details = self.get()['role_details']
        for role, letter in ROLE_DATA.items():
            self.assertEqual(details[role]['intro'], letter['intro'], role)
            self.assertEqual(details[role]['responsibilities'], letter['responsibilities'], role)

    def _employee(self):
        return Employee.objects.create(name='Aarav Sharma', email='aarav.jd@example.com', designation=self.IT)

    def test_an_edit_in_settings_reaches_a_new_offer_letter(self):
        from hrms.utils import _default_full_letter_text
        from pdf_generator import ROLE_DATA
        roles = self.get()['roles']
        self.save({'roles': roles, 'role_details': {
            self.IT: {'intro': 'Edited intro for the role.', 'responsibilities': ['Edited duty one', 'Edited duty two']},
        }})
        text = _default_full_letter_text(self._employee(), self.IT, self.IT)
        self.assertIn('Edited intro for the role.', text)
        self.assertIn('- Edited duty one', text)
        self.assertIn('- Edited duty two', text)
        self.assertNotIn(ROLE_DATA[self.IT]['responsibilities'][0], text)

    def test_unedited_role_gives_the_same_letter_text_as_before(self):
        from hrms.utils import _default_full_letter_text
        from pdf_generator import ROLE_DATA
        text = _default_full_letter_text(self._employee(), self.IT, self.IT)
        self.assertIn(ROLE_DATA[self.IT]['intro'], text)
        for item in ROLE_DATA[self.IT]['responsibilities']:
            self.assertIn(f'- {item}', text)

    def test_a_draft_saved_before_the_edit_keeps_its_text(self):
        from hrms.models import OfferLetterDraft
        from hrms.utils import _default_full_letter_text, _upsert_offer_draft
        emp = self._employee()
        before = _default_full_letter_text(emp, self.IT, self.IT)
        _upsert_offer_draft(emp, self.IT, self.IT, before, 'email body', offer_type='Intern')
        self.save({'roles': self.get()['roles'], 'role_details': {
            self.IT: {'intro': 'Edited intro for the role.', 'responsibilities': ['Edited duty one']},
        }})
        self.assertEqual(OfferLetterDraft.objects.get(employee_id=emp.id).full_letter_text, before)

    def test_a_renamed_role_keeps_its_jd_in_the_letter(self):
        from hrms.utils import _default_full_letter_text
        roles = self.get()['roles']
        renamed = [('Web Developer Intern' if r == self.IT else r) for r in roles]
        self.save({'roles': renamed, 'role_details': {
            'Web Developer Intern': {'intro': 'Moved intro.', 'responsibilities': ['Moved duty']},
        }})
        text = _default_full_letter_text(self._employee(), 'Web Developer Intern', 'Web Developer Intern')
        self.assertIn('Moved intro.', text)
        self.assertIn('- Moved duty', text)

    def test_a_custom_role_outside_settings_uses_the_generic_template(self):
        from hrms.utils import _default_full_letter_text
        from pdf_generator import GENERIC_ROLE_TEMPLATE
        text = _default_full_letter_text(self._employee(), '__other__', 'Custom Role')
        self.assertIn(GENERIC_ROLE_TEMPLATE['intro'], text)

    def test_offer_preview_and_role_info_use_the_settings_jd(self):
        self.save({'roles': self.get()['roles'], 'role_details': {
            self.IT: {'intro': 'Edited intro for the role.', 'responsibilities': ['Edited duty one']},
        }})
        auth = {'HTTP_AUTHORIZATION': f'Bearer hr:{self.hr.id}', 'HTTP_ACCEPT': 'application/json'}
        emp = self._employee()
        preview = self.client.get('/api/offer-preview', {'emp_id': emp.id, 'role': self.IT}, **auth)
        self.assertEqual(preview.status_code, 200)
        self.assertIn('Edited intro for the role.', preview.content.decode())
        info = self.client.get('/api/role-info', {'role': self.IT}, **auth).json()
        self.assertEqual(info['responsibilities'], ['Edited duty one'])

    def test_certificates_keep_the_built_in_text(self):
        import inspect
        import pdf_generator
        self.assertIn('ROLE_DATA.get(emp_role_key)', inspect.getsource(pdf_generator.generate_experience_letter_pdf))

    def test_roles_without_an_offer_letter_jd_start_empty(self):
        from hrms.utils import ROLE_JD_DEFAULTS
        details = self.get()['role_details']
        for role in details:
            if role not in ROLE_JD_DEFAULTS:
                self.assertEqual(details[role], {'intro': '', 'responsibilities': []}, role)

    def test_unknown_role_starts_empty(self):
        roles = self.get()['roles'] + ['Office Manager']
        data = self.save({'roles': roles})
        self.assertEqual(data['role_details']['Office Manager'], {'intro': '', 'responsibilities': []})

    def test_saved_jd_is_returned_and_blank_bullets_dropped(self):
        roles = self.get()['roles'] + ['Software Engineer', 'Marketing Lead']
        data = self.save({'roles': roles, 'role_details': {
            'Software Engineer': {'intro': ' Builds things. ', 'responsibilities': ['Write code', '  ', 'Review PRs']},
        }})
        self.assertEqual(data['role_details']['Software Engineer'],
                         {'intro': 'Builds things.', 'responsibilities': ['Write code', 'Review PRs']})

    def test_rename_keeps_jd_and_delete_drops_it(self):
        roles = self.get()['roles'] + ['Software Engineer', 'Marketing Lead']
        self.save({'roles': roles, 'role_details': {'Marketing Lead': {'intro': 'Leads marketing.', 'responsibilities': ['Plan campaigns']}}})
        renamed = ['Head of Marketing' if r == 'Marketing Lead' else r for r in roles]
        data = self.save({'roles': renamed, 'role_details': {'Head of Marketing': {'intro': 'Leads marketing.', 'responsibilities': ['Plan campaigns']}}})
        self.assertEqual(data['role_details']['Head of Marketing']['intro'], 'Leads marketing.')
        self.assertNotIn('Marketing Lead', data['role_details'])
        kept = [r for r in renamed if r != 'Head of Marketing']
        data = self.save({'roles': kept, 'role_details': {'Head of Marketing': {'intro': 'x', 'responsibilities': []}}})
        self.assertNotIn('Head of Marketing', data['role_details'])

    def test_saving_roles_only_does_not_wipe_jds(self):
        roles = self.get()['roles'] + ['Software Engineer', 'Marketing Lead']
        self.save({'roles': roles, 'role_details': {'Software Engineer': {'intro': 'Builds things.', 'responsibilities': []}}})
        data = self.save({'departments': ['Engineering']})
        self.assertEqual(data['role_details']['Software Engineer']['intro'], 'Builds things.')

    def test_saving_one_role_jd_keeps_other_saved_jds(self):
        roles = self.get()['roles'] + ['Software Engineer', 'Marketing Lead']
        self.save({'roles': roles, 'role_details': {'Software Engineer': {'intro': 'Builds things.', 'responsibilities': []}}})
        data = self.save({'roles': roles, 'role_details': {'Marketing Lead': {'intro': 'Leads marketing.', 'responsibilities': []}}})
        self.assertEqual(data['role_details']['Software Engineer']['intro'], 'Builds things.')
        self.assertEqual(data['role_details']['Marketing Lead']['intro'], 'Leads marketing.')


class PhoneAndBirthDateRuleTests(TestCase):
    def test_indian_mobile_numbers_are_normalised_to_10_digits(self):
        from hrms.utils import normalize_indian_phone as n
        for raw in ['9876543210', '+91 98765 43210', '919876543210', '09876543210', '98765-43210']:
            self.assertEqual(n(raw), '9876543210', raw)
        for raw in ['', '12345', '5876543210', '98765432101', '+1 415 555 0100', 'abcdefghij']:
            self.assertIsNone(n(raw), raw)

    def test_date_of_birth_must_be_real_past_and_at_least_18(self):
        from hrms.utils import parse_date_of_birth as p
        today = datetime.date(2026, 12, 5)
        self.assertEqual(p('2003-03-12', today), (datetime.date(2003, 3, 12), None))
        self.assertEqual(p('2008-12-05', today)[0], datetime.date(2008, 12, 5))  # turns 18 today
        for raw in ['2008-12-06', '2023-01-01', '2027-01-01', '2003-02-30', 'hello', '1900-01-01']:
            dob, err = p(raw, today)
            self.assertIsNone(dob, raw)
            self.assertTrue(err, raw)


class ProfilePhoneAndBirthDateTests(TestCase):
    def setUp(self):
        Employee.objects.create(name='Spacer')  # makes account id differ from employee id
        self.emp = Employee.objects.create(name='Me', email='me@example.com', phone='9000000000')
        self.account = EmployeeAccount.objects.create(employee=self.emp, email=self.emp.email, must_change_password=False)

    def update(self, body):
        import json
        token = f'emp:{self.account.id}'
        return self.client.post('/profile/update', json.dumps(body), content_type='application/json',
                                HTTP_ACCEPT='application/json', HTTP_AUTHORIZATION=f'Bearer {token}')

    def test_employee_saves_phone_and_date_of_birth(self):
        res = self.update({'phone': '+91 98765 43210', 'date_of_birth': '2003-03-12'})
        self.assertEqual(res.status_code, 200)
        self.emp.refresh_from_db()
        self.assertEqual(self.emp.phone, '9876543210')
        self.assertEqual(self.emp.date_of_birth, datetime.date(2003, 3, 12))
        self.assertEqual(res.json()['date_of_birth'], '2003-03-12')

    def test_invalid_input_saves_nothing(self):
        for body in [{'phone': '12345', 'date_of_birth': '2003-03-12'},
                     {'phone': '9876543210', 'date_of_birth': '2020-01-01'}]:
            res = self.update(body)
            self.assertEqual(res.status_code, 400, body)
            self.assertFalse(res.json()['success'])
            self.emp.refresh_from_db()
            self.assertEqual(self.emp.phone, '9000000000')
            self.assertIsNone(self.emp.date_of_birth)

    def test_blood_group_update_alone_still_works(self):
        res = self.update({'blood_group': 'O+'})
        self.assertEqual(res.status_code, 200)
        self.emp.refresh_from_db()
        self.assertEqual(self.emp.blood_group, 'O+')
        self.assertEqual(self.emp.phone, '9000000000')

    def test_hr_edit_sets_and_validates_date_of_birth(self):
        import json
        url = f'/employees/{self.emp.id}/edit'
        hr = HR.objects.create(name='Editing HR', email='editing.hr@example.com')
        auth = {'HTTP_ACCEPT': 'application/json', 'HTTP_AUTHORIZATION': f'Bearer hr:{hr.id}'}
        res = self.client.post(url, json.dumps({'date_of_birth': '2015-01-01'}), content_type='application/json', **auth)
        self.assertEqual(res.status_code, 400)
        self.client.post(url, json.dumps({'date_of_birth': '2001-07-09'}), content_type='application/json', **auth)
        self.emp.refresh_from_db()
        self.assertEqual(self.emp.date_of_birth, datetime.date(2001, 7, 9))


class AnonymousAccessTests(TestCase):
    """Nobody signed in must not be treated as an HR admin or reach HR-only data."""

    def setUp(self):
        self.hr = HR.objects.create(name='Real HR', email='hr@example.com')
        self.hr.set_password('pw')
        self.hr.save()
        self.emp = Employee.objects.create(name='Staff', email='staff@example.com')
        self.account = EmployeeAccount.objects.create(
            employee=self.emp, email=self.emp.email, must_change_password=False
        )
        self.hr_only = [
            ('get', '/api/employees-list'),
            ('get', f'/api/employee/{self.emp.id}'),
            ('post', f'/employees/{self.emp.id}/edit'),
            ('post', '/api/settings/master-data'),
        ]

    def call(self, method, url, token=None):
        headers = {'HTTP_ACCEPT': 'application/json'}
        if token:
            headers['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        if method == 'post':
            return self.client.post(url, '{}', content_type='application/json', **headers)
        return self.client.get(url, **headers)

    def test_anonymous_visitors_are_refused_on_hr_only_endpoints(self):
        for method, url in self.hr_only:
            self.assertEqual(self.call(method, url).status_code, 401, url)

    def test_employees_are_refused_on_hr_only_endpoints(self):
        for method, url in self.hr_only:
            self.assertEqual(self.call(method, url, f'emp:{self.account.id}').status_code, 403, url)

    def test_hr_can_still_use_hr_only_endpoints(self):
        for method, url in self.hr_only:
            self.assertEqual(self.call(method, url, f'hr:{self.hr.id}').status_code, 200, url)

    def test_anonymous_profile_does_not_show_or_change_the_first_hr(self):
        res = self.call('get', '/api/profile')
        self.assertEqual(res.status_code, 401)
        self.assertNotIn('Real HR', res.content.decode())
        res = self.client.post('/api/profile', {'name': 'Hacked'}, HTTP_ACCEPT='application/json')
        self.assertEqual(res.status_code, 401)
        self.hr.refresh_from_db()
        self.assertEqual(self.hr.name, 'Real HR')

    def test_anonymous_stats_do_not_reveal_the_first_hr(self):
        res = self.call('get', '/api/stats')
        self.assertEqual(res.status_code, 401)
        self.assertNotIn('Real HR', res.content.decode())

    def test_signed_in_hr_still_gets_own_profile_and_stats(self):
        token = f'hr:{self.hr.id}'
        self.assertEqual(self.call('get', '/api/profile', token).status_code, 200)
        self.assertEqual(self.call('get', '/api/stats', token).status_code, 200)


class BlockedByDefaultTests(TestCase):
    """Visitors who are not signed in only reach the short public list."""

    def setUp(self):
        cache.clear()
        self.hr = HR.objects.create(name='Real HR', email='hr@example.com')
        self.hr.set_password('pw'); self.hr.save()
        self.emp = Employee.objects.create(name='Staff', email='staff@example.com')
        self.other = Employee.objects.create(name='Other', email='other@example.com')
        self.account = EmployeeAccount.objects.create(employee=self.emp, email=self.emp.email, must_change_password=False)
        self.hr_tok, self.emp_tok = f'hr:{self.hr.id}', f'emp:{self.account.id}'

    def get(self, url, token=None, **extra):
        headers = {'HTTP_ACCEPT': 'application/json', **extra}
        if token:
            headers['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        return self.client.get(url, **headers)

    def post(self, url, body=None, token=None):
        headers = {'HTTP_ACCEPT': 'application/json'}
        if token:
            headers['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        return self.client.post(url, json.dumps(body or {}), content_type='application/json', **headers)

    def test_visitors_with_no_login_are_refused_on_every_route_that_used_to_answer(self):
        for url in ['/api/attendance-management', '/attendance/export', f'/employee/{self.emp.id}/id-card',
                    '/api/master-data', '/api/nda/template', '/api/notifications/tenure', '/api/kra',
                    '/api/leave-management', '/api/ai/generate-offer', '/api/offer-letter/roles', '/api/role-info', '/api/delete-requests']:
            self.assertEqual(self.get(url).status_code, 401, url)
        for url in ['/api/employees/1/clone', '/api/employee/1/remark', '/settings/company', '/employees/1/delete', '/api/employees/1/delete-request', '/api/delete-requests/1/decide']:
            self.assertEqual(self.post(url).status_code, 401, url)

    def test_pages_send_a_visitor_to_login(self):
        res = self.client.get('/employees/add')
        self.assertEqual((res.status_code, res['Location']), (302, '/login'))

    def test_the_public_list_still_answers_visitors(self):
        self.assertEqual(self.client.get('/login').status_code, 200)
        self.assertEqual(self.client.get('/forgot-password').status_code, 200)
        self.assertNotEqual(self.client.get(f'/employee/{self.emp.id}/avatar').status_code, 401)

    def test_employees_are_refused_on_hr_actions_and_hr_gets_through(self):
        HR.objects.update(is_super=True)  # so the super-only routes let HR through too
        for method, url in [('get', '/api/attendance-management'), ('get', '/attendance/export'),
                            ('post', '/api/employees/1/clone'), ('post', '/api/employee/1/remark'),
                            ('post', '/settings/company'), ('post', '/employees/99/delete'),
                            ('get', '/api/delete-requests'), ('post', '/api/employees/99/delete-request'),
                            ('post', '/api/delete-requests/99/decide'),
                            ('get', '/api/ai/generate-offer'), ('get', '/api/notifications/tenure')]:
            call = self.get if method == 'get' else self.post
            self.assertEqual(call(url, token=self.emp_tok).status_code, 403, url)
            self.assertNotIn(call(url, token=self.hr_tok).status_code, (401, 403), url)

    def test_an_employee_opens_only_their_own_id_card(self):
        self.assertEqual(self.get(f'/employee/{self.emp.id}/id-card', self.emp_tok).status_code, 200)
        self.assertEqual(self.get(f'/employee/{self.other.id}/id-card', self.emp_tok).status_code, 403)
        self.assertEqual(self.get(f'/employee/{self.other.id}/id-card', self.hr_tok).status_code, 200)

    def test_the_login_check_still_lets_the_signed_in_through(self):
        self.assertEqual(self.get('/api/master-data', self.emp_tok).status_code, 200)
        self.assertEqual(self.get('/api/employee/me', self.emp_tok).status_code, 200)


class InviteOnlyHrTests(TestCase):
    def setUp(self):
        cache.clear()

    def register(self, email='new@example.com'):
        return self.client.post('/api/register', json.dumps({'name': 'New', 'email': email, 'password': 'longenough'}),
                                content_type='application/json', HTTP_ACCEPT='application/json')

    def test_the_first_admin_can_still_sign_up_but_nobody_after_them(self):
        self.assertEqual(self.register().status_code, 200)
        hr = HR.objects.create(name='Existing', email='existing@example.com')
        res = self.register('stranger@example.com')
        self.assertEqual(res.status_code, 403)
        self.assertIn('closed', res.json()['message'])
        res = self.client.post('/api/verify-otp', json.dumps({'email': 'stranger@example.com', 'otp': '000000'}),
                               content_type='application/json', HTTP_ACCEPT='application/json')
        self.assertEqual(res.status_code, 403)
        self.assertFalse(HR.objects.filter(email='stranger@example.com').exists())

    def test_a_signed_in_hr_creates_another_hr_who_can_sign_in(self):
        hr = HR.objects.create(name='Existing', email='existing@example.com', is_super=True)
        auth = {'HTTP_ACCEPT': 'application/json', 'HTTP_AUTHORIZATION': f'Bearer hr:{hr.id}'}
        body = {'name': 'Second HR', 'email': 'Second@Example.com', 'password': 'starting-pass', 'designation': 'HR Lead'}
        res = self.client.post('/api/hr/create', json.dumps(body), content_type='application/json', **auth)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['success'])
        res = self.client.post('/login', json.dumps({'email': 'second@example.com', 'password': 'starting-pass', 'login_type': 'hr'}),
                               content_type='application/json', HTTP_ACCEPT='application/json')
        self.assertTrue(res.json()['success'])

    def test_creating_an_hr_checks_the_input_and_who_is_asking(self):
        hr = HR.objects.create(name='Existing', email='existing@example.com', is_super=True)
        emp = Employee.objects.create(name='Staff', email='staff@example.com')
        account = EmployeeAccount.objects.create(employee=emp, email=emp.email, must_change_password=False)

        def create(body, token=None):
            headers = {'HTTP_ACCEPT': 'application/json'}
            if token:
                headers['HTTP_AUTHORIZATION'] = f'Bearer {token}'
            return self.client.post('/api/hr/create', json.dumps(body), content_type='application/json', **headers)

        good = {'name': 'N', 'email': 'n@example.com', 'password': 'starting-pass'}
        self.assertEqual(create(good).status_code, 401)
        self.assertEqual(create(good, f'emp:{account.id}').status_code, 403)
        hr_token = f'hr:{hr.id}'
        self.assertEqual(create({**good, 'password': 'short'}, hr_token).status_code, 400)
        self.assertEqual(create({**good, 'email': 'not-an-email'}, hr_token).status_code, 400)
        self.assertEqual(create({**good, 'email': 'EXISTING@example.com'}, hr_token).status_code, 400)
        self.assertEqual(HR.objects.count(), 1)


class SuperHrTests(TestCase):
    def setUp(self):
        cache.clear()
        self.super = HR.objects.create(name='Super', email='hr@wisbees.com', is_super=True)
        self.super.set_password('right-pass'); self.super.save()
        self.plain = HR.objects.create(name='Plain', email='plain@example.com')
        self.plain.set_password('plain-pass'); self.plain.save()

    def auth(self, hr):
        return {'HTTP_ACCEPT': 'application/json', 'HTTP_AUTHORIZATION': f'Bearer hr:{hr.id}'}

    def create(self, hr, email='n@example.com'):
        body = {'name': 'N', 'email': email, 'password': 'starting-pass'}
        return self.client.post('/api/hr/create', json.dumps(body), content_type='application/json', **self.auth(hr))

    def change_email(self, hr, **fields):
        return self.client.post('/profile', fields, **self.auth(hr))

    def test_only_the_super_hr_can_add_hr_admins(self):
        self.assertEqual(self.create(self.plain).status_code, 403)
        self.assertFalse(HR.objects.filter(email='n@example.com').exists())
        self.assertEqual(self.create(self.super).status_code, 200)
        self.assertFalse(HR.objects.get(email='n@example.com').is_super)

    def test_the_default_admin_created_on_an_empty_database_is_super(self):
        HR.objects.all().delete()
        res = self.client.post('/login', json.dumps({'email': 'hr@wisbees.com', 'password': 'admin123', 'login_type': 'hr'}),
                               content_type='application/json', HTTP_ACCEPT='application/json')
        self.assertTrue(res.json()['user']['is_super'])
        self.assertTrue(HR.objects.get(email='hr@wisbees.com').is_super)

    def test_the_super_hr_changes_the_sign_in_email_with_the_current_password(self):
        res = self.change_email(self.super, email='Boss@Example.com', current_password='right-pass')
        self.assertEqual(res.status_code, 200)
        self.super.refresh_from_db()
        self.assertEqual(self.super.email, 'boss@example.com')
        res = self.client.post('/login', json.dumps({'email': 'boss@example.com', 'password': 'right-pass', 'login_type': 'hr'}),
                               content_type='application/json', HTTP_ACCEPT='application/json')
        self.assertTrue(res.json()['success'])

    def test_email_change_checks_who_asks_the_password_and_the_address(self):
        self.assertEqual(self.change_email(self.plain, email='x@example.com', current_password='plain-pass').status_code, 403)
        self.assertEqual(self.change_email(self.super, email='x@example.com', current_password='wrong').status_code, 400)
        self.assertEqual(self.change_email(self.super, email='plain@example.com', current_password='right-pass').status_code, 400)
        self.assertEqual(self.change_email(self.super, email='not-an-email', current_password='right-pass').status_code, 400)
        self.super.refresh_from_db(); self.plain.refresh_from_db()
        self.assertEqual((self.super.email, self.plain.email), ('hr@wisbees.com', 'plain@example.com'))

    def test_migration_marks_the_default_admin_super(self):
        import importlib
        from django.apps import apps as real_apps
        HR.objects.all().delete()
        other = HR.objects.create(name='First', email='first@example.com')
        default = HR.objects.create(name='Default', email='hr@wisbees.com')
        importlib.import_module('hrms.migrations.0013_hr_is_super').mark_first_hr_super(real_apps, None)
        other.refresh_from_db(); default.refresh_from_db()
        self.assertTrue(default.is_super)
        self.assertFalse(other.is_super)


class RateLimitTests(TestCase):
    def setUp(self):
        cache.clear()
        self.hr = HR.objects.create(name='HR', email='hr@example.com')
        self.hr.set_password('right-pass'); self.hr.save()

    def login(self, password, email='hr@example.com'):
        return self.client.post('/login', json.dumps({'email': email, 'password': password, 'login_type': 'hr'}),
                                content_type='application/json', HTTP_ACCEPT='application/json')

    def test_five_wrong_passwords_lock_that_email_for_a_while(self):
        for _ in range(5):
            self.assertEqual(self.login('wrong').status_code, 400)
        res = self.login('right-pass')
        self.assertEqual(res.status_code, 429)
        self.assertIn('Too many attempts', res.json()['message'])
        self.assertEqual(res['Retry-After'], '900')

    def test_correct_sign_ins_are_never_held_back_and_other_emails_are_unaffected(self):
        for _ in range(8):
            self.assertEqual(self.login('right-pass').status_code, 200)
        for _ in range(5):
            self.login('wrong', 'someone-else@example.com')
        self.assertEqual(self.login('right-pass').status_code, 200)

    def test_ai_endpoints_allow_twenty_calls_an_hour_per_user(self):
        auth = {'HTTP_ACCEPT': 'application/json', 'HTTP_AUTHORIZATION': f'Bearer hr:{self.hr.id}'}
        codes = [self.client.get('/api/ai/generate-offer', **auth).status_code for _ in range(21)]
        self.assertNotIn(429, codes[:20])
        self.assertEqual(codes[20], 429)

    def test_a_flood_of_requests_from_one_user_is_stopped(self):
        from unittest import mock
        auth = {'HTTP_ACCEPT': 'application/json', 'HTTP_AUTHORIZATION': f'Bearer hr:{self.hr.id}'}
        with mock.patch('hrms.middleware.REQUESTS_PER_MINUTE', 3):
            codes = [self.client.get('/api/master-data', **auth).status_code for _ in range(4)]
        self.assertEqual(codes, [200, 200, 200, 429])



class DateOfBirthMigrationTests(TransactionTestCase):
    """The beta branch already added employee.date_of_birth to some databases. Our migration must not fail on them."""

    def tearDown(self):
        call_command('migrate', verbosity=0)

    def columns(self):
        with connection.cursor() as cursor:
            return [c.name for c in connection.introspection.get_table_description(cursor, Employee._meta.db_table)]

    def test_0011_runs_when_the_column_already_exists(self):
        MigrationExecutor(connection).migrate([('hrms', '0010_companysettings_role_details_json')])
        self.assertNotIn('date_of_birth', self.columns())
        with connection.cursor() as cursor:
            cursor.execute(f'ALTER TABLE {Employee._meta.db_table} ADD COLUMN date_of_birth date NULL')
        MigrationExecutor(connection).migrate([('hrms', '0011_employee_date_of_birth')])
        self.assertEqual(self.columns().count('date_of_birth'), 1)

    def test_0011_adds_the_column_when_it_is_missing(self):
        MigrationExecutor(connection).migrate([('hrms', '0010_companysettings_role_details_json')])
        self.assertNotIn('date_of_birth', self.columns())
        MigrationExecutor(connection).migrate([('hrms', '0011_employee_date_of_birth')])
        self.assertIn('date_of_birth', self.columns())


class ProductionFixesTests(TestCase):
    def setUp(self):
        self.hr = HR.objects.create(name='Admin HR', email='admin.hr@example.com')
        self.hr.set_password('secret1234')
        self.hr.save()

    def test_all_default_roles_have_jds_and_empty_saved_falls_back(self):
        import json
        from hrms.models import CompanySettings
        from hrms.utils import get_role_details, DEFAULT_MASTER_ROLES
        CompanySettings.objects.create(
            roles_json=json.dumps(['IT Intern - Web & Automation Developer', 'Equity Research Intern', 'Equity Research Trainee']),
            role_details_json=json.dumps({'Equity Research Intern': {'intro': '', 'responsibilities': []}}),
        )
        details = get_role_details()
        self.assertTrue(details['IT Intern - Web & Automation Developer']['intro'])
        self.assertTrue(details['Equity Research Intern']['intro'])
        self.assertTrue(details['Equity Research Trainee']['intro'])
        full_details = get_role_details(DEFAULT_MASTER_ROLES)
        for role in DEFAULT_MASTER_ROLES:
            self.assertTrue(full_details[role]['intro'], role)

    def test_employee_without_phone_can_update_dob_and_hr_can_update_dob_phone(self):
        import json
        emp = Employee.objects.create(name='No Phone', email='nophone@example.com')
        acc = EmployeeAccount.objects.create(employee=emp, email=emp.email, must_change_password=False)
        res = self.client.post(
            '/profile/update',
            json.dumps({'phone': '', 'date_of_birth': '2001-05-14'}),
            content_type='application/json',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer emp:{acc.id}',
        )
        self.assertEqual(res.status_code, 200)
        emp.refresh_from_db()
        self.assertEqual(emp.date_of_birth, datetime.date(2001, 5, 14))
        self.assertIsNone(emp.phone)

        res_hr = self.client.post(
            '/profile/update',
            json.dumps({'phone': '+91 98765 43210', 'date_of_birth': '1995-08-20'}),
            content_type='application/json',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer hr:{self.hr.id}',
        )
        self.assertEqual(res_hr.status_code, 200)
        self.hr.refresh_from_db()
        self.assertEqual(self.hr.phone, '9876543210')
        self.assertEqual(self.hr.date_of_birth, datetime.date(1995, 8, 20))

    def test_new_employee_gets_wisbees_default_password(self):
        import json
        res = self.client.post(
            '/employees/add',
            json.dumps({
                'name': 'Fresh Joiner',
                'email': 'fresh@example.com',
                'department': 'Engineering',
                'designation': 'Software Engineer',
                'joining_date': '2026-12-15',
                'emp_type': 'Normal',
                'gender': 'male',
                'date_of_birth': '2000-01-15',
            }),
            content_type='application/json',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer hr:{self.hr.id}',
        )
        self.assertEqual(res.status_code, 200)
        acc = EmployeeAccount.objects.get(email='fresh@example.com')
        self.assertTrue(acc.check_password('WisBees'))
        self.assertEqual(acc.employee.date_of_birth, datetime.date(2000, 1, 15))

    def test_create_hr_sends_credentials_email(self):
        import json
        from unittest import mock
        self.hr.is_super = True  # only the super HR can add HR admins
        self.hr.save()
        with mock.patch('hrms.views._send_hr_credentials_email', return_value=True) as mocked_mail:
            res = self.client.post(
                '/api/hr/create',
                json.dumps({
                    'name': 'New HR',
                    'email': 'newhr@example.com',
                    'designation': 'HR Lead',
                    'password': 'TempPassword123',
                }),
                content_type='application/json',
                HTTP_ACCEPT='application/json',
                HTTP_AUTHORIZATION=f'Bearer hr:{self.hr.id}',
            )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['email_sent'])
        mocked_mail.assert_called_once()
        new_hr = HR.objects.get(email='newhr@example.com')
        self.assertTrue(new_hr.check_password('TempPassword123'))

    def test_hr_can_delete_active_employee_with_relations(self):
        self.hr.is_super = True  # only the super HR deletes directly
        self.hr.save()
        emp = Employee.objects.create(name='To Delete', email='todelete@example.com', status='Active')
        EmployeeAccount.objects.create(employee=emp, email=emp.email)
        res = self.client.post(
            f'/employees/{emp.id}/delete',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer hr:{self.hr.id}',
        )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(Employee.objects.filter(id=emp.id).exists())

    def test_dob_change_resets_birthday_wish_year_and_banner_generates(self):
        import json, tempfile
        from pathlib import Path
        from hrms.birthday_banner import create_birthday_banner
        from hrms.birthday_service import find_birthday_recipients_for_date

        today = datetime.date(2026, 12, 25)
        emp = Employee.objects.create(
            name='Riya Sharma',
            email='riya@example.com',
            status='Active',
            date_of_birth=datetime.date(2000, 1, 1),
            last_birthday_wish_year=2026,
        )
        acc = EmployeeAccount.objects.create(employee=emp, email=emp.email, must_change_password=False)
        res = self.client.post(
            '/profile/update',
            json.dumps({'date_of_birth': '2000-12-25'}),
            content_type='application/json',
            HTTP_ACCEPT='application/json',
            HTTP_AUTHORIZATION=f'Bearer emp:{acc.id}',
        )
        self.assertEqual(res.status_code, 200)
        emp.refresh_from_db()
        self.assertIsNone(emp.last_birthday_wish_year)
        recipients = find_birthday_recipients_for_date(target_date=today, force=False)
        self.assertTrue(any(r['email'] == 'riya@example.com' for r in recipients))

        with tempfile.TemporaryDirectory() as tmpdir:
            out_png = Path(tmpdir) / 'banner.png'
            create_birthday_banner(name='Riya Sharma', title='Software Engineer', output_path=str(out_png))
            self.assertTrue(out_png.exists())
            self.assertGreater(out_png.stat().st_size, 5000)

    def test_announcement_meeting_poster_generates_png(self):
        from hrms.announcement_poster import create_announcement_poster
        png = create_announcement_poster(
            title='Q4 All-Hands & Product Roadmap Meeting',
            message='Agenda: 1. Q4 Goals 2. Engineering Roadmap 3. Intern Showcase',
            posted_by='HR Team',
            audience='Everyone',
        )
        self.assertTrue(png.startswith(b'\x89PNG'))
        self.assertGreater(len(png), 10000)

    def test_is_shift_active_handles_naive_checkout_datetime(self):
        from hrms.models import Attendance
        from hrms.utils import is_shift_active
        from django.utils import timezone
        emp = Employee.objects.create(name='Shift User', email='shift@example.com', status='Active')
        naive_future = datetime.datetime(2099, 1, 1, 18, 29, 59)
        att = Attendance(employee=emp, date=datetime.date(2099, 1, 1), check_in=timezone.now(), check_out=naive_future, auto_checked_out=True)
        self.assertTrue(is_shift_active(att))

class EmployeeDeletionApprovalTests(TestCase):
    def setUp(self):
        cache.clear()
        self.super = HR.objects.create(name='Super', email='hr@wisbees.com', is_super=True)
        self.plain = HR.objects.create(name='Plain', email='plain@example.com')
        self.emp = Employee.objects.create(name='Asha', emp_id='EMP0100', email='asha@example.com')

    def post(self, url, hr, body=None):
        return self.client.post(url, json.dumps(body or {}), content_type='application/json',
                                HTTP_ACCEPT='application/json', HTTP_AUTHORIZATION=f'Bearer hr:{hr.id}')

    def ask(self, hr=None, reason='Duplicate record'):
        return self.post(f'/api/employees/{self.emp.id}/delete-request', hr or self.plain, {'reason': reason})

    def decide(self, hr, decision):
        request_id = EmployeeDeletionRequest.objects.get().id
        return self.post(f'/api/delete-requests/{request_id}/decide', hr, {'decision': decision})

    def exists(self):
        return Employee.objects.filter(id=self.emp.id).exists()

    def test_a_plain_hr_cannot_delete_an_employee(self):
        res = self.post(f'/employees/{self.emp.id}/delete', self.plain)
        self.assertEqual(res.status_code, 403)
        self.assertTrue(self.exists())

    def test_the_super_hr_deletes_directly(self):
        self.assertEqual(self.post(f'/employees/{self.emp.id}/delete', self.super).status_code, 200)
        self.assertFalse(self.exists())

    def test_a_request_needs_a_reason_and_only_one_can_be_pending(self):
        self.assertEqual(self.ask(reason='  ').status_code, 400)
        self.assertEqual(self.ask().status_code, 200)
        self.assertEqual(self.ask().status_code, 409)
        self.assertEqual(EmployeeDeletionRequest.objects.count(), 1)
        self.assertTrue(self.exists())

    def test_approval_deletes_and_keeps_the_record_of_who_asked_and_approved(self):
        self.ask()
        self.assertEqual(self.decide(self.super, 'approve').status_code, 200)
        self.assertFalse(self.exists())
        record = EmployeeDeletionRequest.objects.get()
        self.assertEqual((record.status, record.employee_name, record.emp_code, record.requested_by_name, record.decided_by_name),
                         ('approved', 'Asha', 'EMP0100', 'Plain', 'Super'))
        self.assertIsNone(record.employee_id)

    def test_only_the_super_hr_decides_and_only_once(self):
        self.ask()
        self.assertEqual(self.decide(self.plain, 'approve').status_code, 403)
        self.assertEqual(self.decide(self.super, 'maybe').status_code, 400)
        self.assertEqual(self.decide(self.super, 'reject').status_code, 200)
        self.assertEqual(self.decide(self.super, 'approve').status_code, 409)
        self.assertTrue(self.exists())
        self.assertEqual(self.ask().status_code, 200)

    def test_a_direct_delete_closes_the_pending_request(self):
        self.ask()
        self.post(f'/employees/{self.emp.id}/delete', self.super)
        self.assertEqual(EmployeeDeletionRequest.objects.get().status, 'approved')

    def test_the_list_says_who_may_decide_and_is_closed_to_employees(self):
        self.ask()
        res = self.client.get('/api/delete-requests', HTTP_ACCEPT='application/json',
                              HTTP_AUTHORIZATION=f'Bearer hr:{self.plain.id}').json()
        self.assertFalse(res['is_super'])
        self.assertEqual(res['requests'][0]['employee_name'], 'Asha')
        account = EmployeeAccount.objects.create(employee=self.emp, email='asha@example.com', password_hash='x')
        res = self.client.get('/api/delete-requests', HTTP_ACCEPT='application/json',
                              HTTP_AUTHORIZATION=f'Bearer emp:{account.id}')
        self.assertIn(res.status_code, (401, 403))


class AnnouncementEmailTests(TestCase):
    def setUp(self):
        cache.clear()
        self.hr = HR.objects.create(name='Hema', email='hema@example.com')
        Employee.objects.all().delete()  # a migration seeds one record

        def person(email, **fields):
            fields.setdefault('status', 'Active')
            fields.setdefault('emp_type', 'Full-time')
            fields.setdefault('department', 'Engineering')
            return Employee.objects.create(name=email, email=email, **fields)

        self.person = person
        self.dev = person('dev@example.com')
        person('intern@example.com', emp_type='Intern', end_date=datetime.date(2020, 1, 1))
        person('gone@example.com', status='Inactive')
        person('sales@example.com', department='Sales')
        person('')
        person('DEV@example.com')  # a second record for the same person

    def publish(self, hr=None, **body):
        body = {'title': 'T <b>', 'message': 'M\nnext', 'audience': 'Everyone', 'priority': 'Normal', **body}
        with mock.patch('hrms.views.start_email_job') as job:
            res = self.client.post('/announcements', json.dumps(body), content_type='application/json',
                                   HTTP_ACCEPT='application/json', HTTP_AUTHORIZATION=f'Bearer hr:{(hr or self.hr).id}')
        return res, job

    def recipients(self, **fields):
        return sorted(e.lower() for e in recipient_emails(Announcement(title='t', message='m', **fields)))

    def test_recipients_are_active_one_per_address_and_end_date_is_ignored(self):
        self.assertEqual(self.recipients(audience='Everyone'), ['dev@example.com', 'intern@example.com', 'sales@example.com'])
        self.assertEqual(self.recipients(audience='Interns'), ['intern@example.com'])
        self.assertEqual(self.recipients(audience='Employees'), ['dev@example.com', 'sales@example.com'])
        self.assertEqual(self.recipients(audience='Department', department='engineering'),
                         ['dev@example.com', 'intern@example.com'])

    def test_publishing_emails_only_when_asked(self):
        res, job = self.publish(send_email=True)
        self.assertEqual(res.status_code, 200)
        job.assert_called_once_with(Announcement.objects.get().id)
        res, job = self.publish(send_email=False)
        job.assert_not_called()

    def test_a_department_announcement_needs_a_department(self):
        self.assertEqual(self.publish(audience='Department')[0].status_code, 400)
        self.assertEqual(self.publish(audience='Nobody')[0].status_code, 400)
        self.assertEqual(self.publish(title='  ')[0].status_code, 400)
        self.assertFalse(Announcement.objects.exists())

    def test_the_portal_shows_a_department_announcement_to_that_department_only(self):
        self.publish(audience='Department', department='Sales')
        self.assertFalse(Announcement.objects.filter(visible_to(self.dev)).exists())
        self.assertTrue(Announcement.objects.filter(visible_to(Employee.objects.get(email='sales@example.com'))).exists())

    @mock.patch('hrms.announcements.time.sleep')
    @mock.patch('hrms.announcements.get_graph_token', return_value='token')
    def test_sending_counts_successes_and_failures_and_escapes_text(self, _token, _sleep):
        self.publish(send_email=False)
        ann = Announcement.objects.get()
        with mock.patch('hrms.newsletter_views._send_one', side_effect=[None, RuntimeError('refused'), Throttled(1), None]) as send:
            send_announcement_emails(ann.id)
        ann.refresh_from_db()
        self.assertEqual((ann.email_total, ann.email_sent, ann.email_failed), (3, 2, 1))
        body = send.call_args.args[4]
        self.assertIn('T &lt;b&gt;', body)
        self.assertIn('M<br>next', body)

    @mock.patch('hrms.announcements.get_graph_token', side_effect=Exception('not configured'))
    def test_a_missing_mailbox_is_shown_as_failures(self, _token):
        self.publish(send_email=False)
        ann = Announcement.objects.get()
        with self.assertLogs('hrms.announcements', level='ERROR'):
            send_announcement_emails(ann.id)
        ann.refresh_from_db()
        self.assertEqual((ann.email_total, ann.email_failed), (3, 3))


class LeaveInputAndDateTests(TestCase):
    """What an employee can submit, and the date they are shown for it."""

    def setUp(self):
        self.emp = Employee.objects.create(name='Leave Taker', email='leave@example.com')
        account = EmployeeAccount.objects.create(employee=self.emp, email=self.emp.email, must_change_password=False)
        self.auth = {'HTTP_X_USER_AUTH': f'emp:{account.id}', 'HTTP_ACCEPT': 'application/json'}

    def apply(self, start, end):
        return self.client.post(
            '/apply-leave', json.dumps({'from_date': start, 'to_date': end, 'reason': 'r'}),
            content_type='application/json', **self.auth,
        )

    def test_end_before_start_is_refused(self):
        self.assertEqual(self.apply('2026-12-30', '2026-12-28').status_code, 400)
        self.assertEqual(LeaveRequest.objects.count(), 0)

    def test_overlapping_dates_are_refused_unless_the_earlier_one_was_rejected(self):
        self.assertEqual(self.apply('2026-12-28', '2026-12-29').status_code, 200)
        self.assertEqual(self.apply('2026-12-29', '2026-12-31').status_code, 400)
        LeaveRequest.objects.update(status='Rejected')
        self.assertEqual(self.apply('2026-12-28', '2026-12-29').status_code, 200)

    def test_applied_on_is_the_india_date(self):
        # 01:00 on 22 Dec in India is still 21 Dec in UTC.
        LeaveRequest.objects.create(
            employee=self.emp, from_date=datetime.date(2026, 12, 28), to_date=datetime.date(2026, 12, 28),
            applied_on=datetime.datetime(2026, 12, 21, 19, 30, tzinfo=datetime.timezone.utc),
        )
        history = self.client.get('/apply-leave?format=json', **self.auth).json()['leave_history']
        self.assertEqual(history[0]['applied_on'], '22 Dec 2026')


class SettingsWithoutLetterheadTests(TestCase):
    def test_settings_data_loads_before_any_letterhead_is_uploaded(self):
        hr = HR(name='H', email='h@example.com'); hr.set_password('x'); hr.save()
        with mock.patch('os.path.exists', return_value=False):
            res = self.client.get('/settings', HTTP_ACCEPT='application/json', HTTP_X_USER_AUTH=f'hr:{hr.id}')
        self.assertEqual(res.status_code, 200)
