# ReviewFlow

**HyoLabs · v1.0.1 · Obsidian community plugin (desktop + mobile)**

날짜가 있는 노트를 위한 차분한 **간격 반복 캘린더**입니다.
`1 · 3 · 7 · 15 · 30`일 주기로 복습이 달력과 카드로 다시 나타나고, 체크 한 번으로 원본 노트의 속성(`review_done`, `review_snooze`)만 조심스럽게 기록합니다. 외부 서버도, 계정도, npm 의존성도 없습니다. 모든 것이 로컬 보관함 안에서 동작합니다.

> A calm, local-first **spaced-repetition calendar** for Obsidian. Fixed intervals (1, 3, 7, 15, 30 days), warm slate & amber cards, a progress list, and a 6-language UI. Free includes 1 subject, the last 14 days of history and the first 3 study plan items — Pro unlocks unlimited subjects, full review history, unlimited study plan, weekly progress and the live task checklist.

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
- **진도 목록(Study Plan)** — 체크리스트 노트를 진도 목록으로 지정하면 `+ 오늘 진도 시작` 버튼으로 하루에 하나씩 새 노트를 만들어 줍니다. 오른쪽 패널의 `진도 목록 열기` 버튼으로 바로 열 수 있어요. 새 노트 파일명은 `26.12.31(목) 4. 나눗셈 기초.md` 처럼 밑줄 없이 날짜와 `N. 주제` 제목을 잇고, 노트 본문 맨 위에는 `📅 2026-12-31 (목)` 날짜 줄 → `# 📘 4. 나눗셈 기초` 제목이 두 줄로 차분히 놓입니다. 복습 카드도 같은 리듬(작은 날짜 줄 위 · 굵은 제목 아래)이라 한 줄에 뭉개지지 않아요.
- **`+ 진도 추가` 여러 줄 붙여넣기** — 오른쪽 패널 진도 목록 상자의 **`+ 진도 추가`** 버튼을 누르면 목차·교재 차례·ChatGPT 목록을 그대로 복사해 한 줄에 하나씩 붙여넣는 창이 열리고, 번호(`1.`, `1)`, `1:`)와 글머리 기호(`-`, `•`, `·`, `□`, `- [ ]`)를 자동으로 걷어내 `- [ ] 항목`으로 정리해 줍니다(`4. 나눗셈 기초`처럼 앞에 붙은 번호도 걷어내 `나눗셈 기초`로 저장하고, `| 과목 | 시간 |` 같은 마크다운 표 줄은 표 구분선은 건너뛰고 세로줄을 `｜`로 바꿔 한 항목으로 넣어요). 붙여넣는 즉시 **"총 N개 항목이 추가됩니다"** 미리보기(최대 5줄)가 뜨고, 진도 목록 노트가 아직 없어도 첫 폴더 안에 `진도 목록.md`를 만들어 연결까지 끝냅니다. 붙여넣기·정리는 무료 플랜에서도 되고, `+ 오늘 진도 시작`은 기존처럼 무료 3개 체험 한도를 지켜요.
- **진도 목록 노트 자동 만들기** — 과목 추가 창에서 **`진도 목록 노트 자동 만들기`** 토글(기본 꺼짐)을 켜고 경로를 비워 둔 채 저장하면, 첫 폴더 안에 `# 📋 진도 목록` 제목과 `> [!info] 사용 안내` 안내 상자가 든 `진도 목록.md`를 자동으로 만들어 연결합니다. YAML 속성 상자는 전혀 붙지 않아요. 이미 파일이 있으면 절대 덮어쓰지 않아요. 진도 목록을 따로 안 쓰고 노트만 적어도 모든 복습 기능이 그대로 동작합니다.
- **폴더 · 진도 목록 노트 선택/자동완성** — 과목 추가·수정 창에서 `+ 폴더 선택` / `+ 노트 선택` 버튼을 누르면 볼트 폴더와 마크다운 노트 목록이 검색 필터와 함께 펼쳐져 클릭 한 번으로 넣을 수 있어요. 직접 입력도 그대로 되고, 반복 선택해도 경로가 중복되지 않아요. 아직 볼트에 없는 폴더·노트는 저장을 막지 않고 부드러운 안내만 보여 줘요.
- **과목 수정** — 설정 → 과목의 각 행에 **`수정`** 버튼이 있어요. 과목 `id`와 노트의 `review_done` / `review_snooze` 기록은 그대로 두고 이름 · 폴더 목록 · 진도 목록 노트 · 색상만 바꿉니다. 무료 플랜에서도 이미 등록한 1번째 과목은 수정할 수 있어요.
- **예시 폴더로 10초 체험** — 환영 카드의 **`예시 폴더로 먼저 체험하기`** 또는 설정 → 과목의 **`예시 폴더 만들기`** 를 누르면, 오늘 기준 **7 · 3 · 1일 전** 날짜가 붙은 아주 쉬운 수학 예시 노트 3개(`1. 덧셈` = 7일 전, `2. 뺄셈` = 3일 전, `3. 곱셈` = 어제) · 사용법 안내(`99_사용법 안내.md`) · 진도 목록(`00_진도 목록.md`)이 든 `ReviewFlow 예시 수학` 폴더가 생기고 **오늘의 복습이 바로** 채워집니다. 과목이 없으면 `수학 (예시)` 과목까지 자동 추가되고, 다 보면 폴더만 지우면 끝이에요. **파일 이름 규칙**: 번호와 제목 사이만 `_`로 잇고 제목 안은 띄어쓰기(`00_진도 목록.md`, `99_사용법 안내.md`). **모든 ReviewFlow 노트는 하나의 템플릿**을 씁니다 — frontmatter(속성 상자) 없이 `# 📘 제목`, `📅 2026-12-31` 날짜 줄, `---` 구분선, `> [!info] 예시 안내` 상자(옵시디언이 그리는 (i) 아이콘과 겹치던 `💡`는 뺐어요), `## 📝 오늘 배운 것` · `## ✅ 헷갈린 부분`(새 노트는 `## ✅ 오늘 할 일` · `## 📝 오답 · 핵심 메모`)과 항목 사이 `---` 구분선. 진도 목록 노트는 `> [!info] 예시 안내` 상자에 **ReviewFlow 화면 오른쪽 패널**에서 `+ 오늘 진도 시작`을 누르라고 어느 탭인지 정확히 적어 두었어요. 다른 언어에서는 `ReviewFlow Example Math` / `ReviewFlow Ejemplo Matemáticas` / `ReviewFlow 例 数学` / `ReviewFlow 示例 数学` / `ReviewFlow 範例 數學` 폴더와 `Math (Example)` / `Matemáticas (Ejemplo)` / `数学 (例)` / `数学 (示例)` / `數學 (範例)` 과목이 만들어집니다. 기존 파일은 절대 덮어쓰지 않아요.
- **ReviewFlow 노트 전용 글자 계층 (`.rf-note`) — 속성 상자 없음** — 노트에 `cssclasses`를 적지 않습니다. 대신 플러그인이 과목 폴더 안의 노트(00_ 진도 목록 · 99_ 사용법 안내 포함)를 열 때 `file-open` · `active-leaf-change` · `layout-change` 이벤트로 `.rf-note` 클래스를 **런타임에 입혀서**, 속성 상자 없이도 **대제목(H1) > 중제목(H2) > 소제목(H3) > 본문** 크기·굵기·여백이 갈립니다. 맨 위 파일명(`inline-title`)은 이름 바꾸기는 되면서도 0.74em · 55% 투명도의 은은한 회색으로 가라앉아 두 줄 머리(`📅 날짜` → `📘 제목`)와 경쟁하지 않아요. `---` 구분선은 앰버색이 아닌 테마 기본 회색입니다. 읽기 보기(`.markdown-preview-view.rf-note`)와 편집/라이브 프리뷰(`.markdown-source-view.rf-note`) 둘 다 적용되고, 다른 개인 노트에는 전혀 영향이 없어요.
- **화면 전체 글자 위계·절제된 이모지** — 달력 탭 · 오른쪽 패널 · 설정 · 모든 창(과목 추가/수정, 진도 항목 추가, 주차별 진도, Pro 안내)에 하나의 기준을 적용했어요: **대제목 20~22px · 중제목 14.5~15px · 소제목 13.5px · 본문/버튼 12.5~13px · 보조 설명 11.5~12px(회색, 줄바꿈 유지)**. 제목·섹션에는 딱 하나씩만 이모지를 붙여요(`📚 🔔 📋`, `➕ 과목 추가`, `✏️ 과목 수정`, `➕ 진도 항목 추가`, `📊 주차별 진도`, `✨ Pro 기능`, `📝 오늘의 복습`, `✅ 남은 할 일`, `💳 🌐 ⏰ 📚 🗂️ 🎯 🖍️ 🔑 💬`). 체크박스·달력 칸·버튼에는 이모지를 넣지 않았고, `[!info]` 안내 상자에 `💡`를 겹쳐 넣는 이중 아이콘도 없어요.
- **첫 실행 언어 선택 팝업** — 새로 설치해 ReviewFlow 화면을 처음 열면 환영 카드보다 먼저 `🌐 Language / 언어` 팝업이 떠서 6개 언어를 결제 통화와 함께 고릅니다(`한국어 (₩ KRW)` · 나머지 `(USD)`). 고른 언어는 저장되고 그 언어로 화면·통화가 바로 바뀌며, 창을 그냥 닫아도 앱은 그대로 쓸 수 있고 다음에 다시 물어봐요. 언어는 설정 → 언어와 표시에서 언제든 바꿀 수 있습니다.
- **다국어 UI** — `한국어`, `English`, `Español`, `日本語`, `简体中文`, `繁體中文` **(6개 언어)**. Obsidian 언어를 자동으로 따라가거나 설정에서 직접 고릅니다.
- **상시 `↩ 되돌리기` 버튼 (여러 단계)** — 달력 헤더 `오늘부터 복습` 오른쪽에 `↩ 되돌리기 (N)` 버튼이 항상 있습니다. 사라지는 토스트가 아니라 여러 단계(최대 30단계) LIFO 스택이라, 오늘의 복습 · 밀린 복습 체크, 밀린 복습 `오늘로`, `전부 오늘로`(한 번에 하나의 되돌리기), `지난 복습 한꺼번에 완료`, `남은 할 일` 체크, `오늘부터 복습`, `복습에서 제외`, `+ 진도 추가`까지 언제든 그대로 되돌릴 수 있어요. 되돌릴 게 없으면 흐리게 비활성화되고, 툴팁은 `마지막 작업: 1. 덧셈 완료 취소`처럼 무엇을 되돌리는지 알려 줍니다.
- **잠긴 기능은 전부 결제 창으로** — 무료 한도에 막힌 곳(과목 추가, 주차별 보기, `전부 오늘로 · Pro`, 실시간 할 일 체크리스트 행, 진도 목록 4번째, 14일 기록 배너, 설정의 Pro 잠금 행과 `★ Pro` 칩, 노트 제목 형광펜, 지난 복습 한꺼번에 완료 등)을 누르면 `Pro 기능이에요` 토스트로 끝나지 않고 **항상 `✨ ReviewFlow Pro 기능` 결제 창**이 바로 열립니다.
- **언어별 단일 통화 가격** — `한국어`에서는 원화만(`₩14,900 → ₩9,900`, 버튼 `Pro 업그레이드 (₩9,900)`), 나머지 5개 언어에서는 미국 달러만 표시합니다(`US$15 → US$10 (USD)`, 버튼 `Upgrade to Pro (US$10)`). 2027-02-01 00:00(KST)부터 자동으로 정가(`₩14,900` / `US$15 (USD)`)로 바뀝니다.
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
2. 빈 보관함이면 환영 카드의 **`+ 첫 과목 추가`** 를 누릅니다(바로 둘러보고 싶다면 **`예시 폴더로 먼저 체험하기`**). 과목 이름, 폴더(한 줄에 하나 — `+ 폴더 선택`으로 고르거나 직접 입력), 선택 사항으로 진도 목록 노트 경로(`+ 노트 선택`), 색상을 고릅니다.
3. 달력이 채워지면 오늘의 복습을 체크하거나 `오늘로` 로 밀린 복습을 옮깁니다. 노트를 한 번 누르면 원본이 열립니다.

