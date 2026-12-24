# 實作計畫：遊戲 2 你畫我猜傳話

依據 `docs/SPEC.md`「遊戲 2：你畫我猜傳話（多機）」。這份是計畫，還沒有任何實作。

## 會改變什麼

首頁多一款遊戲 `telephone`（`/telephone`）。主機開房，顯示 4 碼房號和 QR code，3–10 支手機加入。每人畫、猜交替，每條傳遞鏈經過每個人一次後回到出題者，最後由主機逐頁翻閱回顧。全程不用伺服器，signaling 走 Trystero 預設的 Nostr 公共 relay。

## PR 清單（依落地順序）

| id | 名稱 | 依賴 | 分支起點 | 需要 operator 看過才合併 |
|----|------|------|----------|------|
| T0 | WebRTC 實機驗證 spike（不合併） | 無 | main | 不合併，只交結果 |
| T1 | 抽出共用：題庫、螢幕常亮 | 無 | main | 否（行為不變） |
| T2 | 畫布 | 無 | main | 是 |
| T3 | 連線：開房、房號、QR、加入 | T0 結果通過 | main | 是 |
| T4 | 玩家暱稱與大廳名單 | T3 | T3 | 是 |
| T5 | 流程：題庫模式，畫／猜輪轉與計時 | T1、T2、T4 | T4 | 是 |
| T6 | 回顧 | T5 | T5 | 是 |
| T7 | 自己出題模式 | T6 | T6 | 是 |
| T8 | 斷線保留位置與重新加入 | T7 | T7 | 是 |
| T9 | 主機斷線時換主機 | T8 | T8 | 是 |

```
main ─┬─ T0（spike，結果寫回本檔）──gate──┐
      ├─ T1 ─────────────────────────────┤
      ├─ T2 ─────────────────────────────┤
      └──────────────── T3 ─ T4 ─────────┴─ T5 ─ T6 ─ T7 ─ T8 ─ T9
```

T1、T2 和 T0 可以平行。T5 之後都改 `game.ts` 的狀態機，所以串行，不平行。

### 每個 PR 可以動的檔案

| id | 檔案 |
|----|------|
| T1 | `src/games/banks.ts`（由 `charades/banks.ts` 搬來）、`src/games/banks.test.ts`、`src/lib/useWakeLock.ts`、`src/games/charades/*` 的 import |
| T2 | `src/games/telephone/drawing.ts`、`drawing.test.ts`、`Canvas.tsx`、`Toolbar.tsx`、`index.tsx`、`src/games/registry.ts` |
| T3 | `package.json`（`trystero`、`uqr`）、`src/games/telephone/net.ts`、`protocol.ts`、`protocol.test.ts`、`roomCode.ts`、`roomCode.test.ts`、`Lobby.tsx`、`Join.tsx`、`index.tsx`、`src/games/registry.ts` |
| T4 | `player.ts`、`player.test.ts`、`NameForm.tsx`、`Lobby.tsx`、`protocol.ts`、`index.tsx` |
| T5 | `chain.ts`、`chain.test.ts`、`game.ts`、`game.test.ts`、`Step.tsx`、`Setup.tsx`、`protocol.ts`、`index.tsx`、`Lobby.tsx`、`Join.tsx`、`Canvas.tsx`；刪除 T2 的 `CanvasSandbox.tsx` |
| T6 | `Review.tsx`、`game.ts`、`game.test.ts`、`protocol.ts`、`index.tsx` |
| T7 | `game.ts`、`game.test.ts`、`chain.ts`、`Setup.tsx`、`Step.tsx`、`protocol.ts` |
| T8 | `game.ts`、`game.test.ts`、`net.ts`、`protocol.ts`、`index.tsx`、`Lobby.tsx` |
| T9 | `host.ts`、`host.test.ts`、`net.ts`、`protocol.ts`、`index.tsx` |

## 資料形狀（先定，後面每個 PR 都照這個）

```ts
type PlayerId = string & { readonly __brand: 'PlayerId' } // 隨機產生，存 localStorage，重連時靠它認人
type Player = { id: PlayerId; name: string; online: boolean }

// 畫布：向量筆畫，不傳點陣圖。座標正規化到 0–1000 的整數，畫布固定 3:4，各手機尺寸不同也能還原
type Stroke = { color: number /* 0–7 */; size: number /* 0–2 */; erase: boolean; pts: number[] /* x0,y0,x1,y1… */ }
type Drawing = Stroke[]

type Prompt = { kind: 'word'; word: string } | { kind: 'hand'; drawing: Drawing }
type Page = { by: PlayerId; kind: 'draw' | 'guess'; drawing: Drawing } // 空白 = []
type Chain = { owner: PlayerId; prompt: Prompt; pages: Page[] }

type HostState =
  | { phase: 'lobby'; players: Player[] }
  | { phase: 'step'; players: Player[]; chains: Chain[]; step: number; shift: 0 | 1; endsAt: number; submitted: PlayerId[] }
  | { phase: 'review'; players: Player[]; chains: Chain[]; chain: number; page: number }
```

規則用算式表達，不寫分支：

- 第 `s` 步，第 `i` 條鏈（出題者 `players[i]`）在 `players[(i + s + shift) % N]` 手上。題庫模式 `shift = 0`，`N` 步內每條鏈剛好經過每人一次（拉丁方陣）。自己出題 `shift = 1`（D7）：寫題目算出題者經過自己那條鏈，之後 `N − 1` 步經過其他人，每條鏈仍剛好經過每人一次、沒有人拿到自己的鏈。單元測試對 N = 3…10 全數驗證
- 第 `s` 步的種類：`s` 為偶數是畫，奇數是猜
- 第 0 步看到 `chain.prompt`；第 `s > 0` 步看到 `chain.pages[s - 1]`

協定是「邏輯星狀」。Trystero 預設是全連網（mesh，已讀 0.27.0 README 確認），但只有主機發的訊息算數：

- 玩家 → 主機：`hello { playerId, name }`、`submit { step, drawing }`
- 主機 → 玩家：`roster { players }`、`task { step, kind, remainingMs, show }`、`progress { submitted }`、`review { chain, page, content }`
- 計時只由主機決定。`task` 帶剩餘毫秒數，不帶絕對時間，避免手機時鐘不同步。玩家端時間到自動送出；主機在截止後再等 3 秒，沒收到就填空白畫布
- 每則主機訊息都帶 `term`（主機任期，從 0 起算）。玩家只接受目前看過最大的 `term`。T3 起就帶這個欄位，T9 換主機時才不用回頭改協定
- 主機另外廣播 `replica { term, state }`：每次狀態改變，把 `HostState` 的變動送給所有人保存，玩家畫面不顯示。這是 T9 換主機用的備份，T9 才加
- 所有收到的訊息在 `protocol.ts` 解析一次，格式不對就丟掉。內部程式信任型別

## 假設，先驗證（T0 的工作）

