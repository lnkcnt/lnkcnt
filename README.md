# lnkcnt

[English](README.en.md) | **한국어**

> [!CAUTION]
> 이 프로젝트는 학습 목적으로 만든 프로젝트이며,
> <br />실제 프로덕션 환경에서 사용하기에 적합하지 않습니다.
>
> 보안 결함이 존재할 수 있으니 공개 서버에 배포하지 마세요.
>
> 배포와 사용에 따른 책임은 사용자에게 있습니다.

회원가입 없이 URL을 짧게 줄이고, 단축 주소별 클릭 수를 집계하는 URL 단축 서비스입니다. Next.js와 PostgreSQL, Valkey로 구현했습니다.

## 주요 기능

- **단축 URL 생성**: 회원가입 없이 URL을 입력하면 단축 주소와 관리 페이지 주소를 발급합니다.
- **경고 페이지**: 신뢰 도메인으로 등록되지 않은 원본 URL로 이동하기 전에 경고 페이지를 보여줍니다. 신뢰 도메인은 경고 없이 바로 이동합니다.
- **관리 페이지**: 관리 토큰이 포함된 주소에서 클릭 수와 클릭 기록을 확인하고, 링크를 삭제할 수 있습니다. 계정과 연결되지 않으므로 관리 페이지 주소를 잃어버리면 다시 찾을 수 없습니다.
- **신고**: 단축 주소별로 사유와 상세 메시지(300자 이하)를 담아 신고할 수 있습니다.
- **관리자 페이지**: 신고 목록 확인과 삭제, 링크 목록 확인과 삭제, 차단 패턴(블랙리스트) 추가와 삭제를 할 수 있습니다.

### 지원하지 않는 기능

- 방문자 분석(유입 경로, 지역 등). 클릭 수만 집계합니다.
    - 이유: 개인정보 수집을 최소화하고 싶었습니다.
- 사용자별 링크 소유 및 관리
    - 이유: 개인정보 수집을 최소화하고 싶었습니다.
- 링크 수정
    - 이유: 접속자의 혼동을 방지하기 위해서 모든 링크는 불변입니다.\
      정 수정하고 싶으면 삭제하고 다시 만들 수 있습니다.

<!-- - 사용자 지정 별칭(커스텀 단축 주소)
    - 이유: Claude가 제안한 기능입니다. 괜찮아 보이니 계획에는 넣어 두겠습니다.
- 링크 만료 기간
    - 이유: Claude가 제안한 기능입니다. 괜찮아 보이니 계획에는 넣어 두겠습니다. -->

## 기술 스택

| 영역           | 기술                                 | 선택 이유                                                                                                                                 |
| -------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 프레임워크     | Next.js                              | 프론트엔드와 백엔드를 서버 하나로 운영하려고 선택했습니다.                                                                                |
| 데이터베이스   | PostgreSQL, Drizzle ORM, drizzle-kit | 원래는 SQLite를 쓰려고 했는데, AWS에서 DB 파일을 보관할 곳이 마땅치 않아서 선택했습니다.<br />Drizzle은 SQL 문법과 비슷해서 선택했습니다. |
| 캐시·요청 제한 | Valkey (@valkey/valkey-glide)        | 자주 호출되는 내용을 캐시해 DB 조회를 줄이고,<br />전역 요청 제한 카운터로 사용하기 위해 선택했습니다.                                    |
| 관리자 인증    | Better Auth, @node-rs/argon2         | 인증 로직을 빠르게 구현하기 위해 라이브러리를 사용하고,<br />안전한 Argon2id로 비밀번호를 해시하기 위해 선택했습니다.                     |
| 입력 검증      | Zod                                  | 사용자의 입력값을 런타임에서 편하게 검증하기 위해 선택했습니다.                                                                           |
| UI             | Tailwind CSS, shadcn/ui, Recharts    | 일관된 UI를 빠르고 편하게 작성하기 위해 선택했습니다.                                                                                     |
| 테스트         | Vitest, Playwright                   | 단위 테스트와 E2E 테스트에 사용하기 위해 선택했습니다.<br />Vitest는 빨라서, Playwright는 가벼워서 선택했습니다.                          |

## 구조

### 시스템 구성

```mermaid
---
config:
    layout: elk
---

flowchart LR
    user["사용자"]
    admin["관리자"]
    subgraph app["Next.js (App Router)"]
        pages["URL 단축, 리다이렉트, 관리, 신고"]
        adminpage["링크, 차단, 신고 관리"]
        auth["Better Auth<br/>관리자 인증"]
        orm["Drizzle"]
    end
    pg[("PostgreSQL")]
    valkey[("Valkey<br/>캐시와 요청 제한")]

    user --> pages
    pages --> valkey
    admin --> auth
    auth --> adminpage
    pages --> orm
    adminpage --> orm
    orm --> pg
```

