import { Redirect, useLocalSearchParams } from 'expo-router';

import { isSignupDestination } from '@/features/auth/login-preview';
import { SignupCompletionScreen } from '@/features/auth/signup-completion-screen';
import { SignupTermsScreen } from '@/features/auth/signup-terms-screen';
import { SignupIdentityScreen } from '@/features/auth/signup-identity-screen';

export default function SignupStepScreen() {
  const { step } = useLocalSearchParams();
  if (!isSignupDestination(step)) return <Redirect href="/" />;
  if (step === 'terms') return <SignupTermsScreen />;
  if (step === 'identity') return <SignupIdentityScreen />;

  return <SignupCompletionScreen key={step} step={step} />;
}
