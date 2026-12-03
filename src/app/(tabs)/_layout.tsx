import { Redirect } from 'expo-router';

import AppTabs from '@/components/app-tabs';
import { useMemberSession } from '@/features/auth/member-session';

export default function MemberTabsLayout() {
  const { session } = useMemberSession();
  if (!session) return <Redirect href="/" />;
  return <AppTabs />;
}
