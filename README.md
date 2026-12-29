# ReviewFlow

**HyoLabs · v1.0.0 · Obsidian community plugin (desktop + mobile)**

날짜가 있는 노트를 위한 차분한 **간격 반복 캘린더**입니다.
`1 · 3 · 7 · 15 · 30`일 주기로 복습이 달력과 카드로 다시 나타나고, 체크 한 번으로 원본 노트의 속성(`review_done`, `review_snooze`)만 조심스럽게 기록합니다. 외부 서버도, 계정도, npm 의존성도 없습니다. 모든 것이 로컬 보관함 안에서 동작합니다.

> A calm, local-first **spaced-repetition calendar** for Obsidian. Fixed intervals (1, 3, 7, 15, 30 days), warm slate & amber cards, study queue, 5-language UI, and a generous Free tier.

---

## 한국어

### 주요 기능

- **복습 캘린더** — 월 달력에 복습 예정일이 배지로 표시되고, 오른쪽 패널에서 오늘의 복습을 묶음 카드로 확인·체크할 수 있어요.
- **배지 형식 4종 (설정에서 선택)**
  - `12.22 · 키워드` *(기본)* — 파일명에서 날짜·구분자를 걷어낸 짧은 키워드
  - `26/12/22`
  - `12.22 Tue` (언어에 맞는 요일: `12.22 화`)
  - `12/22 · D+7` (0일차는 `12/22 · 당일` / `Study day` 등으로 현지화)
  변경하면 달력 칸과 복습 카드에 **즉시** 반영되고 `data.json`에 저장됩니다.
- **학습 대기열(Study Queue)** — 체크리스트 노트를 대기열로 지정하면 `+ 오늘 진도 시작` 버튼으로 하루에 하나씩 새 노트를 만들어 줍니다.
- **다국어 UI** — `한국어`, `English`, `日本語`, `简体中文`, `繁體中文`. Obsidian 언어를 자동으로 따라가거나 설정에서 직접 고릅니다.
- **다크·라이트 테마** — Warm Slate & Amber 팔레트를 라이트 테마용으로도 따로 조정했습니다.
- **모바일 대응** — 좁은 분할 창과 모바일(`max-width: 720px`)에서 한 열 레이아웃으로 자연스럽게 접힙니다.

### 공부 날짜 인식 — 3단계 우선순위 (템플릿·파일명 규칙 없이도 동작)

어떤 보관함에서도 바로 쓸 수 있도록 아래 순서로 학습일을 찾습니다.

1. **속성(frontmatter)** — `review_start` → `study_date` → `date`
   상단의 **`오늘부터 복습`** 버튼이나 명령 팔레트의 **`현재 노트를 오늘 복습으로 시작`** 을 누르면 현재 노트에 `review_start: YYYY-MM-DD` 와 `review_enabled: true` 가 자동으로 기록됩니다. **파일명이 무엇이든**(`Chapter 1.md` 등) 그 날부터 복습이 시작됩니다.
2. **파일명 날짜 자동 인식** — `2026-12-29`, `2026.12.29`, `26-12-29`, `26.12.29(화)`, `261229`(YYMMDD), 그리고 한 파일에 여러 날짜(`26.11.11(수), 26.12.10(목) _ 제목`)까지 모두 인식합니다.
3. **노트 생성일(`file.stat.ctime`) 대체 — 기본 켜짐**
   위 1·2에 날짜가 없으면 노트가 만들어진 날짜를 학습일로 씁니다. 그래서 처음 설치한 분도 **이름을 바꾸지 않고** 기존 노트가 바로 달력에 나타납니다. 원치 않으면 설정 → `날짜가 없으면 노트 생성일 사용` 을 끄세요.

### 시작하기

1. 설정 → 커뮤니티 플러그인에서 **ReviewFlow** 를 설치·활성화한 뒤, 리본의 캘린더 아이콘으로 뷰를 엽니다.
2. 빈 보관함이면 환영 카드의 **`+ 첫 과목 추가`** 를 누릅니다. 과목 이름, 폴더(한 줄에 하나), 선택 사항으로 대기열 노트 경로, 색상을 고릅니다.
3. 달력이 채워지면 오늘의 복습을 체크하거나 `오늘로` 로 밀린 복습을 옮깁니다. 노트를 한 번 누르면 원본이 열립니다.

### 무료 플랜 vs Pro

| 기능 | Free | Pro |
| --- | :---: | :---: |
| 과목(탭) | 1개 (+ 전체) | 무제한 |
| 최근 기록 표시 | 최근 14일 | 전체 기간 |
| 학습 대기열 시작 | 첫 3개 (체험) | 무제한 |
| 오늘의 복습·카드 체크·진행 막대·밀린 복습 1개씩 오늘로 | ✅ | ✅ |
| 배지 형식 4종·복습 간격·5개 언어·모바일 | ✅ | ✅ |
| 밀린 복습 `전부 오늘로` · 5가지 정렬 | — | ✅ |
| 주별 진도 모달 (`Week N` · `In progress` · `X/6일`, 주 시작 일/월 설정) | — | ✅ |
| 원본 노트를 읽는 실시간 할 일 체크리스트 (2-way 동기화) | — | ✅ |
| 새 대기열 노트 제목 형광펜 (`<mark>`, Highlightr 호환) | — | ✅ |
| 기준일까지 일괄 완료(`autoDoneThrough`) + 노트 속성에 저장 | — | ✅ |

