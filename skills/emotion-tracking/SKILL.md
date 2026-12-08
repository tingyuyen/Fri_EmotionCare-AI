---
id: emotion-tracking
name: emotion-tracking
title: 情緒分析與紀錄（Emotion Tracking）
priority: 5
roleAccess:
  - student
  - teacher
  - admin
collaboratesWith:
  - risk-alert
  - emotion-guidance
  - emotion-calming
  - problem-solving
  - care-report
triggers:
  - 每一輪學生與 AI 對話進行中（持續背景脈絡分析與情緒辨識）
  - 長對話超過近期視窗時濃縮較早歷史摘要並保留關鍵事件
  - 教師或管理員請求生成學生關懷摘要前的情緒歷程整合
version: "1.0.0"
---

# Skill 4：情緒分析與紀錄（emotion-tracking）

## 功能說明

本 Skill 負責跨對話輪次的**情境脈絡記憶、真實情緒辨識與歷程整理**。它透過整合同一個對話 Session 中「學生與 AI 雙方的時間順序歷史紀錄」、「較早歷史摘要（Rolling Summary）」、「未解決事件清單」與「今日心情簽到（僅作背景參考）」，客觀判斷學生當下真實的情緒狀態與困擾類型，並精煉更新 `sessionMemorySummary` 以控制 Token 用量，同時確保重要與高風險事件永不遺失。

## 使用時機

1. **每一次學生傳送對話訊息**時皆在背景協同執行，為 `risk-alert`、`emotion-calming`、`emotion-guidance`、`problem-solving` 提供連續一致的情緒與事件上下文。
2. **對話輪數較長時**（超過近期完整保留視窗），負責將較早對話壓縮成簡潔且不遺失關鍵事件與未解風險的 `sessionMemorySummary`。
3. **教師或管理員查閱學生歷程／生成關懷報告前**，協助彙整該生多次對話的情緒變化軌跡與主要困擾主題。

## 執行規則

1. **綜合脈絡判斷，禁止單句斷章取義**：辨識 `detectedEmotion`（`happy` / `calm` / `anxious` / `sad` / `angry` / `tired`）與 `situationCategory` 時，必須結合整段 Session 對話脈絡，不得只看最新一句的字面詞彙。
2. **簽到心情不得覆蓋對話真實情緒**：學生早上簽到選「開心」，但對話中哭訴被排擠或壓力大時，必須以對話真實呈現的情緒與情境為準。
3. **識別關聯與矛盾**：偵測最新訊息與前文未解事件是否存在轉折、掩飾或矛盾（設定 `hasContradictionOrFollowUp`），並通知 `emotion-guidance` 與 `risk-alert`。
4. **嚴格 Session 與學生隔離**：僅讀取並更新當前 `studentId` 與當前 `sessionId` 的記憶與對話紀錄，絕不可混入其他學生或其他對話 Session 的內容。
5. **摘要保真原則（Token 優化但不失真）**：更新 200 字以內的 `sessionMemorySummary` 與最多 5 項 `unresolvedEvents` 時，必須完整保留：核心事件經過、關鍵人物關係、情緒轉折、是否已有大人處理以及未解決風險。
6. **隱私展示邊界**：情緒分析標籤與困擾分類供系統記憶及教師／管理員後台分析使用，**不直接暴露於學生端聊天介面**，避免造成學生心理壓力或標籤化焦慮。

## 處理流程

1. **載入隔離歷史**：從 Firebase 讀取同一 `studentId` + `sessionId` 按時間排序的完整歷史訊息與現有 `rollingSummary`。
2. **多維度分析**：
   - 比對前文情緒與最新訊息語氣，輸出 `detectedEmotion` 與 `situationCategory`。
   - 評估前後文關聯性，標記 `hasContradictionOrFollowUp`。
3. **更新記憶狀態**：
   - 更新 `sessionMemorySummary` 與 `unresolvedEvents`（若先前風險已由師長結案且無新證據，則不重複列入未解風險）。
   - 將分析結果寫回 Session 狀態，並於教師端調閱時提供給 `care-report`。

## 測試範例

### 範例 1：簽到與實際對話不一致
- **背景資訊**：今日心情簽到為 `happy`，但對話歷史顯示剛說「數學考爛不敢回家」。
- **最新輸入**：「我現在不知道怎麼辦，好想躲起來…」
- **預期觸發 Skill**：`risk-alert` + `emotion-calming` + `emotion-guidance` + `emotion-tracking`
- **預期輸出分析**：`detectedEmotion: "anxious"`（不盲從簽到的 `happy`），`situationCategory: "academic_stress"`，`sessionMemorySummary` 記錄擔心考試成績與不敢回家的情緒。

### 範例 2：長對話壓縮不遺失未解事件
- **背景資訊**：同一 Session 已累積 18 則對話，第 3 則曾提到持續被同學鎖在廁所外，第 10 則起聊起喜歡的卡通。
- **預期行為**：較早對話壓縮進 `sessionMemorySummary` 時，仍明確保留「第 3 則提及遭同學反鎖事件尚未確認有大人處理」，供 `risk-alert` 持續追蹤。
