235 routes; public (no guard found in code): 34
| Method | Route | Guard found in code | Where |
|---|---|---|---|
| GET | `/api/admin/ads` | ADMIN | server/ads.ts:452 |
| POST | `/api/admin/ads/refresh` | ADMIN | server/ads.ts:464 |
| GET | `/api/admin/ai-keys` | ADMIN | server.ts:7599 |
| POST | `/api/admin/ai-keys` | ADMIN | server.ts:7603 |
| POST | `/api/admin/ai-keys/check-projects` | ADMIN | server.ts:7750 |
| POST | `/api/admin/ai-keys/remove` | ADMIN | server.ts:7763 |
| GET | `/api/admin/analytics` | ADMIN | server/analytics.ts:603 |
| GET | `/api/admin/carts` | ADMIN | server/growth.ts:249 |
| POST | `/api/admin/carts/:id/reminded` | ADMIN | server/growth.ts:264 |
| GET | `/api/admin/daily-video` | ADMIN + SIGNATURE | server/dailyVideo.ts:562 |
| POST | `/api/admin/daily-video/make` | ADMIN + SIGNATURE | server/dailyVideo.ts:565 |
| POST | `/api/admin/feedback/:id` | ADMIN | server/feedback.ts:497 |
| POST | `/api/admin/flash-deal` | ADMIN + SELLER | server/growth.ts:324 |
| GET | `/api/admin/order-chat/:orderId` | ADMIN | server/orderChat.ts:423 |
| GET | `/api/admin/order-queue` | ADMIN | server.ts:4386 |
| POST | `/api/admin/order-queue/dismiss` | ADMIN | server.ts:4403 |
| POST | `/api/admin/order-queue/retry` | ADMIN | server.ts:4399 |
| GET | `/api/admin/payment-secrets` | ADMIN + SIGNATURE | server.ts:7778 |
| POST | `/api/admin/payment-secrets` | ADMIN | server.ts:7791 |
| GET | `/api/admin/payouts` | ADMIN | server/marketplace.ts:2061 |
| POST | `/api/admin/payouts` | ADMIN | server/marketplace.ts:2078 |
| POST | `/api/admin/products/:id/moderate` | ADMIN | server/marketplace.ts:1255 |
| GET | `/api/admin/questions` | ADMIN | server/productExtras.ts:344 |
| POST | `/api/admin/questions/:id` | ADMIN | server/productExtras.ts:367 |
| GET | `/api/admin/returns` | ADMIN + SIGNATURE | server/policy.ts:249 |
| POST | `/api/admin/returns/:id/decide` | ADMIN | server/policy.ts:317 |
| GET | `/api/admin/security` | SUPER_ADMIN | server/stepUp.ts:436 |
| POST | `/api/admin/security/telegram/check` | SUPER_ADMIN | server/stepUp.ts:462 |
| POST | `/api/admin/security/telegram/link` | SUPER_ADMIN | server/stepUp.ts:450 |
| POST | `/api/admin/security/telegram/unlink` | SUPER_ADMIN + SELLER | server/stepUp.ts:484 |
| GET | `/api/admin/seller-list` | ADMIN | server/sellerInbox.ts:311 |
| GET | `/api/admin/seller-notices` | ADMIN | server/sellerInbox.ts:443 |
| POST | `/api/admin/seller-notices` | ADMIN | server/sellerInbox.ts:453 |
| DELETE | `/api/admin/seller-notices/:id` | ADMIN | server/sellerInbox.ts:505 |
| GET | `/api/admin/seller-threads` | ADMIN | server/sellerInbox.ts:326 |
| POST | `/api/admin/seller-threads` | ADMIN | server/sellerInbox.ts:355 |
| GET | `/api/admin/seller-threads/:id` | ADMIN | server/sellerInbox.ts:337 |
| POST | `/api/admin/seller-threads/:id/reply` | ADMIN | server/sellerInbox.ts:394 |
| POST | `/api/admin/seller-threads/:id/status` | ADMIN | server/sellerInbox.ts:428 |
| GET | `/api/admin/seller-threads/unread-count` | ADMIN | server/sellerInbox.ts:296 |
| GET | `/api/admin/sellers` | ADMIN | server/marketplace.ts:1760 |
| POST | `/api/admin/sellers/:id` | ADMIN | server/marketplace.ts:2005 |
| GET | `/api/admin/sellers/:id/feedback` | ADMIN + SIGNATURE | server/feedback.ts:479 |
| GET | `/api/admin/sellers/:id/kyc/:kind` | ADMIN | server/marketplace.ts:361 |
| POST | `/api/admin/sellers/:id/reinstate` | ADMIN | server/marketplace.ts:1854 |
| GET | `/api/admin/sellers/:id/report` | ADMIN | server/marketplace.ts:1728 |
| GET | `/api/admin/team` | SUPER_ADMIN | server.ts:681 |
| POST | `/api/admin/team/invite` | SUPER_ADMIN | server.ts:703 |
| POST | `/api/admin/team/remove` | SUPER_ADMIN | server.ts:730 |
| POST | `/api/admin/team/transfer-owner` | SUPER_ADMIN | server.ts:750 |
| POST | `/api/admin/verify-payment` | ADMIN | server.ts:3139 |
| GET | `/api/admin/wallet` | ADMIN | server/sellerWallet.ts:364 |
| POST | `/api/admin/wallet/adjust` | ADMIN | server/sellerWallet.ts:472 |
| POST | `/api/admin/wallet/deposits/:id` | ADMIN | server/sellerWallet.ts:417 |
| GET | `/api/admin/wallet/deposits/:id/screenshot` | ADMIN | server/sellerWallet.ts:401 |
| POST | `/api/admin/wallet/rules` | ADMIN | server/sellerWallet.ts:488 |
| GET | `/api/admin/wallet/sellers/:id` | ADMIN | server/sellerWallet.ts:391 |
| POST | `/api/ai/command` | ADMIN + rate-limit | server.ts:2383 |
| POST | `/api/ai/customer-support` | rate-limit | server.ts:7088 |
| POST | `/api/ai/enrich-csv-rows` | ADMIN | server.ts:2621 |
| POST | `/api/ai/generate-product-content` | ADMIN | server.ts:2535 |
| POST | `/api/ai/generate-product-images` | ADMIN | server.ts:2683 |
| POST | `/api/auth/step-up/code` | STEP-UP TOKEN | server/stepUp.ts:380 |
| GET | `/api/auth/step-up/config` | STEP-UP TOKEN | server/stepUp.ts:246 |
| GET | `/api/auth/step-up/email` | PUBLIC | server/stepUp.ts:338 |
| POST | `/api/auth/step-up/email` | PUBLIC | server/stepUp.ts:356 |
| POST | `/api/auth/step-up/logout` | STEP-UP TOKEN | server/stepUp.ts:421 |
| POST | `/api/auth/step-up/resend` | STEP-UP TOKEN | server/stepUp.ts:406 |
| POST | `/api/auth/step-up/start` | STEP-UP TOKEN | server/stepUp.ts:250 |
| GET | `/api/auth/step-up/status` | ORDER/LINK TOKEN + STEP-UP TOKEN | server/stepUp.ts:314 |
| POST | `/api/auth/sync` | SIGNED-IN | server.ts:615 |
| GET | `/api/carts/restore/:token` | ORDER/LINK TOKEN + rate-limit | server/growth.ts:143 |
| POST | `/api/carts/save` | rate-limit | server/growth.ts:98 |
| GET | `/api/carts/stop` | ORDER/LINK TOKEN + rate-limit | server/growth.ts:162 |
| GET | `/api/catalog/bootstrap` | ADMIN | server.ts:2195 |
| GET | `/api/catalog/categories` | PUBLIC | server.ts:2315 |
| POST | `/api/catalog/categories/save` | ADMIN | server.ts:2343 |
| GET | `/api/catalog/products` | SIGNED-IN | server.ts:1638 |
| DELETE | `/api/catalog/products/:id` | ADMIN | server.ts:2296 |
| POST | `/api/catalog/products/batch` | ADMIN | server.ts:2208 |
| POST | `/api/catalog/products/save` | ADMIN | server.ts:2255 |
| POST | `/api/checkout/courier-rates` | rate-limit | server.ts:4893 |
| POST | `/api/client-error` | PUBLIC | server.ts:2801 |
| GET | `/api/convert-price` | rate-limit | server/exchangeRates.ts:103 |
| POST | `/api/couriers/book` | ADMIN + SELLER | server/couriers.ts:727 |
| GET | `/api/couriers/label` | ADMIN + SELLER | server/couriers.ts:773 |
| GET | `/api/couriers/settings` | ADMIN | server/couriers.ts:511 |
| POST | `/api/couriers/settings` | ADMIN | server/couriers.ts:519 |
| POST | `/api/couriers/sync` | ADMIN | server/couriers.ts:886 |
| POST | `/api/couriers/test` | ADMIN | server/couriers.ts:576 |
| POST | `/api/daily-video/make-now` | SIGNATURE | server/dailyVideo.ts:571 |
| GET | `/api/daily-video/render/:id` | INTERNAL-KEY | server/dailyVideo.ts:436 |
| POST | `/api/daily-video/render/:id` | INTERNAL-KEY | server/dailyVideo.ts:442 |
| GET | `/api/email/receipt/:orderNumber` | ADMIN | server.ts:6534 |
| POST | `/api/email/resend-receipt` | ADMIN | server.ts:6555 |
| POST | `/api/email/send-payment-receipt` | ADMIN | server.ts:6229 |
| GET | `/api/exchange-rates` | rate-limit | server/exchangeRates.ts:98 |
| POST | `/api/feedback` | ORDER/LINK TOKEN + rate-limit | server/feedback.ts:193 |
| POST | `/api/feedback/check` | SIGNATURE + rate-limit | server/feedback.ts:130 |
| POST | `/api/feedback/upload` | ORDER/LINK TOKEN + rate-limit | server/feedback.ts:152 |
| GET | `/api/follow/unsubscribe` | ORDER/LINK TOKEN + rate-limit | server/follows.ts:93 |
| GET | `/api/health` | PUBLIC | server.ts:8106 |
| GET | `/api/helpline/chat/:chatId` | SIGNATURE + rate-limit | server.ts:7264 |
| POST | `/api/helpline/contact-ticket` | rate-limit | server.ts:7339 |
| GET | `/api/helpline/tickets` | ADMIN + SIGNATURE | server.ts:7409 |
| PATCH | `/api/helpline/tickets/:id` | ADMIN | server.ts:7498 |
| POST | `/api/helpline/tickets/:id/merchant-reply` | ADMIN | server.ts:7432 |
| POST | `/api/helpline/voice` | SIGNATURE + rate-limit | server.ts:7302 |
| GET | `/api/internal/marketing/daily-videos` | INTERNAL-KEY | server/marketingInternal.ts:81 |
| GET | `/api/internal/marketing/products` | INTERNAL-KEY | server/marketingInternal.ts:85 |
| GET | `/api/internal/marketing/products/:id` | INTERNAL-KEY | server/marketingInternal.ts:97 |
| GET | `/api/internal/marketing/products/:id/images/:n` | PUBLIC | server/marketingInternal.ts:103 |
| GET | `/api/internal/marketing/store` | INTERNAL-KEY | server/marketingInternal.ts:77 |
| GET | `/api/maps/ip-location` | rate-limit | server.ts:3008 |
| POST | `/api/maps/reverse-geocode` | rate-limit | server.ts:2866 |
| POST | `/api/me/addresses` | SIGNED-IN | server/customerProfile.ts:136 |
| DELETE | `/api/me/addresses/:id` | SIGNED-IN | server/customerProfile.ts:165 |
| POST | `/api/me/addresses/:id/default` | SIGNED-IN | server/customerProfile.ts:175 |
| POST | `/api/me/photo` | SIGNED-IN | server/customerProfile.ts:123 |
| GET | `/api/me/profile` | SIGNED-IN | server/customerProfile.ts:93 |
| PUT | `/api/me/profile` | SIGNED-IN | server/customerProfile.ts:104 |
| POST | `/api/media/batch-download` | ADMIN | server.ts:1512 |
| POST | `/api/media/download-and-store` | ADMIN | server.ts:1445 |
| POST | `/api/media/upload` | ADMIN | server.ts:1454 |
| POST | `/api/order-chat` | ORDER/LINK TOKEN + rate-limit | server/orderChat.ts:267 |
| POST | `/api/order-chat/send` | ORDER/LINK TOKEN + rate-limit | server/orderChat.ts:288 |
| POST | `/api/orders/:orderId/respond-quote` | PUBLIC | server.ts:6201 |
| POST | `/api/orders/cancel` | SIGNED-IN | server.ts:4638 |
| POST | `/api/orders/cancel-fake` | ADMIN | server.ts:5807 |
| POST | `/api/orders/confirm` | ADMIN | server.ts:5742 |
| POST | `/api/orders/create` | PUBLIC | server.ts:821 |
| POST | `/api/orders/create` | PUBLIC | server.ts:3442 |
| POST | `/api/orders/respond-quote` | PUBLIC | server.ts:6198 |
| POST | `/api/orders/shipments` | ADMIN | server.ts:5894 |
| GET | `/api/orders/track` | ORDER/LINK TOKEN | server.ts:4408 |
| POST | `/api/orders/tracking-event` | ADMIN | server.ts:4607 |
| POST | `/api/orders/update-status` | ADMIN | server.ts:5586 |
| POST | `/api/orders/updates` | ORDER/LINK TOKEN | server.ts:4577 |
| GET | `/api/payment-capabilities` | PUBLIC | server.ts:2827 |
| GET | `/api/payments/card-config` | SIGNATURE | server/cardPayments.ts:586 |
| GET | `/api/payments/card/:checkoutId` | SIGNATURE | server/cardPayments.ts:666 |
| POST | `/api/payments/tazapay/webhook` | SIGNATURE | server/cardPayments.ts:599 |
| POST | `/api/payments/verifone/ipn` | SIGNATURE | server/cardPayments.ts:628 |
| GET | `/api/products/:id/bought-together` | PUBLIC | server/productExtras.ts:416 |
| GET | `/api/products/:id/questions` | PUBLIC | server/productExtras.ts:150 |
| POST | `/api/products/:id/questions` | rate-limit | server/productExtras.ts:175 |
| POST | `/api/products/:id/react` | rate-limit | server/feedback.ts:347 |
| GET | `/api/products/:id/reviews` | PUBLIC | server/feedback.ts:314 |
| POST | `/api/products/:id/stock-alert` | rate-limit | server/productExtras.ts:70 |
| GET | `/api/questions/mine` | rate-limit | server/productExtras.ts:225 |
| GET | `/api/referral/me` | SIGNED-IN | server/growth.ts:280 |
| POST | `/api/returns` | ORDER/LINK TOKEN + rate-limit | server/policy.ts:124 |
| POST | `/api/returns/status` | SIGNATURE + rate-limit | server/policy.ts:78 |
| POST | `/api/returns/upload` | ORDER/LINK TOKEN + rate-limit | server/policy.ts:102 |
| GET | `/api/seller/activity` | SELLER | server/feedback.ts:441 |
| POST | `/api/seller/activity/read` | SELLER | server/feedback.ts:447 |
| GET | `/api/seller/ai-keys` | SELLER + rate-limit | server.ts:7701 |
| POST | `/api/seller/ai-keys` | SELLER + rate-limit | server.ts:7706 |
| POST | `/api/seller/ai-keys/check-projects` | ADMIN + SELLER | server.ts:7737 |
| POST | `/api/seller/ai-keys/remove` | SELLER | server.ts:7723 |
| GET | `/api/seller/ai-status` | SELLER + rate-limit | server.ts:7697 |
| POST | `/api/seller/ai/apply` | SELLER | server/sellerAi.ts:571 |
| POST | `/api/seller/ai/command` | SELLER | server/sellerAi.ts:428 |
| POST | `/api/seller/ai/supplier-prices` | SELLER | server/sellerAi.ts:596 |
| POST | `/api/seller/ai/supplier-prices/apply` | SELLER | server/sellerAi.ts:639 |
| GET | `/api/seller/alerts` | SELLER | server/orderChat.ts:337 |
| POST | `/api/seller/apply` | SIGNED-IN | server/marketplace.ts:381 |
| GET | `/api/seller/coach` | SELLER | server/marketplace.ts:2370 |
| GET | `/api/seller/coach/autofix` | SELLER | server/sellerAi.ts:1581 |
| POST | `/api/seller/coach/autofix` | SELLER | server/sellerAi.ts:1600 |
| POST | `/api/seller/coach/fix-brands` | SELLER | server/sellerAi.ts:885 |
| POST | `/api/seller/coach/hide` | SELLER | server/marketplace.ts:2353 |
| GET | `/api/seller/coach/pro-video` | SELLER | server/sellerAi.ts:1494 |
| POST | `/api/seller/coach/pro-video` | SELLER | server/sellerAi.ts:1502 |
| GET | `/api/seller/coach/rewrite-all` | SELLER | server/sellerAi.ts:784 |
| POST | `/api/seller/coach/rewrite-all` | SELLER | server/sellerAi.ts:789 |
| GET | `/api/seller/coach/video-image` | SELLER | server/sellerAi.ts:1380 |
| POST | `/api/seller/coach/video-plan` | SELLER | server/sellerAi.ts:1208 |
| POST | `/api/seller/coach/video-save` | SELLER | server/sellerAi.ts:1564 |
| POST | `/api/seller/coach/voiceover` | SELLER | server/sellerAi.ts:1283 |
| POST | `/api/seller/conduct/accept` | SELLER + SIGNED-IN | server/marketplace.ts:296 |
| GET | `/api/seller/couriers` | SELLER | server/couriers.ts:736 |
| POST | `/api/seller/couriers/book` | SELLER | server/couriers.ts:746 |
| GET | `/api/seller/couriers/label` | SELLER | server/couriers.ts:780 |
| GET | `/api/seller/earnings` | SELLER | server/marketplace.ts:1513 |
| GET | `/api/seller/feedback` | SELLER + SIGNATURE | server/feedback.ts:415 |
| POST | `/api/seller/feedback/:id/reply` | SELLER | server/feedback.ts:460 |
| GET | `/api/seller/inbox` | SELLER | server/sellerInbox.ts:154 |
| POST | `/api/seller/kyc/upload` | SIGNED-IN + SIGNATURE | server/marketplace.ts:341 |
| GET | `/api/seller/me` | SIGNED-IN | server/marketplace.ts:309 |
| POST | `/api/seller/media/archive` | SELLER | server/marketplace.ts:1213 |
| POST | `/api/seller/media/upload` | SELLER | server/marketplace.ts:1197 |
| POST | `/api/seller/media/white-background` | SELLER | server/sellerAi.ts:1324 |
| POST | `/api/seller/notices/read` | SELLER | server/sellerInbox.ts:181 |
| GET | `/api/seller/onboarding-config` | PUBLIC | server/marketplace.ts:325 |
| GET | `/api/seller/order-chat-ai` | SELLER | server/orderChat.ts:387 |
| POST | `/api/seller/order-chat-ai` | SELLER | server/orderChat.ts:391 |
| GET | `/api/seller/order-chat/:orderId` | SELLER | server/orderChat.ts:365 |
| POST | `/api/seller/order-chat/:orderId` | SELLER | server/orderChat.ts:404 |
| GET | `/api/seller/order-chats/unread` | SELLER | server/orderChat.ts:324 |
| GET | `/api/seller/orders` | SELLER | server/marketplace.ts:1277 |
| POST | `/api/seller/orders/cancel-request/decline` | SELLER | server/marketplace.ts:1454 |
| POST | `/api/seller/orders/delivery` | SELLER | server/marketplace.ts:1399 |
| POST | `/api/seller/orders/event` | SELLER | server/marketplace.ts:1481 |
| POST | `/api/seller/orders/status` | SELLER | server/marketplace.ts:1296 |
| POST | `/api/seller/orders/step` | SELLER | server/marketplace.ts:1363 |
| GET | `/api/seller/products` | SELLER | server/marketplace.ts:620 |
| POST | `/api/seller/products` | SELLER | server/marketplace.ts:1100 |
| GET | `/api/seller/products/:id` | SELLER | server/marketplace.ts:656 |
| POST | `/api/seller/products/:id/archive` | SELLER | server/marketplace.ts:1160 |
| POST | `/api/seller/products/:id/flash` | SELLER | server/growth.ts:332 |
| POST | `/api/seller/products/bulk` | SELLER + SIGNATURE | server/marketplace.ts:947 |
| PUT | `/api/seller/profile` | SELLER | server/marketplace.ts:494 |
| GET | `/api/seller/questions` | SELLER | server/productExtras.ts:304 |
| POST | `/api/seller/questions/:id/answer` | SELLER | server/productExtras.ts:326 |
| GET | `/api/seller/questions/waiting` | SELLER | server/productExtras.ts:287 |
| GET | `/api/seller/returns` | SELLER + SIGNATURE | server/policy.ts:208 |
| POST | `/api/seller/returns/:id/respond` | SELLER | server/policy.ts:227 |
| POST | `/api/seller/threads` | SELLER | server/sellerInbox.ts:213 |
| GET | `/api/seller/threads/:id` | SELLER | server/sellerInbox.ts:193 |
| POST | `/api/seller/threads/:id/reply` | SELLER | server/sellerInbox.ts:256 |
| GET | `/api/seller/top-sellers` | SELLER | server/topSellers.ts:115 |
| GET | `/api/seller/traffic` | SELLER | server.ts:5428 |
| GET | `/api/seller/wallet` | SELLER | server/sellerWallet.ts:281 |
| POST | `/api/seller/wallet/deposits` | SELLER | server/sellerWallet.ts:320 |
| POST | `/api/seller/wallet/upload` | SELLER + SIGNATURE | server/sellerWallet.ts:303 |
| GET | `/api/shipping-capabilities` | PUBLIC | server.ts:3089 |
| GET | `/api/shops/:id` | PUBLIC | server/marketplace.ts:2208 |
| GET | `/api/shops/:id/feedback` | PUBLIC | server/feedback.ts:302 |
| POST | `/api/shops/:id/follow` | ORDER/LINK TOKEN + rate-limit | server/follows.ts:43 |
| POST | `/api/shops/:id/unfollow` | rate-limit | server/follows.ts:78 |
| GET | `/api/social-proof` | PUBLIC | server/growth.ts:57 |
| GET | `/api/store/capabilities` | PUBLIC | server.ts:2752 |
| GET | `/api/top-sellers` | SELLER | server/topSellers.ts:107 |
| POST | `/api/track/events` | rate-limit | server/analytics.ts:583 |