### 무료 플랜 vs Pro

| 기능 | Free | Pro |
| --- | :---: | :---: |
| 과목(탭) | 1개 (+ 전체) | 무제한 |
| 최근 기록 표시 | 최근 14일 | 전체 기간 |
| 진도 목록 시작 | 첫 3개 (체험) | 무제한 |
| 오늘의 복습·카드 체크·진행 막대·밀린 복습 1개씩 오늘로 | ✅ | ✅ |
| 배지 형식 4종·복습 간격·6개 언어·모바일 | ✅ | ✅ |
| 밀린 복습 `전부 오늘로` · 5가지 정렬 | — | ✅ |
| 주차별 진도표 (`Week N` · `In progress` · `X/6일`, 주 시작 일/월 설정) | — | ✅ |
| 원본 노트를 읽는 실시간 할 일 체크리스트 (2-way 동기화 · 체크는 상단 `↩ 되돌리기`로 되돌림) | — | ✅ |
| 새 진도 목록 노트 제목 형광펜 (`<mark>`, 옵시디언 기본 지원 · 별도 플러그인 불필요) | — | ✅ |
| 기준일까지 한 번에 완료(`autoDoneThrough`) + 노트 속성에 저장 | — | ✅ |

무료 플랜은 과목 1개 · 최근 14일 기록 · 진도 목록 첫 3개까지이고, **Pro로 업그레이드하면 과목 무제한 · 전체 복습 기록 · 진도 목록 무제한 · 주차별 보기 · 실시간 할 일 체크리스트**를 쓸 수 있습니다. Pro 기능은 시작할 때 강제 팝업 없이 잠금 표시와 안내만 보여 주고, 무료 한도에 닿았을 때만 업그레이드 안내 창이 뜹니다. **노트가 삭제되거나 숨겨지는 일은 없습니다.**