以下是 Trystero 免費 signaling 與 WebRTC 在手機上的行為，**全部是假設，先驗證**。T0 量完才開始 T3。

| id | 假設 | 怎麼驗 | 不成立時 |
|----|------|--------|----------|
| A1 | 同一個 Wi‑Fi，不用 TURN 也能連上（iPhone↔Android、iPhone↔iPhone） | `getStats()` 讀選中的 candidate pair，記下類型（host / srflx）；各組合連 5 次 | 停下，由你決定要不要接 TURN（例如 Cloudflare TURN 免費額度） |
| A2 | 用行動網路時可能連不上 | 先在 Wi‑Fi 載入頁面，關掉 Wi‑Fi 再按加入；兩支手機都用行動網路、一支 Wi‑Fi 一支行動網路，各試 5 次 | 預期會失敗。結果只決定大廳的提示文字 |
| A3 | 預設 Nostr relay 在台灣能用，加入到連上 p50 < 5 秒 | 記錄按下加入到主機看到玩家的毫秒數，連 10 次 | 改用 MQTT strategy 或自訂 relay 清單，再量一次 |
| A4 | 10 支裝置全連網（45 條連線）在手機上撐得住，10 人都連上 < 15 秒 | 實機加桌機分開的 Chrome profile 湊 10 個；記錄全員到齊時間與主機手機的 CPU | 試 `scale()` plugin；還不行就把上限降到 8 人（你決定） |
| A5 | 約 50 KB 的訊息用 `makeAction` 傳得完整（Trystero 說會自動分塊） | 傳一份 90 秒的塗鴉資料，比對雜湊，記錄時間 | 自己分塊，或壓縮座標 |
| A6 | iPhone 鎖屏或切到背景後，連線會斷；回到前景後 Trystero 會重新加入房間 | 鎖屏 10 秒、60 秒後解鎖，記錄 `onUserLeave`、`onUserJoin` 何時觸發、是否自動回來 | T8 改成回前景時手動重新 `joinRoom` |
| A8 | 主機離開後，其他玩家之間的連線還在（全連網）；`onUserLeave` 在主機關分頁、鎖屏、斷 Wi‑Fi 三種情況下各多久觸發 | 4 支裝置，主機分別做三種離開，記錄其他人收到離開事件的秒數，以及彼此還能不能互傳 | 換主機改成全員重新 `joinRoom` 後再選；觸發太慢就加自己的心跳 |
| A7 | 同一個瀏覽器 profile 的分頁共用 Trystero `userId`（README 有寫） | 開兩個分頁看 `getSelf()` | 桌機測試一律用不同 profile 或無痕視窗；遊戲自己的 `PlayerId` 也照此規則測 |

T0 做法：在 `spike/webrtc` 分支加一個只有按鈕和數字的頁面，用 `pnpm dev:https` 在區網開。不合併、不部署。量到的數字填回本檔下方「T0 結果」，T3 的效能基準就用這些數字。

## T0 結果

每格填次數、成功數、p50 時間、candidate 類型。

第一輪（2026-12-23）：iPhone「14」（iOS 18.7）、iPhone「2」（iOS 18.5），都用 Brave；Mac Chrome 3 個分頁（identity none），同一個 Wi‑Fi。第一輪的「複製紀錄」沒帶出 candidate 類型（已修），所以 candidate 欄都是空的。

| 組合 | 成功 / 次數 | p50 連線時間 | candidate |
|------|-------------|--------------|-----------|
| iPhone ↔ Android，同 Wi‑Fi | 未測（第一輪沒有 Android） | | |
| iPhone ↔ iPhone，同 Wi‑Fi（Brave ↔ Brave，第三輪「重整再加入」） | 11 / 11 | 1783 ms（1721–1989） | 兩端 14 筆：host/srflx 13、host/prflx 1，沒有 host/host |
| iPhone Safari ↔ iPhone Brave，同 Wi‑Fi（第三輪） | 6 / 6 | 1684 ms（1574–1775） | 兩端 8 筆：host/srflx 7、host/prflx 1 |
| iPhone ↔ iPhone，同 Wi‑Fi（第一輪，同一頁離開再加入） | 9 / 9 | 2079 ms（1686–3544） | 未記錄 |
| Mac Chrome ↔ iPhone，同 Wi‑Fi | 4 / 4 | 1772、1838、2483、2906 ms | 未記錄 |
| 行動網路 ↔ 行動網路 | 未測 | | |
| Wi‑Fi ↔ 行動網路 | 未測 | | |
| 10 裝置到齊 | 未測；最多 5 個裝置同房（2 iPhone + 3 個 Mac 分頁），全部互連 | | |
| 50 KB 傳輸 | 57.2 KB，iPhone → 1 iPhone + 2 Mac 分頁，雜湊 3 / 3 一致 | 來回 158–165 ms（含對方算雜湊、回 ack） | |
| 鎖屏 10 秒 / 60 秒 | 10 秒未測；Safari 鎖屏 68 秒 1 次：解鎖後 10.8 秒自動連回，不用重新整理或按鈕 | | |
| 主機離開（關分頁 / 鎖屏 / 斷 Wi‑Fi） | 未測 | | |

第一輪的其他觀察：

- 按「離開」正常離開時，對方 28–146 ms 內收到 `onPeerLeave`（7 次）
- iPhone「2」切到背景 57.6 秒：其他 3 個裝置在 11.7–12.9 秒後收到它離開。它自己回到前景時，才在 55 ms 內收到其他人離開，沒看到 Trystero 自動重連
- 回到前景 0.85 秒後頁面被重新載入。原因是 Vite dev server 的 client 在 WebSocket 斷線後會自動 `location.reload()`（讀 `vite/dist/client/client.mjs` 確認，屬於推論，沒有在手機上單獨重現）。`spike/webrtc` 已在 https 模式關掉 dev WebSocket，第二輪重測
- 重新載入後手動按加入，1.8–2.2 秒內 3 個裝置全部連回。`identity: local` 下 `userId` 跨重新載入不變，`peerId` 會換（A7 相關，也是 T8 的前提）
- `identity: none` 時，同一個 Mac Chrome 的兩個分頁拿到不同的 `userId`，可以拿來湊桌機人數
- Mac Chrome 的背景分頁停在背景好幾分鐘仍保持連線，也收得到 57 KB
- A3（p50 < 5 秒）：iPhone 之間 9 次 p50 2.1 秒，通過，但樣本只有 9 次。A5：通過，只有 1 次樣本。A1：iPhone 之間不用 TURN 能連上，但 Android 和 candidate 類型還沒量，T3 的前提還沒滿足

第二輪（2026-12-23，同兩支 iPhone）與桌機對照：

