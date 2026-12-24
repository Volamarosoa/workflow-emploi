import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { LARGEUR, POLICE, useCouleurs, type Couleurs } from './theme';

type PropsTexte = TextProps & { taille?: number; fort?: boolean; couleur?: keyof Couleurs };

export function Texte({ taille = 16, fort, couleur = 'encre', style, ...reste }: PropsTexte) {
  const c = useCouleurs();
  return (
    <Text
      {...reste}
      style={[{ fontFamily: fort ? POLICE.forte : POLICE.normale, fontSize: taille, lineHeight: Math.round(taille * (taille > 20 ? 1.2 : 1.45)), color: c[couleur] }, style]}
    />
  );
}

const TRACES = {
  offres: <><Rect x="3" y="7" width="18" height="13" rx="2" /><Path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12.5h18" /></>,
  expirent: <><Circle cx="12" cy="12" r="9" /><Path d="M12 7v5l3.5 2" /></>,
  ajouter: <><Rect x="3" y="3" width="18" height="18" rx="4" /><Path d="M12 8v8M8 12h8" /></>,
  verifier: <><Circle cx="11" cy="11" r="7" /><Path d="m16.5 16.5 4.5 4.5M11 8v3.5M11 14v.01" /></>,
  noter: <Path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z" />,
  suivi: <><Rect x="5" y="4" width="14" height="17" rx="2" /><Path d="M9 4.5V3h6v1.5M9 13l2.2 2.2L15.5 11" /></>,
  profil: <><Circle cx="12" cy="8" r="4" /><Path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" /></>,
  filtres: <Path d="M4 7h16M7 12h10M10 17h4" />,
  actualiser: <Path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />,
  fermer: <Path d="M6 6l12 12M18 6 6 18" />,
  modifier: <Path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
};

export function Icone({ nom, couleur, taille = 24 }: { nom: keyof typeof TRACES; couleur: string; taille?: number }) {
  return (
    <Svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke={couleur} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {TRACES[nom]}
    </Svg>
  );
}

type PropsBouton = { titre: string; onPress: () => void; principal?: boolean; choisi?: boolean; inactif?: boolean; occupe?: boolean; style?: StyleProp<ViewStyle> };

/** `choisi` en fait un bouton à deux états, annoncé comme tel par le lecteur d'écran. Seule l'action principale est en couleur pleine. */
export function Bouton({ titre, onPress, principal, choisi, inactif, occupe, style }: PropsBouton) {
  const c = useCouleurs();
  return (
    <Pressable
      onPress={onPress}
      disabled={inactif || occupe}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(inactif || occupe), busy: !!occupe, ...(choisi === undefined ? {} : { selected: choisi }) }}
      style={({ pressed }) => [s.bouton, { backgroundColor: principal ? c.accent : choisi ? c.accentPale : c.surface, borderColor: principal || choisi ? c.accent : c.trait, opacity: inactif || occupe ? 0.6 : pressed ? 0.8 : 1 }, style]}>
      {occupe && <ActivityIndicator size="small" color={principal ? c.surAccent : c.accent} />}
      <Texte fort taille={15} couleur={principal ? 'surAccent' : choisi ? 'accent' : 'encre'} style={{ textAlign: 'center' }}>{titre}</Texte>
    </Pressable>
  );
}

export function BoutonIcone({ nom, label, onPress, actif }: { nom: keyof typeof TRACES; label: string; onPress: () => void; actif?: boolean }) {
  const c = useCouleurs();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.rond, { backgroundColor: actif ? c.accentPale : c.surface, borderColor: actif ? c.accent : c.trait, opacity: pressed ? 0.7 : 1 }]}>
      <Icone nom={nom} couleur={c.accent} taille={22} />
    </Pressable>
  );
}

export function Carte({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useCouleurs();
  return <View style={[s.carte, { backgroundColor: c.surface, borderColor: c.trait }, style]}>{children}</View>;
}

export function Etiquette({ children }: { children: string }) {
  const c = useCouleurs();
  return (
    <View style={[s.etiquette, { backgroundColor: c.alertePale }]}>
      <Texte taille={14} couleur="alerte">{children}</Texte>
    </View>
  );
}

/** Bandeau d'information ou d'erreur, lu dès qu'il apparaît. */
export function Bandeau({ children, action, succes }: { children: string; action?: ReactNode; succes?: boolean }) {
  const c = useCouleurs();
  return (
    <View accessibilityLiveRegion="polite" style={[s.bandeau, { backgroundColor: succes ? c.accentPale : c.alertePale }]}>
      <Texte taille={15} couleur={succes ? 'accent' : 'alerte'}>{children}</Texte>
      {action}
    </View>
  );
}

export function Champ({ label, aide, style, ...reste }: TextInputProps & { label: string; aide?: string }) {
  const c = useCouleurs();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Texte taille={15} fort>{label}</Texte>
      <TextInput
        {...reste}
        accessibilityLabel={label}
        placeholderTextColor={c.doux}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={[s.champ, { color: c.encre, backgroundColor: c.surface, borderColor: focus ? c.accent : c.trait }, style]}
      />
      {aide && <Texte taille={14} couleur="doux">{aide}</Texte>}
    </View>
  );
}

export function Choix<T>({ titre, valeurs, valeur, onChange }: { titre: string; valeurs: [NoInfer<T>, string][]; valeur: T; onChange: (v: T) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Texte taille={14} couleur="doux">{titre}</Texte>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        {valeurs.map(([v, t]) => <Bouton key={t} titre={t} choisi={v === valeur} onPress={() => onChange(v)} />)}
      </View>
    </View>
  );
}

export const Titre = ({ children }: { children: string }) => <Texte fort taille={19} accessibilityRole="header">{children}</Texte>;

export function Interrupteur({ label, valeur, onChange }: { label: string; valeur: boolean; onChange: (v: boolean) => void }) {
  const c = useCouleurs();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 }}>
      <Texte style={{ flex: 1 }}>{label}</Texte>
      <Switch accessibilityLabel={label} value={valeur} onValueChange={onChange} trackColor={{ true: c.accent, false: c.trait }} thumbColor="#ffffff" {...{ activeThumbColor: '#ffffff' }} />
    </View>
  );
}

/** Page qui défile, à largeur de lecture limitée. */
export function PageDefilante({ children, haut = 16 }: { children: ReactNode; haut?: number }) {
  const c = useCouleurs();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: c.fond }}
      contentContainerStyle={[s.page, { paddingTop: haut, paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      {children}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, gap: 14, width: '100%', maxWidth: LARGEUR, alignSelf: 'center' },
  bouton: { minHeight: 46, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderRadius: 10 },
  rond: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 23 },
  carte: { borderWidth: 1, borderRadius: 14, padding: 18, gap: 6 },
  etiquette: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 3 },
  bandeau: { borderRadius: 10, padding: 14, gap: 10 },
  champ: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontFamily: POLICE.normale, fontSize: 16 },
});
