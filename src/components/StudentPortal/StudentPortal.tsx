import React, { useState } from 'react';
import { MoodCheckIn } from './MoodCheckIn';
import { StudentAIChat } from './StudentAIChat';
import { StudentHistory } from './StudentHistory';
import { MessageSquare, Sparkles, Calendar } from 'lucide-react';

export const StudentPortal: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'checkin' | 'chat' | 'history'>('checkin');

  return (
    <div className="space-y-6">
      {/* Top Tab Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white/80 backdrop-blur-md p-2 rounded-2xl border border-teal-100 shadow-2xs">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('checkin')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 ${
              activeTab === 'checkin'
                ? 'bg-teal-600 text-white shadow-xs shadow-teal-600/20'
                : 'text-slate-600 hover:text-teal-700 hover:bg-teal-50/60'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            今日心情簽到
          </button>
          <button
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 ${
              activeTab === 'chat'
                ? 'bg-teal-600 text-white shadow-xs shadow-teal-600/20'
                : 'text-slate-600 hover:text-teal-700 hover:bg-teal-50/60'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            AI 心靈夥伴 (心心)
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 ${
              activeTab === 'history'
                ? 'bg-teal-600 text-white shadow-xs shadow-teal-600/20'
                : 'text-slate-600 hover:text-teal-700 hover:bg-teal-50/60'
            }`}
          >
            <Calendar className="w-4 h-4" />
            我的心情紀錄
          </button>
        </div>
      </div>

      {/* Main Tab Content */}
      <div>
        {activeTab === 'checkin' && (
          <MoodCheckIn onGoToChat={() => setActiveTab('chat')} />
        )}
        {activeTab === 'chat' && <StudentAIChat />}
        {activeTab === 'history' && <StudentHistory />}
      </div>
    </div>
  );
};