- iPhone「2」在同一頁按「離開再加入」2 次，都在約 16 秒時報 `peer-connect-failed`（SDP 已交換，ICE 連不上）。1 次在 19.5 秒自己重試連上，1 次到紀錄結束都沒連上
- candidate 配對是 host/srflx（2 次）和 host/prflx（1 次），沒出現 host/host。推論：兩支 iPhone 在這個 Wi‑Fi 上是繞路由器的對外位址連線（NAT hairpin），不是區網直連
- 桌機兩個 Chrome 視窗對照：同一頁「離開再加入」前 2 次失敗、後 6 次成功；重新整理頁面後加入（`peerId` 會換）6 / 6 成功，1.5–1.8 秒，host/host
- 合計同一頁、同一個 `peerId` 重新加入 18 次，4 次在 16 秒左右失敗；重新整理後加入 7 次全部成功。失敗是間歇的，原因未定（推論：relay 上前一次的 offer 還沒過期，被拿來配對）
- 影響：A1、A3 改用「重整再加入」量，代表一個新玩家加入。T8「回到前景後重新加入」若在同一頁沿用 `peerId`，可能碰到這個失敗；T8 開始前要有第三輪的資料再決定做法
- 第二輪的第一次加入記成 8503 ms，但包含等另一支手機進房的 6.8 秒，不算樣本

第三輪（2026-12-23，同兩支 iPhone，量測頁已記 ICE 細節）：

- 「重整再加入」Brave ↔ Brave 11 / 11、Safari ↔ Brave 6 / 6，全部在 2 秒內連上。量測頁當時顯示 7 / 11、4 / 6，是頁面的 bug：連上後 1.5 秒內就重整，那筆沒存到（已修）。上表是逐筆從紀錄重算的
- 加入的 1.7 秒裡，ICE 本身只佔 0.04–0.9 秒（從 RTCPeerConnection 建立到 connected），其餘是經 Nostr relay 交換 SDP 的時間
- iPhone 之間不論 Brave 或 Safari，都沒有出現 host/host。推論：iOS 用 mDNS 隱藏 host candidate，兩支手機在這個 Wi‑Fi 互相解析不到，只能走 srflx（經路由器對外位址折返，需要路由器支援 NAT hairpin）或 prflx。這台路由器可以；換一台不支援 hairpin 或開了用戶端隔離的 Wi‑Fi，可能就連不上，只能靠 TURN（D5 目前決定不接）
- A6，Safari 鎖屏 68 秒、解鎖後不動：對方在鎖屏後 6.5 秒 ICE 斷線、11.5 秒收到離開。解鎖後 Safari 自己先顯示還有 1 人，5 秒後 ICE 斷線、10 秒後收到離開，緊接著 Trystero 用同一個 `peerId` 自動重連，解鎖後 10.8 秒連回，沒有重新載入。只有 1 次樣本
- 對 T8 的意思：只靠 Trystero，解鎖到連回約 11 秒，已經超過 T8 暫定的 10 秒門檻。T8 可以考慮回到前景時主動檢查連線，或直接重新整理頁面再加入（重整後加入目前 24 / 24 成功，約 1.7 秒加上載入時間）
- 判定：A3 通過（iPhone 之間 p50 1.8 秒，門檻 5 秒）。A1 iPhone 之間通過，但依賴 NAT hairpin，Android 未測。A5 通過（1 次）

---

## T1 抽出共用：題庫、螢幕常亮（已合併，PR #1）

- [x] 依賴：無
- [x] 檔案：`charades/banks.ts` → `src/games/banks.ts`；`charades/useWakeLock.ts` → `src/lib/useWakeLock.ts`；更新 charades 的 import
- [x] 這次的改變：SPEC 寫「第二款遊戲真的用到時才抽出來」，現在用到了。只搬檔，不改邏輯
- [x] 看到的結果：比手畫腳的行為完全不變
- [x] 單元：`pnpm test` 全綠，`banks.test.ts` 跟著搬
- [x] 實機：桌機 Chrome 開 `/charades`，選內建題庫、匯入一份自訂題庫，開始一回合到結束。通過條件：和 main 一樣，console 沒有錯誤。結果：通過，另有獨立驗證 PASS（PR #1）
- [x] 效能：不適用，只搬檔

## T2 畫布（已合併，PR #2）

- [x] 依賴：無
- [x] 檔案：`drawing.ts`、`drawing.test.ts`、`Canvas.tsx`、`Toolbar.tsx`、`CanvasSandbox.tsx`（只在 `import.meta.env.DEV` 掛上，T5 刪除）、`index.tsx`、`registry.ts`
- [x] 這次的改變：3:4 畫布，8 色、3 種粗細、橡皮擦、復原、清空。用 Pointer Events，`touch-action: none`。筆畫存成上面的 `Stroke`，畫面由筆畫重畫。橡皮擦是 `destination-out` 的筆畫，所以復原也能復原擦掉的部分。8 色從主題的藍、粉紅油墨出發，加 6 個可辨識的顏色
- [x] 看到的結果：開發模式下 `/telephone` 是一張可以畫的畫布
- [x] 單元：`drawing.ts` 的座標正規化與還原、復原、清空、序列化來回一致；同一份筆畫在 300px 和 600px 寬重畫，取樣點的位置一致
- [x] 實機：iPhone 和 Android 各畫 30 秒，換色、換粗細、擦、復原 5 次、清空。通過條件：畫筆跟手、頁面不捲動不縮放、復原一步撤一筆、轉橫再轉直內容不變。結果：operator 真機通過（2026-12-24），Android 未測
- [x] 效能：指標是連續作畫時的長影格比例。工具用 chrome-devtools trace（桌機 4 倍 CPU 降速）加 Android 遠端除錯。基準先量同一頁的空白畫布。超過 16.7 ms 的影格多於 5% 就算失敗。另量 90 秒塗鴉序列化後的大小，超過 64 KB 算失敗。結果：長影格 0.91%（基準 0%），90 秒塗鴉 56.8 KB；用 requestAnimationFrame 間隔量，Android 遠端除錯未做（PR #2）

## T3 連線：開房、房號、QR、加入（PR 待合併）

