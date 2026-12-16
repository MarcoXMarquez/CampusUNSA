# White-Box Testing Report

Date: 2026-12-16. Baseline commit: `30c064f` (`main`).
Test suite: `backend/tests/test_white_box.py` (65 test cases).

## 1. Objective

Verify the internal logic of selected backend units by deriving test cases from
their source code structure (control-flow graphs, cyclomatic complexity and
basis paths) instead of from their external specification alone. The work
complements the existing black-box and acceptance suites documented in the
`us*.md` reports in this folder.

## 2. Method

1. **Baseline measurement.** The full backend suite was executed with branch
   coverage (`--cov-branch`) to observe the real state of the application and
   locate units with unexecuted statements or branches.
2. **Unit selection.** Units were selected by risk and by coverage gaps:
   security-critical code required by the inviolable rules in `AGENTS.md`
   (institutional domain restriction, password and Google ID token
   verification), pure domain logic (schedule calculator, deadline resolution)
   and messaging code with low branch coverage (`dispatch.py` at 40%,
   `factory.py` at 58%).
3. **Control-flow analysis.** For each unit the control-flow graph was drawn
   from the source, its cyclomatic complexity computed as
   `V(G) = predicate nodes + 1`, and a set of linearly independent basis paths
   enumerated.
4. **Case design.** One or more test inputs were chosen to force each basis
   path. Compound conditions were additionally tested with condition coverage
   (each atomic condition true and false), and numeric guards with boundary
   values (value at, below and above each limit).
5. **Execution and verification.** Tests were run in isolation and inside the
   full suite; statement and branch coverage were compared against the
   baseline.

Test doubles are limited to external boundaries (the Google `tokeninfo` HTTP
call, the Redis-backed queue processors and runtime settings). Business logic
under test is never stubbed.

## 3. Environment

| Item | Value |
| --- | --- |
| OS | Fedora Linux 43 (kernel 7.3) |
| Python | 3.12 virtual environment with `backend/requirements-dev.txt` |
| Runner | `pytest 9.2.0`, `pytest-cov 7.1.0`, `pytest-asyncio 1.5.0` |
| Database | In-memory SQLite provided by `tests/conftest.py` |
| Docker | Not running during this session (see section 8) |

## 4. Baseline state of the application

Full backend suite before this work (`-m "not load"`):

| Metric | Value |
| --- | --- |
| Tests | 463 passed, 7 skipped, 0 failed |
| Statements | 6800 (985 missed) |
| Branches | 1810 (356 partial) |
| Combined coverage | 82% |

Coverage of the selected units at baseline:

| Unit | Coverage | Missing lines / branches |
| --- | --- | --- |
| `app/core/security.py` | 92% | 47-48, 50, 94, 98, 106-107 |
| `app/services/academic/schedule_calculator.py` | 89% | 31, 35-36, 38, 46, 60, 190->192, 193 |
| `app/services/messaging/dispatch.py` | 40% | 29-38, 45-54 |
| `app/services/messaging/factory.py` | 58% | 18, 25-41, 50-52, 61, 63 |
| `app/services/tasks/task_dates.py` | 95% | 105, 121->123, 131 |

The uncovered security lines are error paths of `verify_password` (malformed
hash, empty salt) and `verify_google_id_token` (empty token, missing client ID,
network failure). These are exactly the paths an attacker would probe.

## 5. Control-flow analysis and basis paths

### 5.1 `security.verify_password` - V(G) = 5

Predicate nodes: empty input guard, hash format guard, decode `try/except`,
iterations/salt guard. The final `compare_digest` result is split into two
paths to verify both outcomes.

| Path | Route | Inputs | Expected |
| --- | --- | --- | --- |
| P1 | empty input guard true | empty password; `None` hash | `False` |
| P2 | format guard true | 3 segments; tag `md5` | `False` |
| P3 | `ValueError` raised | iterations `x`; salt `zz` | `False` |
| P4 | iterations/salt guard true | iterations `0`; empty salt | `False` |
| P5 | comparison false | wrong password | `False` |
| P6 | comparison true | correct password | `True` |

### 5.2 `security.validate_institutional_email` - V(G) = 2, 4 conditions

A single decision with three ORed conditions (C1 empty, C2 length > 254,
C3 regex mismatch). Multiple-condition coverage plus boundaries:

| Condition | Rejected inputs | Accepted inputs |
| --- | --- | --- |
| C1 | `""`, `"   "` | - |
| C2 | 257-character address | exactly 254 characters |
| C3 | `@gmail.com`, `@unsa.edu.pe.evil.com`, `@sub.unsa.edu.pe`, leading `.`, `..`, `@unsaXedu.pe` (unescaped dot) | `jperez@`, upper case with spaces, `juan.perez-q@` |

Every rejection asserts HTTP 403 and code `DOMAIN_NOT_ALLOWED`, as required by
the inviolable security policy.

### 5.3 `security.verify_google_id_token` - V(G) = 9

Eight sequential predicate nodes, each one an early exit:

