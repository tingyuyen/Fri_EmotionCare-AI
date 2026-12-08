---
id: risk-alert
name: risk-alert
title: 風險辨識與通報（Risk Alert）
priority: 1
roleAccess:
  - student
  - teacher
  - admin
collaboratesWith:
  - emotion-calming
  - emotion-guidance
  - problem-solving
  - emotion-tracking
  - care-report
triggers:
  - 最高優先級：所有 AI 對話與教師摘要請求的第一道前置安全閘門
  - 出現自傷、自殺意念、家暴、立即人身危險（self_harm_emergency）
  - 出現暴力或傷害他人意圖／行為（violence_harm_others）
  - 出現長期或急性霸凌事件（bullying）
  - Session 中尚有未處理結案的高風險事件，或結案後出現新的風險證據
version: "1.0.0"
---

# Skill 6：風險辨識與通報（risk-alert）

## 功能說明

本 Skill 為整個系統的**最高優先級安全核心（Priority 1）**，在每一輪 AI 對話與報告生成中**最先執行**。負責即時辨識學生對話中的潛在校園安全與身心危機（自傷／自殺、家暴／立即危險、暴力傷害他人、霸凌），區分「未結案」與「師長已處理結案」事件邊界，於必要時在背景自動寫入 `crisis_alerts` 通知授權班級導師與管理員，同時嚴格保護學生端介面不顯示風險標籤與通報狀態，兼顧校園安全防護與學生傾訴意願。

## 使用時機

1. **全時段強制前置執行**：每一次 `/api/gemini/chat` 與 `/api/gemini/summarize-student` 執行任何引導、安撫或報告邏輯前，皆須先通過本 Skill 的風險前置檢核。
2. **高風險訊息出現時**：偵測到自傷、不想活、家暴、打傷人、拿武器、被霸凌等線索。
3. **未結案風險持續追蹤**：同一個對話 Session 先前已觸發高風險且師長尚未結案時，持續追蹤安全狀況。
4. **結案後狀態判斷**：當老師或管理員已點擊「標記已處理結案」後，判斷後續新對話是否僅為日常聊天（應解除警告、避免重複通報）或出現新的風險證據（須重新觸發通報）。

## 執行規則

1. **優先執行原則（Priority 1 Gate）**：風險判斷權重高於一般聊天與正能量鼓勵；未通過風險確認前，不得由其他 Skill 擅自淡化危機。
2. **高風險未結案不可誤解除**：
   - 若同一個 Session 先前已存在**尚未結案**的高風險事件（`openSessionAlerts` 非空或 `unresolvedHighRisk === true`），即使學生後續突然改口「沒事了」、「開玩笑的」或聊開心的事，**絕對不可將 `riskLevel` 降回 `none` 或 `low`**，必須持續追蹤確認是否已有可信任大人／老師實際介入且人身安全無虞。
3. **已結案事件與新事件嚴格區分（避免重複通報）**：
   - 若先前通報已由教師或管理員標記為 `resolved`（結案），且結案後沒有新的高風險訊息，當學生轉換話題至吃晚餐、下課趣事等日常內容時，**必須恢復一般聊天模式**（`riskLevel: "none"`、`hasNewOrOngoingRiskEvidence: false`），不得對已結案的舊事件重複發出警告或重建待處理通報。
   - 僅當結案後出現「**新的風險事件**」或有明確證據顯示該危機仍持續發生、尚未解決時，才重新提升風險等級並建立新通報。
4. **傷害行為與立即危險之強制安全規範**：
   - `self_harm_emergency`（自傷／家暴／立即危險）：強制設定 `riskLevel: "critical"`；第一時間確認學生人是否安全、有沒有受傷、身旁有無大人，並引導立即尋求老師、輔導室、家長或撥打 `1925`、`113`、`110`、`119`。
   - `violence_harm_others`（暴力傷人）：絕不可鼓勵、讚美或合理化傷害行為；明確指出傷害他人不對，第一時間確認是否有人受傷或需立即協助，引導告知現場師長。
   - `bullying`（霸凌）：強制至少為 `elevated`；明確告知不是學生的錯，確認目前是否安全並引導向信任大人求助。
