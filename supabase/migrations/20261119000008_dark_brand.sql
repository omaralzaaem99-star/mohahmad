-- الهوية الداكنة: تيل وذهب شعار ريتاج على خلفية داكنة
-- يغيّر القيم الافتراضية، ويحدّث الصف الحالي فقط إن كان ما زال على ألوان الهوية القديمة
alter table public.store_settings alter column primary_color set default '#14B09E';
alter table public.store_settings alter column accent_color set default '#E6BA16';

update public.store_settings
   set primary_color = '#14B09E'
 where upper(primary_color) = '#0F5C5E';

update public.store_settings
   set accent_color = '#E6BA16'
 where upper(accent_color) = '#C99A2E';
