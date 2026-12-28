import { Image } from 'expo-image';
import { useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { interestIcons } from '@/components/interest-grid';
import { useTheme } from '@/hooks/use-theme';
import { SectionTitle } from './detail-view';

type Member = {
  nickname: string; uri: string | null; bio?: string | null; interests: { name: string }[];
  leader?: boolean; age?: number; gender?: string; common?: { name: string }[];
};

export function MemberGallery({ members, token, count }: { members: Member[]; token?: string; count: number }) {
  const [all, setAll] = useState(false);
  const [current, setCurrent] = useState<Member>();
  const theme = useTheme();
  const ink = { color: theme.text };
  function portrait(member: Member) {
    const uri = member.uri;
    return <View style={[styles.photo,{backgroundColor:theme.backgroundElement}]}>
      <Text style={ink}>{member.nickname[0]}</Text>
      {uri && <Image source={token ? {uri, headers:{Authorization:'Bearer '+token}} : {uri}}
        cachePolicy="none" style={StyleSheet.absoluteFill} />}
    </View>;
  }
  function chips(items: { name: string }[]) {
    return <View style={{flexDirection:'row', flexWrap:'wrap', gap:8}}>
      {items.map(({name}) => <Text key={name} style={[ink,styles.chip,{backgroundColor:theme.backgroundElement}]}>
        {interestIcons.get(name) ?? '✨'} {name}
      </Text>)}
    </View>;
  }
  const gender = current?.gender === 'MALE' ? '남성' : current?.gender === 'FEMALE' ? '여성' : '';
  const info = [current?.age ? current.age+'세' : '', gender].filter(Boolean).join(' · ');
  return <>
    <SectionTitle title="멤버" count={count} label={all ? '접기' : '전체보기'}
      action={members.length > 3 ? () => setAll(!all) : undefined} />
    <ScrollView horizontal={!all} showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.cards,all && {flexWrap:'wrap'}]}>
      {members.map((m,i) => <Pressable key={i} style={styles.card} accessibilityRole="button"
        accessibilityLabel={[m.nickname+' 프로필 보기', ...m.interests.map(item => item.name)].join(', ')} onPress={() => setCurrent(m)}>
        {portrait(m)}
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={[styles.name, ink]}>{m.nickname}</Text>
          {m.leader && <Text style={{ fontSize: 12 }}>👑</Text>}
          {m.age != null && (
            <Text style={[styles.age, { color: theme.textSecondary }]}>{m.age}세</Text>
          )}
        </View>
        <View style={styles.hobbies}>
          {m.interests.slice(0, 3).map(({ name }) => (
            <Text key={name} style={styles.emoji}>{interestIcons.get(name) ?? '✨'}</Text>
          ))}
          {m.interests.length > 3 && <Text style={styles.extra}>+{m.interests.length - 3}</Text>}
        </View>
      </Pressable>)}
    </ScrollView>
    {current && <MemberSheet onClose={() => setCurrent(undefined)}>
          <View style={{width:138,alignSelf:'center'}}>{portrait(current)}</View>
          <Text style={[ink,styles.nickname]}>{current.nickname}{current.leader && ' 👑'}</Text>
          {!!info && <Text style={{textAlign:'center',color:theme.textSecondary,marginTop:4}}>{info}</Text>}
          {!!current.bio && <><SectionTitle title="자기소개" /><Text style={[ink,{lineHeight:22}]}>{current.bio}</Text></>}
          {!!current.interests.length && <><SectionTitle title="관심사" />{chips(current.interests)}</>}
          {!!current.common?.length && <>
            <SectionTitle title="나와 공통 관심사" count={current.common.length} />
            {chips(current.common)}
          </>}
    </MemberSheet>}
  </>;
}

function MemberSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const theme = useTheme();
  const scrollY = useRef(0);
  const start = useRef<{ x: number; y: number; time: number } | null>(null);
  const [offset] = useState(() => new Animated.Value(0));
  const restore = () => Animated.spring(offset, {
    toValue: 0, overshootClamping: true, useNativeDriver: true,
  }).start();
  function cancelDrag() {
    start.current = null;
    restore();
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="프로필 닫기"
          style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View onAccessibilityEscape={onClose}
          onTouchStart={({ nativeEvent: e }) => {
            if (e.touches.length !== 1 || scrollY.current > 0) return cancelDrag();
            offset.stopAnimation();
            start.current = { x: e.pageX, y: e.pageY, time: e.timestamp };
          }}
          onTouchMove={({ nativeEvent: e }) => {
            const origin = start.current;
            if (!origin) return;
            const dy = e.pageY - origin.y;
            if (e.touches.length > 1 || dy < -6 || Math.abs(e.pageX - origin.x) > Math.max(12, dy)) {
              return cancelDrag();
            }
            offset.setValue(Math.max(0, dy));
          }}
          onTouchEnd={({ nativeEvent: e }) => {
            const origin = start.current;
            if (!origin) return;
            start.current = null;
            const dy = e.pageY - origin.y;
            if (dy > 90 || (dy > 32 && dy > (e.timestamp - origin.time) * 0.55)) onClose();
            else restore();
          }}
          onTouchCancel={cancelDrag}
          style={[styles.sheet, { backgroundColor: theme.background, transform: [{ translateY: offset }] }]}>
          <SafeAreaView edges={['bottom']} style={{ flexShrink: 1 }}>
            <View style={styles.handle} />
            <ScrollView bounces={false} overScrollMode="never" scrollEventThrottle={16}
              onScroll={event => { scrollY.current = event.nativeEvent.contentOffset.y; }}
              contentContainerStyle={{ padding: 22, paddingTop: 18 }}>
              {children}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet:{maxHeight:'85%',borderTopLeftRadius:24,borderTopRightRadius:24},
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: '#CDD1DA', marginTop: 10 },
  nickname:{fontSize:21,fontWeight:'700',textAlign:'center',marginTop:12},
  chip:{paddingHorizontal:12,paddingVertical:8,borderRadius:20,fontSize:14},
  cards:{flexDirection:'row',gap:9},
  card:{width:108,borderRadius:13,borderWidth:StyleSheet.hairlineWidth,borderColor:'#DDE2EA',paddingBottom:10},
  photo:{width:'100%',aspectRatio:1.15,borderRadius:12,overflow:'hidden',justifyContent:'center',alignItems:'center'},
  nameRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, margin: 7 },
  name: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  age: { fontSize: 11, fontWeight: '400', marginLeft: 'auto' },
  hobbies: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginHorizontal: 7 },
  emoji: { fontSize: 15 },
  extra: { fontSize: 11, fontWeight: '600', color: '#748298' },
});
