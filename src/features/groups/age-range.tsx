import { type ComponentRef, useRef, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function AgeRange({ min, max, disabled, onInvalid, onChange }: {
  onInvalid: (invalid: boolean) => void;
  min: number; max: number; disabled: boolean; onChange: (min: number, max: number) => void;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [fields, setFields] = useState([String(min), String(max)]);
  const [focused, setFocused] = useState<number>();
  const upper = useRef<ComponentRef<typeof TextInput>>(null);
  const [low, high] = fields.map(Number);
  const message = low < 19 || high < 19 || low > 60 || high > 60
    ? '19부터 60까지 입력해 주세요. 60은 60세 이상이에요.'
    : low > high ? '최소 연령은 최대 연령보다 클 수 없어요.' : '';
  function update(left: string, right: string) {
    setFields([left, right]);
    const a = Number(left);
    const b = Number(right);
    const valid = a >= 19 && a <= b && b <= 60;
    onInvalid(!valid);
    if (valid) onChange(a, b);
  }
  const drag = useRef({ origin: 0, lower: true, tied: false });
  const position = (age: number) => (age - 19) / 41 * width;
  function adjust(lower: boolean, age: number) {
    if (disabled) return;
    if (lower) update(String(Math.max(19, Math.min(age, max))), String(max));
    else update(String(min), String(Math.min(60, Math.max(age, min))));
  }
  function move(x: number) {
    const age = 19 + Math.round(x / Math.max(1, width) * 41);
    if (drag.current.tied && age !== min) {
      drag.current.lower = age < min;
      drag.current.tied = false;
    }
    adjust(drag.current.lower, age);
  }
  function valueBox(lower: boolean) {
    const index = lower ? 0 : 1;
    const plus = !lower && fields[index] === '60' && focused !== index;
    return <View style={styles.value}>
      <View>
        <TextInput ref={lower ? undefined : upper} accessibilityLabel={lower ? '최소 평균 연령' : '최대 평균 연령'}
          editable={!disabled} inputMode="numeric" maxLength={2} selectTextOnFocus
          returnKeyType={lower ? 'next' : 'done'} submitBehavior={lower ? 'submit' : 'blurAndSubmit'}
          onSubmitEditing={() => { if (lower) upper.current?.focus(); }}
          onFocus={() => setFocused(index)} onBlur={() => setFocused(undefined)}
          value={fields[index]} onChangeText={text => {
            const digits = text.replace(/[^0-9]/g, '');
            if (lower) update(digits, fields[1]);
            else update(fields[0], digits);
          }}
          style={[styles.box, plus && { paddingRight: 10 }, { color: theme.text, borderColor: focused === index || message ? SignupColors.accent : theme.backgroundSelected }]} />
        {plus && <ThemedText pointerEvents="none" style={styles.plus}>+</ThemedText>}
      </View>
      <ThemedText type="small">세</ThemedText>
    </View>;
  }
  return <>
    <View style={styles.row}>
      {valueBox(true)}
      <View style={styles.slider} hitSlop={{ left: 14, right: 14 }} onLayout={e => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !disabled && width > 0}
        onResponderTerminationRequest={() => false}
        onResponderGrant={e => {
          Keyboard.dismiss();
          const x = e.nativeEvent.locationX;
          drag.current = { origin: e.nativeEvent.pageX - x, lower: x <= (position(min) + position(max)) / 2, tied: min === max };
          move(x);
        }}
        onResponderMove={e => move(e.nativeEvent.pageX - drag.current.origin)}
        onResponderRelease={e => move(e.nativeEvent.pageX - drag.current.origin)}>
        <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.backgroundSelected }]} />
        <View pointerEvents="none" style={[styles.track, { left: position(min), width: position(max) - position(min), backgroundColor: SignupColors.accent }]} />
        {[min, max].map((age, i) => <View key={i} pointerEvents="none" style={[styles.thumb, { left: position(age) - 10 }]} />)}
      </View>
      {valueBox(false)}
    </View>
    {!!message && <ThemedText type="small" accessibilityLiveRegion="polite" style={{ color: SignupColors.accentText }}>{message}</ThemedText>}
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  value: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  box: { borderWidth: 1, borderRadius: 8, width: 48, minHeight: 40, paddingVertical: 4, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  plus: { position: 'absolute', right: 6, top: 8, fontSize: 14, fontWeight: '700' },
  slider: { flex: 1, height: 44, justifyContent: 'center' },
  track: { position: 'absolute', height: 5, width: '100%', borderRadius: 3 },
  thumb: { position: 'absolute', width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: SignupColors.accent, backgroundColor: 'white' },
});