무료 플랜도 오늘 복습을 끝까지 쓸 수 있고, Pro 기능은 시작할 때 강제 팝업 없이 잠금 표시와 평화로운 안내만 보여 줍니다. 무료 한도에 닿았을 때만 업그레이드 안내 창이 뜨고, **노트가 삭제되거나 숨겨지는 일은 없습니다.**

- **Pro 업그레이드 안내** — 설정 상단 플랜 카드의 앰버 **`Pro 업그레이드 ($7 얼리버드)`** 버튼, 달력 헤더의 **`★ Pro`** 배지(Free일 때만), 그리고 무료 한도(2번째 과목·최근 14일 밖 기록·4번째 대기열 항목·‘전부 오늘로’)에 닿았을 때의 안내 창에서 Gumroad(`https://hyolabs.gumroad.com/l/reviewflow-pro`)로 바로 이어집니다.

- **평생 라이선스**: 얼리버드 `$7` / 정가 `$12` (Gumroad) · 한국 Latpeed `₩9,900` / `₩14,900` (승인 심사 중)
- 라이선스 키 형식: `XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` — Gumroad 결제 직후 이메일로 자동 발급되며, 설정 → 라이선스에서 **등록 · 해제 · 다시 확인**할 수 있습니다.
- 키는 **등록** 또는 **다시 확인**을 눌렀을 때만 Gumroad 라이선스 확인 API(`api.gumroad.com/v2/licenses/verify`)로 전송됩니다. 한 번 확인된 키는 `data.json`에 저장되어 오프라인에서도 Pro가 유지됩니다.
- 문의: `hyolabs.official@outlook.com` — 연결 방식은 [`LICENSE_INTEGRATION.md`](LICENSE_INTEGRATION.md) 참고.

### 설정 요약

- **언어** (자동 / 한국어 / English / 日本語 / 简体中文 / 繁體中文), **날짜 배지 형식** 4종
- **복습 간격**(기본 `1,3,7,15,30`), 0일차 표시, 달력 칸 최대 표시 수, 완료 카드 숨기기, 생성일 대체
- **과목** 추가·삭제(색상 스와치 8종), **기록과 완료**(시작 기준일, 일괄 완료)
- **주간 목표**(Pro), **제목 형광펜 색**(Pro), **라이선스**
- 맨 아래 **버그 신고 · 의견 보내기** — `hyolabs.official@outlook.com` 주소로 버그 신고 메일 보내기(`mailto:`), 주소 복사 버튼

### 안전성

- 외부 npm 의존성 0개, `require("obsidian")` 공식 API만 사용
- `data.json`이 없거나 깨졌거나 일부 키가 빠져도 안전한 기본값으로 복구
- 노트 본문은 절대 건드리지 않음: `review_done`, `review_snooze`, `review_start` 등 속성만 `processFrontMatter` 로 기록하고, 체크박스 토글은 정확히 한 줄의 `- [ ]` → `- [x]` 만 바꿉니다(나머지 바이트 유지).
- macOS 한글·일본어 NFC/NFD 파일명 안전 처리
- 다시 그리기 무한 루프 방지(캐시 시그니처 + 디바운스), 모든 렌더·파일 접근은 `try/catch`로 감싸고 오류 카드를 보여 줍니다.

### 개인정보

- **텔레메트리나 노트 데이터는 기기 밖으로 나가지 않아요.** **등록** 또는 **다시 확인**을 눌렀을 때만 라이선스 키가 구매 상태 확인을 위해 Gumroad 라이선스 확인 API(`api.gumroad.com`)로 전송됩니다.

### 개발 · 테스트

```bash
node --check downloads/reviewflow-v2/main.js
node downloads/reviewflow-v2/tests/run_tests.js
```

테스트 결과는 [`TEST_REPORT.md`](TEST_REPORT.md) 에 있습니다.

---

## English

### Highlights

- **Review calendar** — due reviews appear as badges on a month grid; today's reviews show as grouped cards in the side panel.
- **4 date badge formats** (Settings → Date badge format):
  - `12.22 · Keyword` *(default — clean keyword from the note name after stripping dates and separators)*
  - `26/12/22`
  - `12.22 Tue` (weekday localized: `12.22 화`)
  - `12/22 · D+7` (study day 0 uses a localized label such as `Study day`)
  Badge changes apply **immediately** to calendar cells and review cards and persist in `data.json`.
- **Study queue** — point a subject at a Markdown checklist note; `+ Start today's lesson` creates one dated note per day.
- **5 languages** — 한국어, English, 日本語, 简体中文, 繁體中文 (auto-follows Obsidian or set manually).
- **Dark + light themes** and a **responsive** layout for narrow panes and mobile (`@media (max-width: 720px)`).

### Study-date recognition — 3-tier priority (zero template required)

