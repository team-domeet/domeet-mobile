import { Redirect, useLocalSearchParams } from 'expo-router';

import { SanctionAppealScreen } from '@/features/sanctions/sanction-screens';

export default function AppealRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sanctionId = Number(id);
  if (!Number.isSafeInteger(sanctionId) || sanctionId <= 0) return <Redirect href="/home" />;
  return <SanctionAppealScreen key={sanctionId} id={sanctionId} />;
}
