# Charades custom bank import

A player copies a prompt into an AI chat, pastes the JSON it returns, checks the preview and saves it as a custom bank that appears in setup, stays after reload and can be deleted.

## Sub-features

- `import.prompt`: 匯入自訂題庫 opens the page; copy-prompt button.
- `import.check`: 檢查 parses the textarea; invalid input shows a `role=alert` message.
- `import.preview`: valid JSON shows 題庫預覽 with name, `共 N 題` and word badges.
- `import.save`: 儲存 returns to setup with the new bank selected; stored in `localStorage['party-games:custom-banks']`.
- `import.delete`: trash button `刪除題庫「<name>」` with a confirm dialog.

## How to get to it (user POV)

- Home → 比手畫腳 → 匯入自訂題庫.

## Driving it with chrome-devtools MCP

Preconditions: baseline page on `<URL>/charades` (fresh isolated context, so no custom banks).

- **Open**: `click` `匯入自訂題庫` → heading `匯入自訂題庫`.
- **Paste**: `fill` the textbox `AI 產生的題庫 JSON` with `{"name":"驗證題庫","words":["蘋果","香蕉","西瓜"]}`; `click` `檢查` → region `題庫預覽`, `共 3 題`.
- **Invalid**: fill `not json`, `檢查` → an alert; screenshot it.
- **Save**: `click` `儲存` → setup with radio `驗證題庫 3 題` checked; side effect: `evaluate_script` `() => localStorage.getItem('party-games:custom-banks')` contains `驗證題庫`.
- **Persist**: `navigate_page { type: "reload" }` → bank still listed.
- **Delete**: `click` `刪除題庫「驗證題庫」`; the confirm is auto-accepted by chrome-devtools (or use `handle_dialog`) → bank gone, storage `[]`.

## Gotchas

- Each isolatedContext has its own storage: a bank saved in player-a does not exist in player-b. That is correct.
- Import is capped at MAX_WORDS in `src/games/banks.ts` (open decision o13: 200 or 500); test the cap against the current constant, not a remembered number.
- The confirm on delete blocks the page until handled.
