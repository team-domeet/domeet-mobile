import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { MeetingButton, MeetingSheet } from '@/features/matching/match-request-action';
import { coverRatio, DetailView } from './detail-view';
import { MemberGallery } from './member-gallery';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { DiscoveryCard } from './discovery-card';
import type { GroupCard } from './group-api';

const portraits = [
  '1494790108377-be9c29b29330', '1500648767791-00dcc994a43e', '1534528741775-53994a69daeb',
  '1506794778202-cad84cf45f1d', '1531123897727-8f129e1688ce',
  '1524504388940-b1c1722653e1', '1507003211169-0a1dd7228f2d',
];
const photo = (id: string, width: number) => 'https://images.unsplash.com/photo-' + id + '?fit=crop&w=' + width + '&h=' + (width <= 300 ? width : width / 2) + '&q=80';
const examples = [
  ['덕소 불주먹', '남양주시', 30.4, 5, '주말에 불멍하러 가요! 고기는 저희가 구울게요. 좋아하는 간식만 챙겨 오세요.', '캠핑 맛집 게임 술자리', '1478131143081-80f7f84ca84d'],
  ['성수 한 바퀴', '성동구 성수동', 24.6, 3, '성수동 골목마다 숨은 카페를 찾아다녀요. 이번 주엔 소금빵 맛집에 가요!', '카페 맛집 전시 사진', '1529156069898-49953e39b3ac'],
  ['한강 러너스', '송파구 잠실동', 27.5, 4, '잠실에서 함께 5km 달려요. 첫 러닝도 환영해요. 끝나면 편의점 앞에서 수다 한 판!', '운동 스포츠 사진', '1552674605-db6ffd4facb5'],
  ['오늘도 치맥', '마포구 연남동', 25.2, 5, '금요일 저녁엔 다 같이 치맥! 보드게임도 하고 새로 나온 맥주도 맛봐요.', '게임 술자리 맛집 스포츠', '1511795409834-ef04bbd61622'],
  ['노을 수집가', '영등포구', 26, 3, '필름 카메라 들고 한강을 걸어요. 노을 예쁜 날 같이 사진 남겨요.', '사진 여행 전시', '1470252649378-9c29740c9fa8'],
  ['콩콩빈', '관악구 신림동', 27.5, 2, '평일 저녁 동네 카페에서 각자 책을 읽어요. 마음에 드는 문장도 나눠요.', '독서 카페 음악', '1442512595331-e89e73853f31'],
  ['바다 보러 갈래', '부산 수영구', 29, 6, '바다 따라 걷고 근처 시장에서 맛있는 걸 먹어요. 이번엔 광안리 어때요?', '여행 사진 맛집', '1507525428034-b723cf961d3e'],
  ['한밤의 플레이', '강남구 역삼동', 28.3, 3, '퇴근하고 같이 게임할 친구들 찾아요. 실력보다 즐겁게 웃는 게 중요해요!', '게임 음악 맛집', '1511512578047-dfb367046420'],
] as const;

export function DiscoveryPreview() {
  return <FlatList data={examples} numColumns={2} keyExtractor={item => item[0]}
    columnWrapperStyle={{ gap: Spacing.two }}
    contentContainerStyle={{ gap: 10, padding: 14, paddingTop: 10, paddingBottom: BottomTabInset + 56 }}
    renderItem={({ item: [name, region, averageAge, memberCount, description, interests, cover], index }) => {
      const group: GroupCard = { id: index + 1, name, region: { name: region }, averageAge, description, memberCount,
        interests: interests.split(' ').map((label, id) => ({ name: label, id })), profileImageKey: null, memberProfileImageKeys: [] };
      const avatars = [0, 1, 2].map(i => photo(portraits[(index * 3 + i) % portraits.length], 72));
      return <DiscoveryCard group={group} token="" preview={{ cover: photo(cover, 540), avatars }} />;
    }} />;
}

const previewLikes = new Set<number>();