1. **Frontmatter** — `review_start`, then `study_date`, then `date`.
   The **Start today** button (and the command *Start review of the current note today*) writes `review_start: YYYY-MM-DD` and `review_enabled: true` to the open note, so **any filename** works.
2. **Filename date auto-detection** — `2026-12-29`, `2026.12.29`, `26-12-29`, `26.12.29(Tue)`, `261229` (YYMMDD), and multiple dates in one filename (`26.11.11(Wed), 26.12.10(Thu) _ title`).
3. **Creation-date fallback (`file.stat.ctime`) — ON by default.**
   When neither 1 nor 2 exists, the note's creation date is used as the study date, so brand-new users see their existing notes on the calendar without renaming anything. Turn it off in Settings → *Use the note's creation date when no date is found*.

### Setup

1. Install and enable **ReviewFlow** from Community plugins, then open the view from the ribbon calendar icon.
2. On an empty vault, press **`+ Add your first subject`** and pick a name, folder(s), optional queue note, and color.
3. Check off today's reviews, snooze overdue items one at a time, or open any note from a card.

### Free vs Pro

| Feature | Free | Pro |
| --- | :---: | :---: |
| Subjects (tabs) | 1 (+ All) | Unlimited |
| History window | last 14 days | full history |
| Queue lessons | first 3 (trial) | unlimited |
| Today's panel, check-off, progress segments, one-by-one snooze, custom intervals, 4 badge formats, 5 languages, mobile | ✅ | ✅ |
| Overdue *Move all to today* + 5-way sort | — | ✅ |
| Weekly progress modal (`Week N`, `In progress`, `X/6 days`, Sun/Mon week start) | — | ✅ |
| Live pending-task checklist (2-way checkbox sync with the original note) | — | ✅ |
| Auto Highlightr-compatible `<mark>` heading on new queue notes | — | ✅ |
| Soft bulk completion (`autoDoneThrough`) + save into note properties | — | ✅ |

Lifetime license: early-bird `$7` / regular `$12` (Gumroad) · Korea (Latpeed) `₩9,900` / `₩14,900` (under approval). Key format `XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` — issued automatically by Gumroad right after checkout. Activate, deactivate, or re-verify in Settings → License. Keys are sent to Gumroad's license API only when you press **Activate** or **Re-verify** — see [`LICENSE_INTEGRATION.md`](LICENSE_INTEGRATION.md). Support: `hyolabs.official@outlook.com`.

Upgrade links to Gumroad (`https://hyolabs.gumroad.com/l/reviewflow-pro`): the amber **Upgrade to Pro ($7 early bird)** button on the Plan card at the top of Settings, the **★ Pro** badge in the calendar header (Free only), and the Pro upgrade dialog shown when a Free limit is reached (second subject, history older than 14 days, fourth queue item, *Move all to today*). There is no startup popup and no advertising.

### Privacy

No telemetry or note data ever leaves your device. Only when you click Activate is your license key sent to Gumroad's license verification API (`api.gumroad.com`) to confirm purchase status. (The **Re-verify** button sends the same key again on request.)

### Feedback

Settings → **Report a bug / Send feedback** opens a pre-filled email to `hyolabs.official@outlook.com` (`mailto:hyolabs.official@outlook.com?subject=ReviewFlow%20Bug%20Report`) and shows the address with a one-click **Copy** button (with a toast notice and a manual-copy fallback). An optional GitHub issue form also lives in `.github/ISSUE_TEMPLATE/bug_report.yml`.

---

## Changelog

### 1.0.0 — 2026-12-29

- First public/commercial release by **HyoLabs**.
- New "Warm Slate & Amber" design (dark + light), onboarding card for empty vaults, zero personal defaults.
- 4 badge formats with instant calendar/card refresh and persistence (`dot-keyword`, `slash-year`, `dot-weekday`, `slash-step`).
- 3-tier study-date recognition: `review_start` / `study_date` / `date` → filename formats → creation-date fallback (default ON).
- Free/Pro gating with the real **Gumroad License Verification API** (`requestUrl` + `verifyRemote`, product `WixiWacnYCV_AZOAs_I6Sg==`), plus offline-friendly verified state (`licenseValid`, `licenseVerifiedAt`) and an explicit **Re-verify** action.
- Removed the legacy offline checksum stub and sample key — every activation is verified by Gumroad, so there is no free unlock backdoor.
- Study queue with trial limit, weekly progress modal, live pending-task checklist with exact one-line checkbox sync, Highlightr-compatible heading marks.
- Defensive `data.json` recovery, Unicode NFC/NFD handling, debounced re-renders, localized error guards.
- 5-language i18n: 한국어, English, 日本語, 简体中文, 繁體中文.
- Settings feedback: email bug report (`mailto:hyolabs.official@outlook.com`) with one-click Copy address; Pro upgrade CTAs in the Settings plan card, the calendar header (`★ Pro`, Free only), and Free limit dialogs; `authorUrl` points to the live Gumroad store page.

---

## License

MIT © 2026 HyoLabs — see [`LICENSE`](LICENSE).
