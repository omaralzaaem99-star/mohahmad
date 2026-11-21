import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PHONE_COUNTRIES, callingCodeOf, type CountryCode } from '@retaj/shared';
import { AppText, LtrText } from './AppText';
import { useColors } from '@/theme/theme';
import { fonts, radius, space } from '@/theme/tokens';

export function CountryPicker({ value, onChange }: { value: CountryCode; onChange: (c: CountryCode) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = PHONE_COUNTRIES.find((x) => x.code === value) ?? PHONE_COUNTRIES[0]!;
  const list = PHONE_COUNTRIES.filter((x) => !q || x.name.includes(q) || callingCodeOf(x.code).includes(q.replace(/\D/g, '')));

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`رمز الدولة: ${current.name} ${callingCodeOf(current.code)}. اضغط للتغيير`}
        onPress={() => setOpen(true)}
        style={[styles.trigger, { borderColor: c.ruleStrong, backgroundColor: c.raised }]}
      >
        <AppText style={{ fontSize: 20 }}>{current.flag}</AppText>
        <LtrText variant="bodyStrong">{callingCodeOf(current.code)}</LtrText>
        <Ionicons name="chevron-down" size={16} color={c.muted} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: c.paper, paddingTop: insets.top + space.md }}>
          <View style={styles.head}>
            <AppText variant="title" style={{ flex: 1 }}>
              اختر الدولة
            </AppText>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="إغلاق" hitSlop={10}>
              <Ionicons name="close" size={26} color={c.inkText} />
            </Pressable>
          </View>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="ابحث باسم الدولة أو الرمز"
            placeholderTextColor={c.faint}
            style={[styles.search, { borderColor: c.ruleStrong, backgroundColor: c.raised, color: c.inkText }]}
          />
          <FlatList
            data={list}
            keyExtractor={(x) => x.code}
            contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onChange(item.code);
                  setOpen(false);
                }}
                style={({ pressed }) => [styles.item, { borderBottomColor: c.rule }, pressed && { backgroundColor: c.sheet }]}
              >
                <AppText style={{ fontSize: 22 }}>{item.flag}</AppText>
                <AppText variant="body" style={{ flex: 1 }}>
                  {item.name}
                </AppText>
                <LtrText variant="bodyStrong" tone="muted">
                  {callingCodeOf(item.code)}
                </LtrText>
                {item.code === value ? <Ionicons name="checkmark-circle" size={20} color={c.primary} /> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, paddingHorizontal: 12, borderWidth: 1.5, borderRadius: radius.control },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, marginBottom: space.md },
  search: { marginHorizontal: space.lg, marginBottom: space.sm, borderWidth: 1.5, borderRadius: radius.control, height: 50, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 16, textAlign: 'left' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.lg, minHeight: 56, borderBottomWidth: 1 },
});
