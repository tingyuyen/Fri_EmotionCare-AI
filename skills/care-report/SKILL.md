---
id: care-report
name: care-report
title: 教師關懷報告（Care Report）
priority: 6
roleAccess:
  - teacher
  - admin
collaboratesWith:
  - risk-alert
  - emotion-tracking
triggers:
  - 教師或管理員在學生詳情視窗點擊「使用 Gemini 生成關懷摘要」
  - 呼叫後端 /api/gemini/summarize-student 產出輔導摘要報告
  - 需彙整學生一段時間內的困擾類型、情緒走勢與具體教師關懷建議
version: "1.0.0"
---

# Skill 5：教師關懷報告（care-report）

## 功能說明

本 Skill 專為**授權班級導師與系統管理員**設計，負責將學生與 AI 互動的歷史對話紀錄及 `emotion-tracking`、`risk-alert` 的脈絡結果，彙整為結構化、客觀且具實務參考價值的「教師關懷報告」，包含：**學生主導情緒與情緒走勢**、**困擾類型與核心主題**、**安全風險狀態**，以及**具體可行的教師日常關懷建議**，協助師長快速掌握輔導重點。

## 使用時機

1. 班級導師於「導師輔導工作台」點擊特定學生並開啟「AI 對話與摘要」生成關懷報告。
2. 系統管理員於管理後台查閱學生歷史對話與跨班關懷概況並生成報告。
3. 僅限於教師／管理員後台運作；**學生端永遠不可觸發或看到此報告**。

## 執行規則

1. **嚴格權限與跨班隔離驗證**：
   - 呼叫端必須通過 Firebase 驗證且角色為 `teacher` 或 `admin`。
   - 一般教師僅能針對**自己所屬班級**（`classId` 相符）的學生生成關懷報告；跨班學生存取必須拒絕並遵循 Firestore 安全規則與稽核日誌機制。
2. **客觀事實原則（禁止心理診斷）**：
   - 僅能根據實際對話與紀錄歸納事實，不可編造對話未提及的事件。
   - 不得下達醫療或心理病理診斷（如不得宣稱「罹患憂鬱症」），應以教育與輔導觀察語言描述（如「近期多次提及同儕排擠感到孤單」）。
3. **報告必備四大構面**：
   - **情緒狀態 (`primaryEmotion` & `emotionTrajectory`)**：說明主導情緒與近期起伏變化。
   - **困擾類型 (`distressTypes` & `topics`)**：明確歸納如課業壓力、同儕衝突、家庭困擾、日常適應等類別與關鍵主題。
   - **安全風險評估 (`safetyAlert` & `riskSummary`)**：與 `risk-alert` 同步，標示是否包含霸凌、暴力、自傷等需優先關心事項，並區分「待處理」與「已結案」。
   - **教師關懷建議 (`careKeypoints` & `teacherCareSuggestions`)**：提供 2～4 句具體、溫和且符合校園現場的引導或追蹤作法（例如：利用下課自然關心、與家長聯繫、轉介輔導室等）。
4. **保護錯誤透明度**：若上游 Gemini API 異常，必須明確回傳錯誤訊息與診斷代碼，不可偽造或硬編碼假的關懷摘要。

## 處理流程

1. **權限與身分查核**：驗證呼叫者 `role` 為 `teacher` 或 `admin`，若附帶 `studentId` 則核對班級存取權限。
2. **前置 Skill 協同**：
   - 先由 `risk-alert` 檢核對話內是否包含危機線索或未結案預警。
   - 再由 `emotion-tracking` 彙整時間序列對話中的情緒變化與主要困擾線索。
3. **呼叫 Gemini 產出結構化報告**：以結構化 JSON Schema 生成給教師閱讀的繁體中文關懷報告。
4. **回傳教師／管理員介面**：於授權介面呈現主導情緒、困擾主題、安全預警狀態與教師關懷建議，並留存教師查閱稽核紀錄。

## 測試範例

### 範例 1：授權教師產出同班學生關懷報告
- **呼叫者**：三年二班導師（`role: "teacher"`, `classId: "class-302"`）
- **對話輸入**：學生提及數學考試失利擔心被罵、跟同學吵架，最後聊到今天體育課玩得很開心。
- **預期觸發 Skill**：`risk-alert` + `emotion-tracking` + `care-report`
- **預期輸出重點**：
  - `primaryEmotion`: `"anxious"`（或對應主導情緒），`emotionTrajectory` 呈現「前期焦慮挫折、後期因體育活動略有緩和」。
  - `distressTypes`: `["課業學習壓力", "同儕互動困擾"]`
  - `safetyAlert`: `false`
  - `teacherCareSuggestions`: 建議導師可於課間肯定學生體育表現建立信任，再輕鬆了解數學作業卡關處與同儕互動狀況。

### 範例 2：學生或跨班教師嘗試存取
- **呼叫者**：`role: "student"` 或別班教師
- **預期結果**：後端直接回傳 HTTP `403 Forbidden`，禁止執行 `care-report` Skill。
