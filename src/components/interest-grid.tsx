import type { Dispatch, SetStateAction } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { SignupColors } from '@/constants/theme';
import type { ProfileOptions } from '@/features/auth/signup-options';

export const maxInterests = 5;
export const interestIcons = new Map([
  ['맛집', '🍔'], ['카페', '☕'], ['영화', '🎬'], ['여행', '✈️'],
  ['운동', '🏃'], ['게임', '🎮'], ['음악', '🎵'], ['술자리', '🍻'],
  ['전시', '🎨'], ['독서', '📚'], ['캠핑', '🏕️'], ['스포츠', '⚽'],
  ['요리', '🍳'], ['사진', '📷'], ['반려동물', '🐶'], ['노래방', '🎤'],
]);

type Props = {
  interests: ProfileOptions['interests'];
  interestIds: number[];
  setInterestIds: Dispatch<SetStateAction<number[]>>;
  busy: boolean;
  onChange?: () => void;
};

export function useInterestColumnStyle() {
  const { width, fontScale } = useWindowDimensions();
  const gridWidth = (Math.min(width, 480) - 40) / fontScale;
  return gridWidth >= 330 ? styles.fourColumns : gridWidth >= 246 ? styles.threeColumns : styles.twoColumns;
}

export function InterestGrid({ interests, interestIds, setInterestIds, busy, onChange }: Props) {
  const chipSize = useInterestColumnStyle();
  return (
    <View style={styles.interestOptions}>
      {interests.map(({ value, label }) => {
        const selected = interestIds.includes(value);
        const disabled = busy || (!selected && interestIds.length >= maxInterests);
        const icon = interestIcons.get(label) ?? '✨';
        const longLabel = label.length >= 4;
        return (
          <Pressable key={value} accessibilityRole="checkbox" accessibilityLabel={label}
            accessibilityState={{ checked: selected, disabled }} disabled={disabled}
            onPress={() => {
              onChange?.();
              setInterestIds((current) => current.includes(value)
                ? current.filter((id) => id !== value)
                : current.length < maxInterests ? [...current, value] : current);
            }}
            style={[styles.interestChip, chipSize, longLabel && styles.tightChip, selected && styles.selectedChip]}>
            <Text style={styles.interestIcon}>{icon}</Text>
            <Text style={[styles.interestLabel, longLabel && styles.longLabel, selected && styles.accent]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  accent: { color: SignupColors.accentText },
  interestOptions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 13 },
  fourColumns: { flexBasis: '23.5%' },
  threeColumns: { flexBasis: '32%' },
  twoColumns: { flexBasis: '49%' },
  interestChip: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2, paddingVertical: 6, borderRadius: 24, borderWidth: 1, borderColor: 'transparent', backgroundColor: '#F5F6F8' },
  selectedChip: { borderColor: SignupColors.accent, backgroundColor: '#FFF1ED' },
  tightChip: { gap: 2, paddingHorizontal: 0 },
  longLabel: { fontSize: 12 },
  interestIcon: { fontSize: 18 },
  interestLabel: { flexShrink: 1, color: SignupColors.text, fontSize: 13, letterSpacing: -0.45, textAlign: 'center' },
});