- **Pro 업그레이드 안내** — 설정 상단 플랜 카드의 앰버 **`Pro 업그레이드 (₩9,900)`**(한국어) / **`Upgrade to Pro (US$10)`**(그 외 언어) 버튼, 달력 헤더의 **`★ Pro`** 배지(Free일 때만), 잠긴 기능을 누르면 열리는 **`✨ ReviewFlow Pro 기능` 결제 창**이 그 자리에서 결제 페이지로 이어집니다. 결제 창과 플랜 카드의 가격은 언어에 맞는 한 가지 통화만 보여요 — 한국어 `₩14,900` → `₩9,900`, 그 외 `US$15` → `US$10 (USD)`. 결제 주소는 `BUY_URL_GLOBAL`(Gumroad `https://hyolabs.gumroad.com/l/reviewflow-pro`)과 `BUY_URL_KO`(한국어, 래피드 `https://www.latpeed.com/products/6ReU5`)입니다.

- **평생 라이선스**: 결제 창·플랜 카드·라이선스 설명 모두 **언어에 맞는 한 가지 통화**만 보여 줍니다. 한국어는 원화만 — 출시 특가 `₩9,900` / 정가 `₩14,900` (`BUY_URL_KO`). 그 외 5개 언어는 미국 달러만, `USD` 표기까지 — 출시 특가 `US$10 (USD)` / 정가 `US$15 (USD)` (`BUY_URL_GLOBAL`, Gumroad). 출시 특가는 2027년 1월 31일까지이고, 2027년 2월 1일 00:00(KST)부터 버튼과 가격이 자동으로 정가(`Pro 업그레이드 (₩14,900)` · `US$15 (USD)`)로 바뀝니다.
- **결제처 · 키 발급** — **한국(원화): 래피드 `https://www.latpeed.com/products/6ReU5` — 결제 후 24시간 내 라이선스 키 1:1 발송 (`hyolabs.official@outlook.com`)** · **해외(USD): Gumroad `https://hyolabs.gumroad.com/l/reviewflow-pro` — 결제 직후 자동 발급**.
- 라이선스 키 형식: `XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` — 한국(래피드) 결제는 결제 후 24시간 내 `hyolabs.official@outlook.com`에서 1:1 발송, 해외(Gumroad) 결제는 결제 직후 이메일로 자동 발급되며, 설정 → 라이선스에서 **등록 · 해제 · 다시 확인**할 수 있습니다.
- 키는 **등록** 또는 **다시 확인**을 눌렀을 때만 Gumroad 라이선스 확인 API(`api.gumroad.com/v2/licenses/verify`)로 전송됩니다. 한 번 확인된 키는 `data.json`에 저장되어 오프라인에서도 Pro가 유지됩니다.
- 문의: `hyolabs.official@outlook.com` — 연결 방식은 [`LICENSE_INTEGRATION.md`](LICENSE_INTEGRATION.md) 참고.

### 설정 요약

- **언어** (자동 / 한국어 / English / Español / 日本語 / 简体中文 / 繁體中文), **날짜 배지 형식** 4종
- **복습 간격**(기본 `1,3,7,15,30`), 0일차 표시, 달력 칸 최대 표시 수, 완료 카드 숨기기, 생성일 대체
- **과목** 추가·수정·삭제(색상 스와치 8종, 폴더·진도 목록 노트 선택 목록), **예시 폴더 만들기**, **기록과 완료**(시작 기준일, 한 번에 완료)
- **주간 목표**(Pro), **제목 형광펜 색**(Pro · 옵시디언 기본 지원, 별도 플러그인 불필요), **라이선스**
- 맨 아래 **버그 신고 · 의견 보내기** — `hyolabs.official@outlook.com` 주소로 버그 신고 메일 보내기(`mailto:`), 주소 복사 버튼

### 안전성

