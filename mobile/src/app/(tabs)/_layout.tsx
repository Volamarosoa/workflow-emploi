import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icone } from '@/composants';
import { useListe } from '@/donnees';
import { POLICE, useCouleurs } from '@/theme';

export default function Onglets() {
  const c = useCouleurs();
  const { bottom } = useSafeAreaInsets();
  const expirent = useListe('expirent').visibles.length;
  const aVerifier = useListe('a_verifier').visibles.length;
  const aNoter = useListe('a_noter').visibles.filter((o) => o.pertinente === null).length;
  const onglet = (title: string, icone: Parameters<typeof Icone>[0]['nom'], nombre = 0) => ({
    title,
    tabBarBadge: nombre || undefined,
    tabBarIcon: ({ focused }: { focused: boolean }) => <Icone nom={icone} couleur={focused ? c.violet : c.doux} />,
  });
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.violet,
        tabBarInactiveTintColor: c.doux,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.trait, height: 62 + bottom, paddingTop: 4 },
        tabBarLabelStyle: { fontFamily: POLICE.forte, fontSize: 12 },
        tabBarBadgeStyle: { backgroundColor: c.roseFonce, color: c.surViolet, fontFamily: POLICE.forte, fontSize: 11 },
        tabBarLabelPosition: 'below-icon',
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen name="index" options={onglet('Offres', 'offres')} />
      <Tabs.Screen name="expirent" options={onglet('Expirent', 'expirent', expirent)} />
      <Tabs.Screen name="ajouter" options={onglet('Ajouter', 'ajouter')} />
      <Tabs.Screen name="a-verifier" options={onglet('À vérifier', 'verifier', aVerifier)} />
      <Tabs.Screen name="a-noter" options={onglet('À noter', 'noter', aNoter)} />
    </Tabs>
  );
}
