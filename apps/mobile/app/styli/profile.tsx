import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { STYLI_CITIES, STYLI_COLORS, type StyliCity, type StyliColor, type StyliModesty } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { CheckRow, Chip, ChipRow, Segmented } from '@/components/Chip';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Misc';
import { Sheet } from '@/components/Sheet';
import { ErrorState, Loading } from '@/components/States';
import { useAuth } from '@/lib/auth';
import { saveStyliProfile, styliKeys, useStyliStatus } from '@/lib/styli';
import { space } from '@/theme/tokens';

export default function StyliProfileScreen() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const status = useStyliStatus();
  const p = status.data?.profile ?? null;

  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [modesty, setModesty] = useState<StyliModesty>('standard');
  const [city, setCity] = useState<StyliCity>('baghdad');
  const [colors, setColors] = useState<StyliColor[]>([]);
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded || !status.data) return;
    if (p) {
      setGender(p.gender);
      setModesty(p.modesty);
      setCity(p.city);
      setColors(p.favorite_colors ?? []);
      setNote(p.style_note ?? '');
      setNotify(p.notify);
    }
    setLoaded(true);
  }, [status.data, p, loaded]);

  if (status.isLoading) return <Screen back title="ملف أسلوبك"><Loading /></Screen>;
  if (status.error) return <Screen back title="ملف أسلوبك"><ErrorState error={status.error} onRetry={status.refetch} /></Screen>;

  const toggleColor = (v: StyliColor) =>
    setColors((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : cur.length >= 8 ? cur : [...cur, v]));

  const save = async () => {
    if (!gender) return setError('اختر ولد أو بنت حتى نقترح ملابس تناسبك.');
    setBusy(true);
    setError(null);
    try {
      await saveStyliProfile({ gender, modesty, city, favorite_colors: colors, style_note: note, notify });
      await qc.invalidateQueries({ queryKey: styliKeys.status(user?.id) });
      if (router.canGoBack()) router.back();
      else router.replace('/styli');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ.');
    } finally {
      setBusy(false);
    }
  };

  const notifyTime = status.data?.notify_time ?? '07:00';
  return (
    <Screen
      back
      title="ملف أسلوبك"
      subtitle="حتى تكون التنسيقات على ذوقك"
      footer={<Button title={p ? 'حفظ' : 'حفظ والبدء'} icon="checkmark" loading={busy} onPress={save} />}
    >
      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">أنت</AppText>
        <Segmented
          value={gender ?? ('' as 'male')}
          options={[
            { value: 'male', label: 'ولد' },
            { value: 'female', label: 'بنت' },
          ]}
          onChange={(v) => {
            setGender(v);
            if (v === 'male') setModesty('standard');
          }}
        />
        {gender === 'female' ? (
          <View style={{ gap: space.sm }}>
            <AppText variant="label" tone="muted">اللبس</AppText>
            <Segmented
              value={modesty}
              options={[
                { value: 'standard', label: 'بدون حجاب' },
                { value: 'hijab', label: 'حجاب' },
                { value: 'abaya', label: 'عباية' },
              ]}
              onChange={setModesty}
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">مدينتك</AppText>
        <AppText variant="caption" tone="muted">نختار ملابس تناسب جو مدينتك بكل موسم.</AppText>
        <ChipRow>
          {STYLI_CITIES.map((x) => (
            <Chip key={x.value} label={x.label} selected={city === x.value} onPress={() => setCity(x.value)} />
          ))}
        </ChipRow>
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <AppText variant="heading">ألوانك المفضلة</AppText>
        <AppText variant="caption" tone="muted">اختياري، لحد 8 ألوان.</AppText>
        <ChipRow>
          {STYLI_COLORS.map((x) => (
            <Chip key={x.value} label={x.label} swatch={x.hex} selected={colors.includes(x.value)} onPress={() => toggleColor(x.value)} />
          ))}
        </ChipRow>
      </Sheet>

      <Sheet style={{ gap: space.md }}>
        <Field
          label="شي تحب نعرفه عن ذوقك"
          optional
          value={note}
          onChangeText={(t) => setNote(t.slice(0, 200))}
          placeholder="مثلًا: أحب اللبس الكاجوال والألوان الهادئة"
          multiline
        />
        <CheckRow label={`إشعار تنسيقة الصباح الساعة ${notifyTime}`} checked={notify} onToggle={() => setNotify((v) => !v)} />
      </Sheet>

      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Screen>
  );
}