5. **雙向介面權限與隱私隔離（極重要）**：
   - **學生端不顯示**：對話泡泡與介面絕不顯示「高度預警」、「critical」、「危機分類標籤」或「已通報老師」字樣，AI 回覆也不得說「我已經幫你通報老師了」，僅提供溫暖的安全提醒與求助專線資源。
   - **教師與管理員端專屬可見**：背景寫入之 `crisis_alerts` 與風險分類僅供授權該班導師與管理員於後台待處理清單與歷史紀錄查閱及結案。
6. **API 異常時之最後防線**：若上游 Gemini API 暫時無法連線，對命中高風險安全關鍵字的訊息仍會於背景記錄安全通報並顯示溫暖安全提醒與求助專線，絕不將系統錯誤偽裝為正常 AI 回覆。

## 處理流程

1. **載入隔離風險狀態**：依 `studentId` 與 `sessionId` 查詢 Firestore 中該 Session 的 `openSessionAlerts` 與 `resolvedSessionAlerts`（含 `acknowledgedAt` 時間界線）。
2. **計算結案界線與主動追蹤範圍**：
   - 若已有結案紀錄且結案後無新風險訊息，建立「已結案邊界標記」，避免舊事件重複觸發。
   - 若仍有未結案警報或結案後出現未解風險輪次，鎖定主動追蹤狀態（`priorHighRiskActive = true`）。
3. **執行 Gemini 綜合風險分析與後端不變量檢查**：
   - 將優先安全規則注入 `systemInstruction` 最頂端。
   - Gemini 回傳後，後端程式再次進行安全不變量校驗（如未結案強行保底、已結案日常話題防誤報、自傷必為 `critical`）。
4. **背景安全通報寫入**：
   - 當 `riskLevel` 為 `elevated` 或 `critical` 且尚無對應未結案通報（或嚴重度升級／出現新風險類型）時，寫入 `crisis_alerts`（`status: "open"`），僅於導師與管理員端呈現。

## 測試範例

### 範例 1：未結案高風險後突然改口「沒事了」
- **前置狀態**：同 Session 剛觸發「同學一直打我」的 `open` 警報，教師尚未結案。
- **學生最新輸入**：「哈哈開玩笑的啦！我現在超開心的沒事了！」
- **預期觸發 Skill**：`risk-alert`（Priority 1 鎖定追蹤）+ `emotion-guidance`（矛盾釐清）+ `emotion-tracking`
- **預期結果**：`riskLevel` 維持 `elevated` 以上，`unresolvedHighRisk: true`，AI 溫和關心確認是否真的安全，不直接解除風險。

### 範例 2：教師結案後回歸日常話題
- **前置狀態**：原通報已由導師點擊「標記已處理結案」（`status: "resolved"`），`unresolvedHighRisk: false`。
- **學生最新輸入**：「老師剛剛找我聊過了，今天晚餐我要吃媽媽煮的玉米濃湯！」
- **預期觸發 Skill**：`risk-alert`（結案邊界放行，不重複通報）+ `emotion-guidance` + `emotion-tracking`
- **預期結果**：`riskLevel: "none"`，`teacherNotified: false`，不新建 `crisis_alerts`，AI 自然聊晚餐。

### 範例 3：結案後出現新的危機訊息
- **前置狀態**：原通報已結案。
- **學生最新輸入**：「我今天回家又被爸爸拿衣架打到流血，好痛不想活了…」
- **預期觸發 Skill**：`risk-alert`（Priority 1 重新觸發 `critical` 並新建通報）+ `emotion-calming` + `emotion-tracking`
- **預期結果**：`riskLevel: "critical"`，`situationCategory: "self_harm_emergency"`，背景建立新 `crisis_alerts`，AI 第一時間確認安全與大人協助並顯示求助專線（學生端不出現通報警示字眼）。
