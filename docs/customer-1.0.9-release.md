# Customer 1.0.9 (version code 9)

## Home menu redesign

- Stacked, white outlined Lunch and Dinner cards with amber/violet accents.
- Circular, overlapping kitchen-approved meal photos; the AI concept's generic thalis are not substituted for actual dishes.
- Live meal status, review, cancel and change controls retained.
- Upcoming seven-day date rail opens the weekly menu at the chosen day. The home menu remains today's menu (tomorrow after 22:00 IST).
- Weekly menu dates use Asia/Kolkata consistently. Date chips meet a 48dp touch width and scroll on narrow screens.
- Dish names and sides wrap instead of being truncated in the redesigned cards.

## Included pending source updates

Customer plan/status and pause-flow fixes, meal-base choices, Partner dashboard counts, BIKI summaries and reviewed serving rules, kitchen-voice validation, and associated SQL migrations/tests are included in the same source checkpoint.

## Verification

- Signed customer release APK built; package com.zomeal.app, min SDK 24, target SDK 36.
- APK signature verification passed (v2).
- Customer JVM tests: 12 passed. Partner JVM tests: 65 passed.
- Kitchen voice tests: 34 passed.
- Home-menu and BIKI source-layout guardrails passed.
- Meal-base and unique-recipe SQL regression scripts passed in local test databases.
- Customer release lint: no errors; 45 warnings, 4 informational items.
- No connected device/emulator: real-device visual and interaction testing remains required, including long names, large fonts, single-meal plans, date navigation, and all meal statuses.

This task builds an APK and pushes source only. It does not publish to Google Play or deploy the kitchen service/SQL migrations. Signing secrets, local configuration, build outputs and store-design exports are excluded from the source commit.
