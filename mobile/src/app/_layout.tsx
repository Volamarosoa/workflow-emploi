import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { FournisseurDonnees, useDonnees } from '@/donnees';
import { OuvrirDepuisNotification } from '@/notifications';
import { POLICE, useCouleurs } from '@/theme';

SplashScreen.preventAutoHideAsync();

function Navigation() {
  const c = useCouleurs();
  const { pret, synchro } = useDonnees();
  const [polices, erreurPolices] = useFonts({
    [POLICE.normale]: require('../../assets/polices/DMSans_400Regular.ttf'),
    [POLICE.forte]: require('../../assets/polices/DMSans_600SemiBold.ttf'),
  });
  const charge = pret && (polices || !!erreurPolices);
  useEffect(() => {
    if (charge) SplashScreen.hideAsync();
  }, [charge]);
  if (!charge) return null;

  return (
    <>
      <StatusBar style="dark" />
      {synchro && <OuvrirDepuisNotification />}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.fond },
          headerTintColor: c.accent,
          headerTitleStyle: { fontFamily: POLICE.forte, color: c.encre },
          headerShadowVisible: false,
          headerBackTitle: 'Retour',
          contentStyle: { backgroundColor: c.fond },
        }}>
        {/* Sans profil, il n'y a rien à montrer : seul l'écran de démarrage est accessible. */}
        <Stack.Protected guard={!!synchro}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Offres' }} />
          <Stack.Screen name="offre/[id]" options={{ title: 'Offre' }} />
          <Stack.Screen name="candidature/[id]" options={{ title: 'Ma candidature' }} />
          <Stack.Screen name="envoi/[id]" options={{ title: 'Envoi' }} />
          <Stack.Screen name="profil" options={{ title: 'Mon profil' }} />
        </Stack.Protected>
        <Stack.Protected guard={!synchro}>
          <Stack.Screen name="demarrage" options={{ title: 'Workflow Emploi' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function Racine() {
  return (
    <FournisseurDonnees>
      <Navigation />
    </FournisseurDonnees>
  );
}