- [x] 依賴：T0 結果通過（至少 A1、A3、A5）。A1 的 Android 留到驗收
- [x] 檔案：見上表。新增依賴 `trystero`（0.27.0）和 `uqr`（產生 QR SVG，零依賴）。純函式（`applyPeer`、`countUsers`、`pickHost`、`olderHost`）放在 `protocol.ts`
- [x] 這次的改變：`net.ts` 包住 Trystero，只露出 `send`、`onMessage`、`onPeer`、`leave`；`appId` 是固定字串 `party-games/telephone`，不用網域，讓 localhost、區網 IP 和正式網址在同一個命名空間；房間名用房號。主機按「開房」產生 4 碼房號，畫面顯示房號和 QR（連到 `/telephone?room=1234`）。玩家輸入房號或掃 QR 加入，網址的 `room` 參數是玩家模式的唯一來源，所以重整會回到同一房。房號重複時（另一台較早開的主機已在該房），主機自動換號。主機以 distinct `userId` 計人數，重整中的玩家不會算兩次
- [x] 看到的結果：主機畫面顯示「已連線 N 人」，玩家畫面顯示「已連上主機」；離線時顯示「需要網路連線」；玩家 15 秒還沒連上會多一行「連不上嗎？請和主機連同一個 Wi‑Fi」（D5）
- [x] 單元：房號是 4 位數字（D2）；`protocol.ts` 對格式錯誤的訊息回傳失敗。`pnpm test` 6 檔 114 測試全綠
- [ ] 實機：兩支手機同 Wi‑Fi，A 開房，B 掃 QR；C 手動輸入房號。通過條件：A 看到 2 人，B、C 看到已連上；B 重整頁面後 A 仍是 2 人。桌機結果（2026-12-24）：chrome-devtools 3 個 isolated context，房號 2685，QR 解碼為 `/telephone?room=2685`，全部通過；B 重整時 A 短暫顯示 1 人 1.5 秒後回到 2 人。手機（含 Android）留到驗收
- [x] 效能：指標是按下加入到主機看到玩家的時間。基準是 T0 的 A3 p50（1.8 秒），超過兩倍（3.6 秒）或超過 10 秒算失敗。桌機結果：B 經 QR 連結 1586 ms（含載入頁面），C 手動輸入 1295 ms，B 重整後 1506 ms，各 1 次樣本。C 斷網再恢復後 6.8 秒才再顯示已連上，主機那邊 0.6 秒內回到 2 人，原因未查

## T4 玩家暱稱與大廳名單（PR 待合併）

- [x] 依賴：T3
- [x] 檔案：`player.ts`、`player.test.ts`、`NameForm.tsx`、`Lobby.tsx`、`Join.tsx`、`protocol.ts`、`protocol.test.ts`、`index.tsx`（多動了 `Join.tsx`，玩家端要送 `hello`、顯示名單）
- [x] 這次的改變：進房前填暱稱，存在 localStorage，下次自動帶入。第一次進遊戲時產生 `PlayerId` 存起來（用 `getRandomValues`，因為區網 http 不是 secure context，沒有 `randomUUID`）。玩家收到主機的 `host` 後回 `hello`，主機維護名單並廣播 `roster`。主機也是玩家，排第一個。第 11 人收到 `full`，畫面顯示「房間已滿」。滿 3 人才能按開始（按下去的動作在 T5）。T3 的 `applyPeer`、`countUsers` 由名單取代，已刪除
- [x] 看到的結果：所有手機看到相同的名單，主機標上「主機」，自己標上「（你）」
- [x] 單元：暱稱讀寫、去頭尾空白、長度上限 12 個字元（emoji 算一個）；名單加入、重複 `hello` 不會多一人、滿 10 人拒絕。`pnpm test` 7 檔 176 測試全綠
- [ ] 實機：3 支裝置進房，看名單一致；關掉其中一支重開，暱稱自動帶入。通過條件：名單一致，開始鈕在第 3 人進來時才亮。桌機結果（2026-12-24）：chrome-devtools 3 個 isolated context，房號 3408，A 開房、B 走 QR 連結、C 手動輸入，三台名單都是「阿明、小美🎨、大雄」，開始鈕在第 3 人時由「還差 2 人」變成「開始」。B 重整後不再問暱稱，主機每 100 ms 取樣 95 次，名單沒有重複過；但 B 重整時主機有 2.1 秒只剩 2 人，B 回來後排到最後。手機留到驗收
- [x] 效能：不適用，名單訊息小於 1 KB

## T5 流程：題庫模式，畫／猜輪轉與計時（PR 待合併）

- [x] 依賴：T1、T2、T4
- [x] 檔案：`chain.ts`、`chain.test.ts`、`game.ts`、`game.test.ts`、`Step.tsx`、`Setup.tsx`、`protocol.ts`、`protocol.test.ts`、`index.tsx`；刪除 `CanvasSandbox.tsx`。多動了 `Lobby.tsx`（主機的遊戲狀態與開始鈕）、`Join.tsx`（玩家收 `task`）、`Canvas.tsx`（沒有畫筆時只顯示，用來顯示上一頁）
- [x] 這次的改變：`game.ts` 是主機的純 reducer，事件只有 `submit` 和 `tick`。和上面的資料形狀有兩處不同：送出名單不另外存，由「鏈的頁數是否超過目前步驟」推出，免得兩份狀態不同步；大廳名單已經在 `Roster`，所以 `Game` 只有 `step` 和 `done` 兩種 phase（T6 把 `done` 換成 `review`）。協定多了 `done`，`task` 多帶 `total`（總步數）。主機在大廳按「開始」進設定頁，選題庫和秒數（畫 60／90／120，猜 30／60／90，預設 90／60），題數少於人數的題庫不能選。遊戲中途重整的玩家重新拿到當下的 `task`，不在這局的人送 `hello` 會被忽略
- [x] 看到的結果：3 人可以從開房玩到最後一步
- [x] 單元：`chain.test.ts` 對 N = 3…10 驗證每條鏈經過每人一次、每一步每人剛好拿一條、最後一步完畢後回到出題者；`game.test.ts` 驗證時間到加 3 秒寬限後填空白、重複送出只算一次、舊步驟的 `submit` 被忽略，並對 3、4、5、10 人跑完整局比對每人每步看到的內容。`pnpm test` 9 檔 244 測試全綠
- [ ] 實機：3 支裝置玩完一局，其中一人刻意不送出。通過條件：每人每步看到的內容符合算式；不送出的人那一頁是空白；畫 90 秒倒數跑完會自動送出。桌機結果（2026-12-24）：chrome-devtools 3 個 isolated context，房號 8944，畫 90／猜 60。第 1 步 C 不動，第 2 步剛好在 90 秒截止時開始（不是截止後 3 秒），所以那頁是 C 的手機自己送出的；拿到 C 那條鏈的 A 看到空白畫布（0 個上墨像素，顯示「空白」）。第 2、3 步每人「上一頁」的圖都和算式指定的前一位玩家畫的一致。全員送出時第 2 步 44.6 秒就推進（D3）。三台最後都到「全部完成」，沒有錯誤。手機留到驗收
- [ ] 效能：指標是主機推進到所有玩家顯示新題目的時間，10 裝置。超過 2 秒算失敗。基準是 T0 的 A5 傳輸時間。桌機 3 個 context 時，各台換步的時間差都在 50 ms 取樣間隔內（最大 26 ms，1 局），10 裝置未量

## T6 回顧（PR 待合併）