- 외부 npm 의존성 0개, `require("obsidian")` 공식 API만 사용
- `data.json`이 없거나 깨졌거나 일부 키가 빠져도 안전한 기본값으로 복구
- 노트 본문은 절대 건드리지 않음: `review_done`, `review_snooze`, `review_start` 등 속성만 `processFrontMatter` 로 기록하고, 체크박스 토글은 정확히 한 줄의 `- [ ]` → `- [x]` 만 바꿉니다(나머지 바이트 유지). 남은 할 일을 체크한 것도 달력 헤더의 `↩ 되돌리기` 버튼으로 바로 되돌릴 수 있어요(실수로 체크한 줄이 `- [ ]`로 돌아갑니다).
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
- **Progress list (study plan)** — point a subject at a Markdown checklist note; `+ Start today's lesson` creates one dated note per day. The side panel's **Open progress list** button jumps straight to it. New notes are named without underscores, e.g. `26.12.31(Thu) 4. Division Basics.md`, and open with a two-line header — `📅 2026-12-31 (Thu)` above `# 📘 4. Division Basics` (en-space after every heading emoji). Review cards follow the same rhythm: a subtle date line above a bold title line.
- **`+ Add items` bulk paste** — the **`+ Add items`** button in the side panel's plan box opens a small dialog where you paste a syllabus, book table of contents or a ChatGPT list one item per line; numbers (`1.`, `1)`, `1:`) and bullets (`-`, `•`, `·`, `□`, `- [ ]`) are cleaned automatically (a leading number is stripped too, so `4. Division Basics` is stored as `Division Basics`; markdown table rows such as `| Subject | Hours |` skip the `|---|---|` separator row and turn pipes into `｜` so they stay one item). A live preview shows **“N items will be added”** plus up to 5 cleaned `- [ ] …` lines. If the subject has no plan note yet, the dialog creates `Study Plan.md` in the first folder and links it. Pasting/organising is available on Free; `+ Start today's lesson` still honours the Free 3-item trial.
- **Create the study plan note automatically** — the **Create the study plan note automatically** toggle in the Add-subject dialog (off by default) creates and links `Study Plan.md` inside the first folder — heading `# 📋 Study Plan` and a `> [!info] How to use` box, with **no YAML frontmatter** — when the path is left blank. Existing files are never overwritten. Using ReviewFlow without any plan note works exactly the same.
- **Folder & study-plan note pickers** — inside the subject modal, **`+ Pick folder`** and **`+ Pick note`** open searchable lists of the vault's folders and Markdown notes; one click adds the path (never duplicated) and direct typing still works. A path that isn't in the vault yet shows a soft warning but never blocks saving.
- **Edit a subject** — every row in Settings → Subjects has an **Edit** button. It opens the same modal prefilled, keeps the subject `id`, and updates only name / folders / study-plan note / color — your notes' `review_done` / `review_snooze` are never touched. Editing the first subject stays available on the Free plan.
- **10-second example folder** — **Try it with an example folder** on the welcome card (or **Create example folder** in Settings → Subjects) adds a `ReviewFlow Example Math` folder with a how-to guide (`99_How To Use.md`), three very simple math notes dated **7, 3 and 1 days ago** (`1. Addition` = 7 days ago, `2. Subtraction` = 3 days ago, `3. Multiplication` = yesterday) and a study plan (`00_Study Plan.md`) — so **today's reviews appear right away**. **File naming**: only the number and the title are joined by `_`; words inside the title keep spaces (`00_Study Plan.md`, `99_How To Use.md`). Every ReviewFlow note shares one template with no frontmatter (the `.rf-note` class is added at runtime): `# 📘 Title`, a `📅 2026-12-31` date line, `---` dividers, a `> [!info] Example note` callout (no `💡` — Obsidian already draws its info icon), `## 📝 What I learned` / `## ✅ Still fuzzy` (new lesson notes: `## ✅ Today's tasks` / `## 📝 Corrections & key notes`) with a `---` divider between sections, and one short task (`- [ ] Solve 3 addition problems`). The plan note callout names the **ReviewFlow right panel** so you know which tab holds `+ Start today's lesson`. The `Math (Example)` subject is added automatically when there are no subjects; existing files are never overwritten and you can delete the folder when you're done. Other interface languages create `ReviewFlow 예시 수학` / `ReviewFlow Ejemplo Matemáticas` / `ReviewFlow 例 数学` / `ReviewFlow 示例 数学` / `ReviewFlow 範例 數學` with `수학 (예시)` / `Matemáticas (Ejemplo)` / `数学 (例)` / `数学 (示例)` / `數學 (範例)`.
- **ReviewFlow-only note typography (`.rf-note`) — no properties box** — notes never carry `cssclasses` frontmatter. Instead the plugin adds the `.rf-note` class at runtime (on `file-open`, `active-leaf-change`, `layout-change`) to notes inside every tracked subject folder (including `00_` plan notes and `99_` guides), so the **H1 > H2 > H3 > body** scale works in Reading view (`.markdown-preview-view.rf-note`) and Live Preview / editing (`.markdown-source-view.rf-note`) with no properties box. The inline filename title stays clickable for renaming but is toned down to 0.74em at 55% opacity, never competing with the two-line header, and `---` dividers use the theme's neutral border instead of amber. Every other note in the vault is untouched.
- **One UI type scale + restrained emoji everywhere** — calendar tab, side panel, settings and every dialog share one hierarchy: **page/modal title 20–22px · section heading 14.5–15px · row/card title 13.5px · body & buttons 12.5–13px · helper text 11.5–12px muted with line breaks kept**. Major titles carry one fitting emoji each (`📚 🔔 📋`, `➕ Add a subject`, `✏️ Edit subject`, `➕ Add study plan items`, `📊 Weekly progress`, `✨ ReviewFlow Pro features`, `📝 Today's reviews`, `✅ Open tasks`, `💳 🌐 ⏰ 📚 🗂️ 🎯 🖍️ 🔑 💬`), while checkboxes, calendar cells and button labels stay emoji-free — and the `[!info]` box never gets a second `💡` icon on top of Obsidian's own.
- **First-run language popup** — on a fresh install the `🌐 Language / 언어` popup opens before the welcome card, listing the 6 languages with their checkout currency (`한국어 (₩ KRW)`, the rest `(USD)`). The choice is saved, the UI and currency switch instantly, and dismissing the popup leaves the app usable (it asks again next time). Change it anytime in Settings.
- **6 languages** — 한국어, English, Español, 日本語, 简体中文, 繁體中文 (auto-follows Obsidian or set manually).
- **Persistent `↩ Undo` button (multi-step)** — always visible in the calendar header next to “Start today's review”: `↩ Undo (N)`. Not a disappearing toast — a 30-step LIFO stack that can undo today's and overdue review checks, single `Today` snoozes, `Move all to today` (one atomic step), bulk completion of past reviews, pending-task checks, “Start reviewing today”, “Exclude from review” and `+ Add items`. Muted and disabled when empty; the tooltip says exactly what will be undone (`Last action: undo “Complete 1. Addition”`).
- **Every locked feature opens the checkout modal** — anything gated on Free (add subject, weekly view, `Move all to today · Pro`, the live checklist row, the 4th plan item, the 14-day history banner, locked settings rows and `★ Pro` chips, title highlighter, bulk past completion) opens the **✨ ReviewFlow Pro features** checkout modal directly instead of a dead-end “Pro feature” toast.
- **One currency per language** — Korean shows KRW only (`₩14,900 → ₩9,900`, button `Pro 업그레이드 (₩9,900)`); every other language shows US dollars only, explicitly marked (`US$15 → US$10 (USD)`, button `Upgrade to Pro (US$10)`). From Feb 1, 2027 00:00 KST the regular price applies automatically.
- **Dark + light themes** and a **responsive** layout for narrow panes and mobile (`@media (max-width: 720px)`).

