import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { User, MoodType, MOOD_DEFINITIONS, SITUATION_LABELS } from '../../types';
import { CareNoteModal } from './CareNoteModal';
import { StudentDetailModal } from './StudentDetailModal';
import {
  Users,
  AlertTriangle,
  TrendingUp,
  Smile,
  CheckCircle,
  Clock,
  Search,
  Eye,
  PlusCircle,
  FileDown,
  ShieldAlert,
  BellRing,
  CheckCheck,
  Info,
  MessageSquare,
  X,
  History,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const TeacherDashboard: React.FC = () => {
  const {
    classes,
    users,
    moodLogs,
    crisisAlerts,
    acknowledgeCrisisAlert,
    getStudentChatMessages,
    lastSyncError,
    clearSyncError,
    todayDate,
    currentUser,
  } = useApp();

  const isTeacherLocked = currentUser?.role === 'teacher';
  const [selectedClassId, setSelectedClassId] = useState<string>(
    currentUser?.classId || classes[0]?.id || ''
  );

  // Sync selectedClassId when profile or classes load asynchronously
  useEffect(() => {
    if (isTeacherLocked) {
      setSelectedClassId(currentUser?.classId || '');
    } else if (!selectedClassId && (currentUser?.classId || classes[0]?.id)) {
      setSelectedClassId(currentUser?.classId || classes[0]?.id || '');
    }
  }, [isTeacherLocked, currentUser?.classId, classes, selectedClassId]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'checked' | 'unchecked' | 'alert'>('all');
  const [activeStudentForDetail, setActiveStudentForDetail] = useState<User | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<'all' | 'overview' | 'chat'>('all');
  const [activeStudentForCareNote, setActiveStudentForCareNote] = useState<User | null>(null);
  const [showExportSuccess, setShowExportSuccess] = useState(false);
  const [alertActionError, setAlertActionError] = useState<string | null>(null);
  const [processingAlertId, setProcessingAlertId] = useState<string | null>(null);
  const [showResolvedHistory, setShowResolvedHistory] = useState(false);

  const openStudentDetail = (student: User, tab: 'all' | 'overview' | 'chat' = 'all') => {
    setDetailInitialTab(tab);
    setActiveStudentForDetail(student);
  };

  const openStudentDetailById = (
    studentId: string,
    studentName: string,
    tab: 'all' | 'overview' | 'chat' = 'chat'
  ) => {
    const matched = users.find((u) => u.id === studentId);
    if (matched) {
      openStudentDetail(matched, tab);
      return;
    }
    openStudentDetail(
      {
        id: studentId,
        name: studentName || '班級學生',
        email: '',
        role: 'student',
        classId: selectedClassId,
        className: currentClass?.name || '',
        avatar: '🧒',
      },
      tab
    );
  };

  if (!currentUser) return null;

  if (isTeacherLocked && !currentUser.classId) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-amber-200 text-center max-w-xl mx-auto shadow-xs">
        <Info className="w-10 h-10 text-amber-500 mx-auto mb-3" />
        <h2 className="text-lg font-black text-slate-800">尚未指派負責班級</h2>
        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
          為保護學生隱私與落實最小權限原則，導師帳號僅能存取所負責班級之學生資料。請聯繫學校系統管理員於後台為您指派負責班級後重新整理頁面。
        </p>
      </div>
    );
  }

  const currentClass = classes.find((c) => c.id === selectedClassId) || classes[0];
  const classStudents = users.filter((u) => u.role === 'student' && u.classId === selectedClassId);

  const classTodayLogs = moodLogs.filter(
    (l) => l.classId === selectedClassId && l.date === todayDate
  );

  const todayLogMap = new Map<string, (typeof moodLogs)[0]>();
  classTodayLogs.forEach((l) => todayLogMap.set(l.studentId, l));

  // Real-time AI Crisis Alerts for this class
  const classCrisisAlerts = crisisAlerts.filter(
    (a) => !selectedClassId || a.classId === selectedClassId
  );
  const openCrisisAlerts = classCrisisAlerts.filter((a) => a.status !== 'resolved');
  const resolvedCrisisAlerts = classCrisisAlerts.filter((a) => a.status === 'resolved');

  const handleAlertUpdate = async (alertId: string, status: 'acknowledged' | 'resolved') => {
    setProcessingAlertId(alertId);
    setAlertActionError(null);
    try {
      await acknowledgeCrisisAlert(alertId, status);
    } catch (err: any) {
      setAlertActionError(err?.message || '更新預警通報狀態失敗，請稍後再試。');
    } finally {
      setProcessingAlertId(null);
    }
  };

  // Compute metrics
  const totalCount = classStudents.length;
  const checkedInCount = classTodayLogs.length;
  const checkInRate = totalCount > 0 ? Math.round((checkedInCount / totalCount) * 100) : 0;

  const totalScore = classTodayLogs.reduce((acc, l) => acc + l.score, 0);
  const averageScore = checkedInCount > 0 ? (totalScore / checkedInCount).toFixed(1) : '0';

  const alertStudents = classStudents.filter((s) => {
    const log = todayLogMap.get(s.id);
    if (!log) return false;
    return log.score <= 2 || ['sad', 'angry', 'anxious'].includes(log.mood);
  });

  const happyCalmCount = classTodayLogs.filter((l) => ['happy', 'calm'].includes(l.mood)).length;
  const positiveRate = checkedInCount > 0 ? Math.round((happyCalmCount / checkedInCount) * 100) : 0;

  const moodDistribution: Record<MoodType, number> = {
    happy: 0,
    calm: 0,
    anxious: 0,
    sad: 0,
    angry: 0,
    tired: 0,
  };
  classTodayLogs.forEach((l) => {
    if (moodDistribution[l.mood] !== undefined) {
      moodDistribution[l.mood] += 1;
    }
  });

  const filteredStudents = classStudents.filter((student) => {
    const matchesSearch =
      student.name.includes(searchQuery) ||
      (student.studentNumber && student.studentNumber.includes(searchQuery));
    if (!matchesSearch) return false;

    const hasCheckedIn = todayLogMap.has(student.id);
    const isAlert = alertStudents.some((s) => s.id === student.id);

    if (filterStatus === 'checked') return hasCheckedIn;
    if (filterStatus === 'unchecked') return !hasCheckedIn;
    if (filterStatus === 'alert') return isAlert;
    return true;
  });

  const handleExportReport = () => {
    const headers = ['座號', '學生姓名', '班級', '今日心情', '分數', '筆記', '簽到時間'];
    const rows = classStudents.map((s) => {
      const log = todayLogMap.get(s.id);
      const label = log ? MOOD_DEFINITIONS[log.mood].label : '尚未簽到';
      return [
        s.studentNumber || '',
        s.name,
        currentClass?.name || s.className || '',
        label,
        log ? String(log.score) : '',
        (log?.note || '').replace(/"/g, '""'),
        log?.createdAt || '',
      ];
    });
    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentClass?.name || '班級'}_心情關懷報表_${todayDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setShowExportSuccess(true);
    setTimeout(() => setShowExportSuccess(false), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Header with Class Selector & Quick Export */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white/80 backdrop-blur-md p-4 sm:p-5 rounded-3xl border border-teal-100 shadow-2xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-black text-slate-800">
              {currentClass?.name || '負責班級'} · 學生情緒關懷 Dashboard
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800 font-bold border border-teal-200">
              導師：{currentClass?.teacherName || currentUser.name}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            即時掌握本班身心適應動態與高風險通報，及早給予溫暖關懷輔導。
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!isTeacherLocked ? (
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs sm:text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.grade})
                </option>
              ))}
            </select>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-bold text-teal-800">
              已鎖定授權班級：{currentClass?.name || selectedClassId}
            </span>
          )}

          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors"
          >
            <FileDown className="w-4 h-4 text-slate-500" />
            <span>匯出 CSV 報表</span>
          </button>
        </div>
      </div>

      {lastSyncError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{lastSyncError}</span>
          </div>
          <button
            type="button"
            onClick={clearSyncError}
            className="p-1 text-amber-600 hover:text-amber-800 rounded-lg"
            title="關閉提示"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showExportSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-bold flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600" />
          已下載 {currentClass?.name || '班級'} 今日情緒關懷報表（CSV 格式）！
        </div>
      )}

      {/* Real-time AI High-Risk Crisis Alerts Banner */}
      {openCrisisAlerts.length > 0 && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-5 h-5 text-rose-600 animate-bounce" />
              <h3 className="font-black text-rose-900 text-sm sm:text-base">
                即時校園安全與高風險 AI 對話通報 ({openCrisisAlerts.length} 件待處理)
              </h3>
            </div>
            <span className="text-[11px] font-bold text-rose-700 bg-white px-2.5 py-1 rounded-full border border-rose-200">
              請導師優先確認學生即時人身安全
            </span>
          </div>

          {alertActionError && (
            <div className="p-2.5 rounded-xl bg-white border border-rose-300 text-xs text-rose-700 font-bold">
              {alertActionError}
            </div>
          )}

          <div className="space-y-3">
            {openCrisisAlerts.map((alert) => {
              const isCritical = alert.severity === 'critical';
              const isAcknowledged = alert.status === 'acknowledged';
              return (
                <div
                  key={alert.id}
                  className="bg-white p-4 rounded-2xl border border-rose-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[11px] font-black px-2.5 py-0.5 rounded-full ${
                          isCritical
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-100 text-amber-900 border border-amber-300'
                        }`}
                      >
                        {isCritical ? '🔴 緊急危機通報' : '🟠 高度關注通報'}
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                        {SITUATION_LABELS[alert.situationCategory] || alert.situationCategory}
                      </span>
                      <span className="font-extrabold text-sm text-slate-800">
                        {alert.studentName}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">{alert.createdAt}</span>
                      {isAcknowledged && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                          處理中（{alert.acknowledgedByName || '導師'}已簽收）
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700">
                      <strong className="text-rose-800">學生原話節錄：</strong>「{alert.triggerExcerpt}」
                    </p>
                    <p className="text-xs text-slate-600 bg-rose-50/60 p-2.5 rounded-xl border border-rose-100">
                      <strong>導師處理提醒：</strong>
                      {alert.aiSummary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openStudentDetailById(alert.studentId, alert.studentName, 'chat')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> 查看對話與摘要
                    </button>
                    {!isAcknowledged && (
                      <button
                        type="button"
                        disabled={processingAlertId === alert.id}
                        onClick={() => handleAlertUpdate(alert.id, 'acknowledged')}
                        className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                      >
                        確認已知悉
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={processingAlertId === alert.id}
                      onClick={() => handleAlertUpdate(alert.id, 'resolved')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                    >
                      <CheckCheck className="w-3.5 h-3.5" /> 標記已處理結案
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Resolved Crisis Alerts Historical Archive (Teacher-only, kept after resolution) */}
      {resolvedCrisisAlerts.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowResolvedHistory((prev) => !prev)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/80 transition-colors"
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <History className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-slate-800">
                已處理結案通報歷史紀錄 ({resolvedCrisisAlerts.length} 筆)
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                已從待處理清單移除・僅留存輔導備查
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
              {showResolvedHistory ? (
                <>
                  收合 <ChevronUp className="w-4 h-4" />
                </>
              ) : (
                <>
                  展開檢視 <ChevronDown className="w-4 h-4" />
                </>
              )}
            </span>
          </button>

          {showResolvedHistory && (
            <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-2.5 bg-slate-50/40">
              {resolvedCrisisAlerts.map((alert) => {
                const isCritical = alert.severity === 'critical';
                return (
                  <div
                    key={alert.id}
                    className="bg-white p-3.5 rounded-2xl border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          ✅ 已處理結案
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isCritical
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isCritical ? '原緊急危機' : '原高度關注'}
                        </span>
                        <span className="font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {SITUATION_LABELS[alert.situationCategory] || alert.situationCategory}
                        </span>
                        <span className="font-extrabold text-slate-800">{alert.studentName}</span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          通報時間：{alert.createdAt}
                        </span>
                      </div>
                      <p className="text-slate-600">
                        <strong className="text-slate-700">當時節錄：</strong>「{alert.triggerExcerpt}」
                      </p>
                      <p className="text-[11px] text-slate-500">
                        結案人員：<strong>{alert.acknowledgedByName || '導師'}</strong> · 結案時間：
                        <span className="font-mono">{alert.acknowledgedAt || '-'}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openStudentDetailById(alert.studentId, alert.studentName, 'chat')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold shrink-0 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> 查看對話與摘要
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Metric KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-teal-100 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">今日心情簽到率</span>
                <div className="w-8 h-8 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-slate-800">{checkInRate}%</span>
                <span className="text-xs text-slate-500 font-semibold">
                  ({checkedInCount}/{totalCount} 人)
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
                <div
                  className="bg-teal-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${checkInRate}%` }}
                />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-teal-100 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">班級平均情緒指數</span>
                <div className="w-8 h-8 rounded-xl bg-sky-50 flex items-center justify-center text-sky-600">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-slate-800">{averageScore}</span>
                <span className="text-xs text-slate-500 font-semibold">/ 5.0 分</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">
                {Number(averageScore) >= 3.5 ? '整體情緒晴朗安定' : '建議導師晨光時間多予關懷'}
              </p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-teal-100 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">簽到低落預警人數</span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-amber-600">
                  {alertStudents.length}
                </span>
                <span className="text-xs text-slate-500 font-semibold">位學生需關懷</span>
              </div>
              <p className="text-[11px] text-amber-600 font-medium mt-2">
                包含難過、生氣、焦慮或低於 2 分者
              </p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-teal-100 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">好心情陽光佔比</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                  <Smile className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-emerald-600">{positiveRate}%</span>
                <span className="text-xs text-slate-500 font-semibold">開心/平靜</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">
                共 {happyCalmCount} 位同學感到安心自在
              </p>
            </div>
          </div>

          {/* Emotion Spectrum */}
          <div className="bg-white rounded-3xl p-6 border border-teal-100 shadow-2xs">
            <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
              <span>📊 今日班級全體情緒光譜分布</span>
              <span className="text-xs font-normal text-slate-400">
                (共 {checkedInCount} 筆簽到數據)
              </span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {(Object.keys(MOOD_DEFINITIONS) as MoodType[]).map((type) => {
                const meta = MOOD_DEFINITIONS[type];
                const count = moodDistribution[type];
                const pct = checkedInCount > 0 ? Math.round((count / checkedInCount) * 100) : 0;
                return (
                  <div
                    key={type}
                    className={`p-3.5 rounded-2xl border ${meta.bgLight} ${meta.borderColor} flex flex-col justify-between`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-2xl">{meta.emoji}</span>
                      <span className="text-xs font-black text-slate-700">{count} 人</span>
                    </div>
                    <div className="mt-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className={meta.textColor}>{meta.label}</span>
                        <span className="text-slate-500">{pct}%</span>
                      </div>
                      <div className="w-full bg-white/80 h-1.5 rounded-full mt-1.5 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: meta.color }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Attention Alerts Section */}
          {alertStudents.length > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-3xl p-5 sm:p-6 shadow-2xs">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-600" />
                  <h3 className="font-extrabold text-amber-900 text-sm sm:text-base">
                    關懷預警雷達 · 建議今日導師主動關心 ({alertStudents.length} 位)
                  </h3>
                </div>
                <span className="text-xs text-amber-700 font-semibold hidden sm:inline">
                  點擊可立即撰寫關懷紀錄或查看個人細節
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {alertStudents.map((student) => {
                  const log = todayLogMap.get(student.id)!;
                  const meta = MOOD_DEFINITIONS[log.mood];
                  const chatMsgs = getStudentChatMessages(student.id).messages;
                  return (
                    <div
                      key={student.id}
                      className="bg-white p-4 rounded-2xl border border-amber-200/80 shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xl">{student.avatar}</span>
                            <div>
                              <span className="font-bold text-slate-800 text-sm">{student.name}</span>
                              <span className="text-[11px] text-slate-400 ml-1">
                                (座號 {student.studentNumber || '01'})
                              </span>
                            </div>
                          </div>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${meta.bgLight} ${meta.textColor}`}>
                            {meta.emoji} {meta.label} ({log.score}分)
                          </span>
                        </div>

                        {log.note && (
                          <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 italic line-clamp-2">
                            「{log.note}」
                          </p>
                        )}
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openStudentDetail(student, 'chat')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-xs transition-colors whitespace-nowrap"
                          title="查看學生 AI 歷史對話紀錄"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>查看對話紀錄</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-extrabold leading-none">
                            {chatMsgs.length} 筆
                          </span>
                        </button>
                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={() => openStudentDetail(student, 'all')}
                            className="text-xs font-semibold text-slate-600 hover:text-teal-700 flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" /> 查看詳情
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveStudentForCareNote(student)}
                            className="text-xs font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-200 transition-colors flex items-center gap-1"
                          >
                            <PlusCircle className="w-3.5 h-3.5" /> 記關懷筆記
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Class Students Roster & Mood Table */}
          <div className="bg-white rounded-3xl p-6 border border-teal-100 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base font-extrabold text-slate-800">
                  {currentClass?.name || '本班'} 學生全體簽到名冊
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  依座號順序排列，點擊任一同學可檢視歷史心情報告、AI 對話紀錄與生成關懷摘要
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="搜尋姓名或座號..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-100 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 border border-transparent focus:border-teal-400"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setFilterStatus('all')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      filterStatus === 'all' ? 'bg-white shadow-2xs text-teal-800' : 'text-slate-600'
                    }`}
                  >
                    全部 ({classStudents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterStatus('checked')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      filterStatus === 'checked' ? 'bg-white shadow-2xs text-teal-800' : 'text-slate-600'
                    }`}
                  >
                    已簽到 ({checkedInCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterStatus('unchecked')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      filterStatus === 'unchecked' ? 'bg-white shadow-2xs text-teal-800' : 'text-slate-600'
                    }`}
                  >
                    未簽到 ({Math.max(0, totalCount - checkedInCount)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterStatus('alert')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      filterStatus === 'alert' ? 'bg-white shadow-2xs text-amber-800 font-bold' : 'text-slate-600'
                    }`}
                  >
                    預警 ({alertStudents.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 uppercase tracking-wider font-semibold">
                    <th className="py-3 px-3">座號</th>
                    <th className="py-3 px-3">學生姓名</th>
                    <th className="py-3 px-3">今日心情狀態</th>
                    <th className="py-3 px-3">溫度計分數</th>
                    <th className="py-3 px-3">自述心情筆記</th>
                    <th className="py-3 px-3">AI 對話紀錄</th>
                    <th className="py-3 px-3">簽到時間</th>
                    <th className="py-3 px-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        此班級目前無符合條件之學生資料
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((student) => {
                      const log = todayLogMap.get(student.id);
                      const meta = log ? MOOD_DEFINITIONS[log.mood] : null;
                      const chatMsgs = getStudentChatMessages(student.id).messages;
                      const hasChatRisk = chatMsgs.some(
                        (m) => m.riskLevel === 'elevated' || m.riskLevel === 'critical'
                      );

                      return (
                        <tr
                          key={student.id}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                          onClick={() => openStudentDetail(student, 'all')}
                        >
                          <td className="py-3 px-3 font-mono font-bold text-slate-500">
                            {student.studentNumber || '01'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span className="text-base">{student.avatar}</span>
                              <span className="font-bold text-slate-800 group-hover:text-teal-700">
                                {student.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {meta ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${meta.bgLight} ${meta.textColor}`}
                              >
                                <span>{meta.emoji}</span>
                                <span>{meta.label}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-400">
                                <Clock className="w-3 h-3" /> 尚未簽到
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {log ? (
                              <div className="flex items-center gap-1.5 font-bold">
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    log.score >= 4
                                      ? 'bg-emerald-500'
                                      : log.score >= 3
                                      ? 'bg-sky-500'
                                      : 'bg-amber-500'
                                  }`}
                                />
                                <span className="text-slate-700">{log.score} / 5 分</span>
                              </div>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                          <td className="py-3 px-3 max-w-xs truncate text-slate-600">
                            {log?.note ? (
                              <span>「{log.note}」</span>
                            ) : (
                              <span className="text-slate-300">無備註</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {chatMsgs.length > 0 ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                  hasChatRisk
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-teal-50 text-teal-800 border-teal-200'
                                }`}
                              >
                                <MessageSquare className="w-3 h-3" />
                                {chatMsgs.length} 則
                              </span>
                            ) : (
                              <span className="text-slate-300 text-[11px]">尚無對話</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-400 text-[11px]">
                            {log?.createdAt ? log.createdAt.split(' ')[1] : '-'}
                          </td>
                          <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openStudentDetail(student, 'chat')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap"
                                title="查看學生 AI 歷史對話紀錄與生成摘要"
                              >
                                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                <span>查看對話紀錄</span>
                                <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-extrabold leading-none">
                                  {chatMsgs.length} 筆
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openStudentDetail(student, 'all')}
                                className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-slate-100 rounded-lg transition-colors"
                                title="查看個人完整情緒與 AI 對話紀錄"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveStudentForCareNote(student)}
                                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                                title="填寫關懷筆記"
                              >
                                <PlusCircle className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

      <StudentDetailModal
        isOpen={Boolean(activeStudentForDetail)}
        onClose={() => setActiveStudentForDetail(null)}
        student={activeStudentForDetail}
        onOpenCareNote={(student) => setActiveStudentForCareNote(student)}
        initialTab={detailInitialTab}
      />

      <CareNoteModal
        isOpen={Boolean(activeStudentForCareNote)}
        onClose={() => setActiveStudentForCareNote(null)}
        student={activeStudentForCareNote}
      />
    </div>
  );
};