- [x] 依賴：T5
- [x] 檔案：`Review.tsx`、`game.ts`、`game.test.ts`、`protocol.ts`、`protocol.test.ts`。多動了 `reviewView.ts`（玩家端把 `review` 訊息折進畫面的純函式）、`reviewView.test.ts`、`Lobby.tsx`（主機的翻頁與送訊息）、`Join.tsx`（玩家收 `review`）、`Canvas.tsx`（唯讀畫布可以自己命名）。`index.tsx` 沒動
- [x] 這次的改變：T5 的 `done` 拿掉。最後一步結束後，`Game` 直接進 `{ phase: 'review', chain: 0, page: 0 }`，翻過最後一條鏈的最後一頁進 `{ phase: 'end' }`。每條鏈有 N+1 頁：第 0 頁是題目（出題者的字），第 k 頁是 `pages[k-1]`。翻頁是主機 reducer 的事件 `next`、`prev`，所有位置排成一個數字（`chain * (N+1) + page`，結束 = `N * (N+1)`），加減 1，邊界不用各寫一個分支（T7 的 D7 之後，每條鏈的頁數是 `pageCount`：題庫模式 N+1，自己出題 N，公式裡的 N+1 換成它）。協定拿掉 `done`，多了 `review { term, chain, page, total, content }`（只帶這一頁，`content` 是題目字或一張畫，連同做這頁的人的暱稱和 畫／猜）、`end`、`lobby`（再玩一局）。翻頁時同一條鏈只送新的那一頁；翻到另一條鏈（含往回翻）或從結束往回翻，送這條鏈第 0…p 頁，一頁一則，因為玩家端只留目前這條鏈（D6），往回跨鏈時它手上沒有前面幾頁。遊戲中途重整的玩家送 `hello`，主機補給它第 0…p 頁，或 `end`。玩家畫面把頁面存成 `Map<頁碼, 內容>`，同一條鏈保留較前面的頁、丟掉比新頁大的頁，換鏈就重來。主機畫面和玩家一樣，加「上一頁」「下一頁」；結束畫面有「再玩一局」（回大廳，名單、題庫、秒數都留著，設定頁關掉；送 `lobby` 加一份 `roster`，玩家回到名單）、「上一頁」、「關房」。回顧時螢幕保持常亮（`useWakeLock` 本來就跟著 `game !== null`）
- [x] 看到的結果：所有手機同步翻頁，前面的頁留在上面，最新一頁捲到可見處
- [x] 單元：翻頁邊界（第一頁不能往前、最後一條鏈最後一頁後是結束、跨鏈往前往後、從結束往回），N = 3、4、10 的完整翻頁依序走過每個（鏈, 頁）各一次，再倒著走回來；回顧每頁的內容等於鏈裡存的（第 0 頁是題目字，第 k 頁是 `pages[k-1]`）；T5 的整局測試改成結束在回顧第 0 條第 0 頁；`review`、`end`、`lobby` 訊息的格式錯誤測試（頁碼和種類不符、鏈或頁超出、暱稱空白、壞筆畫等 23 種）；玩家端折疊規則（`reviewView.test.ts`）。`pnpm test` 10 檔 286 測試全綠，`pnpm lint`、`pnpm build` 通過
- [ ] 實機：3 支裝置玩完一局後翻完所有鏈。通過條件：每次翻頁三支畫面一致，內容與當時畫的一致。桌機結果（2026-12-24）：chrome-devtools 3 個 isolated context（主機 阿明、小美、大雄），題庫電影、畫 60／猜 30，每人每步畫不同的形狀。第 3 輪房號 9440，翻 22 次（正向 12 次到結束，往回 5 次含跨鏈，再正向 5 次到結束）：三台畫面（頁碼、標籤、字、畫布像素雜湊）44 / 44 一致；三台共 159 頁和當時畫的形狀比對（標籤、作者、筆跡外框誤差 0.01 以內）0 筆不符。第 2 輪（房號 2594）小美在第 2 條第 3 頁重整，1546 ms 後畫面回到完整的前 3 頁，雜湊和主機、大雄一致。再玩一局後三台都是同一份名單、主機 `3 / 10 人`，設定頁上次選的題庫和秒數還在。console 只有 relay 的 WebSocket 警告，`__verify.errors()` 三台都是空的。過程中找到並修掉 1 個 T5 留下的洞：中途重整的玩家回來時主機沒更新自己畫面上的名單，再玩一局後主機只顯示 2 人、玩家顯示 3 人（第 1 輪，證據在 `verify-runs/2026-12-24-telephone-review/run1-before-fix`）；另有 1 次像素雜湊不一致（第 2 輪，往回翻到一頁），原因是推論：量測用的 `getImageData` 讀了兩次後，Chrome 把畫布從 GPU 改成 CPU 繪製，下一次重畫的抗鋸齒不同，不是 app 的問題。在隔離的畫布上用 app 自己的 `drawAll` 重現了同樣的差異（同一筆跡有墨像素 23496、23496、23935），量測改讀副本後第 3 輪沒有再出現。桌機沒有驗到：Wake Lock、手機網路、10 人。手機留到驗收
- [ ] 效能：指標是主機按下一頁到玩家顯示的時間。超過 1 秒算失敗。桌機結果：主機點擊事件到玩家 DOM 更新，兩位玩家 44 個樣本（第 3 輪）p50 3 ms、最大 5 ms；往回送整條鏈（每次 4 則）的 4 個樣本 5 ms；第 2 輪 44 個樣本 p50 4 ms、最大 9 ms。這是同一台機器上的 data channel 加 React 更新，不含繪製和 Wi‑Fi，只能說程式本身沒有拖慢，不代表手機。10 台和真機的數字留到驗收

## T7 自己出題模式（PR 待合併）

