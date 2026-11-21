import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  STORY_DEFAULTS,
  STORY_GENDERS,
  STORY_LESSONS,
  STORY_LIMITS,
  STORY_OCCASIONS,
  STORY_OUTFITS,
  STORY_RELATIONS,
  STORY_STYLES,
  STORY_WORLDS,
  firstError,
  formatIQD,
  storyInputSchema,
  type OrderFile,
  type StoryGender,
  type StoryLesson,
  type StoryOccasion,
  type StoryOutfit,
  type StoryRelation,
  type StoryStyle,
  type StoryWorld,
} from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipRow, Segmented } from '@/components/Chip';
import { Field } from '@/components/Field';
import { Stepper } from '@/components/Stepper';
import { Notice } from '@/components/Misc';
import { Sheet } from '@/components/Sheet';
import { StoryPhoto } from '@/components/StoryPhoto';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { useStoryPage } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useRequireAuth } from '@/lib/auth';
import { space } from '@/theme/tokens';

const REDIRECT = '/hikayati/create';

export default function StoryCreate() {
  const { pkg } = useLocalSearchParams<{ pkg?: string }>();
  const q = useStoryPage();
  const add = useCart((s) => s.add);
  const requireAuth = useRequireAuth();

  const [packageId, setPackageId] = useState<string | undefined>(pkg);
  const [childName, setChildName] = useState('');
  const [gender, setGender] = useState<StoryGender>(STORY_DEFAULTS.child_gender);
  const [age, setAge] = useState<number>(STORY_DEFAULTS.child_age);
  const [world, setWorld] = useState<StoryWorld | null>(null);
  const [worldCustom, setWorldCustom] = useState('');
  const [lesson, setLesson] = useState<StoryLesson>(STORY_DEFAULTS.lesson);
  const [style, setStyle] = useState<StoryStyle>(STORY_DEFAULTS.art_style);
  const [outfit, setOutfit] = useState<StoryOutfit>(STORY_DEFAULTS.outfit);
  const [childPhoto, setChildPhoto] = useState<OrderFile | null>(null);
  const [occasion, setOccasion] = useState<StoryOccasion>(STORY_DEFAULTS.occasion);
  const [dedication, setDedication] = useState('');
  const [relation, setRelation] = useState<StoryRelation | null>(null);
  const [companionName, setCompanionName] = useState('');
  const [companionPhoto, setCompanionPhoto] = useState<OrderFile | null>(null);
  const [favorites, setFavorites] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  const packages = q.data?.packages ?? [];
  const chosen = useMemo(
    () => packages.find((p) => p.id === packageId) ?? packages.find((p) => p.is_featured) ?? packages[0],
    [packages, packageId],
  );

  if (q.isLoading) return <Screen back title="اصنع قصة طفلك"><Loading /></Screen>;
  if (q.error) return <Screen back title="اصنع قصة طفلك"><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  if (!q.data?.settings.is_open || !chosen) {
    return (
      <Screen back title="اصنع قصة طفلك">
        <EmptyState icon="book-outline" title="القسم غير متاح حاليًا" body="لا نستقبل طلبات قصص الآن." />
      </Screen>
    );
  }

  const submit = () => {
    if (!requireAuth(REDIRECT)) return;
    setError(null);
    const raw = {
      child_name: childName,
      world: world ?? undefined,
      world_custom: world === 'other' ? worldCustom : undefined,
      child_age: age,
      child_gender: gender,
      lesson,
      art_style: style,
      outfit,
      occasion,
      dedication,
      companion_relation: relation ?? undefined,
      companion_name: relation ? companionName : undefined,
      favorites,
    };
    const parsed = storyInputSchema.safeParse(raw);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const k = String(i.path[0] ?? '');
        if (k && !errs[k]) errs[k] = i.message;
      }
      if (!world) errs.world = 'اختر عالم المغامرة.';
      setFieldErr(errs);
      return setError(errs.child_name ?? errs.world ?? errs.world_custom ?? errs.companion_name ?? firstError(parsed.error));
    }
    if (outfit === 'photo' && !childPhoto) {
      setFieldErr({ photo: 'أرفق الصورة' });
      return setError('أرفق صورة الطفل حتى نرسمه بنفس ملابسها، أو اختر «ملابس تناسب القصة».');
    }
    setFieldErr({});
    const files = [childPhoto, relation ? companionPhoto : null].filter(Boolean) as OrderFile[];
    add({
      kind: 'story',
      packageId: chosen.id,
      packageName: chosen.name,
      name: `حكايتي — قصة ${parsed.data.child_name}`,
      price: chosen.price_iqd,
      story: parsed.data,
      childPhotoId: childPhoto?.id ?? null,
      companionPhotoId: relation ? (companionPhoto?.id ?? null) : null,
      files: files.map((f) => ({ id: f.id, name: f.original_name, path: f.path })),
      quantity: 1,
    });
    router.push('/cart');
  };

  return (
    <Screen
      back
      title="اصنع قصة طفلك"
      footer={
        <>
          {error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" tone="muted">{chosen.name}</AppText>
              <AppText variant="number" tone="primary">{formatIQD(chosen.price_iqd)}</AppText>
            </View>
            <Button title="أضف إلى السلة" icon="bag-add-outline" full={false} onPress={submit} />
          </View>
        </>
      }
    >
      {packages.length > 1 ? (
        <Section title="الباكيج">
          <ChipRow>
            {packages.map((p) => (
              <Chip key={p.id} label={p.name} trailing={formatIQD(p.price_iqd)} selected={p.id === chosen.id} onPress={() => setPackageId(p.id)} />
            ))}
          </ChipRow>
        </Section>
      ) : null}

      <Section title="بطل القصة">
        <Field
          label="اسم الطفل"
          value={childName}
          onChangeText={setChildName}
          maxLength={STORY_LIMITS.childName}
          placeholder="مثال: سارة"
          error={fieldErr.child_name}
          hint={`حتى ${STORY_LIMITS.childName} حرفًا`}
        />
        <Segmented value={gender} onChange={setGender} options={STORY_GENDERS.map((g) => ({ value: g.key, label: g.label }))} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">العمر</AppText>
            <AppText variant="caption" tone="muted">يحدد أسلوب اللغة والأحداث، ولا يُذكر الرقم في القصة</AppText>
          </View>
          <Stepper value={age} onChange={setAge} min={STORY_LIMITS.minAge} max={STORY_LIMITS.maxAge} label="العمر" />
        </View>
      </Section>

      <Section title="عالم المغامرة" error={fieldErr.world}>
        <ChipRow>
          {STORY_WORLDS.map((w) => (
            <Chip key={w.key} label={w.label} selected={world === w.key} onPress={() => setWorld(w.key)} />
          ))}
        </ChipRow>
        {world === 'other' ? (
          <Field
            label="صف العالم الذي تريده"
            value={worldCustom}
            onChangeText={setWorldCustom}
            maxLength={STORY_LIMITS.worldCustom}
            placeholder="مثال: مع سبايدرمان، أو داخل لعبة فيديو"
            error={fieldErr.world_custom}
            hint={`حتى ${STORY_LIMITS.worldCustom} حرفًا`}
          />
        ) : null}
      </Section>

      <Section title="الدرس أو القيمة المستفادة">
        <ChipRow>
          {STORY_LESSONS.map((l) => (
            <Chip key={l.key} label={l.label} selected={lesson === l.key} onPress={() => setLesson(l.key)} />
          ))}
        </ChipRow>
      </Section>

      <Section title="أسلوب الرسم">
        <ChipRow>
          {STORY_STYLES.map((st) => (
            <Chip key={st.key} label={st.label} selected={style === st.key} onPress={() => setStyle(st.key)} />
          ))}
        </ChipRow>
      </Section>

      <Section title="صورة الطفل" badge="موصى بها بشدة">
        <StoryPhoto
          label="صورة واضحة لوجه الطفل"
          hint="بها نرسم ملامحه نفسها في كل صفحات القصة. لا يراها غير موظفي المكتب."
          redirect={REDIRECT}
          onChange={setChildPhoto}
        />
        <AppText variant="bodyStrong">ملابس البطل في الرسوم</AppText>
        <ChipRow>
          {STORY_OUTFITS.map((o) => (
            <Chip key={o.key} label={o.label} selected={outfit === o.key} onPress={() => setOutfit(o.key)} />
          ))}
        </ChipRow>
        {outfit === 'photo' && !childPhoto ? <AppText variant="caption" tone={fieldErr.photo ? 'danger' : 'muted'}>هذا الخيار يحتاج صورة الطفل.</AppText> : null}
      </Section>

      <Section title="إضافات" badge="اختيارية">
        <AppText variant="bodyStrong">مناسبة خاصة</AppText>
        <ChipRow>
          {STORY_OCCASIONS.map((o) => (
            <Chip key={o.key} label={o.label} selected={occasion === o.key} onPress={() => setOccasion(o.key)} />
          ))}
        </ChipRow>
        <Field
          label="إهداء من الأهل (يُطبع على الغلاف)"
          optional
          value={dedication}
          onChangeText={setDedication}
          multiline
          maxLength={STORY_LIMITS.dedication}
          placeholder="مثال: إلى سارة، بطلتنا الصغيرة، مع كل حبنا"
          hint={`${dedication.length}/${STORY_LIMITS.dedication}`}
        />
        <Field
          label="تفاصيل يحبها الطفل"
          optional
          value={favorites}
          onChangeText={setFavorites}
          multiline
          maxLength={STORY_LIMITS.favorites}
          placeholder="لعبته المفضلة، حيوانه الأليف، لونه المفضل…"
          hint={`${favorites.length}/${STORY_LIMITS.favorites}`}
        />
      </Section>

      <Section title="مرافق من العائلة في المغامرة" badge="اختياري">
        <ChipRow>
          <Chip label="بدون" selected={relation === null} onPress={() => setRelation(null)} />
          {STORY_RELATIONS.map((r) => (
            <Chip key={r.key} label={r.label} selected={relation === r.key} onPress={() => setRelation(r.key)} />
          ))}
        </ChipRow>
        {relation ? (
          <>
            <Field
              label="اسم المرافق"
              value={companionName}
              onChangeText={setCompanionName}
              maxLength={STORY_LIMITS.companionName}
              placeholder="كما تحب أن يظهر في القصة"
              error={fieldErr.companion_name}
            />
            <StoryPhoto label="صورة المرافق" hint="اختيارية: ليظهر بملامحه مع الطفل في الرسوم." redirect={REDIRECT} onChange={setCompanionPhoto} />
          </>
        ) : null}
      </Section>

      <Notice icon="eye-outline">بعد الطلب نكتب القصة ونرسمها، ونرسل لك معاينة في التطبيق. لا نطبع قبل موافقتك.</Notice>
    </Screen>
  );
}

function Section({ title, badge, error, children }: { title: string; badge?: string; error?: string; children: React.ReactNode }) {
  return (
    <Sheet style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <AppText variant="heading" style={{ flex: 1 }}>{title}</AppText>
        {badge ? <AppText variant="caption" tone="accent">{badge}</AppText> : null}
      </View>
      {error ? <AppText variant="caption" tone="danger">{error}</AppText> : null}
      {children}
    </Sheet>
  );
}