### Study-date recognition — 3-tier priority (zero template required)

1. **Frontmatter** — `review_start`, then `study_date`, then `date`.
   The **Start today** button (and the command *Start review of the current note today*) writes `review_start: YYYY-MM-DD` and `review_enabled: true` to the open note, so **any filename** works.
2. **Filename date auto-detection** — `2026-12-29`, `2026.12.29`, `26-12-29`, `26.12.29(Tue)`, `261229` (YYMMDD), and multiple dates in one filename (`26.11.11(Wed), 26.12.10(Thu) _ title`).
3. **Creation-date fallback (`file.stat.ctime`) — ON by default.**
   When neither 1 nor 2 exists, the note's creation date is used as the study date, so brand-new users see their existing notes on the calendar without renaming anything. Turn it off in Settings → *Use the note's creation date when no date is found*.

### Setup

1. Install and enable **ReviewFlow** from Community plugins, then open the view from the ribbon calendar icon.
2. On an empty vault, press **`+ Add your first subject`** and pick a name, folder(s) (use `+ Pick folder` or type paths), optional study-plan note (`+ Pick note`), and color — or press **Try it with an example folder** to explore right away.
3. Check off today's reviews, snooze overdue items one at a time, or open any note from a card.

### Free vs Pro

| Feature | Free | Pro |
| --- | :---: | :---: |
| Subjects (tabs) | 1 (+ All) | Unlimited |
| History window | last 14 days | full history |
| Study plan lessons | first 3 (trial) | unlimited |
| Today's panel, check-off, progress segments, one-by-one snooze, custom intervals, 4 badge formats, 6 languages, mobile | ✅ | ✅ |
| Overdue *Move all to today* + 5-way sort | — | ✅ |
| Weekly progress chart (`Week N`, `In progress`, `X/6 days`, Sun/Mon week start) | — | ✅ |
| Live pending-task checklist (2-way checkbox sync with the original note · undo via the persistent header `↩ Undo` button) | — | ✅ |
| Auto `<mark>` heading highlight on new study-plan notes (works natively in Obsidian — no extra plugin) | — | ✅ |
| Soft bulk completion (`autoDoneThrough`) + save into note properties | — | ✅ |

Lifetime license, **one currency per language**: Korean shows KRW only — launch `₩9,900` / regular `₩14,900` (KO checkout goes to `BUY_URL_KO`, the live Latpeed product `https://www.latpeed.com/products/6ReU5`). Every other language shows US dollars only, explicitly marked — launch `US$10 (USD)` / regular `US$15 (USD)` (Gumroad, `BUY_URL_GLOBAL`). The launch price runs through Jan 31, 2027; from Feb 1, 2027 00:00 KST the buttons and prices switch automatically to the regular price. The upgrade dialog and the Settings plan card show the regular price struck through while the launch price is active (`US$15` → `US$10 (USD)`, `₩14,900` → `₩9,900`). Key format `XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` — **Korean (Latpeed): the license key is sent 1:1 by email from `hyolabs.official@outlook.com` within 24 hours of payment**; **Global (Gumroad): issued automatically right after checkout**. Activate, deactivate, or re-verify in Settings → License. Keys are sent to Gumroad's license API only when you press **Activate** or **Re-verify** — see [`LICENSE_INTEGRATION.md`](LICENSE_INTEGRATION.md). Support: `hyolabs.official@outlook.com`.

Upgrade links: the amber **Upgrade to Pro (US$10)** / **Pro 업그레이드 (₩9,900)** button on the Plan card at the top of Settings (switching to the regular price after Jan 31, 2027), the **★ Pro** badge in the calendar header (Free only), and the **✨ ReviewFlow Pro features** checkout dialog that opens for every Free limit (second subject, history older than 14 days, fourth study plan item, *Move all to today*, weekly view, live checklist row, locked settings rows). Global buyers check out at Gumroad (`https://hyolabs.gumroad.com/l/reviewflow-pro`, `BUY_URL_GLOBAL`); Korean buyers check out at Latpeed (`https://www.latpeed.com/products/6ReU5`, `BUY_URL_KO`). There is no startup popup and no advertising.

### Privacy

No telemetry or note data ever leaves your device. Only when you click Activate is your license key sent to Gumroad's license verification API (`api.gumroad.com`) to confirm purchase status. (The **Re-verify** button sends the same key again on request.)

### Feedback

Settings → **Report a bug / Send feedback** opens a pre-filled email to `hyolabs.official@outlook.com` (`mailto:hyolabs.official@outlook.com?subject=ReviewFlow%20Bug%20Report`) and shows the address with a one-click **Copy** button (with a toast notice and a manual-copy fallback). An optional GitHub issue form also lives in `.github/ISSUE_TEMPLATE/bug_report.yml`.

