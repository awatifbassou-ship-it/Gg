# Database setup

New, empty project: run setup-new-test-database-v10.sql once (all files below, in order).
Existing database: back up, then apply only the files not yet applied, in this order, each once. Deploy the app afterwards.

 1. 20261227065336_001_profiles_geo_storage.sql
 2. 20261227065504_002_posts_reels_hashtags_stories.sql
 3. 20261227065522_003_notifications_messaging.sql
 4. 20261227065537_004_travel_passport_accessibility.sql
 5. 20261228000000_005_security_hardening.sql
 6. 20261228000001_006_private_media.sql
 7. 20261229000000_007_profile_privacy.sql
 8. 20261229000001_008_social_completion.sql
 9. 20261229000002_009_typing_files.sql
10. 20261229000003_010_chat_attachment_limits.sql
11. 20261230000000_011_feed_and_notification_cleanup.sql
12. 20261231000000_012_repost_privacy_notification_dedupe.sql
13. 20270101000000_013_follow_privacy_messaging_cleanup.sql
14. 20270102000000_014_message_actions.sql
15. 20270103000000_015_clear_without_read_receipts.sql

None of 013-015 has been executed or tested by the author of these changes.
