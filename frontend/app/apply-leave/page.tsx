'use client';

import React, { useState, useEffect } from 'react';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import { Calendar, Send, CheckCircle2, AlertCircle, ArrowLeft, Clock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useRefreshOnReturn } from '@/lib/useRefreshOnReturn';

export default function ApplyLeavePage() {
  const [employee, setEmployee] = useState<any>(null);
  const [leaveHistory, setLeaveHistory] = useState<any[]>([]);
  const [leaveType, setLeaveType] = useState('Casual Leave');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();

  const loadData = async () => {
    try {
      const res = await api.get('/apply-leave');
      if (res.data?.leave_history) {
        setLeaveHistory(res.data.leave_history);
      }
      const meRes = await api.get('/api/employee/me');
      if (meRes.data?.authenticated) {
        setEmployee(meRes.data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);
  useRefreshOnReturn(loadData);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);

    try {
      const res = await api.post('/apply-leave', {
        leave_type: leaveType,
        from_date: fromDate,
        to_date: toDate,
        reason: reason
      });

      if (res.data?.success) {
        setMessage({ type: 'success', text: 'Leave application submitted successfully!' });
        setReason('');
        setFromDate('');
        setToDate('');
        await loadData();
      } else {
        setMessage({ type: 'error', text: res.data?.message || 'Failed to submit leave request.' });
      }
    } catch (err: any) {
      console.error(err);
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to submit leave request.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)] font-sans">
      <Sidebar 
        user={employee}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header 
          title="Apply for Leave" 
          onMenuClick={() => setMobileOpen(prev => !prev)}
        />

        <main className="p-4 sm:p-8 flex-1 overflow-y-auto space-y-6 max-w-4xl mx-auto w-full">
          <div>
            <div className="flex items-center space-x-2 mb-1">
              <Link href="/employee-dashboard" className="text-xs font-bold text-[var(--accent)] hover:underline flex items-center gap-1">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Dashboard</span>
              </Link>
            </div>
            <h1 className="text-2xl font-extrabold text-[var(--text)] tracking-tight font-['Plus_Jakarta_Sans']">
              Apply for Time-Off
            </h1>
            <p className="text-[var(--text3)] text-sm mt-0.5">
              {employee?.is_manager 
                ? 'Submit your manager leave application for SuperAdmin review and sanction'
                : `Submit your leave application for ${employee?.department || 'Branch'} Manager review and sanction`}
            </p>
          </div>

          {/* Workflow Routing Info Banner */}
          <div className={`p-4 rounded-2xl border flex items-start gap-3 text-xs ${
            employee?.is_manager
              ? 'bg-purple-500/10 border-purple-500/20 text-purple-700 [[data-theme=dark]_&]:text-purple-300'
              : 'bg-amber-500/10 border-amber-500/20 text-amber-800 [[data-theme=dark]_&]:text-amber-300'
          }`}>
            <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Approval Hierarchy: </span>
              {employee?.is_manager
                ? 'Your application will be routed to the SuperAdmin for executive review and approval.'
                : `Your application will be routed to your Branch / Department Manager (${employee?.department || 'Department'}) for review and approval.`}
            </div>
          </div>

          {message && (
            <div className={`p-4 rounded-xl border flex items-center gap-3 text-sm font-medium ${
              message.type === 'success'
                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                : 'bg-rose-500/10 text-rose-600 border-rose-500/20'
            }`}>
              {message.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text3)] mb-2">
                Leave Type *
              </label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="w-full px-4 py-3 bg-[var(--input-bg)] border border-[var(--border)] rounded-xl text-sm font-medium text-[var(--text)] focus:outline-none focus:border-[var(--primary)] transition"
              >
                <option value="Casual Leave">Casual Leave (General Time-off)</option>
                <option value="Medical Leave">Medical / Sick Leave</option>
                <option value="Unpaid Leave">Unpaid Leave</option>
                <option value="Privilege Leave">Privilege Leave</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text3)] mb-2">
                  From Date *
                </label>
                <input
                  type="date"
                  required
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-4 py-3 bg-[var(--input-bg)] border border-[var(--border)] rounded-xl text-sm font-medium text-[var(--text)] focus:outline-none focus:border-[var(--primary)] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text3)] mb-2">
                  To Date *
                </label>
                <input
                  type="date"
                  required
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-4 py-3 bg-[var(--input-bg)] border border-[var(--border)] rounded-xl text-sm font-medium text-[var(--text)] focus:outline-none focus:border-[var(--primary)] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text3)] mb-2">
                Reason for Leave *
              </label>
              <textarea
                required
                rows={4}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Please describe the reason for your time-off request..."
                className="w-full px-4 py-3 bg-[var(--input-bg)] border border-[var(--border)] rounded-xl text-sm font-medium text-[var(--text)] focus:outline-none focus:border-[var(--primary)] transition resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3.5 bg-[var(--accent)] hover:bg-[var(--accent2)] text-white font-bold rounded-xl shadow-md transition flex items-center justify-center space-x-2 text-sm disabled:opacity-50 active:scale-[0.98]"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting...' : 'Submit Leave Request'}</span>
            </button>
          </form>

          {/* History */}
          {leaveHistory.length > 0 && (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="font-bold text-[var(--text)] text-base font-['Plus_Jakarta_Sans']">
                My Submitted Requests
              </h3>
              <div className="table-wrapper overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--bg)] border-b border-[var(--border)]">
                    <tr>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)]">Type</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)]">From</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)]">To</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)]">Duration</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)]">Applied</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)]">Review & Status</th>
                      <th className="py-3 px-4 text-xs font-bold uppercase text-[var(--text3)] text-right">Sanction Letter</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                    {leaveHistory.map((lr: any) => (
                      <tr key={lr.id} className="hover:bg-[var(--hover)] transition">
                        <td className="py-3 px-4 font-bold text-[var(--text)]">{lr.leave_type}</td>
                        <td className="py-3 px-4 text-xs font-mono text-[var(--text2)]">{lr.from_date}</td>
                        <td className="py-3 px-4 text-xs font-mono text-[var(--text2)]">{lr.to_date}</td>
                        <td className="py-3 px-4 text-xs font-bold text-[var(--text)]">{lr.days} Days</td>
                        <td className="py-3 px-4 text-xs font-mono text-[var(--text3)]">{lr.applied_on}</td>
                        <td className="py-3 px-4 text-xs">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                            lr.status === 'Approved'
                              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                              : lr.status === 'Pending'
                              ? 'bg-amber-500/10 text-amber-600 border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                          }`}>
                            {lr.status}
                          </span>
                          {lr.approved_by && (
                            <div className="text-[10px] text-[var(--text3)] mt-0.5">
                              By {lr.approved_by} {lr.approved_by_role ? `(${lr.approved_by_role})` : ''}
                            </div>
                          )}
                          {lr.status === 'Pending' && (
                            <div className="text-[10px] text-[var(--text3)] mt-0.5">
                              Awaiting {lr.target_approver || 'Branch Manager'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {lr.status === 'Approved' ? (
                            <button
                              onClick={() => window.open(`http://localhost:8000/api/leave/${lr.id}/pdf`, '_blank')}
                              className="px-2.5 py-1 bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              PDF Letter
                            </button>
                          ) : (
                            <span className="text-[11px] text-[var(--text3)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
