# AI browser E2E

Run these scripts only against the disposable local stack described in Prompt 04.1B. They refuse any Vite origin other than `http://127.0.0.1:15142`, and require `ACC_AI_E2E_ISOLATED=YES` before writing. The RAG test creates a synthetic article and removes it through the application API. Chat history remains only in the disposable PostgreSQL container.

## Start the isolated services

Use a temporary PostgreSQL 16 + pgvector container without a volume:

```powershell
docker run --rm --name acc-ai041b-postgres -p 127.0.0.1:57942:5432 `
  -e POSTGRES_DB=accoffice_ai041b_test -e POSTGRES_USER=root `
  -e POSTGRES_PASSWORD=ai041b-test-password pgvector/pgvector:pg16
```

Start this Gateway in a separate terminal. It binds only to loopback, returns synthetic chat/OCR/embedding data, and suppresses request logs:

```powershell
python tests\ai_mock_gateway.py
```

Build and run the backend clone from `.review-041b\backend` with its DB set to `127.0.0.1:57942/accoffice_ai041b_test`, port `18142`, and Gateway `http://127.0.0.1:18242`. Set a disposable bootstrap admin using `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`, and `DEV_LOGIN_ENABLED=true`; pass the same username/password to the frontend E2E environment. Do not point these scripts at a developer database, MinIO, or real Gateway.

Start the frontend harness in another terminal:

```powershell
$env:ACC_AI_E2E_API_TARGET = 'http://127.0.0.1:18142'
npm.cmd run dev -- --config tests/vite.ai-e2e.config.ts
```

## Run checks

```powershell
npm test
npx tsc --noEmit
npx vite build --outDir C:\projects\acc-office\.review-041b\frontend-dist-e2e --emptyOutDir

$env:ACC_AI_E2E_ISOLATED = 'YES'
$env:ACC_TEST_ORIGIN = 'http://127.0.0.1:15142'
$env:ACC_TEST_ADMIN = 'admin'
$env:ACC_TEST_PASSWORD = '<disposable bootstrap password>'
python tests\ai_chat_e2e.py
python tests\ai_rag_e2e.py
python tests\ai_ocr_e2e.py
```

The RAG browser test covers source enable/READY, reindex without chunk-count growth, article update/reindex, RAG citation display, revoke, and re-enable. The chat test covers first and second turns, streaming, stop, switching while streaming, persistence, and desktop/mobile layout. The DOC test uses the built-in Word sample plus a 1x1 synthetic PNG, checks preview and consent, edits the OCR result, then applies it. Stop the Vite, backend, Gateway, and `acc-ai041b-postgres` processes/container started for the run when finished.