- [x] 依賴：T6
- [x] 檔案：`game.ts`、`game.test.ts`、`Setup.tsx`、`Step.tsx`、`protocol.ts`、`protocol.test.ts`。多動了 `Lobby.tsx`（設定頁的出題方式、開局、把寫題目的 `task` 與 `progress` 送出去）、`Join.tsx`（玩家收 `write` 任務）、`Review.tsx`（第 0 頁可以是一張畫）、`reviewView.test.ts`（內容形狀改了）。`chain.ts` 只改註解，算式沒變：位移由 `game.ts` 傳進去（`step + shift`，D7）。D7 又多動了 `chain.test.ts`、`reviewView.ts`、`Step.tsx`（等其他人的分母）
- [x] 這次的改變：`Prompt` 照資料形狀多了 `{ kind: 'hand'; drawing }`，`startGame` 改成收 `Prompt[]`。`Game` 多一個 phase `write`（`written[i]` 是第 i 位玩家寫的題目，沒交是 `null`），交題、時間到、全員交齊都由同一個 reducer 處理：每人只能交一次，全員交齊就提早進第 0 步（D3），截止後再等 `GRACE_MS`，沒交的人題目填空白。離開寫題目階段只是用這些題目呼叫 `startGame`，所以和直接用同樣的手寫題目呼叫 `startGame` 開局完全相同（有測試比對）。寫題目的時間用設定頁選的「猜」秒數。協定把「這一份是給哪一步」收成 `Slot = 'write' | number`：`submit.step` 和 `progress.step` 都可以是 `'write'`，數字照舊代表第幾步，所以寫題目階段收到第 0 步的 `submit`、或第 0 步時收到寫題目的 `submit`，reducer 都因為 slot 不符而忽略。`task` 多一種 `kind: 'write'`，沒有 `step` 和 `show`。回顧第 0 頁的內容從 `{ kind: 'prompt', by, word }` 改成 `{ kind: 'prompt', by, prompt }`（`prompt` 就是 `Prompt`）。設定頁多「出題方式」：題庫（預設）／自己出題；選自己出題時題庫清單藏起來，「題庫字數少於人數」的限制不適用，並提示寫題目的時間和猜一樣長。畫面：寫題目頁頁首是「寫題目」，說明「寫一個字或一句話，讓下一個人畫出來」，畫布上方什麼都沒有；第 0 步顯示名單上前一位寫的題目（D7），當作畫布上方的小圖（無障礙名稱「題目」），文字「把左邊寫的題目畫出來」，空白題目顯示「空白」和「題目是空白，想畫什麼都可以」；回顧第 0 頁顯示那張畫。寫題目中重整的玩家拿回寫題目任務和剩下的時間
- [x] 看到的結果：主機設定頁可以切換兩種出題方式
- [x] 單元：沒寫的人題目是空白、流程照常跑到回顧（一位沒寫，和全員沒寫各一個）；離開寫題目階段等於用同樣的手寫題目呼叫 `startGame`（帶 `shift: 1`；全員交齊和時間到兩條路，3 與 5 人）；寫題目的提交規則（只算一次、題目留空也只算一次、不在局內的人、第 0 步的 `submit` 在寫題目階段被忽略、第 0 步開始後遲到的寫題目 `submit` 被忽略、翻頁在寫題目階段被忽略、全員交齊提早進第 0 步、截止加寬限後填空白）；3 與 5 人的整局自己出題，逐步比對每個人看到的內容（寫題目任務、第 0 步看到名單上前一位寫的、之後看到上一位做的、共 N−1 步、回顧每條鏈 N 頁、第 0 頁是手寫題目）；`write` 任務、`'write'` 的 `submit` 與 `progress`、手寫題目的 `review` 的格式錯誤測試（未知 slot、`null`、缺總人數、負的剩餘時間、手寫題目缺畫或壞筆畫、舊的 `word` 平面格式等）。D7 後多的：N = 3…10 的自己出題，每條鏈經過每人一次（寫題目那次算出題者）、沒有人拿到自己的鏈、第 0 步第 i 條鏈在第 i+1 位手上（`chain.test.ts`、`game.test.ts`）；3 人自己出題回顧的翻頁邊界（每條鏈 3 頁、跨鏈、結束）和 N = 3…10 正向再倒著走完每個（鏈, 頁）；`task` 的 `players` 與 `total`、`review` 的 `pageCount`（含 N−1 步的短鏈）的解析與格式錯誤測試。`pnpm test` 10 檔 389 測試全綠，`pnpm lint`、`pnpm build` 通過
- [ ] 實機：3 支裝置用自己出題玩一局到回顧。通過條件：回顧第一頁顯示手寫題目，第 0 步畫的是名單上前一位寫的題目（D7）。桌機結果（2026-12-25，D7 之後，在 T9 的程式上量，也就是這個疊起來的 PR 落地的程式）：chrome-devtools 3 個 isolated context（阿明主機、小美、大雄），房號 3674，畫 90／猜 60（寫題目 60 秒）。三人各寫一個不同的形狀（形狀 2、5、8）。第 0 步三台頁首「第 1 / 2 步 · 畫」，小圖和名單上前一位寫的一致（筆跡外框誤差 0.01 以內）：阿明看到大雄的、小美看到阿明的、大雄看到小美的，沒有人看到自己的；第 1 步（猜）每人「上一頁」是前一位在第 0 步畫的（3 / 3）。整局是 2 步後進回顧，寫題目的等待畫面「等其他人… 2 / 3」（分母是人數）。回顧：三條鏈每條「p / 3 頁」，第 0 頁「出題 · 阿明／小美／大雄」，大雄那條是「大雄 出題 → 阿明 畫 → 小美 猜」；翻 9 次到「回顧完了」，三台 18 / 18 個畫面（位置 × 兩位玩家對主機，含畫布像素雜湊）一致，54 頁（其中 27 頁是第 0 頁）和當時寫或畫的形狀比對，0 筆不符，`__verify.errors()` 三台都是空的，console 只有 relay 的 WebSocket 警告。再玩一局切回題庫：第 0 步「第 1 / 3 步」，三台各顯示一個不同的詞。證據在 `verify-runs/2026-12-25-telephone-own-prompts-shift`。D7 之前（2026-12-24，房 7052，證據 `verify-runs/2026-12-24-telephone-own-prompts`）另外驗過、D7 沒動到的部分：一位沒寫，手機在自己的截止時間送出空白（寫題目開始後剛好 30.0 秒開始第 0 步，不是主機等 3 秒補）、那條鏈的題目是空白（0 個上墨像素、顯示「空白」）；小美在寫題目剩 28 秒時重整，1.5 秒後拿回寫題目畫面，剩 23 秒。（那次的「第 0 步畫自己寫的題目」和「N 步、N+1 頁」是 D7 之前的行為，已被取代。）桌機沒有驗到：主機等 3 秒補空白（手機自己會先送出，單元測試涵蓋）、自己出題中途換主機（T9 的單元測試涵蓋）、手機手寫的觸感、Wake Lock、10 人。手機留到驗收
- [x] 效能：不適用。寫題目用的 `task`、`submit`、`progress` 和 T5 的一步相同大小；唯一多的是回顧第 0 頁可能帶一張畫（和其他頁同一個量級，T6 已量）
- 設計點已決定（D7，2026-12-25，operator）：本來照計畫的算式，第 0 步輪到出題者本人，每個人第一步畫自己剛寫的題目；operator 改成寫給下一位畫。做法是一個數字，不是兩套分支：`Game` 的 `step` phase 多 `shift`（題庫 0，手寫題目 1，`startGame` 依題目種類設定，離開寫題目階段照樣呼叫 `startGame`），`holderOf`、`chainOf` 吃 `step + shift`，總步數是 `N − shift`，第 `s` 步第 `i` 條鏈在 `players[(i + s + 1) % N]`。回顧每條鏈有 `1 + (N − shift)` 頁：`pageCount` 從鏈裡算出來（`pages.length + 1`），翻頁位置、`review` 訊息的頁碼上限和解析都用它；`review` 多一個 `pageCount`（`total` 還是鏈數）。`task.total` 是步數（頁首「第 s / N−1 步」），「等其他人… k / N」的人數改由 `task.players` 帶，寫題目的 `task` 也由 `total` 改叫 `players`。回顧第 0 頁仍是「出題 · 寫題目的人」，其他畫面沒變，只有第 0 步的小圖變成名單上前一位寫的

## T8 斷線保留位置與重新加入（PR 待合併）