### 리다이렉트와 클릭 기록 흐름

```mermaid
sequenceDiagram
    autonumber
    actor U as 방문자
    participant N as Next.js 리다이렉트 페이지
    participant V as Valkey
    participant D as PostgreSQL

    U->>N: 단축 주소 접속
    N->>V: 요청 제한 카운터 조회 (rl:read)
    alt 제한 초과
        N-->>U: 요청 제한 메시지
    else 허용
        N->>V: 원본 URL 캐시 조회 (cache:url)
        opt 캐시에 없음
            N->>D: links 테이블 조회
            N->>V: 원본 URL 캐시 저장
        end
        N->>V: 블랙리스트 조회 (cache:blacklist, 없으면 DB 조회)
        N->>V: 신뢰 도메인 조회 (cache:trust, 없으면 DB 조회)
        alt 링크가 없거나 차단된 URL
            N-->>U: 차단 또는 없음 응답
        else 통과
            N->>D: linkClickCount에 클릭 기록 (실패해도 이동은 유지)
            alt 신뢰 도메인
                N-->>U: 원본 URL로 리다이렉트
            else 그 외 도메인
                N-->>U: 경고 페이지 (5초 카운트다운)
            end
        end
    end
```

### 데이터베이스 관계도

```mermaid
---
config:
    layout: elk
---
erDiagram
    links ||--o{ linkClickCount : "클릭 기록"
    links ||--o{ urlManagePage : "관리 페이지"
    links ||--o{ urlReport : "신고"

    links {
        varchar id PK "단축 ID"
        varchar redirect_url "원본 URL"
    }
    linkClickCount {
        serial clickId PK "클릭 ID"
        varchar id FK "대상 URL"
        timestamp date "클릭 시간"
    }
    urlManagePage {
        varchar managePage PK "관리 토큰"
        varchar id FK "관리 페이지와 연결된 URL"
    }
    urlReport {
        serial reportId PK "신고 ID"
        varchar id FK "신고 대상 URL"
        varchar reason "신고 사유(범주)"
        text message "신고 사유(상세)"
        timestamp createdAt "신고일"
    }
    urlBlacklist {
        serial blacklistId PK "차단 ID"
        varchar pattern UK "차단 대상 URL 패턴"
        varchar note "차단 사유"
        timestamp createdAt "차단일"
    }
    trustedURL {
        serial id PK "신뢰 ID"
        varchar url "신뢰 대상 URL"
    }
```

## 실행하기

### 필요한 것

- Node.js 26.15+
- pnpm 12.29+
- Docker(Podman)와 Docker Compose(Podman Compose)

### 1. 저장소 복제

```bash
git clone https://github.com/lnkcnt/lnkcnt.git
cd lnkcnt
```

### 2. 환경 변수 파일 작성

```bash
cp .env.example .env
```

이미 `.env`가 있다면 덮어쓰지 마세요. `.env`에 다음 값을 입력합니다. `.env.example`의 빈 값은 모두 채워 주세요. 비워 두면 실행에 실패할 수 있습니다.

| 변수                                 | 설명                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `POSTGRES_PASSWORD`                  | PostgreSQL `postgres` 계정의 비밀번호입니다. 컨테이너 초기화와 `drizzle-kit`이 사용합니다. |
| `DB_HOSTNAME`                        | 데이터베이스 호스트입니다. 로컬에서 실행하려면 `localhost`를 입력합니다.                   |
| `DB_USERNAME`, `DB_PASSWORD`         | 애플리케이션이 사용하는 데이터베이스 계정입니다. `sql_init/` 스크립트가 사용합니다.        |
| `VALKEY_HOST`, `VALKEY_PORT`         | Valkey 주소입니다. 로컬에서는 `localhost`, `6379`를 사용합니다.                            |
| `VALKEY_USERNAME`, `VALKEY_PASSWORD` | 다음 단계에서 `valkey/acl/user.acl`에 설정하는 계정과 같은 값이어야 합니다.                |
| `BETTER_AUTH_URL`                    | 애플리케이션 주소입니다. 로컬에서는 `http://localhost:3000`을 사용합니다.                  |
| `BETTER_AUTH_SECRET`                 | 인증 세션 서명에 사용하는 시크릿입니다. `pnpx auth@latest secret`으로 생성할 수 있습니다.  |
| `ADMIN_CREATION_SECRET`              | 관리자 계정을 만들 때 입력하는 비밀번호입니다.                                             |

