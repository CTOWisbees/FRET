'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';

export interface DeleteRequest {
  id: number;
  employee_id: number | null;
  employee_name: string;
  emp_id: string;
  requested_by: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by: string;
  created_at: string;
}

interface Props {
  requests: DeleteRequest[];
  isSuper: boolean;
  onDecided: () => void;
}

export default function DeleteRequests({ requests, isSuper, onDecided }: Props) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const pending = requests.filter((r) => r.status === 'pending');
  const decided = requests.filter((r) => r.status !== 'pending');
  if (requests.length === 0) return null;

  const decide = async (r: DeleteRequest, decision: 'approve' | 'reject') => {
    if (decision === 'approve' && !confirm(`Delete ${r.employee_name} for good? Their attendance, leave and KRA records are deleted too.`)) return;
    setBusyId(r.id);
    try {
      await api.post(`/api/delete-requests/${r.id}/decide`, { decision });
    } catch (err: any) {
      alert(err.response?.data?.message || 'Could not save your decision');
    } finally {
      setBusyId(null);
      onDecided();
    }
  };

  const row = (r: DeleteRequest) => (
    <li key={r.id} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 py-3" style={{ borderTop: '1px solid var(--border)' }}>
      <div className="flex-1 min-w-0">
        <div style={{ fontWeight: 600 }}>
          {r.employee_name} <span style={{ color: 'var(--text2)', fontWeight: 400 }}>{r.emp_id}</span>
        </div>
        <div style={{ color: 'var(--text2)', fontSize: '0.82rem', overflowWrap: 'anywhere' }}>
          {r.requested_by} on {r.created_at}: {r.reason}
        </div>
      </div>
      {r.status === 'pending' && isSuper ? (
        <div className="flex gap-2 flex-shrink-0">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === r.id} onClick={() => decide(r, 'reject')}>Reject</button>
          <button type="button" className="btn btn-danger btn-sm" disabled={busyId === r.id} onClick={() => decide(r, 'approve')}>Approve and delete</button>
        </div>
      ) : (
        <span style={{ fontSize: '0.8rem', color: 'var(--text2)' }} className="flex-shrink-0">
          {r.status === 'pending' ? 'Waiting for the super HR' : `${r.status === 'approved' ? 'Deleted' : 'Rejected'} by ${r.decided_by}`}
        </span>
      )}
    </li>
  );

  const history = decided.length > 0 && (
    <details>
      <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'var(--text2)' }}>Past delete decisions ({decided.length})</summary>
      <ul style={{ marginTop: '8px' }}>{decided.map(row)}</ul>
    </details>
  );

  // Nothing waiting: one quiet line, so the history does not push the directory down.
  if (pending.length === 0) {
    return <section style={{ margin: '0 4px 12px' }} aria-label="Delete requests">{history}</section>;
  }

  return (
    <section className="card" style={{ marginBottom: '16px' }} aria-label="Delete requests">
      <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '8px' }}>Delete requests ({pending.length} waiting)</h2>
      <ul>{pending.map(row)}</ul>
      {history}
    </section>
  );
}
