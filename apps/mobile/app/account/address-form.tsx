import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { addressSchema, firstError, formatIQD, toArabicError } from '@retaj/shared';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { CheckRow, Chip, ChipRow } from '@/components/Chip';
import { Notice } from '@/components/Misc';
import { Loading } from '@/components/States';
import { qk, useAddresses, useZones } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';

export default function AddressForm() {
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string; from?: string }>();
  const { user, profile } = useAuth();
  const addresses = useAddresses();
  const zones = useZones();
  const existing = addresses.data?.find((a) => a.id === id);

  const [label, setLabel] = useState('');
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [line, setLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isDefault, setDefault] = useState(!addresses.data?.length);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!existing) return;
    setLabel(existing.label ?? '');
    setName(existing.recipient_name);
    setPhone(existing.recipient_phone);
    setZoneId(existing.zone_id);
    setLine(existing.address_line);
    setLandmark(existing.landmark ?? '');
    setCoords(existing.lat != null && existing.lng != null ? { lat: existing.lat, lng: existing.lng } : null);
    setDefault(existing.is_default);
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = (zones.data ?? []).filter((z) => z.is_active);
  const byGov = useMemo(() => {
    const m = new Map<string, typeof active>();
    active.forEach((z) => m.set(z.governorate, [...(m.get(z.governorate) ?? []), z]));
    return [...m.entries()];
  }, [zones.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const locate = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setError('لم تسمح بالوصول للموقع. الموقع اختياري ويمكنك المتابعة بدونه.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch {
      setError('تعذر تحديد الموقع.');
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    const parsed = addressSchema.safeParse({
      label: label || null,
      recipient_name: name,
      recipient_phone: phone,
      zone_id: zoneId ?? '',
      address_line: line,
      landmark: landmark || null,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      is_default: isDefault,
    });
    if (!parsed.success) return setError(firstError(parsed.error));
    const zone = active.find((z) => z.id === parsed.data.zone_id);
    if (!zone) return setError('اختر المنطقة.');
    setSaving(true);
    setError(null);
    if (parsed.data.is_default) {
      await supabase.from('addresses').update({ is_default: false }).eq('user_id', user!.id).neq('id', id ?? '00000000-0000-0000-0000-000000000000');
    }
    const row = { ...parsed.data, governorate: zone.governorate, area: zone.area };
    const { error: err } = existing
      ? await supabase.from('addresses').update(row).eq('id', existing.id)
      : await supabase.from('addresses').insert(row);
    setSaving(false);
    if (err) return setError(toArabicError(err));
    await qc.invalidateQueries({ queryKey: qk.addresses(user?.id) });
    router.back();
  };

  if (addresses.isLoading || zones.isLoading) return <Screen back title="العنوان"><Loading /></Screen>;

  return (
    <Screen back title={existing ? 'تعديل العنوان' : 'عنوان جديد'} footer={<>{error ? <Notice tone="danger" icon="alert-circle-outline">{error}</Notice> : null}<Button title="حفظ العنوان" onPress={save} loading={saving} /></>}>
      {!active.length ? <Notice tone="attention">التوصيل غير متاح حاليًا لأي منطقة. يمكنك الاستلام من المكتب.</Notice> : null}
      <View style={{ gap: space.sm }}>
        <AppText variant="heading">المنطقة</AppText>
        {byGov.map(([gov, list]) => (
          <View key={gov} style={{ gap: 6 }}>
            <AppText variant="label" tone="muted">
              {gov}
            </AppText>
            <ChipRow>
              {list.map((z) => (
                <Chip key={z.id} label={z.area} trailing={formatIQD(z.fee_iqd)} selected={zoneId === z.id} onPress={() => setZoneId(z.id)} />
              ))}
            </ChipRow>
          </View>
        ))}
      </View>
      <Field label="العنوان بالتفصيل" value={line} onChangeText={setLine} placeholder="الحي، الزقاق، رقم الدار" multiline maxLength={300} />
      <Field label="أقرب نقطة دالة" optional value={landmark} onChangeText={setLandmark} placeholder="مثال: قرب جامع الرحمن" maxLength={200} />
      <View style={{ gap: 6 }}>
        <Button title={coords ? 'تم إرفاق الموقع — تحديث' : 'إرفاق موقعي الحالي'} variant="outline" size="md" icon="navigate-outline" onPress={locate} loading={locating} />
        <AppText variant="caption" tone="muted">
          اختياري ويساعد المندوب في الوصول.
        </AppText>
      </View>
      <Field label="اسم المستلم" value={name} onChangeText={setName} maxLength={80} />
      <Field label="هاتف المستلم" value={phone} onChangeText={setPhone} keyboardType="phone-pad" ltr hint="يمكن أن يختلف عن رقم حسابك" />
      <Field label="اسم مختصر للعنوان" optional value={label} onChangeText={setLabel} placeholder="البيت، بيت أهلي…" maxLength={40} />
      <CheckRow label="العنوان الافتراضي" checked={isDefault} onToggle={() => setDefault((v) => !v)} />
    </Screen>
  );
}
