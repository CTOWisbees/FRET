"""Small fixed-window rate limiter on Django's cache (no extra package).

Counts live in the cache, so they are per server process. That is enough for the single
Render instance; use a shared cache backend before running several instances.
"""
import functools
import json
import math

from django.core.cache import cache
from django.http import JsonResponse


def client_ip(request):
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    return forwarded.split(',')[0].strip() or request.META.get('REMOTE_ADDR') or 'unknown'


def count_hit(key, window):
    """Count one hit on `key` inside a window that starts at its first hit; returns the new count."""
    cache_key = f'rl:{key}'
    if cache.add(cache_key, 1, timeout=window):
        return 1
    try:
        return cache.incr(cache_key)
    except ValueError:  # the window ended between add and incr
        cache.set(cache_key, 1, timeout=window)
        return 1


def current_count(key):
    return cache.get(f'rl:{key}', 0)


def too_many_requests(window):
    minutes = max(1, math.ceil(window / 60))
    message = f'Too many attempts. Please try again in {minutes} minute{"s" if minutes != 1 else ""}.'
    response = JsonResponse({'success': False, 'message': message, 'error': message}, status=429)
    response['Retry-After'] = str(window)
    return response


def _is_json(request):
    return request.headers.get('Accept') == 'application/json' or request.content_type == 'application/json'


def _email_of(request):
    try:
        if request.content_type == 'application/json':
            return str(json.loads(request.body).get('email', '')).strip().lower()
    except Exception:
        return ''
    return str(request.POST.get('email', '')).strip().lower()


def rate_limit(scope, limit, window, by='email', failures_only=False):
    """Limit a view to `limit` calls per `window` seconds.

    by='email'  limits POSTs per email in the body (and 4x that per address), for sign-in style endpoints.
    by='user'   limits every call per signed-in user (per address when nobody is signed in).
    failures_only counts only calls that failed (status 400 or higher; every non-JSON call), so a
    correct sign-in is never held back.
    """
    def decorator(view_func):
        @functools.wraps(view_func)
        def wrapper(request, *args, **kwargs):
            if by == 'email':
                if request.method != 'POST':
                    return view_func(request, *args, **kwargs)
                keys = [(f'{scope}:ip:{client_ip(request)}', limit * 4)]
                email = _email_of(request)
                if email:
                    keys.append((f'{scope}:email:{email}', limit))
            else:
                user = getattr(request, 'current_user', None)
                who = f'{type(user).__name__}:{user.id}' if getattr(user, 'is_authenticated', False) else f'ip:{client_ip(request)}'
                keys = [(f'{scope}:{who}', limit)]

            if failures_only:
                if any(current_count(key) >= cap for key, cap in keys):
                    return too_many_requests(window)
            elif any(count_hit(key, window) > cap for key, cap in keys):
                return too_many_requests(window)

            response = view_func(request, *args, **kwargs)
            if failures_only and (response.status_code >= 400 or not _is_json(request)):
                for key, _ in keys:
                    count_hit(key, window)
            return response
        return wrapper
    return decorator