---

## Changelog

### 1.0.0 — 2026-12-31

- First public/commercial release by **HyoLabs**.
- New "Warm Slate & Amber" design (dark + light), onboarding card for empty vaults, zero personal defaults.
- 4 badge formats with instant calendar/card refresh and persistence (`dot-keyword`, `slash-year`, `dot-weekday`, `slash-step`).
- 3-tier study-date recognition: `review_start` / `study_date` / `date` → filename formats → creation-date fallback (default ON).
- Free/Pro gating with the real **Gumroad License Verification API** (`requestUrl` + `verifyRemote`, product `WixiWacnYCV_AZOAs_I6Sg==`), plus offline-friendly verified state (`licenseValid`, `licenseVerifiedAt`) and an explicit **Re-verify** action. Removed the legacy offline checksum stub and sample key — every activation is verified by Gumroad, so there is no free unlock backdoor.
- Study plan with trial limit, weekly progress chart, live pending-task checklist with exact one-line checkbox sync, `<mark>` heading highlights that work natively in Obsidian with no extra plugin.
- **Folder & study-plan note pickers in the subject modal**: `+ Pick folder` / `+ Pick note` open searchable suggestion lists built from `vault.getAllLoadedFiles()` (folders, root excluded, alphabetical) and `vault.getMarkdownFiles()`. Picking adds a path without duplicates; direct typing is unchanged. Missing vault paths show a soft warning (`trackModal.folderMissing` / `trackModal.queueMissing`) but never block saving.
- **Edit subject**: an **Edit** button on every Settings → Subjects row opens the modal prefilled (`TrackModal` edit mode), keeps the track `id`, and updates only name, folders, study-plan note and color via `plugin.updateTrack()`. Allowed on the Free plan for the existing subject; the 1-subject limit still gates adding.
- **Built-in math example folder**: `plugin.createExampleFolder()` (onboarding **Try it with an example folder** button + Settings **Create example folder** row) creates a localized folder (`ReviewFlow 예시 - 수학` / `ReviewFlow Example - Math` / `ReviewFlow 例 - 数学` / `ReviewFlow 示例 - 数学` / `ReviewFlow 範例 - 數學`) with 5 files — a how-to guide (`review_exclude: true`), three very simple math notes dated today−7 / today−3 / today−1 in chronological order (`1단원 덧셈` = 7 days ago, `2단원 뺄셈` = 3 days ago, `3단원 곱셈` = yesterday, and localized equivalents; so day-7, day-3 and day-1 reviews are due today immediately) and a 3-item progress list (`00_진도 목록.md` and localized equivalents, Units 4–6: `4단원 나눗셈 기초` · `5단원 큰 수 덧셈` · `6단원 구구단 복습`). Per-file existence checks: existing files are never overwritten (missing ones are filled in). The `수학 (예시)` / `Math (Example)` subject is added when there are no subjects (or on Pro); on Free with an existing subject only the folder is created and a clear notice explains the limit.
- **All UI copy unified around one beginner-friendly subject (Math)**: the onboarding and subject modal explain the folder, the study plan and the review rhythm in plain language, and every example uses Math.
- **i18n**: all **6** dictionaries (`ko`, `en`, `es`, `ja`, `zh-CN`, `zh-TW`) held **346 keys** each at r5 (**347** from r8) with identical key sets and placeholders. Spanish (`Español`) added with full coverage and `es` / `es-*` auto-detection.
- Defensive `data.json` recovery, Unicode NFC/NFD handling, debounced re-renders, localized error guards.
- Settings feedback: email bug report (`mailto:hyolabs.official@outlook.com`) with one-click Copy address; Pro upgrade CTAs in the Settings plan card, the calendar header (`★ Pro`, Free only), and Free limit dialogs; `authorUrl` points to the live Gumroad store page (r8: `authorUrl` = the HyoLabs landing page, `fundingUrl` = the Gumroad checkout).
- **1.0.0 final polish (from MacBook QA)** — Korean term unified to **진도 목록** (plan note `00_진도 목록.md` in r4, right-panel button `진도 목록 열기`); natural pro Korean copy across the whole dictionary (no dev jargon, no discount-buzzword wording, no `unlock`/`modal`/`bulk complete` phrasing); Plan card (`무료 플랜 사용 중` · `Pro 기능 : …`) and Pro upgrade dialog rewritten (`과목 무제한 — 원하는 만큼 과목 탭 추가` … `나중에` / `Pro 업그레이드 ($10)`); **pricing** updated to regular `₩14,900` / `$15` with launch special `₩9,900` / `$10` shown as a real `<del>` strikethrough in both the Pro dialog and the Settings plan card, auto-switching to the regular price at **2027-02-01 00:00 KST** (`isLaunchPromoActive()`); heading-highlight copy no longer mentions a third-party plugin (Obsidian native); **unchecked checkboxes no longer show a check mark** (the mark is hidden unless the card is checked) and pending/note buttons align left; checking off a `남은 할 일` task now shows an **Undo** (`되돌리기`) button in the notice that flips the exact `- [x]` line back to `- [ ]`; example notes simplified to `1단원 덧셈` · `2단원 뺄셈` · `3단원 곱셈` with one short task each (`덧셈 3문제 풀기` · `뺄셈 3문제 풀기` · `구구단 2단 외우기`), an `[!info] 예시 안내` callout, a `---` divider and blank lines between headings and content, plus restrained emoji accents (`📘`, `💡`, `📝`, `✅`, `📋`, `✨`).
- **1.0.0 r3 (final UX pass)** — ① example chronology fixed: `1단원 덧셈` = 7 days ago, `2단원 뺄셈` = 3 days ago, `3단원 곱셈` = yesterday (bodies say 7 days / 3 days / yesterday and 7th / 3rd / 1st review); ② filename underscores were removed for one build (`00` + space + title, Starter Kit `KO ReviewFlow …`), then reversed in r4 to *number + `_` + natural word spacing*; ③ the plan note opens with an `[!info]` callout + `---` divider + blank lines (ignored cleanly by `parseQueueText()`); ④ **`+ 진도 추가`** bulk-paste dialog (`parseBulkQueueLines()`, `BulkQueueAddModal`, `plugin.appendQueueItems()`) with live count + 5-line preview, reachable also for subjects without a plan note; ⑤ **`진도 목록 노트 자동 만들기`** toggle in the Add-subject dialog (`plugin.ensureQueueNote()`, never overwrites).
- **Packaging**: `hyolabs-reviewflow-v1.0.0-r3.zip` (plugin) and `ReviewFlow-Starter-Kit-r3.zip` (KO + EN math templates, matching the r3 examples). Earlier `hyolabs-reviewflow-v1.0.0.zip` / `ReviewFlow-Starter-Kit.zip` left untouched as history.
- **1.0.0 r4 (full polish pass — files, templates, hierarchy, emoji, spelling)** — ① **filenames** back to *number + `_` + natural word spacing* in all 6 languages: `00_진도 목록.md` · `99_사용법 안내.md` · `00_Study Plan.md` · `99_How To Use.md` · `00_Plan de estudio.md` · `99_Guía de uso.md` · `00_進度リスト.md` · `99_使い方ガイド.md` · `00_进度列表.md` · `99_使用说明.md` · `00_進度清單.md` · `99_使用說明.md` (placeholders `공부/수학/진도 목록.md` … unchanged, example folders now `ReviewFlow 예시 수학` / `ReviewFlow Example Math` / `ReviewFlow Ejemplo Matemáticas` / `ReviewFlow 例 数学` / `ReviewFlow 示例 数学` / `ReviewFlow 範例 數學`, Starter Kit folders `KO_ReviewFlow 예시 수학/` + `EN_ReviewFlow Example Math/`); ② **one note template for every ReviewFlow note** (`+ 오늘 진도 시작` new note, example notes 1–3, `00_진도 목록.md`, auto-created `진도 목록.md`, `99_사용법 안내.md`) with `cssclasses: [rf-note]` frontmatter (removed again in r5 — the class is now added at runtime), `# 📘` / `📅 date` / `---` / `> [!info]` callout (no doubled `💡`) / `## 📝` · `## ✅` sections, and `review_exclude: true` on both the plan note and the guide; ③ **Korean spelling & line breaks** — `붙여넣*` spelling everywhere (no split spacing or misspelling), sentence breaks (`\n`, `white-space: pre-line`) in onboarding, subject modal, bulk-add dialog, settings and licence notes; ④ **global typography hierarchy** — `.rf-note` H1 1.9em / H2 1.32em / H3 1.08em / body 0.98em (Reading view + Live Preview) and the whole plugin UI converted to explicit px steps (22/21/20 → 15/14.5 → 13.5 → 13/12.5 → 12/11.5/11); ⑤ **restrained single-emoji titles** across onboarding steps, subject modal, bulk-add dialog, weekly modal, Pro dialog, side-panel sections, settings headings and notes — zero emoji in checkboxes, calendar cells or buttons; ⑥ **`splitEmojiPrefix`** keeps the sub-label plain when the heading already carries the emoji.
- **Packaging**: `hyolabs-reviewflow-v1.0.0-r4.zip` (plugin) and `ReviewFlow-Starter-Kit-r4.zip` (KO + EN math templates, matching the r4 examples), automated tests listed in `TEST_REPORT.md`. Earlier zips left untouched as history.
- **1.0.0 r5 (persistent undo · checkout modal everywhere · currency per language · clean notes)** — ① **persistent `↩ 되돌리기` button** in the calendar header with a 30-step LIFO undo stack (`plugin.pushUndo/undoLast/peekUndo`): today's & overdue review checks (`setBatchDone`), single `오늘로` and `전부 오늘로` (`snoozeItems`, one atomic step), `지난 복습 한꺼번에 완료` (`persistDoneThrough`), pending-task checks (`toggleTaskLine`), `오늘부터 복습` (`startReviewOnActiveNote`), `복습에서 제외` and `+ 진도 추가` (`appendQueueItems`) all restore the exact previous note bytes/frontmatter; the fragile clickable toast is gone (plain notice + `· 상단 ↩ 되돌리기 가능` hint); ② **every locked Pro feature opens the `✨ ReviewFlow Pro 기능` checkout modal** — never a dead-end `new Notice(...)` toast; locked settings rows get a clickable `★ Pro` chip (`rf-pro-lock-btn`), the live checklist row and trial row are buttons; ③ **one currency per language** — `ko` shows KRW only (`₩14,900 → ₩9,900`, CTA `Pro 업그레이드 (₩9,900)`), the other five show `US$` with an explicit `(USD)` (`US$15 → US$10 (USD)`, CTA `Upgrade to Pro (US$10)`); `BUY_URL_GLOBAL` (Gumroad) / `BUY_URL_KO` (defaults to the live Gumroad URL, one-line swap for Latpeed) and `buyUrlForLang(lang)`; ④ **first-run `LanguageSelectModal`** (`languageSelected` flag, migration guard for existing installs, dismissal keeps the app usable); ⑤ **no YAML frontmatter on any generated note** — `cssclasses: [rf-note]` is replaced by a runtime `.rf-note` class (`decorateNoteViews()` on `file-open` / `active-leaf-change` / `layout-change`); `00_`/`99_` notes stay out of reviews and the pending scan by file name; ⑥ **`N. Topic` naming** (`1. 덧셈` … `4. 나눗셈 기초` — no `단원`/`Unit`), **date line above the H1** (`📅 2026-12-31 (목)` then `# 📘 4. 나눗셈 기초`), en-space (`U+2002`) after every heading emoji in notes and UI labels, subtle 0.74em/55% inline title, neutral-gray `---` divider, and **two-line review cards** (muted date line above a bold title line).
- **Packaging r5**: `hyolabs-reviewflow-v1.0.0-r5.zip` (plugin) and `ReviewFlow-Starter-Kit-r5.zip` (KO + EN math templates with the r5 no-frontmatter `N. Topic` notes), automated tests listed in `TEST_REPORT.md`. Earlier zips left untouched as history.
- **1.0.0 r6 (calendar strikethrough for completed reviews)** — a completed review chip in the month calendar now shows muted grey **plus `text-decoration: line-through`** on its label text only (`text-decoration-thickness: 1.2px`, `text-decoration-skip-ink: none`, readable in dark and light themes); the left colour bar (`.rf-entry-bar`) stays intact. Pending chips and overdue (`is-past`) chips are never struck. In the weekly progress modal the strike now sits on the item text (`.rf-wm-text`) instead of the `✓`/`○` icon. The plugin `version` stays `1.0.0`; no other behaviour changed.
- **Packaging r6**: `hyolabs-reviewflow-v1.0.0-r6.zip` (same six files inside `reviewflow/`: `manifest.json`, `main.js`, `styles.css`, `versions.json`, `README.md`, `LICENSE`). `hyolabs-reviewflow-v1.0.0-r5.zip` and all earlier zips stay untouched as history.
- **1.0.0 r7 (Settings → License Free note rewritten as a Pro upgrade prompt, 6 languages)** — the line under the license key box (`settings.license.freeNote`) no longer suggests staying on Free. It now states the Free limits factually (1 subject · last 14 days of history · first 3 study plan items) and follows with the Pro upgrade: unlimited subjects · full review history · unlimited study plan · weekly progress view · live task checklist — the same r5 terms as the Pro dialog and plan card, no invented features. The note is now shown only while the plan is Free (`if (!pro)` in `renderLicense`). `version` stays `1.0.0`; no behaviour changed.
- **Packaging r7**: `hyolabs-reviewflow-v1.0.0-r7.zip` (same six files inside `reviewflow/`: `manifest.json`, `main.js`, `styles.css`, `versions.json`, `README.md`, `LICENSE`). `hyolabs-reviewflow-v1.0.0-r6.zip` and all earlier zips stay untouched as history.

