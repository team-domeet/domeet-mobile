import { Image } from 'expo-image';

const icons = {
  lock: require('@/assets/images/auth/identity-lock.svg'),
  settings: require('@/assets/images/discovery/settings.svg'),
  history: require('@/assets/images/discovery/history.svg'),
  vote: require('@/assets/images/discovery/vote.svg'),
  map: require('@/assets/images/discovery/map.svg'),
  list: require('@/assets/images/discovery/list.svg'),
  bell: require('@/assets/images/discovery/bell.svg'),
  search: require('@/assets/images/discovery/search.svg'),
  filter: require('@/assets/images/discovery/filter.svg'),
  pin: require('@/assets/images/discovery/pin.svg'),
  heart: require('@/assets/images/discovery/heart.svg'),
  chatActive: require('@/assets/images/discovery/chat-active.svg'),
  homeOutline: require('@/assets/images/discovery/home-outline.svg'),
  chat: require('@/assets/images/discovery/chat.svg'),
  home: require('@/assets/images/discovery/home.svg'),
  people: require('@/assets/images/discovery/people.svg'),
  gender: require('@/assets/images/discovery/gender.svg'),
  user: require('@/assets/images/discovery/user.svg'),
  down: require('@/assets/images/discovery/down.svg'),
  saved: require('@/assets/images/discovery/saved.svg'),
};

export function DiscoveryIcon({ name, color, size = 22 }: { name: keyof typeof icons; color: string; size?: number }) {
  return <Image accessible={false} source={icons[name]} tintColor={color} style={{ width: size, height: size }} />;
}