export function PreviewDetail({index}: {index:number}) {
  const [name,region,averageAge,memberCount,description,tags,cover] = examples[index];
  const interests = tags.split(' ').map(name => ({name}));
  const [liked, setLiked] = useState(() => previewLikes.has(index));
  function toggleLike() {
    if (liked) previewLikes.delete(index);
    else previewLikes.add(index);
    setLiked(!liked);
  }
  const [open,setOpen] = useState(false);
  const [page,setPage] = useState(1);
  const {width} = useWindowDimensions();
  const recent = [
    [4, '산책하다 만난 노을 🌅', '해 지기 전에 도착하려고 다 같이 뛰었어요. 딱 맞춰 도착한 보람이 있었죠!'],
    [5, '우리만의 단골 카페 ☕', '창가에 옹기종기 앉아 다음 여행 계획을 짰어요. 이번엔 바다로 가기로 했어요.'],
    [6, '주말엔 바다로 🌊', '모래사장에서 신발을 벗고 한참 걸었어요. 다들 신발에 모래를 가득 담아 왔네요.'],
    [1, '오랜만에 전원 출석 😊', '드디어 다 같이 모였어요. 삼각대까지 챙겨서 단체 사진도 남겼어요!'],
    [0, '모닥불 앞에서 🏕️', '마시멜로를 구워 먹으면서 밤늦게까지 이야기를 나눴어요.'],
    [2, '함께 달린 첫 5km 🏃', '속도는 달라도 마지막엔 다 같이 결승선을 넘었어요. 다음 달에도 도전!'],
    [3, '우리끼리 작은 파티 🎉', '각자 좋아하는 음식을 하나씩 가져왔더니 한 상 가득 차렸어요.'],
  ] as const;
  const activities = recent.filter(([i]) => i !== index).map(([i, caption, body], position) => ({
    uri: photo(examples[i][6], 900), caption, body,
    date: ['어제', '3일 전', '5일 전', '1주 전', '2주 전', '3주 전', '한 달 전'][position],
  }));
  const photos = [photo(cover,900), ...activities.slice(0, 4).map(a => a.uri)];
  const members = Array.from({length:memberCount},(_,i) => ({
    nickname:['지우','민준','수빈','현우','유진','단지'][i], leader:i===0, age:Math.round(averageAge)+i-2,
    gender:i%3===0?'FEMALE':i%3===1?'MALE':undefined,
    bio:['새로운 맛집을 찾고 친구들과 사진 남기는 걸 좋아해요 😊','주말엔 가볍게 산책해요. 같이 걸어요!',null][i%3],
    common:(i === 0 ? interests : [interests[i%interests.length],interests[(i+1)%interests.length]]).filter(item => ['맛집','카페','게임'].includes(item.name)),
    uri:photo(portraits[(index*3+i)%portraits.length],300),
    interests: i === 0 ? interests : [interests[i%interests.length],interests[(i+1)%interests.length]],
  }));
  return <>
    <Stack.Screen options={{headerShown:false}}/>
    <DetailView group={{name,region:{name:region},description,memberCount,interests}} age={Math.round(averageAge)}
      liked={liked} onLike={toggleLike} recent={activities}
      more={<Text style={{color:'white',backgroundColor:'#0007',padding:8,borderRadius:12,alignSelf:'center'}}>미리보기</Text>}
      cover={<View>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={e => setPage(1+Math.round(e.nativeEvent.contentOffset.x/width))}>
          {photos.map(uri => <Image key={uri} source={uri} style={{width,height:width/coverRatio}} />)}
        </ScrollView>
        <Text style={{position:'absolute',bottom:30,left:16,color:'white',backgroundColor:'#0007',paddingHorizontal:11,paddingVertical:4,borderRadius:15}}>{page}/{photos.length}</Text>
      </View>}
      actions={<MeetingButton onPress={() => setOpen(true)} />}>
      <MemberGallery members={members} count={memberCount}/>
    </DetailView>
    {open && <MeetingSheet mine={{groupId:0,name:'내 그룹 (미리보기)',memberCount:3,profileImageKey:null}}
      target={{groupId:index+1,name,memberCount,profileImageKey:null}} cancel={() => setOpen(false)} confirm={() => {
      setOpen(false);
      Alert.alert('미리보기','실제 신청이나 투표는 진행되지 않아요.');
    }}/>}
  </>;
}