- **1.0.0 r8 (six QA bug fixes · manifest/docs sync · digest-only privacy guard)** — ① **pasted markdown table rows no longer stall the study plan**: `parseBulkQueueLines()` skips table separator rows (`|---|:---:|`) and turns each `|` into `｜` so a row stays one item, and `parseQueueText()` falls back to the whole raw line as the title when it starts with a pipe (the empty-title case that stopped `+ 오늘 진도 시작` for good); ② **undo of `+ 진도 추가` that created a new plan note** also restores the subject's `queueFile` to its original (empty) value after trashing the note; ③ **impossible frontmatter dates never roll over** — `frontmatterDateValue()` validates a leading `YYYY-MM-DD` with `parseIsoDate()` (`2027-02-29`, `2026-13-01` → `null`), so the filename date is used instead of a rolled-over March 1; ④ **a failed or throwing undo step stays on the stack** (`undoLast()` pushes the entry back); ⑤ **a revoked (refunded) Re-verify clears `licenseVerifiedAt`** so the Free Settings screen shows no stale verification date; ⑥ **review intervals can no longer collapse to `[0]`** — `parseIntervals()` falls back to `1,3,7,15,30` (plus day 0 when showStudyDay is on) when no positive day is present, `sanitizeSettings()` resets a stored broken text, and the Settings `복습 간격 (일)` field keeps the last valid value with an inline warning and notice (`settings.intervals.invalid`, all 6 languages → **347 keys** each); ⑦ **manifest**: `authorUrl` → `https://hyolabs.github.io/reviewflow/`, new `fundingUrl` → `https://hyolabs.gumroad.com/l/reviewflow-pro` (`version` stays `1.0.0`); README / LICENSE_INTEGRATION / styles.css comments aligned with the runtime `.rf-note` class, the header `↩ 되돌리기` button and number-stripping bulk paste; `tests/run_tests.js` keeps only SHA-256 digests of the forbidden names and handles, so the public test file carries no plaintext. No UI redesign.
- **Packaging r8**: `hyolabs-reviewflow-v1.0.0-r8.zip` (same six files inside `reviewflow/`: `manifest.json`, `main.js`, `styles.css`, `versions.json`, `README.md`, `LICENSE`). `hyolabs-reviewflow-v1.0.0-r7.zip` and all earlier zips stay untouched as history.

