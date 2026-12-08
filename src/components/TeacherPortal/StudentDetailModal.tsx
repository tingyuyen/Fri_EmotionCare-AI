import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  User,
  MOOD_DEFINITIONS,
  MoodType,
  SITUATION_LABELS,
} from '../../types';
import {
  X,
  Calendar,
  PlusCircle,
  AlertCircle,
  FileText,
  MessageSquare,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Search,
  Layers,
} from 'lucide-react';

interface StudentDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: User | null;
  onOpenCareNote: (student: User) => void;
  initialTab?: 'all' | 'overview' | 'chat';
}

interface GeminiCareSummaryResult {
  primaryEmotion: MoodType;
  emotionTrajectory?: string;
  distressTypes?: string[];
  topics: string[];
  careKeypoints: string;
  teacherCareSuggestions?: string[];
  safetyAlert: boolean;
  riskSummary?: string;
  appliedSkills?: string[];
  generatedBy?: string;
}

export const StudentDetailModal: React.FC<StudentDetailModalProps> = ({
  isOpen,
  onClose,
  student,
  onOpenCareNote,
  initialTab = 'all',
}) => {
  const {
    currentUser,
    firebaseUser,
    moodLogs,
    careNotes,
    chatSessions,
    todayDate,
    getStudentChatMessages,
    logChatAccess,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'all' | 'overview' | 'chat'>(initialTab);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [accessLoggedFor, setAccessLoggedFor] = useState<string | null>(null);
  const [summariesByStudent, setSummariesByStudent] = useState<
    Record<string, GeminiCareSummaryResult>
  >({});
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && student) {
      setActiveTab(initialTab);
      setSelectedSessionId('all');
      setSearchQuery('');
      setSelectedDate('');
      setSummaryError(null);
      setAccessLoggedFor(null);
    }
  }, [isOpen, student?.id, initialTab]);

  const studentId = student?.id || '';
  const accessResult = useMemo(() => {
    if (!isOpen || !studentId) return { allowed: false, messages: [] };
    return getStudentChatMessages(studentId);
  }, [isOpen, studentId, getStudentChatMessages]);

  const studentSessions = useMemo(() => {
    if (!isOpen || !studentId || !accessResult.allowed) return [];
    return chatSessions.filter((s) => s.studentId === studentId);
  }, [isOpen, studentId, accessResult.allowed, chatSessions]);

  const isAdmin = currentUser?.role === 'admin';
  const showChatSection = activeTab === 'all' || activeTab === 'chat';
  const showOverviewSection = activeTab === 'all' || activeTab === 'overview';

  useEffect(() => {
    if (
      isOpen &&
      showChatSection &&
      student &&
      accessResult.allowed &&
      accessLoggedFor !== student.id &&
      currentUser
    ) {
      setAccessLoggedFor(student.id);
      logChatAccess(
        student.id,
        student.name,
        `${isAdmin ? '管理員' : '教師'} ${currentUser.name} 查閱 ${student.className || ''} ${student.name} AI 對話紀錄`
      ).catch((e) => console.warn('Failed to log chat access:', e));
    }
  }, [
    isOpen,
    showChatSection,
    student,
    accessResult.allowed,
    accessLoggedFor,
    currentUser,
    logChatAccess,
    isAdmin,
  ]);

  const filteredMessages = useMemo(() => {
    if (!accessResult.allowed) return [];
    const legacySessionId = `legacy-${studentId}`;
    return accessResult.messages.filter((msg) => {
      const msgSessionId = msg.sessionId || legacySessionId;
      const matchSession =
        selectedSessionId === 'all' ? true : msgSessionId === selectedSessionId;
      const matchText = msg.text.toLowerCase().includes(searchQuery.toLowerCase());
      const matchDate = selectedDate ? (msg.createdAt || '').startsWith(selectedDate) : true;
      return matchSession && matchText && matchDate;
    });
  }, [
    accessResult.messages,
    accessResult.allowed,
    selectedSessionId,
    studentId,
    searchQuery,
    selectedDate,
  ]);

  const factualStats = useMemo(() => {
    const msgs = accessResult.messages;
    if (!msgs || msgs.length === 0) return null;
    const aiMsgs = msgs.filter((m) => m.sender === 'ai' && m.aiStatus !== 'error_notice');
    const latestAi = aiMsgs[aiMsgs.length - 1];
    const hasHighRisk = msgs.some(
      (m) =>
        m.riskLevel === 'elevated' ||
        m.riskLevel === 'critical' ||
        m.aiStatus === 'safety_fallback'
    );
    const hasNotifiedTeacher = msgs.some((m) => Boolean(m.teacherNotified));
    return {
      total: msgs.length,
      latestEmotion: latestAi?.modelDetectedEmotion || latestAi?.emotionTag || 'calm',
      latestCategory: latestAi?.situationCategory,
      hasHighRisk,
      hasNotifiedTeacher,
    };
  }, [accessResult.messages]);

  if (!isOpen || !student) return null;

  const studentLogs = moodLogs.filter((l) => l.studentId === student.id);
  const studentCareNotes = careNotes.filter((c) => c.studentId === student.id);
  const todayLog = studentLogs.find((l) => l.date === todayDate);
  const currentSummary = summariesByStudent[student.id];

  const handleGenerateGeminiSummary = async () => {
    if (!accessResult.allowed || accessResult.messages.length === 0) return;

    if (!firebaseUser) {
      setSummaryError('請先登入 Firebase 帳號後再呼叫受保護的伺服器端 Gemini 摘要 API。');
      return;
    }

    const sourceMessages =
      selectedSessionId !== 'all' && filteredMessages.length > 0
        ? filteredMessages
        : accessResult.messages;

    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch('/api/gemini/summarize-student', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          studentId: student.id,
          studentName: student.name,
          messages: sourceMessages.slice(-25).map((m) => ({
            sender: m.sender,
            text: m.text,
            modelDetectedEmotion: m.modelDetectedEmotion,
            situationCategory: m.situationCategory,
            riskLevel: m.riskLevel,
          })),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || '無法產生 Gemini AI 關懷摘要');
      }
      setSummariesByStudent((prev) => ({
        ...prev,
        [student.id]: data as GeminiCareSummaryResult,
      }));
    } catch (err: any) {
      setSummaryError(err?.message || '產生 AI 摘要時發生連線錯誤，請稍後再試。');
    } finally {
      setSummaryLoading(false);
    }
  };

  const getAlertBadge = (level: string) => {
    switch (level) {
      case 'urgent':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
            🔴 高度預警
          </span>
        );
      case 'attention':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
            🟡 需加強關懷
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
            🟢 常態觀察
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
      <div className="relative w-full max-w-3xl bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-teal-100 max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Student Profile Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-5 border-b border-slate-100 gap-4 pr-8">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-3xl shadow-xs">
              {student.avatar}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xl font-extrabold text-slate-800">{student.name}</h3>
                <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 font-semibold text-slate-600">
                  座號 {student.studentNumber || '01'}
                </span>
                {accessResult.allowed && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    {isAdmin ? '管理員授權查閱' : '導師授權查閱'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {student.className || '未分班'} · 電子信箱: {student.email || '未填寫'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCareNote(student);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-md shadow-teal-600/20 transition-all hover:scale-[1.02] shrink-0"
          >
            <PlusCircle className="w-4 h-4" /> 填寫關懷紀錄
          </button>
        </div>

        {/* Modal Sub-tab Switcher */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-100/90 p-1.5 rounded-2xl my-5">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'all'
                ? 'bg-white text-teal-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>完整檢視（含對話）</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'chat'
                ? 'bg-white text-teal-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>AI 對話與摘要</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
              {accessResult.messages.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'overview'
                ? 'bg-white text-teal-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>簽到與關懷紀錄</span>
          </button>
        </div>

        <div className="space-y-6">
          {/* Today's Mood Snapshot (shown in all & overview) */}
          {showOverviewSection && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                今日心情簽到快報 ({todayDate})
              </span>
              {todayLog ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl">{MOOD_DEFINITIONS[todayLog.mood].emoji}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-800 text-sm">
                          {MOOD_DEFINITIONS[todayLog.mood].label}
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                          情緒指數：{todayLog.score} / 5 分
                        </span>
                      </div>
                      {todayLog.note && (
                        <p className="text-xs text-slate-600 mt-1 italic">
                          「{todayLog.note}」
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {todayLog.tags.map((t) => (
                      <span
                        key={t}
                        className="text-[11px] px-2 py-0.5 bg-white border border-slate-200 rounded-md text-slate-600 font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-700 bg-amber-50 px-3 py-2 rounded-xl border border-amber-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  該生今日尚未進行心情簽到，可於早自習或第一節下課提醒填寫。
                </div>
              )}
            </div>
          )}

          {/* AI Chat History & Gemini Summary Section (shown in all & chat!) */}
          {showChatSection &&
            (!accessResult.allowed ? (
              <div className="p-8 rounded-2xl border-2 border-rose-200 bg-rose-50/40 text-center">
                <div className="w-12 h-12 rounded-full bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto mb-3">
                  <Lock className="w-6 h-6" />
                </div>
                <h4 className="text-base font-black text-rose-800 mb-1">
                  存取被拒絕 · 跨班隱私防護已生效
                </h4>
                <p className="text-xs text-rose-700 max-w-md mx-auto leading-relaxed">
                  {accessResult.error || '您目前沒有查閱該生 AI 對話紀錄的授權。'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-teal-600" />
                    AI 對話歷史紀錄與關懷分析（共 {accessResult.messages.length} 則訊息）
                  </h4>
                  {studentSessions.length > 0 && (
                    <span className="text-[11px] font-semibold text-slate-500">
                      共 {studentSessions.length} 段對話主題
                    </span>
                  )}
                </div>

                {/* Gemini AI Care Summary Card */}
                <div className="bg-gradient-to-r from-teal-50/80 via-emerald-50/80 to-sky-50/80 rounded-2xl p-4 sm:p-5 border border-teal-200/80 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-bold text-teal-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-teal-600" />
                      AI 對話脈絡與教師關懷摘要（僅導師／管理員可見）
                    </span>
                    <button
                      type="button"
                      disabled={summaryLoading || accessResult.messages.length === 0}
                      onClick={handleGenerateGeminiSummary}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
                      {summaryLoading
                        ? 'Gemini 分析中...'
                        : currentSummary
                        ? '重新生成 Gemini 摘要'
                        : '使用 Gemini 生成關懷摘要'}
                    </button>
                  </div>

                  {summaryError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{summaryError}</span>
                    </div>
                  )}

                  {!factualStats ? (
                    <p className="text-xs text-slate-500 bg-white/70 p-3 rounded-xl border border-teal-100">
                      該生目前尚未有任何 AI 對話紀錄，待學生與「心心 AI」展開對話後即可於此查閱全文與生成摘要。
                    </p>
                  ) : currentSummary ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="bg-white/85 p-3 rounded-xl border border-teal-100">
                          <span className="text-slate-400 block text-[10px] font-bold">
                            Gemini 分析主導情緒
                          </span>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-lg">
                              {MOOD_DEFINITIONS[currentSummary.primaryEmotion]?.emoji || '😌'}
                            </span>
                            <span
                              className={`font-bold ${
                                MOOD_DEFINITIONS[currentSummary.primaryEmotion]?.textColor ||
                                'text-slate-700'
                              }`}
                            >
                              {MOOD_DEFINITIONS[currentSummary.primaryEmotion]?.label ||
                                currentSummary.primaryEmotion}
                            </span>
                          </div>
                        </div>

                        <div className="bg-white/85 p-3 rounded-xl border border-teal-100">
                          <span className="text-slate-400 block text-[10px] font-bold">
                            對話涵蓋主題
                          </span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {currentSummary.topics.map((t) => (
                              <span
                                key={t}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="bg-white/85 p-3 rounded-xl border border-teal-100">
                          <span className="text-slate-400 block text-[10px] font-bold">
                            安全風險與通報狀態
                          </span>
                          <div className="mt-1">
                            {currentSummary.safetyAlert || factualStats.hasHighRisk ? (
                              <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                                {factualStats.hasNotifiedTeacher
                                  ? '已觸發危機通報・需安全確認'
                                  : '含風險標記・需加強關懷'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                對話暫無重大安全預警
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-3 bg-white/90 rounded-xl border border-teal-100 text-xs text-slate-700 leading-relaxed space-y-2">
                        <div>
                          <strong className="text-teal-900 block mb-0.5">
                            📌 教師／管理員關懷報告重點（Care Report Skill）：
                          </strong>
                          <p>{currentSummary.careKeypoints}</p>
                        </div>

                        {currentSummary.emotionTrajectory && (
                          <div className="pt-1.5 border-t border-teal-100/70">
                            <span className="font-bold text-slate-700">情緒走勢觀察：</span>
                            <span className="text-slate-600">{currentSummary.emotionTrajectory}</span>
                          </div>
                        )}

                        {currentSummary.distressTypes && currentSummary.distressTypes.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="font-bold text-slate-700">困擾類型：</span>
                            {currentSummary.distressTypes.map((d) => (
                              <span
                                key={d}
                                className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold"
                              >
                                {d}
                              </span>
                            ))}
                          </div>
                        )}

                        {currentSummary.teacherCareSuggestions && currentSummary.teacherCareSuggestions.length > 0 && (
                          <div className="pt-1.5 border-t border-teal-100/70">
                            <span className="font-bold text-teal-900 block mb-1">具體關懷行動建議：</span>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                              {currentSummary.teacherCareSuggestions.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {currentSummary.riskSummary && (
                          <div className="pt-1.5 border-t border-teal-100/70 text-[11px] text-slate-600">
                            <span className="font-bold text-slate-700">安全風險檢核：</span>
                            <span>{currentSummary.riskSummary}</span>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="bg-white/80 p-3 rounded-xl border border-teal-100">
                        <span className="text-slate-400 block text-[10px] font-bold">
                          最近一則對話模型偵測語氣
                        </span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-lg">
                            {MOOD_DEFINITIONS[factualStats.latestEmotion]?.emoji || '😌'}
                          </span>
                          <span className="font-bold text-slate-700">
                            {MOOD_DEFINITIONS[factualStats.latestEmotion]?.label || '平靜安心'}
                          </span>
                        </div>
                      </div>
                      <div className="bg-white/80 p-3 rounded-xl border border-teal-100">
                        <span className="text-slate-400 block text-[10px] font-bold">
                          最近風險／情境分類
                        </span>
                        <p className="font-bold text-slate-700 mt-1">
                          {factualStats.latestCategory
                            ? SITUATION_LABELS[factualStats.latestCategory]
                            : '尚無情境標籤'}
                        </p>
                      </div>
                      <div className="bg-white/80 p-3 rounded-xl border border-teal-100">
                        <span className="text-slate-400 block text-[10px] font-bold">
                          危機通報與風險狀態
                        </span>
                        <p className="mt-1 font-bold">
                          {factualStats.hasHighRisk ? (
                            <span className="text-rose-700">
                              {factualStats.hasNotifiedTeacher
                                ? `已寫入危機通報（${factualStats.total} 則）`
                                : `含高風險訊息（${factualStats.total} 則）`}
                            </span>
                          ) : (
                            <span className="text-emerald-700">
                              一般常態對話（共 {factualStats.total} 則）
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Session, Search & Date Filters for Transcript */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {studentSessions.length > 0 && (
                      <select
                        value={selectedSessionId}
                        onChange={(e) => setSelectedSessionId(e.target.value)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 border border-transparent focus:border-teal-400 max-w-[220px]"
                        title="篩選對話主題"
                      >
                        <option value="all">全部對話主題（{accessResult.messages.length} 則）</option>
                        {studentSessions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.unresolvedHighRisk ? '🔴 ' : ''}
                            {s.title}（{s.updatedAt.slice(5, 16)}）
                          </option>
                        ))}
                      </select>
                    )}

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="搜尋對話關鍵字..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-100 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 border border-transparent focus:border-teal-400 w-44 sm:w-48"
                      />
                    </div>

                    <div className="relative flex items-center">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-100 text-xs text-slate-700 focus:bg-white focus:outline-none border border-transparent"
                        title="依日期篩選對話"
                      />
                      {selectedDate && (
                        <button
                          type="button"
                          onClick={() => setSelectedDate('')}
                          className="ml-1.5 text-[11px] text-slate-500 hover:text-slate-700"
                        >
                          清除
                        </button>
                      )}
                    </div>
                  </div>

                  <span className="text-xs text-slate-400">
                    顯示 {filteredMessages.length} 則訊息
                  </span>
                </div>

                {/* Chat Transcript Feed */}
                <div className="rounded-2xl p-4 border border-slate-200 bg-slate-50/40">
                  <div className="flex items-center gap-1.5 pb-3 border-b border-slate-200/70 mb-4 text-[11px] text-slate-400">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      對話全文已透過 Firestore 安全規則鎖定（不可修改或竄改），查閱行為已記錄於稽核日誌
                    </span>
                  </div>

                  {filteredMessages.length === 0 ? (
                    <div className="text-center py-10 text-slate-400 text-xs">
                      {accessResult.messages.length === 0
                        ? `${student.name} 目前尚無與心心 AI 的對話紀錄`
                        : '查無符合搜尋或日期條件的對話訊息'}
                    </div>
                  ) : (
                    <div className="space-y-3.5 max-h-[380px] overflow-y-auto pr-1">
                      {filteredMessages.map((msg) => {
                        const isStudent = msg.sender === 'student';
                        const isErrorNotice = msg.aiStatus === 'error_notice';
                        const isSafetyFallback = msg.aiStatus === 'safety_fallback';
                        const isHighRisk =
                          isSafetyFallback ||
                          msg.riskLevel === 'critical' ||
                          msg.riskLevel === 'elevated';
                        const detectedMeta = msg.modelDetectedEmotion
                          ? MOOD_DEFINITIONS[msg.modelDetectedEmotion]
                          : null;

                        return (
                          <div key={msg.id} className="flex items-start gap-2.5">
                            <div
                              className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm shrink-0 shadow-2xs ${
                                isStudent
                                  ? 'bg-slate-200'
                                  : isErrorNotice
                                  ? 'bg-amber-100 text-amber-800'
                                  : isHighRisk
                                  ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                  : 'bg-gradient-to-tr from-teal-400 to-emerald-400 text-white'
                              }`}
                            >
                              {isStudent
                                ? student.avatar
                                : isErrorNotice
                                ? '⚠️'
                                : isHighRisk
                                ? '🛡️'
                                : '🌱'}
                            </div>

                            <div
                              className={`flex-1 p-3 rounded-2xl border text-xs ${
                                isErrorNotice
                                  ? 'bg-amber-50/70 border-amber-200'
                                  : isHighRisk
                                  ? 'bg-rose-50/60 border-rose-200'
                                  : 'bg-white border-slate-200/80'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-slate-800">
                                    {isStudent
                                      ? student.name
                                      : isErrorNotice
                                      ? '系統服務提示（非 AI 回覆）'
                                      : isSafetyFallback
                                      ? '系統安全防護提示（非 AI 回覆）'
                                      : '心心 AI'}
                                  </span>
                                  {msg.riskLevel && msg.riskLevel !== 'none' && (
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                                        msg.riskLevel === 'critical'
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-amber-100 text-amber-900 border border-amber-300'
                                      }`}
                                    >
                                      {msg.riskLevel === 'critical'
                                        ? '🔴 緊急危機風險'
                                        : '🟠 高度關注風險'}
                                    </span>
                                  )}
                                  {msg.situationCategory && (
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-600 font-semibold">
                                      {SITUATION_LABELS[msg.situationCategory]}
                                    </span>
                                  )}
                                  {detectedMeta && (
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded font-semibold ${detectedMeta.bgLight} ${detectedMeta.textColor}`}
                                    >
                                      {detectedMeta.emoji} 偵測：{detectedMeta.label}
                                    </span>
                                  )}
                                  {msg.teacherNotified && (
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold border border-rose-200">
                                      已寫入危機通報
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {msg.createdAt || msg.timestamp}
                                </span>
                              </div>
                              <p className="text-slate-700 leading-relaxed text-sm whitespace-pre-wrap">
                                {msg.text}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}

          {/* Teacher Care Notes & Past Mood Trail (shown in all & overview) */}
          {showOverviewSection && (
            <>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-teal-600" /> 教師輔導關懷歷程 (
                    {studentCareNotes.length})
                  </h4>
                </div>

                {studentCareNotes.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    目前暫無輔導關懷紀錄
                  </p>
                ) : (
                  <div className="space-y-3">
                    {studentCareNotes.map((note) => (
                      <div
                        key={note.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white text-xs space-y-1.5 shadow-2xs"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {getAlertBadge(note.alertLevel)}
                            <span className="font-bold text-slate-700">{note.teacherName}</span>
                          </div>
                          <span className="text-[11px] text-slate-400">{note.createdAt}</span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">
                          <strong>觀察摘要：</strong> {note.content}
                        </p>
                        {note.actionTaken && (
                          <p className="text-teal-800 bg-teal-50/60 p-2 rounded-lg border border-teal-100">
                            <strong>採取措施：</strong> {note.actionTaken}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5 mb-3">
                  <Calendar className="w-4 h-4 text-teal-600" /> 近期每日情緒走勢
                </h4>
                {studentLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    目前尚無歷史簽到紀錄
                  </p>
                ) : (
                  <div className="space-y-2">
                    {studentLogs.map((log) => {
                      const meta = MOOD_DEFINITIONS[log.mood];
                      return (
                        <div
                          key={log.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-xl">{meta.emoji}</span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-800">{log.date}</span>
                                <span className={`font-semibold ${meta.textColor}`}>
                                  {meta.label}
                                </span>
                              </div>
                              {log.note && (
                                <p className="text-slate-500 mt-0.5 line-clamp-1">「{log.note}」</p>
                              )}
                            </div>
                          </div>
                          <span className="font-bold text-slate-600 px-2 py-0.5 rounded bg-white border border-slate-200">
                            {log.score} 分
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
