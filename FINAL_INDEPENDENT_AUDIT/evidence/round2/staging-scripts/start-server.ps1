# Starts the STAGING store server (port 3100) against the local emulators only.
$s = "$env:USERPROFILE\anokha-runtime\staging"
Set-Location "$s\app"
$env:NODE_ENV = 'production'
$env:STAGING_PORT = '3100'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8181'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9199'
$env:GCLOUD_PROJECT = 'demo-anokha-staging'
$env:FIREBASE_PROJECT_ID = 'demo-anokha-staging'
foreach ($k in 'FIREBASE_SERVICE_ACCOUNT','FIREBASE_SERVICE_ACCOUNT_FILE','RESEND_API_KEY','EMAIL_FROM','EMAIL_REPLY_TO','STORE_OWNER_EMAIL','ADMIN_EMAIL','GEMINI_API_KEY','META_PIXEL_ID','META_CAPI_TOKEN','OWNER_WHATSAPP','WA_PHONE_ID','WA_TOKEN','META_PAGE_ID','META_PAGE_TOKEN','DAILY_VIDEO_HANDOFF','GOOGLE_MAPS_API_KEY','SELLER_PHONE_OTP') { Set-Item "env:$k" '' }
$env:ADMIN_OWNER_EMAIL = 'owner@staging.test'
$env:APP_URL = 'http://127.0.0.1:3100'
# Cloudflare's published Turnstile test keys (always pass); no real secret
$env:TURNSTILE_SITE_KEY = '1x00000000000000000000AA'
$env:TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'
$env:MARKETING_INTERNAL_KEY = [guid]::NewGuid().ToString('N')
$env:TAZAPAY_ENV = 'sandbox'; $env:VERIFONE_ENV = 'sandbox'; $env:PAYONEER_ENV = 'sandbox'
& "$env:USERPROFILE\anokha-runtime\node\node.exe" --import tsx server.ts *> "$s\server.log"