| Path | Exit condition | Input |
| --- | --- | --- |
| P1 | empty or oversized token (> 4096) | `""`, `"   "`, 4097 chars |
| P2 | client ID not configured | `GOOGLE_CLIENT_ID = "  "` |
| P3 | transport error | `httpx.ConnectTimeout` |
| P4 | non-200 status | 400 |
| P5 | payload not a dict or no email | list payload; payload without `email` |
| P6 | audience empty or different | `aud=""`, `aud="other"` |
| P7 | untrusted issuer | `iss="evil.com"` |
| P8 | email not verified | `email_verified="false"` |
| P9 | all checks pass | short issuer form, boolean `True` verified flag, padded token |

### 5.4 `schedule_calculator` helpers

| Function | V(G) | Paths and boundaries |
| --- | --- | --- |
| `_parse_hhmm_minutes` | 4 | bad segment count; non-numeric; hour `-1`/`24` and minute `60` out of range; `00:00` and `23:59` limits |
| `_to_lima_datetime` | 3 | `None`; naive datetime (treated as UTC); aware datetime in UTC-3 |
| `_collect_linked_slots` | 5 | `PENDING_LINK` skipped; invalid start; invalid end; zero and negative duration; valid block; course without blocks; course code fallback to `classroom_course_id` |
| `build_weekly_schedule` | residual | block with day outside 1..7 dropped; empty term keeps the requested term |

### 5.5 `messaging.factory`

| Function | V(G) | Paths |
| --- | --- | --- |
| `build_whatsapp_gateway` | 5 | Evolution without key; Evolution with key; Cloud without token; Cloud without phone ID; Cloud complete; unknown provider |
| `is_whatsapp_task_ingress_configured` | 4 | worker disabled; Evolution with and without webhook key; Cloud with secret; unknown provider |
| `is_whatsapp_reminders_enabled` | 3 | no gateway; reminders disabled; Evolution gateway; Cloud without and with template |
| `build_telegram_gateway` | 2 | full truth table of `token and secret` |

### 5.6 `messaging.dispatch` - V(G) = 4 per function

| Path | WhatsApp | Telegram |
| --- | --- | --- |
| P1 | not serverless; ingress disabled | not serverless |
| P2 | no gateway | no gateway |
| P3 | processed inline, returns `True` | processed inline, returns `True` |
| P4 | processor raises, returns `False` (retry stays in Redis) | processor times out, returns `False` |

### 5.7 `task_dates.resolve_deadline` residual branches

| Branch | Input (reference Friday 2026-10-09 10:00 UTC, America/Lima) | Expected |
| --- | --- | --- |
| more than one clock | `manana 10:00 o 11:00` | `ValueError` (clarification) |
| invalid 12-hour clock | `manana 13:00 pm` | `ValueError` |
| same weekday, no `next` | `viernes 23:00` | same day, 2026-10-10 04:00 UTC |
| same weekday with `proximo` | `proximo viernes 11pm` | one week later, 2026-10-17 04:00 UTC |

## 6. Results

All 65 white-box cases pass. Full suite after adding them:

| Metric | Before | After |
| --- | --- | --- |
| Tests passed | 463 | 528 |
| Failures | 0 | 0 |
| Missed statements | 985 | 937 |
| Partial branches | 356 | 337 |
| Combined coverage | 82% | 83% |

Coverage of the selected units after the work:

| Unit | Before | After |
| --- | --- | --- |
| `app/core/security.py` | 92% | 100% |
| `app/services/academic/schedule_calculator.py` | 89% | 100% |
| `app/services/messaging/dispatch.py` | 40% | 100% |
| `app/services/messaging/factory.py` | 58% | 100% |
| `app/services/tasks/task_dates.py` | 95% | 100% |
| Selected units total (330 statements, 112 branches) | 83% | 100% |

`ruff check tests/test_white_box.py` reports no issues.

## 7. Findings

No defect was found in the security-critical paths: every malformed hash,
malformed token and non-institutional address is rejected through the expected
branch, and the domain check is not bypassable through suffixes, subdomains or
regex metacharacters.

**O1 - Dropped schedule block still sets the reported term (low severity).**
In `ScheduleCalculator.build_weekly_schedule`, `resolved_term` is assigned from
`block.term` before the `day_of_week not in days_map` check. A block with an
out-of-range weekday is excluded from the output but can still change the
`term` field of the response. Persisted blocks always have valid weekdays, so
the impact is limited to inconsistent upstream data. The current behavior is
pinned by `test_observation_o1_dropped_block_still_overrides_term`; moving the
term assignment after the range check would fix it, and that test should be
inverted in the same change.

**Remaining low-coverage areas** observed in the baseline and left for future
work: `app/api/v1/regulations.py` (39%), `regulations_retrieval.py` (46%),
`whatsapp_worker.py` (54%), `regulations.py` service (58%) and
`task_queries.py` (60%).

## 8. Limitations

- Docker was not running, so `scripts/verify.sh` (which aborts without healthy
  containers) and the PostgreSQL/Redis-backed paths were not exercised; tests
  ran against the in-memory fixtures in `tests/conftest.py`.
- Python 3.12 was used locally instead of the 3.11 container image.
- Frontend white-box testing (Vitest) was out of scope for this report.

## 9. Reproduction

```bash
cd backend
python -m pytest tests/test_white_box.py -v
python -m pytest -m "not load" --cov=app --cov-branch --cov-report=term-missing
# Inside Docker:
docker compose exec backend python -m pytest tests/test_white_box.py -v \
  --cov=app --cov-branch --cov-report=term-missing
```
