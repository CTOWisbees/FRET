'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { 
  BarChart3, Users, UserPlus, CalendarCheck, CalendarMinus, 
  Megaphone, Settings, User, LogOut, X,
  Target, ShieldCheck, Crown, CheckSquare
} from 'lucide-react';

import { api } from '@/lib/api';

export default function Sidebar({ 
  user, 
  mobileOpen, 
  setMobileOpen 
}: { 
  user?: any; 
  mobileOpen?: boolean; 
  setMobileOpen?: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [viewParam, setViewParam] = React.useState<string | null>(null);
  const [filterParam, setFilterParam] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<any>(user);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      setViewParam(sp.get('view'));
      setFilterParam(sp.get('filter'));
    }
  }, [pathname]);

  React.useEffect(() => {
    let baseUser: any = {};
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('fret_user');
      if (stored) {
        try {
          baseUser = JSON.parse(stored);
        } catch (e) {}
      }
    }
    if (user && user.name) {
      setCurrentUser({ ...baseUser, ...user });
    } else if (Object.keys(baseUser).length > 0) {
      setCurrentUser(baseUser);
    }

    if (typeof window !== 'undefined') {
      const t = localStorage.getItem('fret_token');
      if (t && t.startsWith('emp:')) {
        api.get('/api/employee/me')
          .then((res) => {
            if (res.data && (res.data.authenticated || res.data.success)) {
              const emp = res.data.employee || res.data;
              const updatedEmp = {
                ...emp,
                role: 'employee',
                is_manager: Boolean(res.data.is_manager ?? emp.is_manager),
                managed_department: res.data.managed_department || emp.managed_department || '',
                is_superadmin: Boolean(res.data.is_superadmin ?? emp.is_superadmin),
              };
              setCurrentUser((prev: any) => ({ ...prev, ...updatedEmp }));
              localStorage.setItem('fret_user', JSON.stringify(updatedEmp));
            }
          })
          .catch(() => {});
      }
    }
  }, [user]);

  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isHr = React.useMemo(() => {
    if (user?.role === 'hr') return true;
    if (user?.role === 'employee' || user?.emp_type) return false;

    if (mounted && typeof window !== 'undefined') {
      const token = localStorage.getItem('fret_token');
      if (token && token.startsWith('hr:')) return true;
      if (token && token.startsWith('emp:')) return false;
      if (currentUser?.role === 'hr') return true;
      if (currentUser?.role === 'employee' || currentUser?.emp_type) return false;
    }

    if (pathname.startsWith('/employee-dashboard') || pathname.startsWith('/attendance') || pathname.startsWith('/kra') || pathname.startsWith('/apply-leave')) {
      return false;
    }
    if (pathname.startsWith('/dashboard') || pathname.startsWith('/employees') || pathname.startsWith('/attendance-management')) {
      return true;
    }

    return Boolean(currentUser?.role === 'hr');
  }, [user, currentUser, mounted, pathname]);

  const isCurrentlyOpen = mobileOpen !== undefined ? mobileOpen : internalOpen;

  React.useEffect(() => {
    const handleToggle = () => {
      if (setMobileOpen) {
        setMobileOpen(true);
      }
      setInternalOpen((prev) => !prev);
    };
    window.addEventListener('toggle-sidebar', handleToggle);
    return () => window.removeEventListener('toggle-sidebar', handleToggle);
  }, [setMobileOpen]);

  const handleLogout = async () => {
    try {
      if (isHr) {
        await api.get('/logout');
      } else {
        await api.get('/employee-logout');
      }
    } catch (e) {
      console.error(e);
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('fret_token');
      localStorage.removeItem('fret_user');
    }
    window.location.replace('/login');
  };

  const closeMobile = () => {
    if (setMobileOpen) setMobileOpen(false);
    setInternalOpen(false);
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isCurrentlyOpen && (
        <div 
          onClick={closeMobile}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
        />
      )}

      <aside className={`
        fixed top-0 bottom-0 left-0 z-50 w-[260px] bg-[var(--sidebar)] border-r border-[var(--border)] flex flex-col justify-between h-screen transition-transform duration-300
        lg:translate-x-0 lg:sticky lg:z-40
        ${isCurrentlyOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        <div>
          {/* Sidebar Header with Logo & Close Button for Mobile */}
          <div className="p-6 border-b border-[var(--border)] flex items-center justify-between">
            <div className="flex items-center select-none" aria-label="WisBees">
              <svg viewBox="0 0 68 48" className="w-12 h-9 shrink-0 -mr-0.5" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M5 10L18 39L28 21" stroke="#F97316" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M24 26L30 16" stroke="#F97316" strokeWidth="4.2" strokeLinecap="round" />
                <polygon points="33,12 24,16 30,22" fill="#F97316" />
                <path d="M27 25L36 39L57 10" stroke="#16A34A" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
                <polygon points="62,5 51,9 58,16" fill="#16A34A" />
              </svg>
              <span className="text-[1.95rem] leading-none tracking-tight font-serif">
                <span className="text-[#16A34A]">is</span>
                <span className="text-[var(--text)]">Bees</span>
              </span>
            </div>
            {setMobileOpen && (
              <button 
                onClick={closeMobile}
                className="lg:hidden p-1 text-[var(--text3)] hover:text-[var(--text)] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Navigation Sections */}
          <nav className="p-3 space-y-4 overflow-y-auto max-h-[calc(100vh-180px)] text-[0.85rem]">
            {isHr ? (
              <>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">Overview</div>
                  <Link
                    href="/dashboard"
                    onClick={closeMobile}
                    className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                      pathname === '/dashboard'
                        ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                        : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                    }`}
                  >
                    <BarChart3 className="w-4 h-4" />
                    <span>Dashboard</span>
                  </Link>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">People</div>
                  <div className="space-y-0.5">
                    <Link
                      href="/employees"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/employees'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Users className="w-4 h-4" />
                      <span>Employees</span>
                    </Link>

                    <Link
                      href="/employees/add"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/employees/add'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Add Employee</span>
                    </Link>

                    <Link
                      href="/attendance-management"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/attendance-management'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <CalendarCheck className="w-4 h-4" />
                      <span>Attendance</span>
                    </Link>

                    <Link
                      href="/leave-management"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/leave-management'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <CalendarMinus className="w-4 h-4" />
                      <span>Leave Management</span>
                    </Link>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">Communication</div>
                  <Link
                    href="/announcements"
                    onClick={closeMobile}
                    className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                      pathname === '/announcements'
                        ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                        : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Megaphone className="w-4 h-4" />
                    <span>Announcements</span>
                  </Link>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">System</div>
                  <div className="space-y-0.5">
                    <Link
                      href="/settings"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/settings'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Settings className="w-4 h-4" />
                      <span>Settings</span>
                    </Link>

                    <Link
                      href="/profile"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/profile'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <User className="w-4 h-4" />
                      <span>My Profile</span>
                    </Link>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">Overview</div>
                  <Link
                    href="/employee-dashboard"
                    onClick={closeMobile}
                    className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                      pathname === '/employee-dashboard'
                        ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                        : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                    }`}
                  >
                    <BarChart3 className="w-4 h-4" />
                    <span>Dashboard</span>
                  </Link>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">My Work</div>
                  <div className="space-y-0.5">
                    <Link
                      href="/attendance"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/attendance'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <CalendarCheck className="w-4 h-4" />
                      <span>Attendance</span>
                    </Link>

                    <Link
                      href="/kra"
                      onClick={closeMobile}
                      className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                        pathname === '/kra' && viewParam !== 'team'
                          ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                          : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Target className="w-4 h-4 text-emerald-500" />
                      <span>KRA (Responsibility)</span>
                    </Link>

                      <Link
                        href="/apply-leave"
                        onClick={closeMobile}
                        className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                          pathname === '/apply-leave'
                            ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                            : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                        }`}
                      >
                        <CalendarMinus className="w-4 h-4" />
                        <span>Leave Requests</span>
                      </Link>
                    </div>
                  </div>

                  {/* Manager Workspace (Visible to Managers) */}
                  {Boolean(currentUser?.is_manager) && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-500 mb-1.5 px-3 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Manager Workspace ({currentUser?.managed_department || currentUser?.department || 'Dept'})</span>
                      </div>
                      <div className="space-y-0.5">
                        <Link
                          href="/leave-management"
                          onClick={closeMobile}
                          className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                            pathname === '/leave-management' && filterParam !== 'manager_leaves'
                              ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                              : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                          }`}
                        >
                          <CheckSquare className="w-4 h-4 text-amber-500" />
                          <span>Team Leaves ({currentUser?.managed_department || currentUser?.department || 'Dept'})</span>
                        </Link>

                        <Link
                          href="/kra?view=team"
                          onClick={closeMobile}
                          className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                            pathname === '/kra' && viewParam === 'team'
                              ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                              : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                          }`}
                        >
                          <Target className="w-4 h-4 text-amber-500" />
                          <span>Department KRAs</span>
                        </Link>
                      </div>
                    </div>
                  )}

                  {/* SuperAdmin Workspace (Visible to SuperAdmins) */}
                  {Boolean(currentUser?.is_superadmin) && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-purple-500 mb-1.5 px-3 flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5" />
                        <span>SuperAdmin Workspace</span>
                      </div>
                      <div className="space-y-0.5">
                        <Link
                          href="/leave-management?filter=manager_leaves"
                          onClick={closeMobile}
                          className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                            pathname === '/leave-management' && filterParam === 'manager_leaves'
                              ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                              : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                          }`}
                        >
                          <CheckSquare className="w-4 h-4 text-purple-500" />
                          <span>Manager Leaves Approval</span>
                        </Link>

                        <Link
                          href="/kra?view=team"
                          onClick={closeMobile}
                          className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                            pathname === '/kra' && viewParam === 'team' && !currentUser?.is_manager
                              ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                              : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                          }`}
                        >
                          <Target className="w-4 h-4 text-purple-500" />
                          <span>Organization KRAs</span>
                        </Link>
                      </div>
                    </div>
                  )}

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">Communication</div>
                  <Link
                    href="/announcements"
                    onClick={closeMobile}
                    className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                      pathname === '/announcements'
                        ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                        : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Megaphone className="w-4 h-4" />
                    <span>Announcements</span>
                  </Link>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)] mb-1.5 px-3">My Account</div>
                  <Link
                    href="/profile"
                    onClick={closeMobile}
                    className={`flex items-center space-x-3 px-3 py-2 rounded-xl font-medium transition ${
                      pathname === '/profile'
                        ? 'bg-[var(--accent)] text-white font-semibold shadow-sm'
                        : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--text)]'
                    }`}
                  >
                    <User className="w-4 h-4" />
                    <span>Profile</span>
                  </Link>
                </div>
              </>
            )}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-[var(--border)] bg-[var(--surface2)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3 overflow-hidden">
              <div className="w-9 h-9 rounded-full bg-[var(--accent)] text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                {currentUser?.name ? currentUser.name[0].toUpperCase() : 'H'}
              </div>
              <div className="truncate">
                <p className="text-xs font-bold text-[var(--text)] truncate">{currentUser?.name || (isHr ? 'HR Admin' : 'Employee')}</p>
                <p className="text-[11px] text-[var(--text3)] truncate">{currentUser?.designation || (isHr ? 'HR Manager' : 'Team Member')}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              className="p-2 text-[var(--text3)] hover:text-red-500 rounded-lg transition flex-shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