- [x] 依賴：T7
- [x] 檔案：`game.ts`、`game.test.ts`、`protocol.ts`、`protocol.test.ts`、`Lobby.tsx`。`net.ts` 沒動，`index.tsx` 只多一個 `online: true`。多動了 `player.ts`（`Player.online`）、`player.test.ts`、`Join.tsx`（玩家端的回前景檢查、重整後還原畫到一半的圖、被拒的畫面）、`Step.tsx`（還原草稿、已送出直接顯示）、`Review.tsx`（離線提示）；新增 `foreground.ts`、`foreground.test.ts`、`draft.ts`、`draft.test.ts`、`Offline.tsx`
- [x] 這次的改變：
  - 在線狀態放在遊戲裡。`Player` 照資料形狀多了 `online`，`game.ts` 多一個事件 `{ type: 'presence', id, online, now }`。遊戲開始後（含回顧），玩家最後一條連線斷掉，主機送 `presence offline`，位置保留；大廳裡離開照舊直接移出名單（否則離線的人會被發進下一局）。「全員交齊」改成「每位在線的持有者都交了」：判斷和推進收進同一個 `settle`，送出、時間到之外，有人離線也走它，所以最後一位沒交的在線玩家掉線時，步驟立刻推進，離線者那一頁由 `fillBlanks` 補空白（`tick` 補空白用同一個函式）。寫題目階段同樣處理。玩家在推進前回來，還可以交
  - 重新加入：已在局內的 `PlayerId` 送 `hello`，主機標成在線，再送名單、當下的 `task`（剩餘時間照主機的截止時間算）、`progress`，回顧中送 T6 的第 0…p 頁，結束後送 `end`。`task` 多一個 `sent`：主機已收到這位玩家這一步的頁面時是 `true`，手機直接顯示「已送出」，不是新的畫布。局內不認識的 `PlayerId` 收到新訊息 `started`，畫面顯示「遊戲進行中，無法加入」，不是停在「連線中」。「再玩一局」回大廳時離線的人不跟著過去，他們回來就和新玩家一樣加入、排在最後
  - 離線看得到：名單訊息每個玩家帶 `online`；「已送出」等待畫面、回顧、結束畫面（主機和玩家都有）多一行「離線：某某、某某」。畫圖中的畫面不加，免得畫布位置在手指下跳動
  - 主機自己的網路斷了又連回（`Lobby` 的 effect 重跑），局內其他玩家先全部標成離線，等他們各自的 `hello`（此時沒有任何連線，不標的話離線的人會一直被當成在線）
  - 回到前景（A6）：見下面「假設，待真機驗證」。玩家把畫到一半的圖存在 `sessionStorage`（`telephone.draft.<房號>`，值裡帶 `step` 或 `write`，所以新的一步一定從空白開始），同一個 `task` 再來時還原；進回顧、結束或再玩一局時清掉。協定多了 `ping`、`pong`、`started`、`task.sent`、`roster.players[].online`
- [x] 看到的結果：手機鎖屏、換分頁或關掉分頁的人，主機和其他人的等待畫面寫「離線：他」，步驟不再等他；他回來就在當下這一步，圖還在
- [x] 單元：離線玩家不擋推進（在線的人交齊就推進、離線者那頁是空白、下一位看到空白；有人離線本身完成這一步；仍在線沒交的人照樣擋；時間到照樣補空白；3、4、5 人一人全程離線也能玩到回顧；寫題目階段同樣）；重連後拿到當前步驟（同一個截止時間、還可以交；頁面已在就是 `sent`；寫題目階段也是；局已經推進就拿到新一步和上一位的頁；回顧中位置不變）；陌生 `PlayerId` 在遊戲中被拒（四個階段都沒有座位，`taskFor` 為空，`presence` 改不了遊戲）；`foreground.test.ts` 的 A6 兩條分支；`draft.test.ts`；`roster`、`task`、`started`、`ping`、`pong` 的格式錯誤測試。D7（自己出題寫給下一位畫）後：離線規則沿用同一個持有者算式（`step + shift`），不用另外寫；加 3、5 人的整局自己出題、一人全程離線（離線者的題目是空白、下一位看到空白、共 N−1 步、離線者在每條別人的鏈上各留一頁空白），`task` 的格式測試帶 `players`。`pnpm test` 12 檔 442 測試全綠，`pnpm lint`、`pnpm build` 通過
- 假設，待真機驗證（A6）：`PONG_MS`（`foreground.ts`，2 秒）和玩家回到前景的流程。玩家每次 `visibilitychange` 變成 visible 就對主機送 `ping`，2 秒內沒收到 `pong` 就 `location.reload()`；重整後用新的 Trystero peer id、同一個 `PlayerId` 加入，主機送當下的步驟。假設是：撐過背景的連線會在 2 秒內回 `pong`，被 iOS 斷掉的不會，所以重整把解鎖的手機帶回當下這一步，不超過 10 秒。不在頁面內重新 `joinRoom`，因為 T0 量到同一個 peer id 重加入 18 次有 4 次失敗，重整後加入 24 / 24 成功（約 1.7 秒），Trystero 自己重連解鎖後 10.8 秒，超過門檻。假設不成立時會失敗的測試：`foreground.test.ts` 兩條分支（2 秒內有 `pong` 就不重整、沒有就在剛好 `PONG_MS` 後重整一次）、桌機實測（下面 a、b）、真機實測（下面的「實機」）。真機要記的：解鎖後有沒有收到 `pong`（沒重整）或重整了、解鎖到回到當前步驟的秒數
- [ ] 實機：4 支裝置。第 1 步時 D 鎖屏 60 秒再解鎖；第 2 步時 C 關掉分頁再從 QR 進來。通過條件：D 離線期間那一頁是空白，解鎖後看到當前步驟；C 回來暱稱和位置不變。桌機結果（2026-12-24）：chrome-devtools 5 個 isolated context（阿明主機、小美、大雄、阿德，另有一個路人），房號 5201，畫 90／猜 60。用 `RTCPeerConnection` 的包裝（`rejoin-probe.js`，頁面載入前用 `initScript` 裝）模擬「鎖屏」：關掉阿德所有連線、擋住新連線、把 `document.visibilityState` 改成 hidden。(1) 阿德在第 1 步畫了一半的圖，鎖屏 67 秒。其間阿明、小美、大雄交了第 1 步，步驟在最後一人交出時立刻推進（比 90 秒截止早約 57 秒），主機的「已送出」畫面寫「離線：阿德」，阿明第 2 步看到阿德那頁是空白；回顧裡阿德那條鏈第 2 頁「阿德 畫」0 個上墨像素。(2) 大雄關掉分頁，主機 10 多秒後（ICE 逾時，桌機）顯示「離線：大雄、阿德」；在同一個 context 開 `/telephone?room=5201` 回來，暱稱「大雄」和 `PlayerId` 不變，約 1 秒內回到第 2 步，回顧裡「大雄 猜」那頁在他的位置上。(3) 阿德「解鎖」：沒有已知主機，不送 `ping`，2002 ms 後頁面重整，回到第 2 步（剩 16 秒）。(4) 連線還在但送不出去（`silence`）的阿德：畫到一半、2004 ms 後重整、回到同一步，畫還在（復原亮著，上墨 16029 對 16275 像素，差在重畫的抗鋸齒），截止時手機把還原的畫交出去，回顧裡「阿德 畫」外框 [0.34,0.112,0.76,0.667] 對寫入的 [0.34,0.112,0.761,0.668]。(5) 連線還在的小美切到 hidden 500 ms 再 visible：`window` 上的標記還在、沒有重整（導覽類型 `navigate`），`ping` 在 0.6 ms 後送出，3.1 ms 後收到第一則訊息（`pong`），3.5 秒後仍在原來的步驟，1 次樣本。(6) 結束畫面時阿德離線，主機畫面寫「離線：阿德」，按「再玩一局」後大廳是 3 人（阿明、小美、大雄），阿德回來排在最後，4 人。(7) 第二局第 1 步一個路人（新的 `PlayerId`）開房間連結，畫面是「遊戲進行中，無法加入」，其他人的 `x / 4` 不變。遊戲跑到回顧、結束，`__verify.errors()` 阿明、小美、大雄都是空的，console 只有 relay 的 WebSocket 警告。證據在 `verify-runs/2026-12-24-telephone-rejoin`。桌機沒驗到：iOS 鎖屏本身（頁面被凍結、WebRTC 被系統斷線）、`pong` 在手機上多久回來、Wake Lock、Android、10 人。手機留到驗收
- [ ] 效能：指標是解鎖到畫面回到當前步驟的時間。基準是 T0 的 A6（Trystero 自己重連 10.8 秒）。超過 10 秒算失敗。桌機結果：「鎖屏」5 秒後解鎖，用主機端的「離線」提示消失當作玩家回來的時間（玩家 `hello` 之後主機立刻送當下的步驟，推論再多幾十 ms），回顧中 4 次 3898、4068、4031、4113 ms，第二局的一個步驟中 1 次 4109 ms，共 5 次，平均 4044 ms。其中 2001–2004 ms 是 `PONG_MS`（解鎖時沒有已知主機，所以沒等 `pong`，直接等滿 2 秒才重整），其餘約 2 秒是重整、載入和重新加入。另外 2 次直接看阿德的畫面：第 1 步鎖屏 67 秒後在 +4258 ms 已在第 2 步，`silence` 那次在 +4788 ms 已在原來那一步（都是讀到時的上限，不是到達時間）。觀察：第 1 次解鎖時 Trystero 在 +490 ms 就在原頁重新連上並顯示第 2 步，頁面仍在 +2002 ms 重整，因為只有 `pong` 會取消重整。桌機不會有 iOS 鎖屏的凍結和斷線，這個數字只說明程式本身加上 2 秒等待不會讓桌機超過 10 秒；手機上的數字取決於 A6，留到驗收
- 要 operator 看的設計點：「在線」是主機看到的連線，不是玩家自己的狀態。手機鎖屏後主機要等 ICE 逾時才知道他離線（桌機關分頁量到 8–18 秒，T0 在 iPhone 量到 11.7–12.9 秒），這段時間步驟仍會等他，直到截止加寬限。要縮短只能讓玩家在鎖屏前（`visibilitychange` 變 hidden）主動通知主機，但 iOS 鎖屏瞬間不保證送得出去，這次沒做