- **1.0.0 r9 (Korean checkout goes live on Latpeed · `fundingUrl` removed)** — ① `BUY_URL_KO` now points to the live Latpeed Korean product **`https://www.latpeed.com/products/6ReU5`** (`buyUrlForLang("ko")` → Latpeed); `BUY_URL_GLOBAL` stays on Gumroad `https://hyolabs.gumroad.com/l/reviewflow-pro` for `en` / `es` / `ja` / `zh-CN` / `zh-TW`. Korean buyers pay `₩9,900` (regular `₩14,900` from 2027-02-01) on Latpeed and receive the license key 1:1 by email from `hyolabs.official@outlook.com` within 24 hours; global buyers get the key automatically right after Gumroad checkout. ② **`manifest.json` `fundingUrl` removed** — Obsidian's community-store rules reserve `fundingUrl` for donations/support; a paid checkout link there is a rejection reason. `version` stays `1.0.0`, `authorUrl` stays `https://hyolabs.github.io/reviewflow/`. ③ README / LICENSE_INTEGRATION / RELEASE_CHECKLIST updated to describe both stores. `version` stays `1.0.0`; no other behaviour changed.
- **1.0.1 (community directory review fix)** — ① the repository now includes the plugin source (`main.js`, `styles.css`) as required by the Obsidian community directory; ② version bumped to `1.0.1` in `manifest.json`, `versions.json`, and `PLUGIN_VERSION` so the directory scans a fresh release; no behaviour changed.
- **Packaging r9**: `hyolabs-reviewflow-v1.0.0-r9.zip` (same six files inside `reviewflow/`: `manifest.json`, `main.js`, `styles.css`, `versions.json`, `README.md`, `LICENSE`). `hyolabs-reviewflow-v1.0.0-r8.zip` and all earlier zips stay untouched as history.

---

## License

MIT © 2026 HyoLabs — see [`LICENSE`](LICENSE).
