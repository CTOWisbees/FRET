from django.test import TestCase
from django.utils import timezone

from hrms.models import Attendance, Employee, EmployeeAccount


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

    def test_repeat_checkin_while_active_keeps_original_time(self):
        self.post('checkin')
        first = Attendance.objects.get(employee=self.emp).check_in
        res = self.post('checkin')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(Attendance.objects.get(employee=self.emp).check_in, first)
        self.assertEqual(Attendance.objects.filter(employee=self.emp).count(), 1)
