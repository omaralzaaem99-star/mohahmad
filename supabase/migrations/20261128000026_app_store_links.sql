-- روابط التطبيق في المتاجر (تُضاف من لوحة الإدارة ← الإعدادات بعد النشر)
-- تظهر في الموقع أزرارًا بدل رابط ملف APK و«نسخة آيفون قريبًا».
alter table public.store_settings
  add column play_store_url text
    constraint store_settings_play_store_url check (
      play_store_url is null
      or (char_length(play_store_url) <= 300 and play_store_url ~ '^https://play\.google\.com/store/apps/details\?id=[A-Za-z0-9._]+')),
  add column app_store_url text
    constraint store_settings_app_store_url check (
      app_store_url is null
      or (char_length(app_store_url) <= 300 and app_store_url ~ '^https://apps\.apple\.com/[A-Za-z0-9/_.?=&%-]+$'));
grant update (play_store_url, app_store_url) on public.store_settings to authenticated;