### 요청 제한 설정 (`lnkcnt.toml`)

프로젝트 루트의 `lnkcnt.toml`에서 요청 제한 값을 설정합니다. `[rate_limit.write]`와 `[rate_limit.read]` 섹션에 각각 `max`(허용 횟수)와 `window_seconds`(기간, 초)를 입력합니다.

- 저장소의 설정값은 쓰기 요청 30회/3600초, 읽기 요청 100회/60초입니다.
- 변경 사항은 서버를 재시작한 후 적용됩니다.
- 파일이나 섹션이 없으면 기본값을 사용합니다. 기본값은 쓰기 요청 30회/3600초, 읽기 요청 300회/60초이므로 저장소의 읽기 설정값과 다릅니다.
- 파일을 파싱할 수 없거나 값이 올바르지 않으면(양의 정수가 아니거나, 섹션에 `max` 또는 `window_seconds`가 없는 경우) 전체 설정이 기본값으로 돌아갑니다.
- Docker를 사용하면 이 파일이 이미지에 포함됩니다. 이미지를 다시 빌드하지 않고 바꾸려면 직접 만든 파일을 `/app/lnkcnt.toml`에 마운트한 뒤 컨테이너를 재시작하세요.

### 3. Valkey ACL 파일 작성

```bash
cp valkey/acl/user.example.acl valkey/acl/user.acl
```

`user.acl`이 이미 있다면 덮어쓰지 말고 내용만 수정하세요.
`valkey/acl/user.acl`의 `username`과 `password`를 `.env`의 `VALKEY_USERNAME`, `VALKEY_PASSWORD` 값으로 바꿉니다.

### 4. 의존성 설치

```bash
pnpm install
```

### 5. PostgreSQL과 Valkey 실행

```bash
podman compose -f ./compose.db.yml up -d
```

- PostgreSQL(5432)과 Valkey(6379) 포트가 호스트에 열립니다. 로컬 개발 환경에서만 사용하세요.

### 6. 마이그레이션 적용

```bash
pnpm drizzle-kit migrate
```

필요한 테이블이 생성됩니다.

### 7. 개발 서버 실행

```bash
pnpm dev
```

실행 후 브라우저에서 `http://localhost:3000`에 접속하면 페이지를 볼 수 있습니다.

### 8. 관리자 계정 생성

`http://localhost:3000/admin/create`에서 이메일, 비밀번호, `ADMIN_CREATION_SECRET` 값을 입력합니다.

계정을 만든 뒤 `http://localhost:3000/admin`에 접속하여 로그인하면 관리자 페이지에 접근할 수 있습니다.

## 스크립트와 테스트

| 명령어                               | 설명                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------- |
| `pnpm dev`                           | 개발 서버를 실행합니다.                                                |
| `pnpm build`                         | 프로덕션 빌드를 만듭니다.                                              |
| `pnpm start`                         | 빌드 결과를 실행합니다.                                                |
| `pnpm lint`                          | ESLint와 타입 검사를 실행합니다.                                       |
| `pnpm lint:eslint`, `pnpm lint:type` | ESLint 또는 타입 검사만 실행합니다.                                    |
| `pnpm fmt`                           | Prettier로 전체 파일을 포맷합니다.                                     |
| `pnpm test:unit`                     | Vitest 단위 테스트를 실행합니다. 터미널에서는 watch 모드로 동작합니다. |
| `pnpm test:e2e`                      | Playwright E2E 테스트를 실행합니다.                                    |
| `pnpm test`                          | 단위 테스트와 E2E 테스트를 순서대로 실행합니다.                        |

## 알려진 문제

### 요청 제한

- 요청 제한이 IP별이 아니라 서버 전체 카운터로 동작합니다. 모든 사용자를 합쳐 쓰기 요청(단축·신고·삭제)은 1시간에 30회, 읽기 요청(리다이렉트·관리·차트)은 1분에 100회까지이며, 넘으면 그 시간이 지날 때까지 모든 사용자의 같은 종류 요청이 차단됩니다.
    - 이유: 리버스 프록시를 구성해야 사용자의 IP를 정확하게 수집할 수 있는데, 이는 서버 비용을 증가시키기 때문에 제외했습니다.

## 라이선스

이 프로젝트는 MIT 라이선스를 따릅니다. 자세한 내용은 [LICENSE](LICENSE) 파일을 참고하세요.