## T9 主機斷線時換主機

- [ ] 依賴：T8
- [ ] 檔案：`host.ts`、`host.test.ts`、`net.ts`、`protocol.ts`、`index.tsx`
- [ ] 這次的改變：主機每次狀態改變都廣播 `replica`，每位玩家保存一份最新的 `HostState`。主機離線超過寬限時間（依 A8 的數字訂，暫定 10 秒），名單上排最前面的在線玩家接手：`term + 1`，用備份的狀態繼續，計時照備份的剩餘時間重新起算，廣播新的 `roster`。舊主機回來時看到更大的 `term`，自動變成一般玩家，位置和暱稱不變。大廳和遊戲中都適用。誰接手由名單順序決定，不需要投票
- [ ] 看到的結果：主機離開後，所有人畫面短暫顯示「主機離線，換人接手中」，然後新主機的手機出現主機按鈕，遊戲接著進行
- [ ] 單元：`host.ts` 的接手人選擇（略過離線者）；`term` 較小的訊息被忽略；舊主機回來後降為玩家；備份狀態接手後，下一步的內容和原主機會算出的一樣
- [ ] 實機：4 支裝置。第 2 步時主機 A 關掉分頁：B 接手，遊戲進到回顧，A 的那幾頁照常顯示。再玩一局，回顧時主機 B 鎖屏 60 秒：C 接手；B 解鎖後是一般玩家。通過條件：沒有人卡住、沒有兩台同時當主機、回顧內容完整
- [ ] 效能：指標一是主機離開到新主機出現的時間，門檻是寬限時間再加 5 秒。指標二是一局 10 人遊戲 `replica` 的總傳輸量；超過 30 MB 就改成只備份給接下來 2 位接手人

---

## 已定案的決策（2026-12-23）

| id | 問題 | 決定 |
|----|------|------|
| D1 | 自己出題時，手寫題目算第 0 步，還是第 0 步之前多一步？ | 多一步「寫題目」；「之後兩種模式步驟完全一樣」這一半，2026-12-25 被 D7 修改 |
| D2 | 4 碼房號用數字還是英文字母？ | 純數字，手機跳數字鍵盤 |
| D3 | 全員都送出時，要不要不等時間到就進下一步？ | 要 |
| D4 | 主機斷線怎麼辦？ | 先嘗試換主機（T9）。如果 A8 驗不過或 T9 實機不穩，退回「主機斷線就結束遊戲」，退回前先問你 |
| D5 | 行動網路連不上時（A2），要做什麼？ | 只顯示「請連同一個 Wi‑Fi」，不接 TURN。2026-12-24 看過 T0 第三輪（iPhone 之間只走 srflx／prflx，依賴路由器 NAT hairpin）後再確認：維持不接；T5 前換一個 Wi‑Fi 重測 |
| D6 | 回顧時翻一頁是顯示一步，還是一整條鏈？ | 一次顯示一步，前面的步驟留在畫面上 |
| D7 | 自己出題時，寫的題目由誰畫？（2026-12-25，修改 D1） | 給下一位畫。寫題目算出題者經過自己那條鏈，之後只有 N−1 步，回顧每條鏈 N 頁 |

## 還沒證明的事

- 換主機有一個取捨：主機也是玩家，鎖屏超過寬限時間就會被換掉。舊主機回來會變成一般玩家，遊戲不會中斷，但主機身分不會還給他
- A1–A8 都還沒在實機上量過（T8 的回前景流程是照 A6 的 T0 結果加上暫定的 `PONG_MS`，A6 還要在手機上驗證）。T3 之後的效能門檻都以 T0 的數字為基準，T0 沒跑之前，這些門檻只是暫定
- 部署到 Cloudflare Pages 後，Service Worker 快取與 Trystero 的連線是否互相干擾，計畫裡沒有專門驗證，會在 T3 的實機步驟順便觀察
