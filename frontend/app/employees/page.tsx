'use client';

import React, { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import DeleteRequests, { DeleteRequest } from '@/components/DeleteRequests';
import Link from 'next/link';
import { api, getApiUrl } from '@/lib/api';

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<any[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Selected Employee & Modals
  const [selectedEmp, setSelectedEmp] = useState<any>(null);

  // Delete Modal State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [isSuperHr, setIsSuperHr] = useState(false);
  const [deleteRequests, setDeleteRequests] = useState<DeleteRequest[]>([]);

  // Offer Letter Modal State
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [allRoles, setAllRoles] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState('');
  const [offerType, setOfferType] = useState<'Intern' | 'Trainee' | 'Full-time'>('Intern');
  const [offerRoleTitle, setOfferRoleTitle] = useState('');
  const [offerFullText, setOfferFullText] = useState('');
  const [offerEmailBody, setOfferEmailBody] = useState('');
  const [aiLoadingOffer, setAiLoadingOffer] = useState(false);

  // Experience Letter Modal State
  const [showExpModal, setShowExpModal] = useState(false);
  const [expType, setExpType] = useState<'Intern' | 'Trainee' | 'Full-time'>('Intern');
  const [expEmailBody, setExpEmailBody] = useState('');
  const [expLetterContent, setExpLetterContent] = useState('');
  const [aiLoadingExp, setAiLoadingExp] = useState(false);

  // Direct NDA Dispatch State
  const [sendingNdaId, setSendingNdaId] = useState<number | null>(null);

  // Shared CC Email States
  const [ccJd, setCcJd] = useState(false);
  const [ccGouri, setCcGouri] = useState(false);
  const [ccCto, setCcCto] = useState(false);
  const [extraCcInput, setExtraCcInput] = useState('');

  // Send Confirmation Modal State
  const [showSendConfirmModal, setShowSendConfirmModal] = useState(false);
  const [sendType, setSendType] = useState<'offer' | 'experience'>('offer');

  // Remark Modal State
  const [showRemarkModal, setShowRemarkModal] = useState(false);
  const [remarkText, setRemarkText] = useState('');
  const [remarkRating, setRemarkRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [savingRemark, setSavingRemark] = useState(false);

  // Manager & SuperAdmin Role Assignment Modal State
  const [showManagerModal, setShowManagerModal] = useState(false);
  const [isManagerChecked, setIsManagerChecked] = useState(false);
  const [managedDept, setManagedDept] = useState('');
  const [isSuperadminChecked, setIsSuperadminChecked] = useState(false);
  const [savingManagerRole, setSavingManagerRole] = useState(false);

  // Clone Modal State
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [cloneSourceEmp, setCloneSourceEmp] = useState<any>(null);
  const [cloneTargetType, setCloneTargetType] = useState<'Trainee' | 'Full-time' | 'Intern'>('Trainee');
  const [cloneDesignation, setCloneDesignation] = useState('');
  const [cloneSalary, setCloneSalary] = useState('');
  const [cloning, setCloning] = useState(false);

  // 1. Instantly hydrate cached employees for 0ms initial render
  useEffect(() => {
    try {
      const cached = localStorage.getItem('fret_employees_cache');
      if (cached) {
        const list = JSON.parse(cached);
        setEmployees(list);
        const depts: string[] = Array.from(new Set(list.map((e: any) => e.department).filter(Boolean))) as string[];
        setDepartments(depts);
        setLoading(false);
      }
    } catch (e) {}
  }, []);

  const fetchEmployees = async () => {
    try {
      const [empRes, masterRes] = await Promise.allSettled([
        api.get('/api/employees-list'),
        api.get('/api/master-data')
      ]);

      let list: any[] = [];
      if (empRes.status === 'fulfilled' && empRes.value.data) {
        list = empRes.value.data || [];
        setEmployees(list);
        localStorage.setItem('fret_employees_cache', JSON.stringify(list));
      }

      let masterDepts: string[] = [];
      if (masterRes.status === 'fulfilled' && masterRes.value.data?.departments) {
        masterDepts = masterRes.value.data.departments;
      }

      const empDepts: string[] = list.map((e: any) => e.department).filter(Boolean);
      const combinedDepts: string[] = Array.from(new Set([...masterDepts, ...empDepts])) as string[];
      setDepartments(combinedDepts);
    } catch (e) {
      console.error('Failed to fetch employees/master data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, []);

  // Handle URL query parameters (e.g. ?openExp=12 or ?action=exp&id=12 from Tenure Notifications)
  useEffect(() => {
    if (typeof window !== 'undefined' && employees.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const openExpId = params.get('openExp') || (params.get('action') === 'exp' ? params.get('id') : null);
      if (openExpId) {
        const target = employees.find((e) => String(e.id) === String(openExpId));
        if (target) {
          openExpModal(target);
          // Clean URL without reloading
          const newUrl = window.location.pathname;
          window.history.replaceState({}, '', newUrl);
        }
      }
    }
  }, [employees]);

  // Filter employees
  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch = !search || 
      (emp.name && emp.name.toLowerCase().includes(search.toLowerCase())) || 
      (emp.email && emp.email.toLowerCase().includes(search.toLowerCase())) ||
      (emp.emp_id && emp.emp_id.toLowerCase().includes(search.toLowerCase()));

    const matchesDept = !deptFilter || emp.department === deptFilter;
    const matchesStatus = !statusFilter || emp.status === statusFilter;

    return matchesSearch && matchesDept && matchesStatus;
  });

  const fetchDeleteRequests = async () => {
    try {
      const res = await api.get('/api/delete-requests');
      setIsSuperHr(Boolean(res.data?.is_super));
      setDeleteRequests(res.data?.requests || []);
    } catch (err) {
      console.error('Delete requests error:', err);
    }
  };

  useEffect(() => { fetchDeleteRequests(); }, []);

  // Open Modals
  const openDeleteModal = (emp: any) => {
    setSelectedEmp(emp);
    setConfirmInput('');
    setDeleteReason('');
    setShowDeleteModal(true);
  };

  const doDelete = async () => {
    if (!selectedEmp) return;

    try {
      await api.post(`/employees/${selectedEmp.id}/delete`);
      setEmployees((prev) => prev.filter((e) => e.id !== selectedEmp.id));
      setShowDeleteModal(false);
      alert('Employee deleted successfully');
      fetchEmployees();
      fetchDeleteRequests();
    } catch (err: any) {
      alert(err.response?.data?.message || err.response?.data?.error || 'Delete failed');
    }
  };

  const sendDeleteRequest = async () => {
    if (!selectedEmp) return;
    try {
      await api.post(`/api/employees/${selectedEmp.id}/delete-request`, { reason: deleteReason });
      setShowDeleteModal(false);
      alert('Delete request sent to the super HR');
      fetchDeleteRequests();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Could not send the request');
    }
  };

  const openOfferModal = async (emp: any) => {
    setSelectedEmp(emp);
    setCcJd(false);
    setCcGouri(false);
    setCcCto(false);
    setExtraCcInput('');
    setShowOfferModal(true);

    const initialEmpType = (emp.emp_type === 'Trainee' ? 'Trainee' : (emp.emp_type === 'Full-time' || emp.emp_type === 'Normal' ? 'Full-time' : 'Intern')) as 'Intern' | 'Trainee' | 'Full-time';
    setOfferType(initialEmpType);

    try {
      const res = await api.get('/offer-letter/roles');
      const roleList: string[] = res.data?.roles || [];
      setAllRoles(roleList);

      // Determine initial role from employee draft, offer_role, or designation
      let initialRole = emp.offer_role || '';
      if (!initialRole && emp.designation) {
        const match = roleList.find((r) => r.toLowerCase() === emp.designation.toLowerCase()) ||
                      roleList.find((r) => emp.designation.toLowerCase().includes(r.toLowerCase())) ||
                      '';
        if (match) {
          initialRole = match;
        } else {
          initialRole = '__other__';
        }
      }
      if (!initialRole) {
        initialRole = roleList[0] || '__other__';
      }

      setSelectedRole(initialRole);
      setOfferRoleTitle(emp.designation || (initialRole !== '__other__' ? initialRole : 'Intern'));

      // Fetch draft data for this employee
      const draftRes = await api.get(`/offer-letter/draft?emp_id=${emp.id}&role=${encodeURIComponent(initialRole || '')}&offer_type=${encodeURIComponent(initialEmpType)}`);
      if (draftRes.data) {
        const resolvedRole = (roleList.includes(draftRes.data.role_key) || draftRes.data.role_key === '__other__')
          ? draftRes.data.role_key
          : initialRole;
        setSelectedRole(resolvedRole);
        if (draftRes.data.offer_type) {
          const dt = draftRes.data.offer_type;
          setOfferType(dt === 'Trainee' ? 'Trainee' : (dt === 'Full-time' || dt === 'Normal' ? 'Full-time' : 'Intern'));
        }
        setOfferRoleTitle(draftRes.data.role_title || emp.designation || resolvedRole);
        setOfferFullText(draftRes.data.full_text || draftRes.data.full_letter_text || '');
        setOfferEmailBody(draftRes.data.email_body || draftRes.data.email_body_text || '');
      } else {
        await handleRoleSelect(initialRole, emp, initialEmpType);
      }
    } catch (e) {
      console.error('Failed to fetch offer roles/draft:', e);
    }
  };

  const handleRoleSelect = async (role: string, overrideEmp?: any, overrideType?: string) => {
    setSelectedRole(role);
    if (!role) return;
    const targetEmp = overrideEmp || selectedEmp;
    const currentType = overrideType || offerType;
    try {
      const res = await api.get(`/offer-letter/draft?role=${encodeURIComponent(role)}&emp_id=${targetEmp?.id || ''}&offer_type=${encodeURIComponent(currentType)}`);
      if (res.data) {
        setOfferRoleTitle(res.data.role_title || (role !== '__other__' ? role : (targetEmp?.designation || 'Intern')));
        setOfferFullText(res.data.full_text || res.data.full_letter_text || '');
        setOfferEmailBody(res.data.email_body || res.data.email_body_text || '');
      }
    } catch (e) {
      console.error('Failed to load offer draft:', e);
    }
  };

  const handleOfferTypeChange = async (newType: 'Intern' | 'Trainee' | 'Full-time') => {
    setOfferType(newType);
    if (!selectedEmp) return;

    let updatedTitle = offerRoleTitle;
    const cleanRole = (offerRoleTitle || selectedRole || '')
      .replace(/ Intern/gi, '')
      .replace(/Intern – /gi, '')
      .replace(/ Trainee/gi, '')
      .replace(/Trainee – /gi, '')
      .trim();

    if (newType === 'Trainee') {
      updatedTitle = cleanRole ? `${cleanRole} Trainee` : 'Trainee';
    } else if (newType === 'Full-time') {
      updatedTitle = cleanRole || 'Full-time Employee';
    } else {
      updatedTitle = cleanRole ? `${cleanRole} Intern` : 'Intern';
    }
    setOfferRoleTitle(updatedTitle);

    try {
      const res = await api.get(
        `/offer-letter/draft?role=${encodeURIComponent(selectedRole)}&emp_id=${selectedEmp.id}&offer_type=${encodeURIComponent(newType)}&role_title=${encodeURIComponent(updatedTitle)}`
      );
      if (res.data) {
        setOfferFullText(res.data.full_text || res.data.full_letter_text || '');
        setOfferEmailBody(res.data.email_body || res.data.email_body_text || '');
      }
    } catch (e) {
      console.error('Failed to reload draft for offer type:', e);
    }
  };

  const saveOfferDraft = async () => {
    if (!selectedEmp || !selectedRole) return;
    try {
      await api.post('/offer-letter/draft/save', {
        emp_id: selectedEmp.id,
        role: selectedRole,
        role_title: offerRoleTitle,
        offer_type: offerType,
        full_text: offerFullText,
        email_body: offerEmailBody,
      });
      alert('Draft saved successfully!');
      setEmployees((prev) => prev.map((e) => {
        if (e.id === selectedEmp.id) {
          return {
            ...e,
            emp_type: offerType,
            designation: offerRoleTitle || selectedRole || e.designation,
            offer_role: selectedRole,
            offer_role_title: offerRoleTitle || selectedRole,
          };
        }
        return e;
      }));
      fetchEmployees();
    } catch (e: any) {
      alert(e.response?.data?.message || 'Failed to save draft');
    }
  };

  const handleRoleTitleChange = (val: string) => {
    setOfferRoleTitle(val);
    const lower = val.toLowerCase();
    if (lower.includes('full time') || lower.includes('full-time') || lower.includes('fulltime') || lower.includes('permanent') || lower.includes('executive') || lower.includes('manager') || lower.includes('director') || lower.includes('lead')) {
      if (!lower.includes('intern') && !lower.includes('trainee')) {
        setOfferType('Full-time');
      }
    } else if (lower.includes('trainee')) {
      setOfferType('Trainee');
    } else if (lower.includes('intern')) {
      setOfferType('Intern');
    }
  };

  const handleAiGenerateOffer = async () => {
    if (!selectedEmp) return;
    setAiLoadingOffer(true);
    try {
      const res = await api.post('/api/ai/generate-offer', {
        emp_id: selectedEmp.id,
        role_title: offerRoleTitle || selectedRole || selectedEmp.designation,
        offer_type: offerType,
      });
      if (res.data?.success) {
        if (res.data.full_text) setOfferFullText(res.data.full_text);
        if (res.data.email_body) setOfferEmailBody(res.data.email_body);
        if (res.data.offer_type) {
          const dt = res.data.offer_type;
          setOfferType(dt === 'Trainee' ? 'Trainee' : (dt === 'Full-time' || dt === 'Normal' ? 'Full-time' : 'Intern'));
        }
        alert('✨ Offer letter content & email body generated with Groq AI!');
      } else {
        alert(res.data?.message || 'AI generation failed');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to connect to AI generation service.');
    } finally {
      setAiLoadingOffer(false);
    }
  };

  const handleAiGenerateExp = async () => {
    if (!selectedEmp) return;
    setAiLoadingExp(true);
    try {
      const res = await api.post('/api/ai/generate-experience', {
        emp_id: selectedEmp.id,
        exp_type: expType,
      });
      if (res.data?.success) {
        if (res.data.full_text) setExpLetterContent(res.data.full_text);
        if (res.data.email_body) setExpEmailBody(res.data.email_body);
        alert('✨ Experience certificate content enhanced with Groq AI!');
      } else {
        alert(res.data?.message || 'AI generation failed');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to connect to AI generation service.');
    } finally {
      setAiLoadingExp(false);
    }
  };

  const handleSendNdaDirect = async (emp: any) => {
    if (!emp) return;
    if (!confirm(`Send official WisBees Non-Disclosure Agreement (NDA) to ${emp.name} (${emp.email})?`)) {
      return;
    }
    setSendingNdaId(emp.id);
    try {
      const res = await api.post('/api/nda/resend', {
        emp_id: emp.id,
        cc_emails: 'jd@wisbees.com,gouri.sankar@wisbees.com,cto@wisbees.com',
      });
      if (res.data?.success) {
        alert(res.data.message || `NDA sent successfully to ${emp.email}!`);
        setEmployees((prev) => prev.map((e) => e.id === emp.id ? { ...e, nda_sent: true } : e));
        fetchEmployees();
      } else {
        alert(res.data?.message || 'Failed to send NDA.');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'NDA dispatch failed.');
    } finally {
      setSendingNdaId(null);
    }
  };

  const openCloneModal = (emp: any) => {
    setCloneSourceEmp(emp);
    const currNorm = (emp.emp_type || 'Intern').toLowerCase();
    const nextType: 'Trainee' | 'Full-time' | 'Intern' = currNorm.includes('intern')
      ? 'Trainee'
      : (currNorm.includes('trainee') ? 'Full-time' : 'Full-time');
    setCloneTargetType(nextType);

    const cleanRole = (emp.designation || '')
      .replace(/ Intern/gi, '')
      .replace(/Intern – /gi, '')
      .replace(/ Trainee/gi, '')
      .replace(/Trainee – /gi, '')
      .trim();

    if (nextType === 'Trainee') {
      setCloneDesignation(cleanRole ? `${cleanRole} Trainee` : 'Trainee');
    } else if (nextType === 'Full-time') {
      setCloneDesignation(cleanRole ? `${cleanRole}` : 'Full-time Employee');
    } else {
      setCloneDesignation(cleanRole ? `${cleanRole} Intern` : 'Intern');
    }

    setCloneSalary(emp.salary ? String(emp.salary) : '');
    setShowCloneModal(true);
  };

  const handleCloneTypeChange = (newType: 'Trainee' | 'Full-time' | 'Intern') => {
    setCloneTargetType(newType);
    if (!cloneSourceEmp) return;
    const cleanRole = (cloneSourceEmp.designation || '')
      .replace(/ Intern/gi, '')
      .replace(/Intern – /gi, '')
      .replace(/ Trainee/gi, '')
      .replace(/Trainee – /gi, '')
      .trim();
    if (newType === 'Trainee') {
      setCloneDesignation(cleanRole ? `${cleanRole} Trainee` : 'Trainee');
    } else if (newType === 'Full-time') {
      setCloneDesignation(cleanRole ? `${cleanRole}` : 'Full-time Employee');
    } else {
      setCloneDesignation(cleanRole ? `${cleanRole} Intern` : 'Intern');
    }
  };

  const executeClone = async () => {
    if (!cloneSourceEmp) return;
    setCloning(true);
    try {
      const res = await api.post(`/employees/${cloneSourceEmp.id}/clone`, {
        target_type: cloneTargetType,
        target_designation: cloneDesignation,
        target_salary: cloneSalary ? parseFloat(cloneSalary) : 0,
      });

      if (res.data?.success && res.data.employee) {
        const newEmp = res.data.employee;
        alert(res.data.message || `Cloned ${cloneSourceEmp.name} as ${cloneTargetType}!`);
        setShowCloneModal(false);
        setEmployees((prev) => [newEmp, ...prev]);
        fetchEmployees();
        // Automatically open the Offer Letter modal for the newly cloned employee!
        openOfferModal(newEmp);
      } else {
        alert(res.data?.message || 'Failed to clone employee.');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to clone employee.');
    } finally {
      setCloning(false);
    }
  };

  const previewOffer = () => {
    if (!selectedEmp) return;
    const roleParam = selectedRole ? `&role_key=${encodeURIComponent(selectedRole)}` : '';
    const titleParam = offerRoleTitle ? `&role_title=${encodeURIComponent(offerRoleTitle)}` : '';
    const typeParam = `&offer_type=${encodeURIComponent(offerType)}`;
    window.open(getApiUrl(`/generate-offer-letter?emp_id=${selectedEmp.id}&preview=1${roleParam}${titleParam}${typeParam}`), '_blank');
  };

  const downloadOffer = () => {
    if (!selectedEmp) return;
    const roleParam = selectedRole ? `&role_key=${encodeURIComponent(selectedRole)}` : '';
    const titleParam = offerRoleTitle ? `&role_title=${encodeURIComponent(offerRoleTitle)}` : '';
    const typeParam = `&offer_type=${encodeURIComponent(offerType)}`;
    window.open(getApiUrl(`/generate-offer-letter?emp_id=${selectedEmp.id}${roleParam}${titleParam}${typeParam}`), '_blank');

    setEmployees((prev) => prev.map((e) => {
      if (e.id === selectedEmp.id) {
        return {
          ...e,
          offer_sent: true,
          emp_type: offerType,
          designation: offerRoleTitle || selectedRole || e.designation,
          offer_role: selectedRole,
          offer_role_title: offerRoleTitle || selectedRole,
        };
      }
      return e;
    }));
  };

  const buildExpContent = (emp: any, type: string) => {
    if (!emp) return '';
    const isMale = (emp.gender || '').toLowerCase() === 'male';
    const prefix = isMale ? 'Mr.' : 'Ms.';
    const pPoss = isMale ? 'his' : 'her';
    const pSub = isMale ? 'he' : 'she';
    const pObj = isMale ? 'him' : 'her';
    const pSubCap = isMale ? 'He' : 'She';
    const pPossCap = isMale ? 'His' : 'Her';
    const joinDate = formatDate(emp.joining_date) || '___________';
    const endDate = emp.end_date ? formatDate(emp.end_date) : 'Present';

    let tenurePhrase = `${pPoss} internship`;
    let rolePhrase = `an ${emp.designation || 'Intern'}`;
    if (type === 'Trainee') {
      tenurePhrase = `${pPoss} training period`;
      rolePhrase = `a Trainee (${emp.designation || 'Trainee'})`;
    } else if (type === 'Full-time') {
      tenurePhrase = `${pPoss} employment tenure`;
      rolePhrase = `a ${emp.designation || 'Full-time Employee'}`;
    }

    return `This is to certify that ${prefix} ${emp.name} has successfully completed ${tenurePhrase} with TimeArrow Pvt. Ltd. (WisBees) as ${rolePhrase} from ${joinDate} to ${endDate}.\n\nDuring ${tenurePhrase}, ${pSub} was actively involved in:\n- Developing and integrating features, dashboards, and automated tools\n- Analyzing performance metrics and operational workflows\n- Preparing research summaries, technical documentation, and quality reports\n- Collaborating with cross-functional mentors and delivering high-quality deliverables\n\n${pSubCap} demonstrated strong analytical ability, research discipline, and attention to detail. ${pPossCap} work reflected professionalism, initiative, and commitment.\n\nWe appreciate ${pPoss} contributions and wish ${pObj} success in ${pPoss} future endeavours.`;
  };

  const handleExpTypeChange = (newType: 'Intern' | 'Trainee' | 'Full-time') => {
    setExpType(newType);
    if (selectedEmp) {
      setExpLetterContent(buildExpContent(selectedEmp, newType));
      const label = newType === 'Trainee' ? 'Trainee Experience Certificate' : (newType === 'Full-time' ? 'Service / Experience Certificate' : 'Internship Experience Letter');
      setExpEmailBody(`Please find attached your ${label} from TimeArrow Pvt. Ltd. (WisBees).\n\nShould you have any questions or require any clarification, please feel free to reach out.\n\nWe wish you the very best in your future endeavours.`);
    }
  };

  const openExpModal = (emp: any) => {
    setSelectedEmp(emp);
    setCcJd(false);
    setCcGouri(false);
    setCcCto(false);
    setExtraCcInput('');
    const rawType = emp.emp_type || 'Intern';
    const initialType: 'Intern' | 'Trainee' | 'Full-time' = rawType === 'Trainee' ? 'Trainee' : (rawType === 'Full-time' || rawType === 'Normal' ? 'Full-time' : 'Intern');
    setExpType(initialType);
    setExpLetterContent(buildExpContent(emp, initialType));
    const label = initialType === 'Trainee' ? 'Trainee Experience Certificate' : (initialType === 'Full-time' ? 'Service / Experience Certificate' : 'Internship Experience Letter');
    setExpEmailBody(`Please find attached your ${label} from TimeArrow Pvt. Ltd. (WisBees).\n\nShould you have any questions or require any clarification, please feel free to reach out.\n\nWe wish you the very best in your future endeavours.`);
    setShowExpModal(true);
  };

  const previewExperience = () => {
    if (!selectedEmp) return;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = getApiUrl(`/generate-experience-letter?emp_id=${selectedEmp.id}&preview=1`);
    form.target = '_blank';
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'full_text';
    input.value = expLetterContent;
    form.appendChild(input);
    const expTypeInput = document.createElement('input');
    expTypeInput.type = 'hidden';
    expTypeInput.name = 'exp_type';
    expTypeInput.value = expType;
    form.appendChild(expTypeInput);
    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
  };

  const downloadExperience = () => {
    if (!selectedEmp) return;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = getApiUrl(`/generate-experience-letter?emp_id=${selectedEmp.id}`);
    form.target = '_blank';
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'full_text';
    input.value = expLetterContent;
    form.appendChild(input);
    const expTypeInput = document.createElement('input');
    expTypeInput.type = 'hidden';
    expTypeInput.name = 'exp_type';
    expTypeInput.value = expType;
    form.appendChild(expTypeInput);
    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
  };

  // CC Email List builder
  const buildCcEmails = () => {
    const ccList: string[] = [];
    if (ccJd) ccList.push('jd@wisbees.com');
    if (ccGouri) ccList.push('gouri.sankar@wisbees.com');
    if (ccCto) ccList.push('cto@wisbees.com');
    if (extraCcInput) {
      extraCcInput.split(',').map((e) => e.trim()).filter(Boolean).forEach((e) => ccList.push(e));
    }
    return ccList.join(',');
  };

  // Open Send Confirmation Modal
  const openSendConfirm = (type: 'offer' | 'experience') => {
    setSendType(type);
    setShowSendConfirmModal(true);
  };

  const confirmSendProceed = async () => {
    if (!selectedEmp) return;
    const cc_emails = buildCcEmails();

    try {
      if (sendType === 'offer') {
        const res = await api.post('/offer-letter/send', {
          emp_id: selectedEmp.id,
          role: selectedRole,
          role_title: offerRoleTitle,
          offer_type: offerType,
          full_text: offerFullText,
          email_body: offerEmailBody,
          cc_emails: cc_emails,
          type: 'both',
          include_nda: true,
        });
        if (res.data?.success) {
          alert(res.data.message || `Offer letter and NDA email sent successfully to ${selectedEmp.email}!`);
          setShowOfferModal(false);
          setEmployees((prev) => prev.map((e) => {
            if (e.id === selectedEmp.id) {
              return {
                ...e,
                offer_sent: true,
                nda_sent: true,
                emp_type: offerType,
                designation: offerRoleTitle || selectedRole || e.designation,
                offer_role: selectedRole,
                offer_role_title: offerRoleTitle || selectedRole,
              };
            }
            return e;
          }));
          fetchEmployees();
        } else {
          alert(res.data?.message || 'Failed to send email.');
        }
      } else {
        const res = await api.post('/experience_letter/send', {
          id: selectedEmp.id,
          cc_emails: cc_emails,
          email_body: expEmailBody,
          full_text: expLetterContent,
          exp_type: expType,
        });
        if (res.data?.success) {
          alert(res.data.message || `Experience letter email sent successfully to ${selectedEmp.email}!`);
          setShowExpModal(false);
          fetchEmployees();
        } else {
          alert(res.data?.message || 'Failed to send email.');
        }
      }
    } catch (e: any) {
      alert(e.response?.data?.message || 'Email dispatch failed. Please check email configuration.');
      if (sendType === 'offer') setShowOfferModal(false);
      else setShowExpModal(false);
    } finally {
      setShowSendConfirmModal(false);
      fetchEmployees();
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (e) {
      return dateStr;
    }
  };

  const openRemarkModal = (emp: any) => {
    setSelectedEmp(emp);
    setRemarkText(emp.remarks || '');
    setRemarkRating(emp.rating || 0);
    setHoverRating(0);
    setShowRemarkModal(true);
  };

  const setRemarkPreset = (preset: string) => {
    setRemarkText((prev) => (prev.trim() ? `${prev.trim()}; ${preset}` : preset));
  };

  const saveRemark = async () => {
    if (!selectedEmp) return;
    setSavingRemark(true);
    try {
      const res = await api.post(`/api/employee/${selectedEmp.id}/remark`, {
        remarks: remarkText.trim(),
        rating: remarkRating,
      });
      if (res.data?.success) {
        setEmployees((prev) =>
          prev.map((e) =>
            e.id === selectedEmp.id
              ? { ...e, remarks: remarkText.trim(), rating: remarkRating }
              : e
          )
        );
        setShowRemarkModal(false);
      } else {
        alert(res.data?.message || 'Failed to save remark');
      }
    } catch (e: any) {
      alert(e.response?.data?.message || 'Failed to save remark');
    } finally {
      setSavingRemark(false);
    }
  };

  const openManagerModal = (emp: any) => {
    setSelectedEmp(emp);
    setIsManagerChecked(Boolean(emp.is_manager));
    setIsSuperadminChecked(Boolean(emp.is_superadmin));
    setManagedDept(emp.managed_department || emp.department || (departments.length > 0 ? departments[0] : 'IT'));
    setShowManagerModal(true);
  };

  const saveManagerRole = async () => {
    if (!selectedEmp) return;
    setSavingManagerRole(true);
    try {
      const res = await api.post('/api/daily-tracker/assign-manager', {
        employee_id: selectedEmp.id,
        is_manager: isManagerChecked,
        managed_department: isManagerChecked ? managedDept : '',
        is_superadmin: isSuperadminChecked,
      });
      if (res.data?.success) {
        alert(res.data.message || 'Access roles updated successfully!');
        setEmployees((prev) =>
          prev.map((e) =>
            e.id === selectedEmp.id
              ? { 
                  ...e, 
                  is_manager: isManagerChecked, 
                  managed_department: isManagerChecked ? managedDept : '',
                  is_superadmin: isSuperadminChecked 
                }
              : e
          )
        );
        setShowManagerModal(false);
      } else {
        alert(res.data?.message || 'Failed to update access roles');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update access roles');
    } finally {
      setSavingManagerRole(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

      <div className="flex-1 flex flex-col min-w-0">
        <Header title="Employees" onMenuClick={() => setMobileOpen(true)} />

        <main className="p-4 sm:p-6 lg:p-8 flex-1 overflow-y-auto space-y-6 w-full max-w-full">
          {/* Page Header */}
          <div className="page-header">
            <div>
              <div className="page-title">Employee Directory</div>
              <div className="page-subtitle">
                {filteredEmployees.length} employee{filteredEmployees.length !== 1 ? 's' : ''}
              </div>
            </div>
            <Link href="/employees/add" className="btn btn-primary">
              <i className="fas fa-plus"></i> Add Employee
            </Link>
          </div>

          {/* Filters Card */}
          <div className="card" style={{ marginBottom: '20px', padding: '16px 20px' }}>
            <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-end">
              <div className="flex-1 min-w-[240px]">
                <label className="form-label">Search</label>
                <div style={{ position: 'relative' }}>
                  <i 
                    className="fas fa-search" 
                    style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', fontSize: '0.85rem' }}
                  ></i>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="form-control"
                    placeholder="Name, email or ID…"
                    style={{ paddingLeft: '34px', width: '100%' }}
                  />
                </div>
              </div>

              <div className="w-full sm:w-48 flex-shrink-0">
                <label className="form-label">Department</label>
                <select 
                  value={deptFilter} 
                  onChange={(e) => setDeptFilter(e.target.value)} 
                  className="form-control"
                  style={{ width: '100%' }}
                >
                  <option value="">All Departments</option>
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              <div className="w-full sm:w-36 flex-shrink-0">
                <label className="form-label">Status</label>
                <select 
                  value={statusFilter} 
                  onChange={(e) => setStatusFilter(e.target.value)} 
                  className="form-control"
                  style={{ width: '100%' }}
                >
                  <option value="">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button 
                  type="button" 
                  onClick={fetchEmployees} 
                  className="btn btn-primary" 
                  style={{ height: '42px', padding: '0 16px' }}
                >
                  <i className="fas fa-filter"></i> Filter
                </button>

                {(search || deptFilter || statusFilter) && (
                  <button
                    type="button"
                    onClick={() => { setSearch(''); setDeptFilter(''); setStatusFilter(''); }}
                    className="btn btn-secondary"
                    style={{ height: '42px', padding: '0 14px' }}
                  >
                    <i className="fas fa-times"></i> Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <DeleteRequests
            requests={deleteRequests}
            isSuper={isSuperHr}
            onDecided={() => { fetchDeleteRequests(); fetchEmployees(); }}
          />

          {/* Table Card */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {filteredEmployees.length > 0 ? (
              <div className="table-wrapper">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th style={{ padding: '10px 12px' }}>Employee</th>
                      <th style={{ padding: '10px 10px' }}>ID</th>
                      <th style={{ padding: '10px 10px' }}>Department</th>
                      <th style={{ padding: '10px 10px' }}>Designation</th>
                      <th style={{ padding: '10px 10px' }}>Joining Date</th>
                      <th style={{ padding: '10px 10px' }}>Salary</th>
                      <th style={{ padding: '10px 10px' }}>Status</th>
                      <th style={{ padding: '10px 10px' }}>Remarks</th>
                      <th style={{ padding: '10px 10px' }}>Documents</th>
                      <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.map((emp, index) => {
                      const hue = (index * 47 + 200) % 360;
                      const avatarBg = `linear-gradient(135deg, hsl(${hue}, 60%, 60%), hsl(${(hue + 40) % 360}, 70%, 50%))`;

                      return (
                        <tr 
                          key={emp.id} 
                          style={{ animation: 'slideUp 0.3s ease both', animationDelay: `${(index + 1) * 0.03}s` }}
                        >
                          <td style={{ padding: '8px 12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: avatarBg, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: '0.75rem', flexShrink: 0, color: '#fff' }}>
                                {emp.name ? emp.name[0].toUpperCase() : 'E'}
                              </div>
                              <div style={{ minWidth: 0, maxWidth: '160px' }}>
                                <div style={{ fontWeight: 600, fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={emp.name}>{emp.name}</div>
                                <div style={{ fontSize: '0.68rem', color: 'var(--text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={emp.email}>{emp.email || '—'}</div>
                                <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap', marginTop: '2px' }}>
                                  <span 
                                    className={`badge-pill ${emp.emp_type === 'Intern' ? 'badge-sent' : 'badge-active'}`}
                                    style={{ fontSize: '0.58rem', padding: '1px 5px' }}
                                  >
                                    {emp.emp_type || 'Normal'}
                                  </span>
                                  {emp.is_manager ? (
                                    <span 
                                      className="badge-pill"
                                      style={{ 
                                        fontSize: '0.58rem', 
                                        padding: '1px 5px',
                                        background: 'rgba(245, 158, 11, 0.15)',
                                        color: '#f59e0b',
                                        border: '1px solid rgba(245, 158, 11, 0.3)',
                                        fontWeight: 700
                                      }}
                                      title={`Department Manager for ${emp.managed_department || emp.department || 'Domain'}`}
                                    >
                                      👑 Manager
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <code style={{ background: 'var(--bg3)', padding: '2px 5px', borderRadius: '5px', fontSize: '0.7rem', color: 'var(--accent)', fontWeight: 600 }}>
                              {emp.emp_id}
                            </code>
                          </td>
                          <td style={{ padding: '8px 10px', fontSize: '0.78rem' }}>{emp.department || '—'}</td>
                          <td style={{ padding: '8px 10px', fontSize: '0.78rem' }}>{emp.designation || '—'}</td>
                          <td style={{ padding: '8px 10px', fontSize: '0.76rem' }}>{formatDate(emp.joining_date)}</td>
                          <td style={{ padding: '8px 10px', fontWeight: 600, fontSize: '0.78rem' }}>
                            ₹{emp.salary ? Number(emp.salary).toLocaleString('en-IN') : '0'}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <span className={`badge-pill ${emp.status === 'Active' ? 'badge-active' : 'badge-inactive'}`} style={{ fontSize: '0.68rem', padding: '3px 8px' }}>
                              <i className="fas fa-circle" style={{ fontSize: '0.4rem' }}></i> {emp.status || 'Active'}
                            </span>
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            {emp.remarks || (emp.rating && emp.rating > 0) ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                {emp.rating > 0 ? (
                                  <div 
                                    style={{ display: 'flex', alignItems: 'center', gap: '3px', cursor: 'pointer' }}
                                    onClick={() => openRemarkModal(emp)}
                                    title={`Rating: ${emp.rating} / 5`}
                                  >
                                    {[1, 2, 3, 4, 5].map((star) => (
                                      <i
                                        key={star}
                                        className={star <= emp.rating ? 'fas fa-star' : 'far fa-star'}
                                        style={{ fontSize: '0.68rem', color: star <= emp.rating ? '#f59e0b' : 'var(--text3)', opacity: star <= emp.rating ? 1 : 0.4 }}
                                      />
                                    ))}
                                    <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#f59e0b', marginLeft: '2px' }}>
                                      {emp.rating}★
                                    </span>
                                  </div>
                                ) : null}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  {emp.remarks ? (
                                    <span
                                      className="badge-pill"
                                      style={{
                                        maxWidth: '125px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        fontSize: '0.7rem',
                                        background: 'rgba(99, 102, 241, 0.12)',
                                        color: 'var(--accent)',
                                        border: '1px solid rgba(99, 102, 241, 0.3)',
                                        cursor: 'pointer',
                                        padding: '2px 6px',
                                      }}
                                      onClick={() => openRemarkModal(emp)}
                                      title={emp.remarks}
                                    >
                                      <i className="fas fa-comment-dots"></i> {emp.remarks}
                                    </span>
                                  ) : (
                                    <span
                                      style={{ fontSize: '0.68rem', color: 'var(--text3)', cursor: 'pointer' }}
                                      onClick={() => openRemarkModal(emp)}
                                    >
                                      + Note
                                    </span>
                                  )}
                                  <button
                                    className="btn btn-secondary btn-sm"
                                    style={{ padding: '2px 5px', height: '22px', fontSize: '0.65rem' }}
                                    onClick={() => openRemarkModal(emp)}
                                    title="Edit remark & rating"
                                  >
                                    <i className="fas fa-pencil-alt"></i>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                className="btn btn-secondary btn-sm"
                                style={{ padding: '2px 6px', height: '22px', fontSize: '0.68rem', opacity: 0.7 }}
                                onClick={() => openRemarkModal(emp)}
                                title="Add remark & star rating"
                              >
                                <i className="fas fa-plus"></i> Add
                              </button>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap' }}>
                              {emp.offer_sent ? (
                                <span className="badge-pill badge-sent" style={{ fontSize: '0.62rem', padding: '2px 5px' }}>
                                  <i className="fas fa-check"></i> Offer
                                </span>
                              ) : null}
                              {emp.nda_sent ? (
                                <span className="badge-pill badge-sent" style={{ fontSize: '0.62rem', padding: '2px 5px' }}>
                                  <i className="fas fa-check"></i> NDA
                                </span>
                              ) : null}
                              {!emp.offer_sent && !emp.nda_sent ? (
                                <span className="badge-pill badge-pending" style={{ fontSize: '0.62rem', padding: '2px 5px' }}>
                                  Pending
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: '4px', justifyContent: 'flex-end', alignItems: 'center' }}>
                              <button 
                                className="btn btn-warning btn-sm"
                                style={{ 
                                  padding: '4px 7px', 
                                  fontSize: '0.72rem',
                                  background: emp.is_manager ? 'linear-gradient(135deg, #f59e0b, #d97706)' : undefined,
                                  color: emp.is_manager ? '#fff' : undefined,
                                  borderColor: emp.is_manager ? '#d97706' : undefined
                                }}
                                onClick={() => openManagerModal(emp)}
                                title={emp.is_manager ? `Manager of ${emp.managed_department || emp.department} (Click to edit)` : 'Assign as Department Manager'}
                              >
                                👑
                              </button>
                              {!emp.nda_sent && (
                                <button
                                  className="btn btn-sm"
                                  style={{
                                    padding: '4px 7px',
                                    fontSize: '0.72rem',
                                    background: 'linear-gradient(135deg, #0284c7, #0369a1)',
                                    color: '#fff',
                                    border: 'none',
                                    fontWeight: 600
                                  }}
                                  onClick={() => handleSendNdaDirect(emp)}
                                  title="Send official WisBees Non-Disclosure Agreement (NDA) to this employee"
                                  disabled={sendingNdaId === emp.id}
                                >
                                  {sendingNdaId === emp.id ? (
                                    <i className="fas fa-spinner fa-spin"></i>
                                  ) : (
                                    <i className="fas fa-shield-alt"></i>
                                  )}{' '}
                                  NDA
                                </button>
                              )}
                              <button 
                                className="btn btn-success btn-sm"
                                style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                                onClick={() => openOfferModal(emp)}
                                title="Offer Letter"
                              >
                                <i className="fas fa-file-contract"></i> Offer
                              </button>
                              <button 
                                className="btn btn-sm"
                                style={{
                                  padding: '4px 7px',
                                  fontSize: '0.72rem',
                                  background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
                                  color: '#fff',
                                  border: 'none',
                                  fontWeight: 600
                                }}
                                onClick={() => openCloneModal(emp)}
                                title="Clone / Transition to Trainee or Full-time"
                              >
                                <i className="fas fa-clone"></i> Clone
                              </button>
                              <Link 
                                href={`/employees/${emp.id}/edit`} 
                                className="btn btn-secondary btn-sm" 
                                style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                                title="Edit"
                              >
                                <i className="fas fa-pen"></i>
                              </Link>
                              <button 
                                className="btn btn-danger btn-sm"
                                style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                                onClick={() => openDeleteModal(emp)}
                                title="Delete"
                              >
                                <i className="fas fa-trash"></i>
                              </button>
                              <button 
                                className="btn btn-sm btn-primary"
                                style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                                onClick={() => openExpModal(emp)}
                                title="Experience Letter"
                              >
                                <i className="fas fa-file-signature"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">
                <i className="fas fa-users-slash"></i>
                <div style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '8px' }}>No employees found</div>
                <div style={{ fontSize: '0.85rem', marginBottom: '20px' }}>
                  {search || deptFilter || statusFilter ? 'Try adjusting your filters' : 'Get started by adding your first employee'}
                </div>
                <Link href="/employees/add" className="btn btn-primary">
                  <i className="fas fa-plus"></i> Add Employee
                </Link>
              </div>
            )}
          </div>

          {/* Clone & Transition Modal */}
          <div className={`modal-backdrop ${showCloneModal ? 'open' : ''}`} id="cloneModal">
            <div className="modal" style={{ maxWidth: '520px', width: '95%' }}>
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="fas fa-clone text-accent"></i> 
                Clone & Transition Employee
              </div>
              <p style={{ color: 'var(--text2)', fontSize: '0.85rem', marginBottom: '14px' }}>
                Create a duplicate employee profile for <strong>{cloneSourceEmp?.name}</strong> to transition or promote them to a new role (e.g. Intern &rarr; Trainee &rarr; Full-time).
              </p>

              <div style={{
                background: 'var(--bg2)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '10px 14px',
                marginBottom: '14px',
                fontSize: '0.82rem'
              }}>
                <div><strong>Current Role:</strong> {cloneSourceEmp?.designation || '—'}</div>
                <div><strong>Current Type:</strong> {cloneSourceEmp?.emp_type || 'Intern'} <span style={{ color: 'var(--text3)' }}>({cloneSourceEmp?.emp_id})</span></div>
              </div>

              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Target Appointment Type</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                  {(['Trainee', 'Full-time', 'Intern'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleCloneTypeChange(t)}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: cloneTargetType === t ? '2px solid var(--accent)' : '1px solid var(--border)',
                        background: cloneTargetType === t ? 'rgba(99, 102, 241, 0.15)' : 'var(--bg2)',
                        color: cloneTargetType === t ? 'var(--accent)' : 'var(--text)',
                        fontWeight: cloneTargetType === t ? 700 : 500,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        fontSize: '0.82rem',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <i className={`fas ${t === 'Intern' ? 'fa-graduation-cap' : t === 'Trainee' ? 'fa-user-clock' : 'fa-user-check'}`}></i>
                      <span>{t === 'Full-time' ? 'Full-Time' : t}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>New Role Designation</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Management Trainee or Management Full Time"
                  value={cloneDesignation}
                  onChange={(e) => setCloneDesignation(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  {cloneTargetType === 'Full-time' ? 'Annual CTC / Salary (₹)' : 'Monthly Stipend / Salary (₹)'}
                </label>
                <input
                  type="number"
                  className="form-control"
                  placeholder="e.g. 25000 or 600000"
                  value={cloneSalary}
                  onChange={(e) => setCloneSalary(e.target.value)}
                />
              </div>

              <div className="modal-actions">
                <button 
                  className="btn btn-secondary" 
                  type="button"
                  onClick={() => setShowCloneModal(false)}
                  disabled={cloning}
                >
                  Cancel
                </button>
                <button 
                  className="btn btn-primary" 
                  type="button"
                  onClick={executeClone}
                  disabled={cloning}
                  style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}
                >
                  {cloning ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-clone"></i>}
                  {cloning ? 'Cloning...' : '✨ Clone & Prepare Offer'}
                </button>
              </div>
            </div>
          </div>

          {/* Delete Modal: the super HR deletes, other HR admins send a request */}
          <div className={`modal-backdrop ${showDeleteModal ? 'open' : ''}`} id="deleteModal">
            <div className="modal">
              <div className="modal-title">
                <i className="fas fa-triangle-exclamation" style={{ color: 'var(--red)' }}></i> 
                {isSuperHr ? 'Delete Employee' : 'Request deletion'}
              </div>
              <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '16px' }}>
                {isSuperHr ? (
                  <>This action cannot be undone. Type <strong>CONFIRM</strong> to delete{' '}
                    <strong id="deleteEmpName">{selectedEmp?.name}</strong>.</>
                ) : (
                  <>Only the super HR can delete records. Say why <strong>{selectedEmp?.name}</strong> should be deleted.</>
                )}
              </p>
              {isSuperHr ? (
                <input 
                  type="text" 
                  id="confirmInput" 
                  className="form-control" 
                  placeholder="Type CONFIRM"
                  aria-label="Type CONFIRM to delete"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                />
              ) : (
                <textarea
                  className="form-control"
                  rows={3}
                  maxLength={500}
                  placeholder="Reason, for example: added twice by mistake"
                  aria-label="Reason for deletion"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                />
              )}
              <div className="modal-actions">
                <button 
                  className="btn btn-secondary" 
                  onClick={() => setShowDeleteModal(false)}
                >
                  Cancel
                </button>
                {isSuperHr ? (
                  <button 
                    className="btn btn-danger" 
                    id="confirmDeleteBtn" 
                    disabled={confirmInput.trim().toUpperCase() !== 'CONFIRM'} 
                    onClick={doDelete}
                  >
                    Delete
                  </button>
                ) : (
                  <button className="btn btn-danger" disabled={!deleteReason.trim()} onClick={sendDeleteRequest}>
                    Send request
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Offer Letter Modal */}
          <div className={`modal-backdrop ${showOfferModal ? 'open' : ''}`} id="offerModal" style={{ zIndex: 210 }}>
            <div className="modal" style={{ maxWidth: '680px', width: '95%' }}>
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="fas fa-file-contract text-accent"></i> 
                  <span>Generate Offer Letter</span>
                </div>
                {selectedEmp?.offer_sent && (
                  <span className="badge-pill badge-sent" style={{ fontSize: '0.72rem', padding: '3px 8px' }}>
                    <i className="fas fa-check-circle"></i> Offer Letter Issued
                  </span>
                )}
              </div>

              {selectedEmp && (
                <div style={{ 
                  background: 'var(--bg2)', 
                  border: '1px solid var(--border)', 
                  borderRadius: '8px', 
                  padding: '10px 14px', 
                  marginBottom: '14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  fontSize: '0.84rem'
                }}>
                  <div>
                    <span style={{ fontWeight: 700, color: 'var(--text)' }}>{selectedEmp.name}</span>
                    <span style={{ color: 'var(--text3)', marginLeft: '8px' }}>({selectedEmp.emp_id})</span>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>{selectedEmp.email || 'No email provided'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text3)', textTransform: 'uppercase', fontWeight: 600 }}>Assigned Role</div>
                    <div style={{ fontWeight: 600, color: 'var(--accent)', fontSize: '0.82rem' }}>
                      {offerRoleTitle || selectedRole || selectedEmp.designation || 'Pending Selection'}
                    </div>
                  </div>
                </div>
              )}

              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <i className="fas fa-briefcase text-accent"></i> Appointment / Offer Type
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                  {(['Intern', 'Trainee', 'Full-time'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleOfferTypeChange(t)}
                      style={{
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: offerType === t ? '2px solid var(--accent)' : '1px solid var(--border)',
                        background: offerType === t ? 'rgba(99, 102, 241, 0.15)' : 'var(--bg2)',
                        color: offerType === t ? 'var(--accent)' : 'var(--text)',
                        fontWeight: offerType === t ? 700 : 500,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        fontSize: '0.86rem',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <i className={`fas ${t === 'Intern' ? 'fa-graduation-cap' : t === 'Trainee' ? 'fa-user-clock' : 'fa-user-check'}`}></i>
                      <span>{t === 'Full-time' ? 'Full-Time' : t}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Select Role</label>
                <select 
                  className="form-control" 
                  id="offerRoleSelect" 
                  value={selectedRole}
                  onChange={(e) => handleRoleSelect(e.target.value)}
                >
                  <option value="">— Select role —</option>
                  {allRoles.map((rk) => (
                    <option key={rk} value={rk}>{rk}</option>
                  ))}
                  {selectedRole && !allRoles.includes(selectedRole) && selectedRole !== '__other__' && (
                    <option value={selectedRole}>{selectedRole}</option>
                  )}
                  <option value="__other__">Other / Custom Role</option>
                </select>
              </div>

              {selectedRole ? (
                <div id="offerPreviewArea" style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text3)', marginBottom: '10px' }}>
                    Edit before sending — Save persists your edits; Download/Send use whatever is currently in these fields.
                  </div>

                  <div className="form-group">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
                      <label className="form-label" style={{ marginBottom: 0, fontWeight: 600 }}>
                        Role Title (appears in the letter)
                      </label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={handleAiGenerateOffer}
                          disabled={aiLoadingOffer}
                          style={{
                            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            cursor: 'pointer'
                          }}
                          title="Generate custom letter content and email body tailored to this role using Groq AI"
                        >
                          {aiLoadingOffer ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-wand-magic-sparkles"></i>}
                          {aiLoadingOffer ? 'Groq AI Generating...' : '✨ AI Auto-Generate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOfferTypeChange(offerType)}
                          style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                          title="Reload standard template for this appointment type"
                        >
                          <i className="fas fa-rotate"></i> Template
                        </button>
                      </div>
                    </div>
                    <input 
                      type="text" 
                      id="offerRoleTitle" 
                      className="form-control" 
                      placeholder="e.g. Custom role title (e.g. Management Full Time)"
                      value={offerRoleTitle}
                      onChange={(e) => handleRoleTitleChange(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Offer Letter Content{' '}
                      <small style={{ color: 'var(--text3)', fontWeight: 400 }}>
                        (the full letter body — edit freely; lines starting with "-" become bullet points)
                      </small>
                    </label>
                    <textarea 
                      id="offerFullText" 
                      className="form-control" 
                      rows={12}
                      style={{ fontSize: '0.82rem', lineHeight: 1.6, resize: 'vertical' }}
                      value={offerFullText}
                      onChange={(e) => setOfferFullText(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Email Body{' '}
                      <small style={{ color: 'var(--text3)', fontWeight: 400 }}>
                        (paragraphs separated by a blank line)
                      </small>
                    </label>
                    <textarea 
                      id="offerEmailBody" 
                      className="form-control" 
                      rows={5}
                      style={{ fontSize: '0.82rem', lineHeight: 1.6, resize: 'vertical' }}
                      value={offerEmailBody}
                      onChange={(e) => setOfferEmailBody(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}>
                    <button 
                      className="btn btn-secondary" 
                      type="button" 
                      onClick={saveOfferDraft} 
                      id="saveOfferBtn"
                    >
                      <i className="fas fa-save"></i> Save
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="form-group" style={{ marginTop: '16px', marginBottom: '20px', textAlign: 'left' }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  <i className="fas fa-copy text-accent"></i> CC Email Addresses (Optional)
                </label>
                <div id="offer_cc_group" style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 400, fontSize: '0.85rem' }}>
                    <input 
                      type="checkbox" 
                      checked={ccJd} 
                      onChange={(e) => setCcJd(e.target.checked)} 
                    /> jd@wisbees.com
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 400, fontSize: '0.85rem' }}>
                    <input 
                      type="checkbox" 
                      checked={ccGouri} 
                      onChange={(e) => setCcGouri(e.target.checked)} 
                    /> gouri.sankar@wisbees.com
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 400, fontSize: '0.85rem' }}>
                    <input 
                      type="checkbox" 
                      checked={ccCto} 
                      onChange={(e) => setCcCto(e.target.checked)} 
                    /> cto@wisbees.com
                  </label>
                </div>
                <input
                  type="text"
                  id="email_cc_input"
                  className="form-control"
                  placeholder="Add other emails, separated by a comma ( , )"
                  style={{ width: '100%', padding: '10px', borderRadius: '6px', boxSizing: 'border-box' }}
                  value={extraCcInput}
                  onChange={(e) => setExtraCcInput(e.target.value)}
                />
                <small style={{ color: 'var(--text3)', display: 'block', marginTop: '4px', fontSize: '0.78rem' }}>
                  Tick the addresses above, and/or type any extra ones here
                </small>
              </div>

              <div style={{
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '8px',
                padding: '10px 14px',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                fontSize: '0.82rem',
                color: 'var(--text)'
              }}>
                <i className="fas fa-file-shield" style={{ color: 'var(--green, #10b981)', fontSize: '1.1rem' }}></i>
                <div>
                  <strong>Mandatory Dual Attachments:</strong> When sending, both the <strong>{offerType} Offer Letter PDF</strong> and the official <strong>Non-Disclosure Agreement (NDA) PDF</strong> are automatically attached and delivered together.
                </div>
              </div>

              <div className="modal-actions">
                <button 
                  className="btn btn-secondary" 
                  onClick={() => setShowOfferModal(false)}
                >
                  Cancel
                </button>
                <button 
                  type="button"
                  className="btn btn-secondary"
                  style={{ border: '1px solid var(--accent)', color: 'var(--accent)' }}
                  onClick={previewOffer}
                  title="Preview Offer Letter in browser"
                >
                  <i className="fas fa-eye"></i> Preview Letter
                </button>
                <button className="btn btn-primary" onClick={downloadOffer} id="downloadBtn">
                  <i className="fas fa-download"></i> Download PDF
                </button>
                <button 
                  className="btn btn-success" 
                  onClick={() => openSendConfirm('offer')} 
                  id="sendOfferBtn"
                >
                  <i className="fas fa-paper-plane"></i> Send Email
                </button>
              </div>
            </div>
          </div>

          {/* Experience Letter Modal */}
          <div className={`exp-modal ${showExpModal ? 'show' : ''}`} id="experienceModal">
            <div className="exp-modal-box">
              <div className="exp-modal-header">
                <h3>Experience Letter</h3>
                <span className="exp-close" onClick={() => setShowExpModal(false)}>
                  &times;
                </span>
              </div>

              <div className="exp-modal-body">
                <p><b>Name:</b> <span id="expName">{selectedEmp?.name}</span></p>
                <p><b>Designation:</b> <span id="expDesignation">{selectedEmp?.designation || '—'}</span></p>
                <p><b>Department:</b> <span id="expDepartment">{selectedEmp?.department || '—'}</span></p>
                <p><b>Type:</b> <span id="expType">{selectedEmp?.emp_type || 'Normal'}</span></p>
                <p><b>Joining:</b> <span id="expJoining">{formatDate(selectedEmp?.joining_date)}</span></p>
                <p><b>End:</b> <span id="expEnd">{selectedEmp?.end_date ? formatDate(selectedEmp.end_date) : 'Present'}</span></p>

                <div className="form-group" style={{ marginTop: '14px', marginBottom: '14px', textAlign: 'left' }}>
                  <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <i className="fas fa-certificate text-accent"></i> Certificate Tenure Type
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                    {(['Intern', 'Trainee', 'Full-time'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleExpTypeChange(t)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: '8px',
                          border: expType === t ? '2px solid var(--accent)' : '1px solid var(--border)',
                          background: expType === t ? 'rgba(99, 102, 241, 0.15)' : 'var(--bg2)',
                          color: expType === t ? 'var(--accent)' : 'var(--text)',
                          fontWeight: expType === t ? 700 : 500,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          fontSize: '0.82rem',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <i className={`fas ${t === 'Intern' ? 'fa-graduation-cap' : t === 'Trainee' ? 'fa-user-clock' : 'fa-user-check'}`}></i>
                        <span>{t === 'Full-time' ? 'Full-Time' : t}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-group" style={{ marginTop: '16px', textAlign: 'left' }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                    <i className="fas fa-copy text-accent"></i> CC Email Addresses (Optional)
                  </label>
                  <div id="exp_cc_group" style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 400, fontSize: '0.85rem' }}>
                      <input 
                        type="checkbox" 
                        checked={ccJd} 
                        onChange={(e) => setCcJd(e.target.checked)} 
                      /> jd@wisbees.com
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 400, fontSize: '0.85rem' }}>
                      <input 
                        type="checkbox" 
                        checked={ccGouri} 
                        onChange={(e) => setCcGouri(e.target.checked)} 
                      /> gouri.sankar@wisbees.com
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 400, fontSize: '0.85rem' }}>
                      <input 
                        type="checkbox" 
                        checked={ccCto} 
                        onChange={(e) => setCcCto(e.target.checked)} 
                      /> cto@wisbees.com
                    </label>
                  </div>
                  <input
                    type="text"
                    id="exp_email_cc_input"
                    className="form-control"
                    placeholder="Add other emails, separated by a comma ( , )"
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', boxSizing: 'border-box' }}
                    value={extraCcInput}
                    onChange={(e) => setExtraCcInput(e.target.value)}
                  />
                  <small style={{ color: 'var(--text3)', display: 'block', marginTop: '4px', fontSize: '0.78rem' }}>
                    Tick the addresses above, and/or type any extra ones here
                  </small>
                </div>

                <div className="form-group" style={{ marginTop: '14px', textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: 0, display: 'block' }}>
                      <i className="fas fa-file-alt text-accent"></i> Experience Letter Content
                      <small style={{ color: 'var(--text3)', fontWeight: 400 }}> (certificate body — edit freely; lines starting with "-" become bullets)</small>
                    </label>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleAiGenerateExp}
                      disabled={aiLoadingExp}
                      style={{
                        background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                        color: '#fff',
                        border: 'none',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        cursor: 'pointer'
                      }}
                      title="Enhance experience certificate text using Groq AI"
                    >
                      {aiLoadingExp ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-wand-magic-sparkles"></i>}
                      {aiLoadingExp ? 'Groq AI Enhancing...' : '✨ AI Enhance Certificate'}
                    </button>
                  </div>
                  <textarea
                    id="expLetterContent"
                    className="form-control"
                    rows={8}
                    style={{ width: '100%', fontSize: '0.83rem', lineHeight: 1.5, resize: 'vertical', padding: '8px', borderRadius: '6px', boxSizing: 'border-box' }}
                    value={expLetterContent}
                    onChange={(e) => setExpLetterContent(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginTop: '14px', textAlign: 'left' }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                    <i className="fas fa-envelope-open-text text-accent"></i> Email Body
                    <small style={{ color: 'var(--text3)', fontWeight: 400 }}> (edit freely before sending)</small>
                  </label>
                  <textarea
                    id="expEmailBody"
                    className="form-control"
                    rows={4}
                    style={{ width: '100%', fontSize: '0.83rem', lineHeight: 1.5, resize: 'vertical', padding: '8px', borderRadius: '6px', boxSizing: 'border-box' }}
                    value={expEmailBody}
                    onChange={(e) => setExpEmailBody(e.target.value)}
                  />
                </div>
              </div>

              <div className="exp-modal-footer">
                <button 
                  className="btn btn-secondary"
                  onClick={() => setShowExpModal(false)}
                >
                  Close
                </button>
                <button 
                  type="button"
                  className="btn btn-secondary"
                  style={{ border: '1px solid var(--accent)', color: 'var(--accent)' }}
                  onClick={previewExperience}
                  title="Preview Experience Letter in browser"
                >
                  <i className="fas fa-eye"></i> Preview Letter
                </button>
                <button 
                  className="btn btn-primary"
                  onClick={downloadExperience}
                >
                  <i className="fas fa-download"></i> Download PDF
                </button>
                <button 
                  className="btn btn-success" 
                  id="sendExperienceBtn"
                  onClick={() => openSendConfirm('experience')}
                >
                  <i className="fas fa-paper-plane"></i> Send Email
                </button>
              </div>
            </div>
          </div>

          {/* Send Confirmation Modal */}
          <div className={`modal-backdrop ${showSendConfirmModal ? 'open' : ''}`} id="sendConfirmModal" style={{ zIndex: 10000 }}>
            <div className="modal" style={{ maxWidth: '420px', width: '95%' }}>
              <div className="modal-title">
                <i className="fas fa-paper-plane text-accent"></i>
                Confirm Send
              </div>
              <p style={{ color: 'var(--text2)', fontSize: '0.9rem', marginBottom: '14px' }}>
                Do you want to proceed sending this email?
              </p>
              <div style={{ background: 'var(--bg3)', borderRadius: '8px', padding: '12px 14px', fontSize: '0.85rem', lineHeight: 1.9 }}>
                <div><b>Name:</b> {selectedEmp?.name}</div>
                <div><b>Email:</b> {selectedEmp?.email || 'N/A'}</div>
                <div><b>Role / Type:</b> {selectedEmp?.designation || selectedEmp?.emp_type}</div>
                <div><b>Date:</b> {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
              </div>
              <div className="modal-actions">
                <button className="btn btn-secondary" onClick={() => setShowSendConfirmModal(false)}>
                  Cancel
                </button>
                <button className="btn btn-success" id="confirmSendBtn" onClick={confirmSendProceed}>
                  <i className="fas fa-check"></i> Yes, Send
                </button>
              </div>
            </div>
          </div>

          {/* HR Remarks Modal */}
          <div className={`modal-backdrop ${showRemarkModal ? 'open' : ''}`} style={{ zIndex: 10000 }}>
            <div className="modal" style={{ maxWidth: '540px', width: '95%' }}>
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="fas fa-comment-dots text-accent"></i>
                <span>HR Remark & Rating: <strong style={{ color: 'var(--text)' }}>{selectedEmp?.name}</strong></span>
              </div>
              <p style={{ color: 'var(--text3)', fontSize: '0.82rem', marginBottom: '14px' }}>
                Record performance ratings and HR status notes (e.g. <em>performance grade, left company, probation note</em>).
              </p>

              {/* Star Rating Selector */}
              <div style={{
                background: 'var(--bg2)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '14px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text)' }}>
                    Star Rating (1 - 5 Stars)
                  </label>
                  {remarkRating > 0 && (
                    <button
                      type="button"
                      onClick={() => setRemarkRating(0)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text3)',
                        fontSize: '0.72rem',
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        padding: 0
                      }}
                    >
                      Clear Rating
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {[1, 2, 3, 4, 5].map((star) => {
                      const activeVal = hoverRating || remarkRating;
                      const isFilled = star <= activeVal;
                      return (
                        <button
                          key={star}
                          type="button"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '3px',
                            fontSize: '1.45rem',
                            color: isFilled ? '#f59e0b' : 'var(--text3)',
                            transition: 'transform 0.15s ease, color 0.15s ease',
                            transform: (hoverRating === star || (hoverRating === 0 && remarkRating === star)) ? 'scale(1.2)' : 'scale(1)',
                          }}
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          onClick={() => setRemarkRating(star === remarkRating ? 0 : star)}
                          title={`${star} Star${star > 1 ? 's' : ''}`}
                        >
                          <i className={isFilled ? 'fas fa-star' : 'far fa-star'}></i>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: (hoverRating || remarkRating) ? '#f59e0b' : 'var(--text3)',
                    background: (hoverRating || remarkRating) ? 'rgba(245, 158, 11, 0.1)' : 'var(--bg3)',
                    padding: '3px 8px',
                    borderRadius: '5px',
                  }}>
                    {(() => {
                      const val = hoverRating || remarkRating;
                      if (val === 1) return '★ 1/5 - Needs Improvement';
                      if (val === 2) return '★★ 2/5 - Fair / Below Average';
                      if (val === 3) return '★★★ 3/5 - Good / Expected';
                      if (val === 4) return '★★★★ 4/5 - Very Good';
                      if (val === 5) return '★★★★★ 5/5 - Outstanding / Exceptional';
                      return 'No Rating Selected';
                    })()}
                  </div>
                </div>
              </div>

              {/* Quick preset tags */}
              <div style={{ marginBottom: '10px' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text2)', marginBottom: '6px', display: 'block' }}>
                  Quick Note Presets
                </label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="badge-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg2)' }}
                    onClick={() => setRemarkPreset('Top Performer')}
                  >
                    <i className="fas fa-trophy" style={{ color: '#f59e0b' }}></i> Top Performer
                  </button>
                  <button
                    type="button"
                    className="badge-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg2)' }}
                    onClick={() => setRemarkPreset('Left the company')}
                  >
                    <i className="fas fa-sign-out-alt"></i> Left Company
                  </button>
                  <button
                    type="button"
                    className="badge-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg2)' }}
                    onClick={() => setRemarkPreset('Not working / Absconding')}
                  >
                    <i className="fas fa-user-slash"></i> Not Working
                  </button>
                  <button
                    type="button"
                    className="badge-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg2)' }}
                    onClick={() => setRemarkPreset('On Notice Period')}
                  >
                    <i className="fas fa-hourglass-half"></i> Notice Period
                  </button>
                  <button
                    type="button"
                    className="badge-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg2)' }}
                    onClick={() => setRemarkPreset('Internship Completed')}
                  >
                    <i className="fas fa-graduation-cap"></i> Internship Done
                  </button>
                  <button
                    type="button"
                    className="badge-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg2)' }}
                    onClick={() => setRemarkPreset('On Sabbatical / Leave')}
                  >
                    <i className="fas fa-plane-departure"></i> On Sabbatical
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Remark / Status Note
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  style={{ width: '100%', padding: '10px', borderRadius: '6px', boxSizing: 'border-box' }}
                  placeholder="Enter detailed remarks here..."
                  value={remarkText}
                  onChange={(e) => setRemarkText(e.target.value)}
                />
              </div>

              <div className="modal-actions" style={{ marginTop: '16px' }}>
                <button className="btn btn-secondary" onClick={() => setShowRemarkModal(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" disabled={savingRemark} onClick={saveRemark}>
                  {savingRemark ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i> Saving...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save"></i> Save Remark & Rating
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Manager Role Assignment Modal */}
          <div className={`modal-backdrop ${showManagerModal ? 'open' : ''}`} style={{ zIndex: 220 }}>
            <div className="modal" style={{ maxWidth: '480px', width: '90%' }}>
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.2rem' }}>👑</span>
                <span>Assign Department Manager</span>
              </div>

              {selectedEmp && (
                <div style={{
                  background: 'var(--bg2)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  padding: '12px 14px',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px'
                }}>
                  <div style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    color: '#fff',
                    flexShrink: 0
                  }}>
                    {selectedEmp.name ? selectedEmp.name[0].toUpperCase() : 'E'}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>{selectedEmp.name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text3)' }}>
                      {selectedEmp.emp_id} · {selectedEmp.department || 'No dept'} · {selectedEmp.designation || 'Employee'}
                    </div>
                  </div>
                </div>
              )}

              <div className="form-group" style={{ marginBottom: '16px', padding: '12px', background: 'var(--surface2)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>
                  <input
                    type="checkbox"
                    checked={isManagerChecked}
                    onChange={(e) => setIsManagerChecked(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: '#f59e0b' }}
                  />
                  <span>Designate as Department Manager</span>
                </label>
                <div style={{ fontSize: '0.78rem', color: 'var(--text3)', marginTop: '4px', marginLeft: '26px' }}>
                  When enabled, this manager can approve and reject leave requests for employees within their assigned department (e.g. IT, Operations).
                </div>

                {isManagerChecked && (
                  <div style={{ marginTop: '12px', marginLeft: '26px' }}>
                    <label className="form-label" style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '4px', display: 'block' }}>
                      Managed Department / Domain *
                    </label>
                    <select
                      className="form-control"
                      value={managedDept}
                      onChange={(e) => setManagedDept(e.target.value)}
                      style={{ width: '100%', fontSize: '0.85rem' }}
                    >
                      {departments.map((dept) => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                      {!departments.includes(selectedEmp?.department) && selectedEmp?.department && (
                        <option value={selectedEmp.department}>{selectedEmp.department}</option>
                      )}
                      <option value="IT">IT</option>
                      <option value="Engineering">Engineering</option>
                      <option value="Data & Analytics">Data & Analytics</option>
                      <option value="Design">Design</option>
                      <option value="Marketing">Marketing</option>
                      <option value="Sales">Sales</option>
                      <option value="HR">HR</option>
                      <option value="Operations">Operations</option>
                    </select>
                  </div>
                )}
              </div>

              {/* SuperAdmin Access Option */}
              <div className="form-group" style={{ marginBottom: '16px', padding: '12px', background: 'rgba(147, 51, 234, 0.05)', borderRadius: '12px', border: '1px solid rgba(147, 51, 234, 0.2)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem', color: '#9333ea' }}>
                  <input
                    type="checkbox"
                    checked={isSuperadminChecked}
                    onChange={(e) => setIsSuperadminChecked(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: '#9333ea' }}
                  />
                  <span>Grant SuperAdmin Access</span>
                </label>
                <div style={{ fontSize: '0.78rem', color: 'var(--text3)', marginTop: '4px', marginLeft: '26px' }}>
                  SuperAdmins have executive authority to approve or reject leave requests submitted by Department Managers, and oversee organizational governance.
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: '20px' }}>
                <button className="btn btn-secondary" onClick={() => setShowManagerModal(false)}>
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  disabled={savingManagerRole}
                  onClick={saveManagerRole}
                  style={{ background: 'linear-gradient(135deg, #4f46e5, #6366f1)', borderColor: '#4f46e5', color: '#fff' }}
                >
                  {savingManagerRole ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i> Saving...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-shield-alt"></i> Save Access Roles
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
