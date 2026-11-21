import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { Profile } from '@retaj/shared';
import { supabase } from './supabase';
import { useCart } from './cart';
import { unregisterPushToken } from './push';

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: Profile | null | undefined;
  initializing: boolean;
  profileLoading: boolean;
  refreshProfile: () => Promise<unknown>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    // الجلسة المحفوظة تُستعاد هنا؛ supabase يجددها تلقائيًا
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setInitializing(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const user = session?.user ?? null;

  const profileQuery = useQuery({
    queryKey: ['profile', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', user!.id).maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
  });

  // السلة ملك الحساب: إذا تغير المستخدم على نفس الجهاز نفرغها (الملفات خاصة بصاحبها)
  const cartOwner = useCart((s) => s.ownerId);
  const bindCartOwner = useCart((s) => s.bindOwner);
  useEffect(() => {
    if (user && cartOwner !== user.id) bindCartOwner(user.id);
  }, [user, cartOwner, bindCartOwner]);

  const signOut = useCallback(async () => {
    await unregisterPushToken().catch(() => undefined); // فك ارتباط إشعارات الجهاز بالحساب
    await supabase.auth.signOut().catch(() => supabase.auth.signOut({ scope: 'local' }));
    useCart.getState().clear(); // مسح البيانات المحلية المرتبطة بالحساب
    qc.clear();
    router.replace('/');
  }, [qc]);

  const value = useMemo<AuthState>(
    () => ({
      session,
      user,
      profile: user ? profileQuery.data : null,
      initializing,
      profileLoading: !!user && profileQuery.isLoading,
      refreshProfile: () => profileQuery.refetch(),
      signOut,
    }),
    [session, user, profileQuery.data, profileQuery.isLoading, initializing, signOut, profileQuery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

/**
 * يطلب الدخول عند الحاجة فقط (مثل تأكيد الطلب أو رفع ملف).
 * يعيد true إذا كان المستخدم جاهزًا، وإلا يفتح شاشة الدخول مع مسار العودة.
 */
export function useRequireAuth() {
  const { session, profile } = useAuth();
  return useCallback(
    (redirect?: string) => {
      if (!session) {
        router.push({ pathname: '/auth/phone', params: redirect ? { redirect } : {} });
        return false;
      }
      if (profile && !profile.is_complete) {
        router.push({ pathname: '/auth/complete-profile', params: { depth: '1', ...(redirect ? { redirect } : {}) } });
        return false;
      }
      return true;
    },
    [session, profile],
  );
}
