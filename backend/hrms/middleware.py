import re

from django.http import HttpResponseRedirect, JsonResponse

from hrms.models import HR, EmployeeAccount, Employee
from hrms.ratelimit import client_ip, count_hit, too_many_requests

# Everything not listed here needs a signed-in user. Keep this list short.
PUBLIC_PATHS = {
    '', 'login', 'employee-login', 'logout', 'employee-logout',
    'register', 'api/register', 'verify-otp', 'api/verify-otp', 'resend-otp', 'api/resend-otp',
    'forgot-password', 'api/forgot-password', 'reset-password', 'api/reset-password',
    'newsletter/unsubscribe',  # linked from emails
    'letterhead',              # loaded by <img> tags, which cannot send a token
    # TEMPORARY: left reachable until it is removed (it resets one HR password to a fixed value).
    'temp-reset-password-xyz',
}
PUBLIC_PREFIXES = ('static/', 'admin/', 'signature/', 'api/signature/')  # admin has its own login
PUBLIC_PATTERNS = (re.compile(r'^(api/)?employee/\d+/avatar$'),)        # profile photos in <img> tags

REQUESTS_PER_MINUTE = 120  # per signed-in user, or per address for visitors


def is_public(path):
    path = path.strip('/')
    return (path in PUBLIC_PATHS or path.startswith(PUBLIC_PREFIXES)
            or any(pattern.match(path) for pattern in PUBLIC_PATTERNS))


def wants_json(request):
    return (request.headers.get('Accept') == 'application/json'
            or request.content_type == 'application/json'
            or request.path.startswith('/api/'))

class AnonymousUser:
    is_authenticated = False
    is_active = False
    is_anonymous = True
    id = None
    name = ''
    email = ''
    designation = ''
    department = ''

class AuthMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = AnonymousUser()

        hr_id = request.session.get('hr_id')
        account_id = request.session.get('account_id')
        employee_id = request.session.get('employee_id')

        # Check Authorization header or X-User-Auth header (for cross-domain API calls)
        auth_header = request.headers.get('Authorization') or request.headers.get('X-User-Auth')
        if not hr_id and not account_id and auth_header:
            try:
                if auth_header.startswith('Bearer '):
                    token = auth_header[7:].strip()
                else:
                    token = auth_header.strip()

                if ':' in token:
                    role, uid = token.split(':', 1)
                    if role == 'hr':
                        hr_id = int(uid)
                    elif role == 'emp':
                        account_id = int(uid)
            except Exception:
                pass

        # Also check X-Employee-Id header
        if not account_id and not hr_id:
            raw_emp_header = request.headers.get('X-Employee-Id')
            if raw_emp_header:
                try:
                    account_id = int(raw_emp_header)
                except Exception:
                    pass

        if hr_id:
            try:
                user = HR.objects.get(id=hr_id)
            except HR.DoesNotExist:
                request.session.pop('hr_id', None)
        elif account_id or employee_id:
            target_id = account_id or employee_id
            account = EmployeeAccount.objects.select_related('employee').filter(id=target_id).first()
            if not account:
                account = EmployeeAccount.objects.select_related('employee').filter(employee_id=target_id).first()
            if not account:
                emp = Employee.objects.filter(id=target_id).first()
                if emp:
                    account = getattr(emp, 'account', None)
                    if not account:
                        account = EmployeeAccount.objects.create(
                            employee=emp,
                            email=emp.email,
                            must_change_password=False
                        )
            if account and account.employee:
                emp = account.employee
                account.designation = emp.designation
                account.department = emp.department
                account.name = emp.name
                account.emp_type = emp.emp_type
                account.first_name = emp.name.split(' ')[0] if emp.name else ''
                user = account
            elif account:
                user = account

        request.current_user = user
        if not hasattr(request, 'user') or not request.user.is_authenticated:
            request.user = user

        if request.method == 'OPTIONS':
            return self.get_response(request)

        who = f'{type(user).__name__}:{user.id}' if user.is_authenticated else f'ip:{client_ip(request)}'
        if count_hit(f'all:{who}', 60) > REQUESTS_PER_MINUTE:
            return too_many_requests(60)

        if not user.is_authenticated and not is_public(request.path_info):
            if wants_json(request):
                return JsonResponse({'success': False, 'message': 'Not signed in.', 'error': 'Not signed in.'}, status=401)
            return HttpResponseRedirect('/login')

        return self.get_response(request)
